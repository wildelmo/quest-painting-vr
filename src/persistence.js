// ─────────────────────────────────────────────────────────────────────────────
// F3 Persistence + E13 context-loss handling.
//
// A kid's painting must survive closing the headset AND survive a WebGL context
// loss. This module debounces a GPU pixel readback of the paint surface into a
// PNG blob and stores it in IndexedDB; on startup it blits the latest blob back
// into the paint render target. It also handles `webglcontextlost` /
// `webglcontextrestored` and a `beforeunload` flush.
//
// DESIGN NOTES
// ─────────────
// • Everything that touches a browser global (indexedDB, document, ImageData,
//   createImageBitmap, navigator) lives INSIDE a function body — never at module
//   scope — so this file imports cleanly under Node/Vitest. The debounce, schema
//   and storage-selection logic are pure and injectable, so they are unit-tested
//   without a GPU, canvas or IndexedDB.
//
// • The GPU readback itself lives on `paintSurface.exportPixels()` /
//   `.importPixels()` (added in paintSurface.js). This module owns the timing,
//   the schema and the storage — not the pixels.
//
// • VERSIONED schema from day one. A record is one snapshot of the whole studio:
//       { version, slot, timestamp, surfaces: { <id>: { base, fx, height, w, h } } }
//   `base` is the color-layer PNG (this wave). `fx` (F7 FX layer) and `height`
//   (F7 puffy-height layer) are reserved and null for now — the structure
//   already holds {base, fx, height} × N surfaces so later waves only fill them
//   in. `slot` is the storage key (default 'current'); multiple named slots
//   (per canvas / per profile) drop in later without a schema change.
//
// WIRING (done by the orchestrator in main.js — see the block comment at EOF):
//   const store = createPersistence({ renderer, paintSurface });
//   await store.init();          // open DB + request persistent storage
//   await store.restore();       // blit the saved art back before the first frame
//   store.scheduleSave();        // on every paint (debounced ~1.5 s)
//   await store.saveNow();       // e.g. explicit save
//   store.attach();              // OR wire the DOM listeners manually (below)
// ─────────────────────────────────────────────────────────────────────────────

// Bump ONLY on a breaking change to the record shape; add a migration step in
// migrateRecord() when you do.
export const SCHEMA_VERSION = 1;

export const DB_NAME = 'splat-studio';
export const STORE_NAME = 'paintings';
export const DEFAULT_DEBOUNCE_MS = 1500; // debounce after the last paint
export const DEFAULT_SLOT = 'current';
export const DEFAULT_SURFACE = 'main';

// ─────────────────────────────────────────────────────────────────────────────
// Pure debounce (trailing edge). Timers are injectable so tests can drive a
// virtual clock — no real setTimeout that a test can't control.
// ─────────────────────────────────────────────────────────────────────────────
export function createDebouncer(delayMs, onFire, options = {}) {
  const setTimer = options.setTimer || ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer || ((h) => clearTimeout(h));
  let handle = null;

  return {
    /** (Re)start the timer; only the final call in a burst survives to fire. */
    schedule() {
      if (handle !== null) clearTimer(handle);
      handle = setTimer(() => {
        handle = null;
        onFire();
      }, delayMs);
    },
    /** Fire immediately if something is pending, otherwise no-op. */
    flush() {
      if (handle !== null) {
        clearTimer(handle);
        handle = null;
        onFire();
      }
    },
    /** Drop a pending fire without running it. */
    cancel() {
      if (handle !== null) {
        clearTimer(handle);
        handle = null;
      }
    },
    get pending() {
      return handle !== null;
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Schema: build / validate / migrate / read. All pure.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build a versioned record for one saved surface. `base`/`fx`/`heightLayer` are
 * opaque payloads (a PNG Blob in the browser; anything structured-cloneable in
 * tests). `srcWidth`/`srcHeight` record the source pixel dims (informational —
 * the blit rescales on restore).
 */
export function makeRecord({
  base = null,
  fx = null,
  heightLayer = null,
  srcWidth = null,
  srcHeight = null,
  timestamp = Date.now(),
  surfaceId = DEFAULT_SURFACE,
  slot = DEFAULT_SLOT,
} = {}) {
  return {
    version: SCHEMA_VERSION,
    slot,
    timestamp,
    surfaces: {
      [surfaceId]: {
        base, // color layer PNG (this wave)
        fx, // reserved: F7 FX layer — null until then
        height: heightLayer, // reserved: F7 puffy-height layer — null until then
        w: srcWidth, // source pixel width  (informational)
        h: srcHeight, // source pixel height (informational)
      },
    },
  };
}

/** Shape + version sanity check. */
export function isValidRecord(rec) {
  return !!(
    rec &&
    typeof rec === 'object' &&
    rec.version === SCHEMA_VERSION &&
    rec.surfaces &&
    typeof rec.surfaces === 'object'
  );
}

/**
 * Bring a stored record up to the current schema. Returns the (possibly
 * upgraded) record, or null if it can't be understood (corrupt, or written by a
 * NEWER version than this build knows — refuse rather than mangle).
 */
export function migrateRecord(rec) {
  if (!rec || typeof rec.version !== 'number' || !rec.surfaces) return null;
  if (rec.version === SCHEMA_VERSION) return rec;
  if (rec.version > SCHEMA_VERSION) return null; // newer than us — don't touch
  // No older versions exist yet. Future: step-migrate v(n) → v(n+1) here.
  return null;
}

/** Read a surface's base payload, or null. */
export function getBase(rec, surfaceId = DEFAULT_SURFACE) {
  const surf = rec && rec.surfaces && rec.surfaces[surfaceId];
  return surf && surf.base != null ? surf.base : null;
}

/** First available base payload across surfaces (fallback when the id differs). */
function firstBase(rec) {
  const surfaces = rec && rec.surfaces;
  if (!surfaces) return null;
  for (const key of Object.keys(surfaces)) {
    const surf = surfaces[key];
    if (surf && surf.base != null) return surf.base;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Storage adapters. Interface: put(record) / getLatest() / getSlot(slot) /
// clear() / close(). Records are structured-cloneable (Blobs included), so no
// JSON serialization step is needed — IndexedDB stores them directly.
// ─────────────────────────────────────────────────────────────────────────────

/** In-memory adapter — a graceful fallback (private mode, no IndexedDB) and a
 *  real, testable implementation of the getLatest()/slot logic. */
export function createMemoryStorage() {
  const map = new Map();
  return {
    async put(record) {
      const slot = record.slot ?? DEFAULT_SLOT;
      map.set(slot, record);
      return slot;
    },
    async getSlot(slot) {
      return map.get(slot) ?? null;
    },
    async getLatest() {
      let best = null;
      for (const rec of map.values()) {
        if (!best || (rec.timestamp ?? 0) > (best.timestamp ?? 0)) best = rec;
      }
      return best;
    },
    async clear() {
      map.clear();
    },
    async close() {},
  };
}

/** IndexedDB-backed adapter (browser). Opens lazily on first use. */
function createIndexedDbStorage({ dbName = DB_NAME, storeName = STORE_NAME } = {}) {
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'slot' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function run(mode, fn) {
    return open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          let result;
          const req = fn(store);
          if (req) req.onsuccess = () => (result = req.result);
          tx.oncomplete = () => resolve(result);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        })
    );
  }

  return {
    put(record) {
      return run('readwrite', (s) => s.put(record));
    },
    getSlot(slot) {
      return run('readonly', (s) => s.get(slot)).then((r) => r ?? null);
    },
    getLatest() {
      return run('readonly', (s) => s.getAll()).then((all) => {
        if (!all || !all.length) return null;
        return all.reduce(
          (best, rec) => (!best || (rec.timestamp ?? 0) > (best.timestamp ?? 0) ? rec : best),
          null
        );
      });
    },
    clear() {
      return run('readwrite', (s) => s.clear());
    },
    close() {
      if (dbPromise) dbPromise.then((db) => db.close()).catch(() => {});
      dbPromise = null;
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Default browser codec: RGBA pixels <-> PNG blob. Only invoked in a browser;
// tests inject a fake codec so no canvas is required under Node.
// ─────────────────────────────────────────────────────────────────────────────
function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

const defaultCodec = {
  async encode({ width, height, pixels }) {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const clamped =
      pixels instanceof Uint8ClampedArray
        ? pixels
        : new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length);
    ctx.putImageData(new ImageData(clamped, width, height), 0, 0);
    if (canvas.convertToBlob) return await canvas.convertToBlob({ type: 'image/png' });
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png')
    );
  },
  async decode(blob) {
    const bmp = await createImageBitmap(blob);
    const canvas = makeCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    if (bmp.close) bmp.close();
    return { width: img.width, height: img.height, pixels: img.data };
  },
};

/** Ask the browser to keep our storage from being evicted. Best-effort. */
async function defaultRequestPersist() {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// The store.
// ─────────────────────────────────────────────────────────────────────────────
export function createPersistence(options = {}) {
  const {
    renderer = null,
    paintSurface,
    storage = null, // inject a fake/adapter in tests
    codec = defaultCodec, // inject a fake codec in tests
    timers = {}, // { setTimer, clearTimer } — inject a virtual clock in tests
    now = () => Date.now(),
    debounceMs = DEFAULT_DEBOUNCE_MS,
    surfaceId = DEFAULT_SURFACE,
    slot = DEFAULT_SLOT,
    requestPersist = defaultRequestPersist,
    dbName = DB_NAME,
    storeName = STORE_NAME,
  } = options;

  if (!paintSurface) throw new Error('createPersistence: paintSurface is required');

  const setTimer = timers.setTimer || ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = timers.clearTimer || ((h) => clearTimeout(h));

  let store = storage; // resolved lazily if null
  let savePromise = Promise.resolve(); // serializes overlapping saves
  let lastRecord = null; // last successfully built record (for crash-flush)
  let persistAsked = false;
  let disposed = false;

  function askPersist() {
    if (persistAsked) return Promise.resolve(false);
    persistAsked = true;
    try {
      return Promise.resolve(requestPersist()).catch(() => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  function ensureStorage() {
    askPersist(); // fire-and-forget; also covered by init()
    if (store) return store;
    store =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbStorage({ dbName, storeName })
        : createMemoryStorage();
    return store;
  }

  // Fresh readback → encode → store. Guarded so a lost context (readback throws
  // or returns garbage) can't crash the loop; we simply skip this cycle and the
  // cached last-good record is what survives.
  async function runSave() {
    if (disposed) return false;
    let data;
    try {
      data = paintSurface.exportPixels();
    } catch {
      return false;
    }
    if (!data) return false;
    const base = await codec.encode(data);
    const record = makeRecord({
      base,
      srcWidth: data.width,
      srcHeight: data.height,
      timestamp: now(),
      surfaceId,
      slot,
    });
    lastRecord = record;
    await ensureStorage().put(record);
    return true;
  }

  function enqueueSave() {
    savePromise = savePromise.then(runSave, runSave).catch(() => false);
    return savePromise;
  }

  const debouncer = createDebouncer(debounceMs, () => enqueueSave(), { setTimer, clearTimer });

  const api = {
    SCHEMA_VERSION,

    /** Open storage and request persistent storage. Call once at startup. */
    async init() {
      ensureStorage();
      await askPersist();
      return api;
    },

    /** Debounced save. Call on every paint — rapid strokes coalesce into one. */
    scheduleSave() {
      if (!disposed) debouncer.schedule();
    },

    /** Immediate fresh save (cancels any pending debounce). Resolves when written. */
    saveNow() {
      debouncer.cancel();
      return enqueueSave();
    },

    /**
     * Best-effort write of the last-good record WITHOUT a new GPU readback — for
     * beforeunload and context-loss, where the GPU may be gone or the page is
     * being torn down. Cheap: one IndexedDB put, no async encode.
     */
    saveCachedNow() {
      if (!lastRecord) return Promise.resolve(false);
      return Promise.resolve(ensureStorage().put(lastRecord)).then(
        () => true,
        () => false
      );
    },

    /** Load the latest saved record and blit it into the paint surface. */
    async restore() {
      const rec = migrateRecord(await ensureStorage().getLatest());
      if (!rec || !isValidRecord(rec)) return false;
      const base = getBase(rec, surfaceId) || firstBase(rec);
      if (base == null) return false;
      const image = await codec.decode(base);
      paintSurface.importPixels(image);
      lastRecord = rec;
      return true;
    },

    // ── E13: WebGL context-loss handling ──────────────────────────────────────
    /**
     * `webglcontextlost` handler. MUST preventDefault so the browser will fire
     * `webglcontextrestored`. The GPU is gone, so we DON'T read pixels — we flush
     * the cached last-good record instead.
     */
    handleContextLost(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      debouncer.cancel();
      return api.saveCachedNow();
    },

    /** `webglcontextrestored` handler — the RT is blank again, so blit art back. */
    handleContextRestored() {
      return api.restore();
    },

    /**
     * Convenience wiring (optional — the orchestrator may wire these manually).
     * Returns a detach() function.
     */
    attach({ canvas = renderer && renderer.domElement, win = globalThisWindow() } = {}) {
      const onLost = (e) => api.handleContextLost(e);
      const onRestored = (e) => api.handleContextRestored(e);
      const onUnload = () => api.saveCachedNow();
      if (canvas && canvas.addEventListener) {
        canvas.addEventListener('webglcontextlost', onLost, false);
        canvas.addEventListener('webglcontextrestored', onRestored, false);
      }
      if (win && win.addEventListener) win.addEventListener('beforeunload', onUnload);
      return () => {
        if (canvas && canvas.removeEventListener) {
          canvas.removeEventListener('webglcontextlost', onLost);
          canvas.removeEventListener('webglcontextrestored', onRestored);
        }
        if (win && win.removeEventListener) win.removeEventListener('beforeunload', onUnload);
      };
    },

    /** Cancel timers and stop accepting new saves. */
    dispose() {
      disposed = true;
      debouncer.cancel();
      if (store && store.close) store.close();
    },

    // ── test / introspection helpers ─────────────────────────────────────────
    /** Promise that resolves when the current save chain settles (tests/shutdown). */
    settle() {
      return savePromise;
    },
    get pendingSave() {
      return debouncer.pending;
    },
    getLastRecord() {
      return lastRecord;
    },
  };

  return api;
}

function globalThisWindow() {
  return typeof window !== 'undefined' ? window : null;
}
