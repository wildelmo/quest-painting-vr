import { describe, it, expect } from 'vitest';
import {
  createDebouncer,
  makeRecord,
  isValidRecord,
  migrateRecord,
  getBase,
  createMemoryStorage,
  createPersistence,
  SCHEMA_VERSION,
  DEFAULT_SURFACE,
} from './persistence.js';

// ─────────────────────────────────────────────────────────────────────────────
// F3 persistence / E13 unit tests. No GPU, no canvas, no real IndexedDB, no real
// timers: the debounce, schema, storage and orchestration logic are pure and
// dependency-injected, so we drive them with a virtual clock, an in-memory
// storage adapter, a fake codec and a fake paint surface.
// ─────────────────────────────────────────────────────────────────────────────

/** Virtual clock: setTimer/clearTimer that only fire when we advance() past due. */
function makeFakeClock() {
  let now = 0;
  let seq = 0;
  const tasks = new Map();
  return {
    setTimer(cb, ms) {
      const id = ++seq;
      tasks.set(id, { cb, at: now + ms });
      return id;
    },
    clearTimer(id) {
      tasks.delete(id);
    },
    advance(ms) {
      now += ms;
      // Fire everything now due, in registration order.
      for (const [id, task] of [...tasks]) {
        if (task.at <= now) {
          tasks.delete(id);
          task.cb();
        }
      }
    },
  };
}

function makeFakePaintSurface() {
  return {
    exportCount: 0,
    importCount: 0,
    lastImport: null,
    throwOnExport: false,
    exportPixels() {
      this.exportCount++;
      if (this.throwOnExport) throw new Error('context lost');
      return { width: 4, height: 4, pixels: new Uint8Array(4 * 4 * 4) };
    },
    importPixels(image) {
      this.importCount++;
      this.lastImport = image;
    },
  };
}

// Fake codec: encode wraps the pixel dims in a plain object; decode reverses it.
// Keeps a call count so tests can assert readback vs. cached-flush behavior.
function makeFakeCodec() {
  return {
    encodeCount: 0,
    decodeCount: 0,
    async encode(data) {
      this.encodeCount++;
      return { kind: 'png', w: data.width, h: data.height };
    },
    async decode(base) {
      this.decodeCount++;
      const w = base.w ?? 4;
      const h = base.h ?? 4;
      return { width: w, height: h, pixels: new Uint8Array(w * h * 4) };
    },
  };
}

function makeStore(overrides = {}) {
  const clock = makeFakeClock();
  const storage = createMemoryStorage();
  const paintSurface = makeFakePaintSurface();
  const codec = makeFakeCodec();
  const store = createPersistence({
    paintSurface,
    storage,
    codec,
    timers: { setTimer: clock.setTimer, clearTimer: clock.clearTimer },
    requestPersist: async () => true,
    debounceMs: 1500,
    ...overrides,
  });
  return { clock, storage, paintSurface, codec, store };
}

// ── Debounce timing (virtual clock) ──────────────────────────────────────────
describe('createDebouncer', () => {
  it('fires once, only after the delay has fully elapsed', () => {
    const clock = makeFakeClock();
    let fires = 0;
    const d = createDebouncer(1500, () => fires++, {
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    d.schedule();
    clock.advance(1499);
    expect(fires).toBe(0); // not yet
    clock.advance(1);
    expect(fires).toBe(1); // exactly at the boundary
    clock.advance(5000);
    expect(fires).toBe(1); // and never again on its own
  });

  it('coalesces a burst of schedules into a single trailing fire', () => {
    const clock = makeFakeClock();
    let fires = 0;
    const d = createDebouncer(1500, () => fires++, {
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    d.schedule();
    clock.advance(1000);
    d.schedule(); // resets the timer at t=1000 → due at t=2500
    clock.advance(1000); // t=2000, before the reset deadline
    expect(fires).toBe(0);
    clock.advance(500); // t=2500
    expect(fires).toBe(1);
  });

  it('flush() fires immediately and clears the pending timer', () => {
    const clock = makeFakeClock();
    let fires = 0;
    const d = createDebouncer(1500, () => fires++, {
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    d.schedule();
    expect(d.pending).toBe(true);
    d.flush();
    expect(fires).toBe(1);
    expect(d.pending).toBe(false);
    clock.advance(5000);
    expect(fires).toBe(1); // flush consumed the pending fire
  });

  it('cancel() drops a pending fire', () => {
    const clock = makeFakeClock();
    let fires = 0;
    const d = createDebouncer(1500, () => fires++, {
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    d.schedule();
    d.cancel();
    expect(d.pending).toBe(false);
    clock.advance(5000);
    expect(fires).toBe(0);
  });

  it('flush() on nothing pending is a no-op', () => {
    let fires = 0;
    const d = createDebouncer(1500, () => fires++, makeFakeClock());
    d.flush();
    expect(fires).toBe(0);
  });
});

// ── Schema versioning + (de)serialization ────────────────────────────────────
describe('schema', () => {
  it('exposes a numeric SCHEMA_VERSION', () => {
    expect(typeof SCHEMA_VERSION).toBe('number');
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
  });

  it('makeRecord builds a versioned, forward-compatible record', () => {
    const rec = makeRecord({ base: 'PNG', srcWidth: 10, srcHeight: 8, timestamp: 42 });
    expect(rec.version).toBe(SCHEMA_VERSION);
    expect(rec.timestamp).toBe(42);
    expect(rec.slot).toBe('current');
    // {base, fx, height} × N surfaces — fx/height reserved (null) for F7.
    expect(rec.surfaces[DEFAULT_SURFACE]).toEqual({
      base: 'PNG',
      fx: null,
      height: null,
      w: 10,
      h: 8,
    });
  });

  it('makeRecord honors a custom surfaceId and slot', () => {
    const rec = makeRecord({ base: 'X', surfaceId: 'butterfly', slot: 'canvasB' });
    expect(rec.slot).toBe('canvasB');
    expect(getBase(rec, 'butterfly')).toBe('X');
    expect(getBase(rec, DEFAULT_SURFACE)).toBe(null);
  });

  it('isValidRecord accepts a good record and rejects junk', () => {
    expect(isValidRecord(makeRecord({ base: 'a' }))).toBe(true);
    expect(isValidRecord(null)).toBe(false);
    expect(isValidRecord({})).toBe(false);
    expect(isValidRecord({ version: SCHEMA_VERSION })).toBe(false); // no surfaces
    expect(isValidRecord({ version: 999, surfaces: {} })).toBe(false);
  });

  it('migrateRecord passes the current version through and refuses newer/corrupt', () => {
    const good = makeRecord({ base: 'a' });
    expect(migrateRecord(good)).toBe(good);
    expect(migrateRecord(null)).toBe(null);
    expect(migrateRecord({ version: SCHEMA_VERSION + 1, surfaces: {} })).toBe(null);
    expect(migrateRecord({ surfaces: {} })).toBe(null); // no version
  });

  it('getBase reads back the exact payload it stored (round trip)', () => {
    const payload = { kind: 'png', w: 4, h: 4 };
    const rec = makeRecord({ base: payload });
    expect(getBase(rec)).toBe(payload);
  });
});

// ── Storage adapter logic ────────────────────────────────────────────────────
describe('createMemoryStorage', () => {
  it('put/getSlot round trips a record', async () => {
    const s = createMemoryStorage();
    await s.put(makeRecord({ base: 'x', slot: 'current' }));
    expect(getBase(await s.getSlot('current'))).toBe('x');
  });

  it('a same-slot put overwrites in place', async () => {
    const s = createMemoryStorage();
    await s.put(makeRecord({ base: 'old', slot: 'current', timestamp: 1 }));
    await s.put(makeRecord({ base: 'new', slot: 'current', timestamp: 2 }));
    expect(getBase(await s.getSlot('current'))).toBe('new');
  });

  it('getLatest returns the newest record by timestamp across slots', async () => {
    const s = createMemoryStorage();
    await s.put(makeRecord({ base: 'a', slot: 'canvasA', timestamp: 100 }));
    await s.put(makeRecord({ base: 'b', slot: 'canvasB', timestamp: 300 }));
    await s.put(makeRecord({ base: 'c', slot: 'canvasC', timestamp: 200 }));
    expect(getBase(await s.getLatest())).toBe('b');
  });

  it('getLatest on an empty store is null', async () => {
    expect(await createMemoryStorage().getLatest()).toBe(null);
  });
});

// ── End-to-end orchestration (fakes only) ────────────────────────────────────
describe('createPersistence', () => {
  it('requires a paintSurface', () => {
    expect(() => createPersistence({})).toThrow(/paintSurface/);
  });

  it('debounced scheduleSave coalesces into one readback + one stored record', async () => {
    const { clock, storage, paintSurface, codec, store } = makeStore();

    store.scheduleSave();
    store.scheduleSave();
    store.scheduleSave();
    expect(paintSurface.exportCount).toBe(0); // nothing before the delay

    clock.advance(1499);
    await store.settle();
    expect(paintSurface.exportCount).toBe(0);

    clock.advance(1); // debounce fires
    await store.settle();
    expect(paintSurface.exportCount).toBe(1); // three schedules → one readback
    expect(codec.encodeCount).toBe(1);

    const rec = await storage.getLatest();
    expect(rec.version).toBe(SCHEMA_VERSION);
    expect(getBase(rec)).toEqual({ kind: 'png', w: 4, h: 4 });
  });

  it('saveNow bypasses the debounce and writes immediately', async () => {
    const { storage, paintSurface, store } = makeStore();
    await store.saveNow();
    expect(paintSurface.exportCount).toBe(1);
    expect(await storage.getLatest()).not.toBe(null);
  });

  it('restore() decodes the latest record and blits it into the surface', async () => {
    const { storage, paintSurface, codec, store } = makeStore();
    await storage.put(
      makeRecord({ base: { kind: 'png', w: 6, h: 5 }, srcWidth: 6, srcHeight: 5, timestamp: 10 })
    );

    const ok = await store.restore();
    expect(ok).toBe(true);
    expect(codec.decodeCount).toBe(1);
    expect(paintSurface.importCount).toBe(1);
    expect(paintSurface.lastImport).toEqual({
      width: 6,
      height: 5,
      pixels: expect.any(Uint8Array),
    });
  });

  it('restore() on an empty store returns false and never blits', async () => {
    const { paintSurface, store } = makeStore();
    expect(await store.restore()).toBe(false);
    expect(paintSurface.importCount).toBe(0);
  });

  it('restore() refuses a record from a newer schema version', async () => {
    const { storage, paintSurface, store } = makeStore();
    await storage.put({
      version: SCHEMA_VERSION + 1,
      slot: 'current',
      timestamp: 5,
      surfaces: { main: { base: 'x' } },
    });
    expect(await store.restore()).toBe(false);
    expect(paintSurface.importCount).toBe(0);
  });

  it('saveCachedNow writes the last-good record WITHOUT a new readback', async () => {
    const { storage, paintSurface, store } = makeStore();
    await store.saveNow(); // one readback, caches the record
    expect(paintSurface.exportCount).toBe(1);

    await storage.clear();
    const ok = await store.saveCachedNow();
    expect(ok).toBe(true);
    expect(paintSurface.exportCount).toBe(1); // no extra GPU readback
    expect(await storage.getLatest()).not.toBe(null); // re-persisted from cache
  });

  it('saveCachedNow with nothing cached resolves false', async () => {
    const { store } = makeStore();
    expect(await store.saveCachedNow()).toBe(false);
  });

  it('a failed readback (lost context) is swallowed, leaving the store intact', async () => {
    const { storage, paintSurface, store } = makeStore();
    paintSurface.throwOnExport = true;
    const ok = await store.saveNow();
    expect(ok).toBe(false);
    expect(await storage.getLatest()).toBe(null); // nothing corrupt written
  });

  it('E13: handleContextLost preventDefaults and flushes the cached record', async () => {
    const { storage, paintSurface, store } = makeStore();
    await store.saveNow(); // seed a cached record
    await storage.clear();

    let prevented = false;
    await store.handleContextLost({ preventDefault: () => (prevented = true) });
    expect(prevented).toBe(true);
    expect(paintSurface.exportCount).toBe(1); // did NOT read the dead GPU again
    expect(await storage.getLatest()).not.toBe(null); // art re-persisted from cache
  });

  it('E13: handleContextLost cancels any pending debounced save', async () => {
    const { clock, paintSurface, store } = makeStore();
    store.scheduleSave();
    expect(store.pendingSave).toBe(true);

    await store.handleContextLost({ preventDefault() {} });
    expect(store.pendingSave).toBe(false);

    clock.advance(5000);
    await store.settle();
    expect(paintSurface.exportCount).toBe(0); // the pending readback never ran
  });

  it('E13: handleContextRestored blits the saved art back', async () => {
    const { storage, paintSurface, store } = makeStore();
    await storage.put(
      makeRecord({ base: { kind: 'png', w: 4, h: 4 }, srcWidth: 4, srcHeight: 4, timestamp: 7 })
    );
    await store.handleContextRestored();
    expect(paintSurface.importCount).toBe(1);
  });

  it('init() requests persistent storage exactly once', async () => {
    let calls = 0;
    const { store } = makeStore({ requestPersist: async () => (calls++, true) });
    await store.init();
    await store.init();
    // scheduleSave also touches storage, which must not re-ask.
    store.scheduleSave();
    expect(calls).toBe(1);
  });

  it('dispose() stops further debounced saves', async () => {
    const { clock, paintSurface, store } = makeStore();
    store.scheduleSave();
    store.dispose();
    clock.advance(5000);
    await store.settle();
    expect(paintSurface.exportCount).toBe(0);
  });
});
