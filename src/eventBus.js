// ─────────────────────────────────────────────────────────────────────────────
// F2 — The Event Bus (Phase 1, Wave 1 foundation).
//
// A tiny, zero-dependency pub/sub plus a Progress tracker. Today main.js hard-
// wires every reaction inline; celebrations, attract loops, onboarding, and the
// Paint Pal all need to *listen* to gameplay without main.js knowing they exist.
// This bus is that seam.
//
// DESIGN CONTRACT
//   • Zero dependencies — pure JS, no three.js. Builds/tree-shakes cleanly and
//     stays unit-testable in the plain Node vitest environment.
//   • Allocation-light hot path — `emit('painted', ...)` fires EVERY FRAME while
//     a stroke is live. `emit()` allocates nothing: no rest-param arrays, no
//     `slice()` snapshot, no per-call closures. Listeners are iterated in place;
//     `once`/`off` removals are marked and compacted lazily (never mid-emit).
//   • Single-payload signature — `emit(name, payload)`, ONE argument, so there
//     is no varargs array to build. For hot events the orchestrator should reuse
//     a single scratch payload object (see the per-event notes below).
//
// ── EVENT CATALOG (name → payload shape) ────────────────────────────────────
//
//   painted  { u, v, squish, radius, alpha, color, isStart }
//       Fires once per painted frame while the brush (or desktop mouse) is on
//       the canvas — the hottest event. `u,v` canvas UV; `squish` 0..1 press;
//       `radius` (m) and `alpha` are the stamped dab params; `color` is the live
//       brush THREE.Color (shared reference — copy it if you retain it past the
//       call); `isStart` is true only on the first frame of a stroke. REUSE ONE
//       payload object across frames — do not allocate per emit.
//
//   dipped   { color }
//       Brush picks up a new color from the palette. `color` is the hex string
//       returned by palette.tryDip() (or the desktop dip hex).
//
//   printed  { print, canvasMesh }
//       The green button spat out a peel-off print. `print` is the Group that
//       PrintManager.spawn() returns; `canvasMesh` is the source canvas.
//
//   tacked   { object, hand }
//       A grabbed print was released close enough to the gallery wall that it
//       snapped flat with a tack (prints.release() returned true). This is the
//       activation moment ("art on the wall"). `hand` may be null on desktop.
//
//   grabbed  { object, hand, kind }
//       An object was picked up. `kind` is 'brush' | 'print' | 'object'.
//
//   released { object, hand, kind }
//       An object was dropped (fires for EVERY release; `tacked` is the subset
//       that landed on the wall). Same payload shape as `grabbed`.
//
//   milestone { name }
//       Emitted BY the Progress tracker the first time each milestone is reached
//       (see MILESTONES). Celebrations/onboarding subscribe to this one event
//       instead of racing the six gameplay events. Fires at most once per name.
//
// ── WHERE main.js SHOULD EMIT (the orchestrator wires these; do NOT edit
//    main.js here) ──────────────────────────────────────────────────────────
//
//   painted   → inside applyStroke(c, isStart)            (main.js ~L61-70)
//               Covers BOTH callers: the VR frame loop (~L136) and the desktop
//               onPaint handler (~L108). Emit with a reused payload built from
//               `c`, brush.color and the isStart arg.
//   dipped    → the two dip sites, both after brush.setColor(hex):
//                 • desktop onDip handler                 (main.js ~L112-115)
//                 • VR frame-loop dip, inside `if (hex)`  (main.js ~L150-156)
//   printed   → inside doPrint(), right after prints.spawn(rt, …) (main.js ~L77)
//               Capture spawn()'s return Group as the payload's `print`. This
//               also covers the empty-handed button smack path (~L169).
//   tacked    → in onRelease, the print branch, inside `if (prints.release(obj))`
//               (main.js ~L97-100) — emit only when release() returns true.
//   grabbed   → in onGrab(obj, hand)                      (main.js ~L84-88)
//               kind = obj === brush ? 'brush' : obj.userData.print ? 'print'
//                                                                    : 'object'.
//   released  → in onRelease(obj, hand), for BOTH the brush branch and the print
//               branch                                    (main.js ~L89-102).
//
// ── PROGRESS API (flags + counts, queryable by onboarding/celebration) ──────
//   progress.flags   → { hasPainted, hasDipped, hasPrinted, hasTacked,
//                        hasGrabbed, hasReleased }  (booleans, latch true once)
//   progress.counts  → { strokes, dips, prints, tacks, grabs, releases }
//                       `strokes` counts painted frames where isStart === true
//                       (i.e. distinct strokes, NOT per-frame dabs).
//   progress.reset() → zero every flag and count (attachment preserved).
// ─────────────────────────────────────────────────────────────────────────────

/** The gameplay/progress event names. Use these constants, not raw strings. */
export const EVENTS = Object.freeze({
  PAINTED: 'painted',
  DIPPED: 'dipped',
  PRINTED: 'printed',
  TACKED: 'tacked',
  GRABBED: 'grabbed',
  RELEASED: 'released',
  MILESTONE: 'milestone',
});

/** First-time milestone names carried by the `milestone` event. */
export const MILESTONES = Object.freeze({
  FIRST_PAINT: 'firstPaint',
  FIRST_DIP: 'firstDip',
  FIRST_PRINT: 'firstPrint',
  FIRST_TACK: 'firstTack',
  FIRST_GRAB: 'firstGrab',
  FIRST_RELEASE: 'firstRelease',
});

// A subscription record. `fn` is always the ORIGINAL function the caller passed
// (once() does not wrap it), so off(name, fn) matches once and normal listeners
// alike. `dead` marks it for lazy compaction so we never splice mid-emit.
function makeEntry(fn, once) {
  return { fn, once, dead: false };
}

export class EventBus {
  constructor() {
    // name → Entry[]. Empty arrays are deleted so emit() early-outs on get().
    this._map = new Map();
    // Re-entrancy guard: structural compaction is deferred while any emit is on
    // the stack, so an in-flight iteration never sees the array mutated.
    this._emitDepth = 0;
  }

  /** Subscribe `fn` to `name`. Returns the bus for chaining. */
  on(name, fn) {
    return this._add(name, fn, false);
  }

  /** Subscribe `fn` to `name` for a single emit, then auto-remove it. */
  once(name, fn) {
    return this._add(name, fn, true);
  }

  _add(name, fn, once) {
    if (typeof fn !== 'function') return this;
    let arr = this._map.get(name);
    if (arr === undefined) {
      arr = [];
      this._map.set(name, arr);
    }
    arr.push(makeEntry(fn, once));
    return this;
  }

  /**
   * Unsubscribe `fn` from `name` (matches both on() and once() registrations).
   * Marks the entry dead and compacts when no emit is in flight; during an emit
   * the entry is simply skipped and cleaned up on unwind.
   */
  off(name, fn) {
    const arr = this._map.get(name);
    if (arr === undefined) return this;
    let found = false;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.fn === fn && !e.dead) {
        e.dead = true;
        found = true;
      }
    }
    if (found && this._emitDepth === 0) this._compact(name, arr);
    return this;
  }

  /**
   * Fire `name` with a single `payload`. Allocation-free: iterates the listener
   * array in place over a snapshot of its start-length, so listeners added by a
   * handler don't fire this round and removals are deferred.
   */
  emit(name, payload) {
    const arr = this._map.get(name);
    if (arr === undefined) return;
    const n = arr.length;
    if (n === 0) return;
    this._emitDepth++;
    let compact = false;
    for (let i = 0; i < n; i++) {
      const e = arr[i];
      if (e.dead) {
        compact = true;
        continue;
      }
      e.fn(payload);
      if (e.once) {
        e.dead = true;
        compact = true;
      }
    }
    this._emitDepth--;
    // Only mutate array structure once every emit has unwound, so a nested or
    // recursive emit never trips over a shifting array.
    if (compact && this._emitDepth === 0) this._compact(name, arr);
  }

  /** Drop dead entries in place (no allocation). Deletes the array if empty. */
  _compact(name, arr) {
    let w = 0;
    for (let r = 0; r < arr.length; r++) {
      const e = arr[r];
      if (e.dead) continue;
      arr[w++] = e;
    }
    arr.length = w;
    if (w === 0) this._map.delete(name);
  }

  /** Number of live listeners for `name` (dead-but-uncompacted excluded). */
  listenerCount(name) {
    const arr = this._map.get(name);
    if (arr === undefined) return 0;
    let c = 0;
    for (let i = 0; i < arr.length; i++) if (!arr[i].dead) c++;
    return c;
  }

  /** Remove all listeners for `name`, or every listener when `name` is omitted. */
  clear(name) {
    if (name === undefined) this._map.clear();
    else this._map.delete(name);
    return this;
  }
}

/**
 * Progress tracker: latches first-time milestone flags and keeps running counts
 * by listening to the gameplay events, and re-emits a `milestone` event the
 * first time each flag flips. Construct with a bus to auto-attach.
 */
export class Progress {
  constructor(bus) {
    this.flags = {
      hasPainted: false,
      hasDipped: false,
      hasPrinted: false,
      hasTacked: false,
      hasGrabbed: false,
      hasReleased: false,
    };
    this.counts = {
      strokes: 0,
      dips: 0,
      prints: 0,
      tacks: 0,
      grabs: 0,
      releases: 0,
    };
    this._bus = null;

    // Bind once so attach/detach use stable references (no per-emit closures).
    this._onPainted = this._onPainted.bind(this);
    this._onDipped = this._onDipped.bind(this);
    this._onPrinted = this._onPrinted.bind(this);
    this._onTacked = this._onTacked.bind(this);
    this._onGrabbed = this._onGrabbed.bind(this);
    this._onReleased = this._onReleased.bind(this);

    if (bus) this.attach(bus);
  }

  /** Subscribe to a bus. Idempotent-ish: detaches any previous bus first. */
  attach(bus) {
    if (this._bus) this.detach();
    this._bus = bus;
    bus.on(EVENTS.PAINTED, this._onPainted);
    bus.on(EVENTS.DIPPED, this._onDipped);
    bus.on(EVENTS.PRINTED, this._onPrinted);
    bus.on(EVENTS.TACKED, this._onTacked);
    bus.on(EVENTS.GRABBED, this._onGrabbed);
    bus.on(EVENTS.RELEASED, this._onReleased);
    return this;
  }

  /** Unsubscribe from the current bus. */
  detach() {
    const bus = this._bus;
    if (!bus) return this;
    bus.off(EVENTS.PAINTED, this._onPainted);
    bus.off(EVENTS.DIPPED, this._onDipped);
    bus.off(EVENTS.PRINTED, this._onPrinted);
    bus.off(EVENTS.TACKED, this._onTacked);
    bus.off(EVENTS.GRABBED, this._onGrabbed);
    bus.off(EVENTS.RELEASED, this._onReleased);
    this._bus = null;
    return this;
  }

  /** Zero every flag and count (stays attached to its bus). */
  reset() {
    const f = this.flags;
    f.hasPainted = f.hasDipped = f.hasPrinted = false;
    f.hasTacked = f.hasGrabbed = f.hasReleased = false;
    const c = this.counts;
    c.strokes = c.dips = c.prints = c.tacks = c.grabs = c.releases = 0;
    return this;
  }

  // Latch a flag; emit the milestone exactly once, the first time it flips.
  _latch(flag, milestone) {
    if (this.flags[flag]) return;
    this.flags[flag] = true;
    if (this._bus) this._bus.emit(EVENTS.MILESTONE, { name: milestone });
  }

  _onPainted(p) {
    if (p && p.isStart) this.counts.strokes++;
    this._latch('hasPainted', MILESTONES.FIRST_PAINT);
  }

  _onDipped() {
    this.counts.dips++;
    this._latch('hasDipped', MILESTONES.FIRST_DIP);
  }

  _onPrinted() {
    this.counts.prints++;
    this._latch('hasPrinted', MILESTONES.FIRST_PRINT);
  }

  _onTacked() {
    this.counts.tacks++;
    this._latch('hasTacked', MILESTONES.FIRST_TACK);
  }

  _onGrabbed() {
    this.counts.grabs++;
    this._latch('hasGrabbed', MILESTONES.FIRST_GRAB);
  }

  _onReleased() {
    this.counts.releases++;
    this._latch('hasReleased', MILESTONES.FIRST_RELEASE);
  }
}

// Ready-made singletons so the orchestrator can `import { bus, progress }` and
// wire the emit points without constructing anything. Tests build their own.
export const bus = new EventBus();
export const progress = new Progress(bus);
