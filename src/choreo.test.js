import { describe, it, expect } from 'vitest';
import {
  Curves, Springs, Presets,
  tween, squash, springTo, shimmy, ratchet, detent, delay, call, seq, par, stagger,
  createChoreo, createReactors, choreo, reactors,
} from './choreo.js';
import { BRUSH } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// Pure-core tests for choreo.js. Everything here is deterministic: the timeline
// is driven only by the dt we pass, so no fake timers, no Date.now. Test objects
// are plain {position,rotation,scale} bags — the framework needs no three.js.
// ─────────────────────────────────────────────────────────────────────────────

const mk = () => ({
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
});

// ── Curves ───────────────────────────────────────────────────────────────────
describe('house curves', () => {
  it('progress curves pin the endpoints 0→0 and 1→1', () => {
    for (const c of [Curves.popIn, Curves.popOut, Curves.glide]) {
      expect(c(0)).toBeCloseTo(0, 10);
      expect(c(1)).toBeCloseTo(1, 10);
    }
  });

  it('popIn overshoots past 1 (arrival ~9% over), popOut anticipates below 0', () => {
    const peak = Math.max(...Array.from({ length: 99 }, (_, i) => Curves.popIn((i + 1) / 100)));
    expect(peak).toBeGreaterThan(1);            // overshoot
    const dip = Math.min(...Array.from({ length: 99 }, (_, i) => Curves.popOut((i + 1) / 100)));
    expect(dip).toBeLessThan(0);                // anticipation
  });

  it('glide is monotonic (no over/undershoot for travel)', () => {
    let prev = -Infinity;
    for (let i = 0; i <= 100; i++) { const v = Curves.glide(i / 100); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });

  it('envelope curves start and return to rest', () => {
    expect(Curves.squashHit(0)).toBeCloseTo(0, 10);
    expect(Curves.squashHit(0.5)).toBeCloseTo(1, 10);   // half-sine peak
    expect(Curves.squashHit(1)).toBeCloseTo(0, 10);
    expect(Curves.wobble(0)).toBeCloseTo(0, 10);
    expect(Math.abs(Curves.wobble(1))).toBeLessThan(0.1); // damped out
    expect(Curves.slosh(1)).toBeCloseTo(0, 10);          // settled at rest
  });
});

// ── Springs ──────────────────────────────────────────────────────────────────
describe('springs', () => {
  it('GOO is imported from the brush constants, not duplicated', () => {
    expect(Springs.GOO.k).toBe(BRUSH.jiggleStiffness);
    expect(Springs.GOO.c).toBe(BRUSH.jiggleDamping);
    expect(Springs.GOO).toEqual({ k: 220, c: 14 });
  });
  it('SETTLE and SNAP match the house table', () => {
    expect(Springs.SETTLE).toEqual({ k: 300, c: 22 });
    expect(Springs.SNAP).toEqual({ k: 600, c: 44 });
  });
  it('Presets expose curve + duration pairs', () => {
    expect(Presets.POP_IN).toEqual({ curve: Curves.popIn, ms: 220 });
    expect(Presets.SQUASH_HIT.ms).toBe(250);
  });
});

// ── Timeline advancement ─────────────────────────────────────────────────────
describe('timeline advances by dt', () => {
  it('a tween interpolates from→to over its duration and then completes', () => {
    const c = createChoreo();
    const o = mk();
    c.play(tween(o, 'px', 1, 100, Curves.glide));
    expect(c.activeCount).toBe(1);
    c.tick(0.05);                                  // 50 ms
    expect(o.position.x).toBeCloseTo(Curves.glide(0.5), 6);
    expect(c.activeCount).toBe(1);
    c.tick(0.05);                                  // 100 ms → done
    expect(o.position.x).toBe(1);
    expect(c.activeCount).toBe(0);
  });

  it('is deterministic — identical dt sequences give identical values', () => {
    const run = () => { const c = createChoreo(); const o = mk(); c.play(tween(o, 'px', 3, 120, Curves.popIn)); c.tick(0.016); c.tick(0.016); return o.position.x; };
    expect(run()).toBe(run());
  });

  it('clamps dt to the house 0.05 s max (a huge frame cannot skip the whole tween)', () => {
    const c = createChoreo();
    const o = mk();
    c.play(tween(o, 'px', 1, 100));
    c.tick(1.0);                                   // clamped to 50 ms
    expect(o.position.x).toBeLessThan(1);
    expect(c.activeCount).toBe(1);
  });

  it('lazy `from` capture — a tween reads live values at start, not at play()', () => {
    const c = createChoreo();
    const o = mk();
    const h = c.play(tween(o, 'px', 10, 100));
    o.position.x = 5;                              // moved between play and first tick
    c.tick(0.05);
    expect(o.position.x).toBeCloseTo(5 + (10 - 5) * Curves.glide(0.5), 6);
    expect(h.done).toBe(false);
  });
});

// ── seq / par / stagger ordering ─────────────────────────────────────────────
describe('combinators', () => {
  it('seq runs children strictly in order', () => {
    const c = createChoreo();
    const o = mk();
    c.play(seq(tween(o, 'px', 1, 100), tween(o, 'px', 2, 100)));
    c.tick(0.05); c.tick(0.05);                    // 100 ms → first done
    expect(o.position.x).toBe(1);
    c.tick(0.05); c.tick(0.05);                    // 200 ms → second done
    expect(o.position.x).toBe(2);
    expect(c.activeCount).toBe(0);
  });

  it('seq threads leftover dt so a sub-frame child does not cost a whole frame', () => {
    const c = createChoreo();
    const o = mk();
    // 20 ms delay + 30 ms tween = 50 ms: one 50 ms tick must complete BOTH.
    c.play(seq(delay(20), tween(o, 'px', 1, 30)));
    c.tick(0.05);
    expect(o.position.x).toBe(1);
    expect(c.activeCount).toBe(0);
  });

  it('par runs children together; done only when the last finishes', () => {
    const c = createChoreo();
    const o = mk();
    c.play(par(tween(o, 'px', 1, 100), tween(o, 'py', 1, 50)));
    c.tick(0.05);                                  // 50 ms: py done, px halfway
    expect(o.position.y).toBe(1);
    expect(o.position.x).toBeCloseTo(Curves.glide(0.5), 6);
    expect(c.activeCount).toBe(1);                 // par not done (px still running)
    c.tick(0.05);                                  // 100 ms
    expect(o.position.x).toBe(1);
    expect(c.activeCount).toBe(0);
  });

  it('stagger offsets each child so motion reads as canon, not unison', () => {
    const c = createChoreo();
    const a = mk(), b = mk();
    c.play(stagger(50, tween(a, 'px', 1, 50), tween(b, 'px', 1, 50)));
    c.tick(0.05);                                  // 50 ms: a done, b only just released
    expect(a.position.x).toBe(1);
    expect(b.position.x).toBe(0);                  // b hasn't moved yet
    c.tick(0.05);                                  // 100 ms: b now done
    expect(b.position.x).toBe(1);
    expect(c.activeCount).toBe(0);
  });

  it('call() fires exactly once, in sequence', () => {
    const c = createChoreo();
    const o = mk();
    let hits = 0;
    c.play(seq(delay(10), call(() => hits++), tween(o, 'px', 1, 50)));
    c.tick(0.05);
    expect(hits).toBe(1);
    c.tick(0.05); c.tick(0.05);
    expect(hits).toBe(1);
  });
});

// ── Interruption: hand always wins ───────────────────────────────────────────
describe('interruption', () => {
  it("cancel(...,'snap') fast-forwards to the end AND fires pending call() beats", () => {
    const c = createChoreo();
    const o = mk();
    let flipped = false;
    c.play(seq(tween(o, 'px', 1, 100), call(() => { flipped = true; }), tween(o, 'px', 2, 100)), { tag: 'swap' });
    c.tick(0.05);                                  // mid first tween
    expect(o.position.x).toBeLessThan(1);
    expect(flipped).toBe(false);
    const n = c.cancel('swap', 'snap');
    expect(n).toBe(1);
    expect(o.position.x).toBe(2);                  // snapped to final state
    expect(flipped).toBe(true);                    // state flip happened → consistent
    expect(c.activeCount).toBe(0);
  });

  it("handWins(obj) freezes the grabbed node's tweens THAT frame — no snap, no state flip", () => {
    const c = createChoreo();
    const o = mk();
    let flipped = false;
    c.play(seq(tween(o, 'px', 1, 100), call(() => { flipped = true; })), { root: o });
    c.tick(0.05);
    const frozen = o.position.x;
    expect(frozen).toBeGreaterThan(0);
    expect(frozen).toBeLessThan(1);
    const n = c.handWins(o);
    expect(n).toBe(1);
    expect(o.position.x).toBe(frozen);             // left where the hand grabbed it
    expect(flipped).toBe(false);                   // freeze does NOT fire pending calls
    expect(c.activeCount).toBe(0);
  });

  it('handWins matches by touched object even when it is not the root', () => {
    const c = createChoreo();
    const root = mk(), part = mk();
    c.play(par(tween(root, 'px', 1, 100), tween(part, 'py', 1, 100)), { root });
    c.tick(0.05);
    expect(c.handWins(part)).toBe(1);              // found via touched set
    expect(c.activeCount).toBe(0);
  });

  it('re-triggering a tag cancels its predecessor — no stacking', () => {
    const c = createChoreo();
    const o = mk();
    c.play(tween(o, 'px', 1, 100), { tag: 'btn' });
    c.tick(0.05);
    c.play(tween(o, 'px', 5, 100), { tag: 'btn' }); // predecessor snap-completes, then this starts
    expect(c.activeCount).toBe(1);
    c.tick(0.05); c.tick(0.05);
    expect(o.position.x).toBe(5);
    expect(c.activeCount).toBe(0);
  });

  it('onDone fires on natural completion and on snap, not on freeze', () => {
    const c = createChoreo();
    let done = 0;
    c.play(tween(mk(), 'px', 1, 50), { onDone: () => done++ });
    c.tick(0.05);
    expect(done).toBe(1);                           // natural

    const o2 = mk();
    c.play(tween(o2, 'px', 1, 100), { root: o2, onDone: () => done++ });
    c.handWins(o2);                                 // freeze
    expect(done).toBe(1);                           // no onDone on freeze
  });
});

// ── squash / spring ──────────────────────────────────────────────────────────
describe('squash + spring primitives', () => {
  it('squash is volume-conserving (Y squashes, XZ flares) and self-restores', () => {
    const c = createChoreo();
    const o = mk();
    c.play(squash(o, 0.35, 250));                  // auto (volume-conserving) flare
    c.tick(0.05); c.tick(0.05); c.tick(0.05);      // ~150 ms, near the peak
    expect(o.scale.y).toBeLessThan(1);             // squashed
    expect(o.scale.x).toBeGreaterThan(1);          // flared
    expect(o.scale.x * o.scale.y * o.scale.z).toBeCloseTo(1, 6); // volume preserved
    for (let i = 0; i < 5; i++) c.tick(0.05);      // past the end
    expect(o.scale.x).toBeCloseTo(1, 6);
    expect(o.scale.y).toBeCloseTo(1, 6);
    expect(c.activeCount).toBe(0);
  });

  it('squash captures a non-unit rest scale (like the button dome) and returns to it', () => {
    const c = createChoreo();
    const o = mk(); o.scale.y = 0.6; // button dome rests at y=0.6, not 1
    c.play(squash(o, 0.35, 250, 0.15));
    c.tick(0.05);
    expect(o.scale.y).toBeLessThan(0.6);
    for (let i = 0; i < 6; i++) c.tick(0.05);
    expect(o.scale.y).toBeCloseTo(0.6, 6);         // back to its own rest, not 1
  });

  it('springTo integrates toward the target and terminates at rest', () => {
    const c = createChoreo();
    const o = mk();
    c.play(springTo(o, 'px', 1, Springs.SETTLE));
    for (let i = 0; i < 200 && c.activeCount > 0; i++) c.tick(0.016);
    expect(o.position.x).toBeCloseTo(1, 3);
    expect(c.activeCount).toBe(0);                 // reached at-rest and stopped
  });

  it('shimmy wobbles around rest and restores it', () => {
    const c = createChoreo();
    const o = mk();
    let sawNonZero = false;
    c.play(shimmy(o, 8, 9, 300));
    for (let i = 0; i < 20; i++) { c.tick(0.02); if (Math.abs(o.rotation.z) > 1e-4) sawNonZero = true; } // 400 ms > 300 ms
    expect(sawNonZero).toBe(true);
    expect(o.rotation.z).toBeCloseTo(0, 6);        // back to rest
    expect(c.activeCount).toBe(0);
  });
});

// ── ratchet / detent ─────────────────────────────────────────────────────────
describe('ratchet + detent', () => {
  it('ratchet clicks once per step and lands the full travel', () => {
    const c = createChoreo();
    const o = mk();
    const clicks = [];
    c.play(ratchet(o, 'rz', 4, Math.PI * 2, 40, 30, (i) => clicks.push(i)));
    let prev = -Infinity, monotonic = true;
    for (let i = 0; i < 12; i++) { c.tick(0.05); if (o.rotation.z < prev - 1e-9) monotonic = false; prev = o.rotation.z; }
    expect(clicks).toEqual([0, 1, 2, 3]);          // one tick per detent, in order
    expect(monotonic).toBe(true);                  // never runs backwards
    expect(o.rotation.z).toBeCloseTo(Math.PI * 2, 6);
    expect(c.activeCount).toBe(0);
  });

  it("ratchet snap-completes: remaining clicks fire and it lands at the end", () => {
    const c = createChoreo();
    const o = mk();
    const clicks = [];
    c.play(ratchet(o, 'rz', 3, 3, 40, 30, (i) => clicks.push(i)), { tag: 'dial' });
    c.tick(0.05);                                  // ~1 step in
    c.cancel('dial', 'snap');
    expect(clicks).toEqual([0, 1, 2]);             // all detents accounted for
    expect(o.rotation.z).toBeCloseTo(3, 6);
  });

  it('detent snaps to the nearest notch and clicks once', () => {
    const up = mk(); up.rotation.z = 0.3;          // nearest 0.5-notch is 0.5
    const down = mk(); down.rotation.z = 0.2;      // nearest 0.5-notch is 0
    const c = createChoreo();
    let clicksUp = 0, clicksDown = 0;
    c.play(detent(up, 'rz', 0.5, 40, () => clicksUp++));
    c.play(detent(down, 'rz', 0.5, 40, () => clicksDown++));
    for (let i = 0; i < 3; i++) c.tick(0.05);
    expect(up.rotation.z).toBeCloseTo(0.5, 6);
    expect(down.rotation.z).toBeCloseTo(0, 6);
    expect(clicksUp).toBe(1);
    expect(clicksDown).toBe(1);
    expect(c.activeCount).toBe(0);
  });
});

// ── Reactors ─────────────────────────────────────────────────────────────────
describe('reactor registry', () => {
  it('fires onNear inside the radius and onPoke inside pokeRadius', () => {
    const r = createReactors();
    const obj = { position: { x: 0, y: 0, z: 0 } };
    let nears = 0, pokes = 0;
    r.add(obj, { radius: 0.2, pokeRadius: 0.1, onNear: () => nears++, onPoke: () => pokes++ });
    r.tick([{ x: 0.05, y: 0, z: 0 }], null, 0.05); // within poke radius
    expect(nears).toBe(1);
    expect(pokes).toBe(1);
    r.tick([{ x: 0.15, y: 0, z: 0 }], null, 0.05); // near but outside poke
    expect(nears).toBe(2);
    expect(pokes).toBe(1);
    r.tick([{ x: 1, y: 0, z: 0 }], null, 0.05);    // out of radius entirely
    expect(nears).toBe(2);
  });

  it('onPoke respects its cooldown', () => {
    const r = createReactors();
    const obj = { position: { x: 0, y: 0, z: 0 } };
    let pokes = 0;
    r.add(obj, { radius: 0.2, pokeRadius: 0.15, cooldownMs: 350, onPoke: () => pokes++ });
    const near = [{ x: 0.05, y: 0, z: 0 }];
    r.tick(near, null, 0.05); expect(pokes).toBe(1);
    r.tick(near, null, 0.05); expect(pokes).toBe(1); // still cooling down
    r.tick([{ x: 10, y: 0, z: 0 }], null, 0.4);      // away long enough to cool off
    r.tick(near, null, 0.05); expect(pokes).toBe(2); // pokes again
  });

  it('sleeps props beyond sleepBeyond metres from the camera', () => {
    const r = createReactors();
    const obj = { position: { x: 0, y: 0, z: 0 } };
    let nears = 0;
    r.add(obj, { radius: 0.5, sleepBeyond: 2.5, onNear: () => nears++ });
    const hand = [{ x: 0.1, y: 0, z: 0 }];
    r.tick(hand, { position: { x: 0, y: 0, z: 10 } }, 0.05); // camera 10 m away → asleep
    expect(nears).toBe(0);
    r.tick(hand, { position: { x: 0, y: 0, z: 1 } }, 0.05);  // camera close → awake
    expect(nears).toBe(1);
  });

  it('uses getWorldPosition(out) when the object exposes it', () => {
    const r = createReactors();
    const obj = { getWorldPosition: (out) => { out.x = 1; out.y = 0; out.z = 0; return out; } };
    let nears = 0;
    r.add(obj, { radius: 0.2, onNear: () => nears++ });
    r.tick([{ x: 1.05, y: 0, z: 0 }], null, 0.05);
    expect(nears).toBe(1);
  });
});

// ── Singleton wiring ─────────────────────────────────────────────────────────
describe('app singleton', () => {
  it('exposes a shared choreo + its reactor registry, and update() aliases tick()', () => {
    expect(typeof choreo.play).toBe('function');
    expect(choreo.update).toBe(choreo.tick);
    expect(choreo.reactors).toBe(reactors);
  });
});
