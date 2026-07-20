// ─────────────────────────────────────────────────────────────────────────────
// choreo.js — Splat Studio's tiny procedural motion framework.
//
// Rich transformation animations, cheap to author. Pure functions + closures,
// zero hard three.js dependency in the core (it only touches `.position`,
// `.rotation`, `.scale` — plain {x,y,z} bags work, so does any THREE.Object3D),
// deterministic (driven entirely by the `dt` the frame loop already passes — no
// Date.now / performance.now anywhere, so tests are reproducible).
//
// See docs/MOTION.md for the design. This file implements: the named house
// curves + springs, the seq/par/stagger combinators, the leaf primitives
// (tween/squash/springTo/shimmy/ratchet/detent/delay/call), the timeline
// (play/tick/cancel), "the hand always wins" interruption, and the reactor
// registry for one-line micro-interactions.
//
// ── PUBLIC API ───────────────────────────────────────────────────────────────
//   Curves   = { popIn, popOut, glide, squashHit, wobble, slosh }   pure easing
//   Springs  = { GOO, SETTLE, SNAP }                                {k,c} presets
//   Presets  = { POP_IN, POP_OUT, GLIDE, SQUASH_HIT, WOBBLE }       {curve,ms}
//
//   Channels are number channels (perf rule: numbers, never vector targets):
//     'px' 'py' 'pz'  position.x/y/z
//     'rx' 'ry' 'rz'  rotation.x/y/z (radians, Euler)
//     'sx' 'sy' 'sz'  scale.x/y/z
//
//   Step constructors (return inert descriptors — nothing runs until play()):
//     tween(obj, ch, to, ms, curve=Curves.glide)   from captured LAZILY at start
//     squash(obj, amount=.35, ms=250, flare=null)   volume-conserving squash+flare
//     springTo(obj, ch, to, preset=Springs.SETTLE)  runs until at-rest
//     shimmy(obj, deg=8, hz=9, ms=400, ch='rz')     ramping drum-roll wobble
//     ratchet(obj, ch, steps, total, stepMs=40, holdMs=30, onStep)  detented spin
//     detent(obj, ch, notch, snapMs=40, onClick)    snap to nearest notch, one click
//     delay(ms) ; call(fn) ; seq(...steps) ; par(...steps) ; stagger(msOff, ...steps)
//
//   Timeline (one instance; make isolated ones with createChoreo()):
//     choreo.play(step, { root, tag, onDone, interrupt='snap' }) → handle
//     choreo.cancel(rootOrTagOrHandle, 'snap'|'freeze')
//     choreo.handWins(obj)     // from VrInput.onGrab, BEFORE attaching to the hand
//     choreo.tick(dt) / choreo.update(dt) ; choreo.activeCount
//
//   Reactors (micro-interactions from the hand positions the loop already has):
//     reactors.add(obj, { radius, pokeRadius, onPoke, onNear, cooldownMs:350, sleepBeyond:2.5 })
//     reactors.tick(handPoints, camera, dt)
//
// ── INTERRUPTION (priority order, docs/MOTION.md §Interruption) ───────────────
//   1. VrInput.onGrab → choreo.handWins(obj): every tween touching obj dies THIS
//      frame — 'freeze' (values left where they are; the hand owns the transform
//      now, no snap to fight it, no pending call() beats fire).
//   2. cancel(x, 'snap')  → gameplay-state transforms: fast-forward to end state
//      AND fire every not-yet-run call() beat, in order → the abort snap-completes
//      consistently.  cancel(x, 'freeze') → pure flourishes stop; springs (if any)
//      carry parts home.
//   3. Re-triggering a tagged sequence cancels its predecessor (default 'snap') —
//      no stacking.
//   4. STATE CHANGES LIVE IN call() BEATS, NEVER IN onDone. The texture/type/
//      grabbable flip happens at the pop; an interrupted (snapped) animation
//      therefore can never leave half-state. onDone is cleanup only.
//
// ── HOW easel.js / main.js CONSUME IT (Wave 2 port; see notes at file end) ───
//   import { choreo, reactors, seq, par, call, squash, tween, Curves } from './choreo.js';
//   choreo.play(squash(easel.button, 0.35, 250, 0.15), { tag: 'btn' });            // button smoosh — one line
//   choreo.play(seq(                                                               // brush-return arc (main.js onRelease)
//     par(tween(brush,'px',h.x,200,Curves.glide), tween(brush,'py',h.y,200,Curves.glide), tween(brush,'pz',h.z,200,Curves.glide)),
//     call(() => sfx.play('tack', easel.canvasMesh))),  { root: brush, tag: 'brush-home' });   // sound at ARRIVAL, not launch
//   // per frame, inside renderer.setAnimationLoop:  choreo.tick(dt); reactors.tick(handPoints, camera);
// ─────────────────────────────────────────────────────────────────────────────

import { BRUSH } from './constants.js';

// ── Channels ─────────────────────────────────────────────────────────────────
// Map a two-letter channel onto [group, axis]. Numbers only — no vector targets.
const CH = {
  px: ['position', 'x'], py: ['position', 'y'], pz: ['position', 'z'],
  rx: ['rotation', 'x'], ry: ['rotation', 'y'], rz: ['rotation', 'z'],
  sx: ['scale', 'x'], sy: ['scale', 'y'], sz: ['scale', 'z'],
};
function readCh(obj, ch) { const c = CH[ch]; return obj[c[0]][c[1]]; }
function writeCh(obj, ch, v) { const c = CH[ch]; obj[c[0]][c[1]] = v; }

// ── House curves ─────────────────────────────────────────────────────────────
// Two families:
//  • PROGRESS curves  f(0)=0, f(1)=1  — drive tween() from→to (may over/undershoot mid-flight).
//  • ENVELOPE curves  f(0)=0 or peak, f(1)≈0 — pulses layered additively (squash/settle/slosh).
const BACK_S = 1.70158;        // classic back-ease overshoot constant (~9%)
const BACK_S3 = BACK_S + 1;
const WOBBLE_HZ = 2.4;         // the house frequency (brush jiggle ≈ 2.4 Hz)
const WOBBLE_TAU = 0.12;       // damped-sine decay (s)
const WOBBLE_WIN = 0.33;       // normalised window (~330 ms) mapped onto x∈[0,1]

export const Curves = {
  // back-ease OUT: shoots ~9% past target then eases back. "things appearing".
  popIn(x) { const p = x - 1; return 1 + BACK_S3 * p * p * p + BACK_S * p * p; },
  // back-ease IN: dips below 0 first (anticipation) then drives to 1. "things leaving".
  popOut(x) { return BACK_S3 * x * x * x - BACK_S * x * x; },
  // easeOutCubic: the travel curve (print peel = the long end). f(0)=0, f(1)=1.
  glide(x) { const p = 1 - x; return 1 - p * p * p; },
  // half-sine PULSE 0→1→0 — impacts, button presses (SQUASH_HIT envelope).
  squashHit(x) { return Math.sin(x * Math.PI); },
  // damped sine over the window — the settle tail after any landing. f(0)=0, f(1)≈0.
  wobble(x) { const t = x * WOBBLE_WIN; return Math.exp(-t / WOBBLE_TAU) * Math.sin(2 * Math.PI * WOBBLE_HZ * t); },
  // palette.js slosh envelope, extracted. x=0 impact (peak dunk) → x=1 rest (0).
  slosh(x) { const b = 1 - x; return Math.sin(b * Math.PI * 3.5) * b; },
};

// ── House springs (unit mass, semi-implicit Euler, like brush.js) ────────────
// GOO IS the brush jiggle spring — imported from constants.js, never duplicated.
export const Springs = {
  GOO: { k: BRUSH.jiggleStiffness, c: BRUSH.jiggleDamping }, // {220, 14} — wet floppy things
  SETTLE: { k: 300, c: 22 },                                 // solid-prop arrivals, one bounce
  SNAP: { k: 600, c: 44 },                                   // latches, lids — ~120 ms to rest
};

// Curve + duration presets from the table (handy defaults for tween()).
export const Presets = {
  POP_IN: { curve: Curves.popIn, ms: 220 },
  POP_OUT: { curve: Curves.popOut, ms: 160 },
  GLIDE: { curve: Curves.glide, ms: 250 },
  SQUASH_HIT: { curve: Curves.squashHit, ms: 250 },
  WOBBLE: { curve: Curves.wobble, ms: 330 },
};

// ─────────────────────────────────────────────────────────────────────────────
// Step model. A "step" is an inert descriptor: { __step:true, make(ctx) }.
// make(ctx) instantiates a runtime node (once per play, never per frame). ctx
// carries a touch(obj) sink so the handle learns every object the step drives
// (for handWins + matrixAutoUpdate management).
//
// Runtime node contract:
//   node.done : boolean
//   node.advance(dt) → leftoverSeconds   // consume up to dt; if it finishes this
//                                         // frame return the UNUSED dt so seq can
//                                         // chain the next child in the same frame
//                                         // (deterministic timing). 0 if still running.
//   node.finish(mode)                     // force-complete now. 'snap' = jump leaves
//                                         // to end + fire pending call()s; 'freeze' =
//                                         // stop, leave values, DON'T fire call()s.
// ─────────────────────────────────────────────────────────────────────────────
function makeStep(make) { return { __step: true, make }; }
const MS = (dt) => dt * 1000;

// tween — the workhorse. `from` captured lazily at first advance ⇒ interrupting
// and re-launching always reads live values, so it's smooth and interruption-safe.
export function tween(obj, ch, to, ms, curve = Curves.glide) {
  return makeStep((ctx) => {
    ctx.touch(obj);
    let from = null, t = 0;
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        if (from === null) from = readCh(obj, ch);
        t += MS(dt);
        if (ms <= 0 || t >= ms) { writeCh(obj, ch, to); inst.done = true; return Math.max(0, (t - ms) / 1000); }
        writeCh(obj, ch, from + (to - from) * curve(t / ms));
        return 0;
      },
      finish(mode) { if (inst.done) return; if (mode === 'snap') writeCh(obj, ch, to); inst.done = true; },
    };
    return inst;
  });
}

// squash — volume-conserving squash+flare in one call (pillar #1: squash Y ⇒ flare
// XZ). Half-sine pulse, self-restoring to the captured rest scale. Pass `flare`
// to override the auto volume-conserving flare (e.g. the button's hand-tuned 0.15).
export function squash(obj, amount = 0.35, ms = 250, flare = null, curve = Curves.squashHit) {
  return makeStep((ctx) => {
    ctx.touch(obj);
    let rest = null, t = 0;
    const capture = () => { rest = { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z }; };
    const restore = () => { if (rest) { obj.scale.x = rest.x; obj.scale.y = rest.y; obj.scale.z = rest.z; } };
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        if (rest === null) capture();
        t += MS(dt);
        if (t >= ms) { restore(); inst.done = true; return Math.max(0, (t - ms) / 1000); }
        const env = curve(t / ms);                          // 0→1→0
        const ry = 1 - amount * env;                        // Y squashes
        const rxz = flare == null ? 1 / Math.sqrt(Math.max(1e-4, ry)) : 1 + flare * env; // XZ flares
        obj.scale.x = rest.x * rxz; obj.scale.y = rest.y * ry; obj.scale.z = rest.z * rxz;
        return 0;
      },
      finish(mode) { if (inst.done) return; if (mode !== 'freeze') restore(); inst.done = true; },
    };
    return inst;
  });
}

// springTo — integrate a unit-mass spring toward `to` until at-rest. dt clamped
// to 0.05 for stability (the house clamp keeps k≤600 stable); maxMs is a hard
// safety so a stiff/undamped preset always terminates.
export function springTo(obj, ch, to, preset = Springs.SETTLE, maxMs = 3000) {
  return makeStep((ctx) => {
    ctx.touch(obj);
    const { k, c } = preset;
    let started = false, pos = 0, vel = 0, t = 0;
    const POS_EPS = 1e-3, VEL_EPS = 1e-2;
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        if (!started) { pos = readCh(obj, ch); vel = 0; started = true; }
        const h = Math.min(dt, 0.05);
        t += MS(dt);
        const f = (to - pos) * k - vel * c;
        vel += f * h; pos += vel * h;
        writeCh(obj, ch, pos);
        if ((Math.abs(to - pos) < POS_EPS && Math.abs(vel) < VEL_EPS) || t >= maxMs) {
          writeCh(obj, ch, to); inst.done = true;
        }
        return 0;
      },
      finish(mode) { if (inst.done) return; if (mode !== 'freeze') writeCh(obj, ch, to); inst.done = true; },
    };
    return inst;
  });
}

// shimmy — ±deg rotation @ hz with amplitude ramping toward the event. Drum-roll
// anticipation ("something's inside"). Restores rest rotation at the end.
export function shimmy(obj, deg = 8, hz = 9, ms = 400, ch = 'rz') {
  return makeStep((ctx) => {
    ctx.touch(obj);
    const amp = deg * Math.PI / 180;
    let rest = null, t = 0;
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        if (rest === null) rest = readCh(obj, ch);
        t += MS(dt);
        if (t >= ms) { writeCh(obj, ch, rest); inst.done = true; return Math.max(0, (t - ms) / 1000); }
        const ramp = t / ms;                                 // amplitude grows toward the pop
        writeCh(obj, ch, rest + amp * ramp * Math.sin(2 * Math.PI * hz * (t / 1000)));
        return 0;
      },
      finish(mode) { if (inst.done) return; if (mode !== 'freeze') writeCh(obj, ch, rest); inst.done = true; },
    };
    return inst;
  });
}

// ratchet — n detented steps, each (stepMs snap + holdMs hold). Constant speed
// WITHIN a snap is the one place a straight lerp is legal (pillar #2). onStep(i)
// fires once as each detent lands — the tick + haptic beat for dials/knobs/cranks.
export function ratchet(obj, ch, steps, total, stepMs = 40, holdMs = 30, onStep = null) {
  return makeStep((ctx) => {
    ctx.touch(obj);
    const per = total / steps, cycle = stepMs + holdMs, totalMs = cycle * steps;
    let from = null, t = 0, fired = 0;
    const fireUpTo = (n) => { while (fired < n) { onStep && onStep(fired); fired++; } };
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        if (from === null) from = readCh(obj, ch);
        t += MS(dt);
        if (t >= totalMs) { writeCh(obj, ch, from + total); fireUpTo(steps); inst.done = true; return Math.max(0, (t - totalMs) / 1000); }
        const idx = Math.floor(t / cycle);
        const local = t - idx * cycle;
        const snapProg = Math.min(1, local / stepMs);        // linear within the snap
        writeCh(obj, ch, from + per * (idx + snapProg));
        fireUpTo(idx + (local >= stepMs ? 1 : 0));            // click on landing in the detent
        return 0;
      },
      finish(mode) {
        if (inst.done) return;
        if (mode !== 'freeze') { const base = from == null ? readCh(obj, ch) : from; writeCh(obj, ch, base + total); fireUpTo(steps); }
        inst.done = true;
      },
    };
    return inst;
  });
}

// detent — snap the channel to the nearest multiple of `notch` (constant speed),
// firing onClick(target) once as it seats. The atomic knob "click".
export function detent(obj, ch, notch, snapMs = 40, onClick = null) {
  return makeStep((ctx) => {
    ctx.touch(obj);
    let from = null, to = null, t = 0, clicked = false;
    const init = () => { from = readCh(obj, ch); to = Math.round(from / notch) * notch; };
    const click = () => { if (!clicked) { onClick && onClick(to); clicked = true; } };
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        if (from === null) init();
        t += MS(dt);
        if (t >= snapMs) { writeCh(obj, ch, to); click(); inst.done = true; return Math.max(0, (t - snapMs) / 1000); }
        writeCh(obj, ch, from + (to - from) * (t / snapMs));
        return 0;
      },
      finish(mode) {
        if (inst.done) return;
        if (mode !== 'freeze') { if (from === null) init(); writeCh(obj, ch, to); click(); }
        inst.done = true;
      },
    };
    return inst;
  });
}

// delay — pure time consumption; threads leftover so the next seq child starts on time.
export function delay(ms) {
  return makeStep(() => {
    let t = 0;
    const inst = {
      done: false,
      advance(dt) { if (inst.done) return dt; t += MS(dt); if (t >= ms) { inst.done = true; return Math.max(0, (t - ms) / 1000); } return 0; },
      finish() { inst.done = true; },
    };
    return inst;
  });
}

// call — fire fn() once, instantly (zero duration). THE state-flip beat. On a
// 'snap' abort a not-yet-run call still fires (state stays consistent); on a
// 'freeze' abort it does NOT (the hand won; nothing changes).
export function call(fn) {
  return makeStep(() => {
    const inst = {
      done: false,
      advance(dt) { if (inst.done) return dt; fn && fn(); inst.done = true; return dt; },
      finish(mode) { if (inst.done) return; if (mode === 'snap') fn && fn(); inst.done = true; },
    };
    return inst;
  });
}

// seq — run children one after another. Leftover dt threads between children so
// a sub-frame-length child (or a call()) doesn't cost a whole frame of drift.
export function seq(...steps) {
  return makeStep((ctx) => {
    const kids = steps.map((s) => s.make(ctx));
    let i = 0;
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        let rem = dt;
        while (i < kids.length) {
          const left = kids[i].advance(rem);
          if (!kids[i].done) { rem = 0; break; }
          rem = left; i++;
          if (rem <= 0) break;
        }
        if (i >= kids.length) { inst.done = true; return rem; }
        return 0;
      },
      finish(mode) { if (inst.done) return; for (let j = i; j < kids.length; j++) kids[j].finish(mode); inst.done = true; },
    };
    return inst;
  });
}

// par — run children together; done when the last finishes. Leftover = the
// smallest child leftover (the one that needed the most time).
export function par(...steps) {
  return makeStep((ctx) => {
    const kids = steps.map((s) => s.make(ctx));
    const inst = {
      done: false,
      advance(dt) {
        if (inst.done) return dt;
        let all = true, minLeft = dt;
        for (const kd of kids) {
          if (kd.done) continue;
          const left = kd.advance(dt);
          if (kd.done) minLeft = Math.min(minLeft, left); else all = false;
        }
        if (all) { inst.done = true; return minLeft; }
        return 0;
      },
      finish(mode) { if (inst.done) return; for (const kd of kids) kd.finish(mode); inst.done = true; },
    };
    return inst;
  });
}

// stagger — canon, not unison (pillar #5). Child i starts msOffset·i later.
// Desugars to par() of delay-wrapped children so cancel/handWins propagate cleanly.
export function stagger(msOffset, ...steps) {
  return par(...steps.map((s, i) => (i === 0 ? s : seq(delay(msOffset * i), s))));
}

// ─────────────────────────────────────────────────────────────────────────────
// The timeline. createChoreo() makes an isolated instance (tests use this);
// `choreo` below is the app-wide singleton.
// ─────────────────────────────────────────────────────────────────────────────
export function createChoreo() {
  const active = [];            // live handles
  const tagged = new Map();     // tag → handle (for no-stacking re-trigger)
  let lastDt = 0;

  function _restoreMatrix(h) {
    if (h.matrixPrev) { for (const [o, v] of h.matrixPrev) o.matrixAutoUpdate = v; h.matrixPrev = null; }
  }
  function _remove(h) {
    const i = active.indexOf(h); if (i >= 0) active.splice(i, 1);
    if (h.tag && tagged.get(h.tag) === h) tagged.delete(h.tag);
    _restoreMatrix(h);
  }
  // Force-complete a handle. 'snap' completes + (optionally) fires onDone;
  // 'freeze' abandons and never fires onDone (it wasn't an arrival).
  function _finish(h, mode, fireDone) {
    if (h.done) return;
    h.inst.finish(mode);
    h.done = true;
    _remove(h);
    if (mode === 'snap' && fireDone && h.onDone) h.onDone();
  }

  function play(step, opts = {}) {
    const { root = null, tag = null, onDone = null, interrupt = 'snap', manageMatrix = true } = opts;
    if (tag && tagged.has(tag)) _finish(tagged.get(tag), interrupt, false); // no stacking
    const touched = new Set();
    const inst = step.make({ touch: (o) => { if (o) touched.add(o); } });
    // matrixAutoUpdate management: flip it on for anything static we're about to
    // move, remember the prior value, restore at rest (docs/MOTION.md perf rules).
    let matrixPrev = null;
    if (manageMatrix) {
      for (const o of touched) {
        if (o && 'matrixAutoUpdate' in o) { (matrixPrev ??= new Map()).set(o, o.matrixAutoUpdate); o.matrixAutoUpdate = true; }
      }
    }
    const handle = {
      inst, root, tag, onDone, touched, matrixPrev, done: false,
      cancel(mode = 'snap') { _finish(handle, mode, true); },
    };
    active.push(handle);
    if (tag) tagged.set(tag, handle);
    return handle;
  }

  function tick(dt) {
    lastDt = Math.min(dt, 0.05);                 // the house dt clamp
    const snapshot = active.slice();             // a call() beat may play/cancel mid-tick
    for (const h of snapshot) {
      if (h.done) continue;
      h.inst.advance(lastDt);
      if (h.inst.done && !h.done) {
        h.done = true; _remove(h);
        if (h.onDone) h.onDone();                // natural arrival → cleanup hook
      }
    }
  }

  // cancel by handle, by root object, or by tag string.
  function cancel(which, mode = 'snap') {
    let n = 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const h = active[i];
      if (h === which || h.root === which || h.tag === which) { _finish(h, mode, true); n++; }
    }
    return n;
  }

  // The hand always wins. Every tween touching obj dies THIS frame, frozen (the
  // hand owns the transform now — no snap to fight it, no pending call() fires).
  function handWins(obj) {
    let n = 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const h = active[i];
      if (h.root === obj || h.touched.has(obj)) { _finish(h, 'freeze', false); n++; }
    }
    return n;
  }

  const reactors = createReactors(() => lastDt);

  return {
    play, cancel, handWins, tick, update: tick, reactors,
    get activeCount() { return active.length; },
    _active: active, // introspection for tests
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Reactor registry — how "dozens of micro-interactions" stay one line each.
// Every prop enrolls once; each frame a single linear scan over squared
// distances greets whatever hand is nearest (knob wiggles when brushed, buckets
// micro-slosh at an approaching hand, the finial boops). Idles sleep beyond
// `sleepBeyond` metres from the camera. Budget: caps at 6 reacting props/frame.
// ─────────────────────────────────────────────────────────────────────────────
export function createReactors(getDt) {
  const list = [];
  const scratch = { x: 0, y: 0, z: 0 };

  function add(obj, o = {}) {
    const radius = o.radius ?? 0.15;
    const r = {
      obj, radius, pokeRadius: o.pokeRadius ?? radius * 0.5,
      onPoke: o.onPoke ?? null, onNear: o.onNear ?? null,
      cooldownMs: o.cooldownMs ?? 350, sleepBeyond: o.sleepBeyond ?? 2.5,
      point: o.point ?? null, cool: 0,
    };
    list.push(r);
    return r;
  }
  function remove(r) { const i = list.indexOf(r); if (i >= 0) list.splice(i, 1); }

  // Resolve a reactor's reactive point into `scratch` (world space assumed).
  // Priority: point(obj) fn → point {x,y,z} → obj.getWorldPosition(v) → obj.position.
  function pointOf(r) {
    let p;
    if (typeof r.point === 'function') p = r.point(r.obj);
    else if (r.point) p = r.point;
    else if (typeof r.obj.getWorldPosition === 'function') p = r.obj.getWorldPosition(scratch);
    else p = r.obj.position;
    scratch.x = p.x; scratch.y = p.y; scratch.z = p.z;
  }

  function tick(hands, camera, dt = (getDt ? getDt() : 0)) {
    if (!hands || hands.length === 0) return;
    let reacting = 0;
    const camPos = camera ? (camera.position || camera) : null;
    for (const r of list) {
      if (r.cool > 0) r.cool = Math.max(0, r.cool - MS(dt));
      pointOf(r);
      if (camPos) {
        const cx = scratch.x - camPos.x, cy = scratch.y - camPos.y, cz = scratch.z - camPos.z;
        if (cx * cx + cy * cy + cz * cz > r.sleepBeyond * r.sleepBeyond) continue; // asleep
      }
      if (reacting >= 6) continue; // budget guard (docs/MOTION.md: ≤6 reacting)
      let best2 = Infinity, bestHand = -1;
      for (let i = 0; i < hands.length; i++) {
        const hp = hands[i].position || hands[i];
        const dx = scratch.x - hp.x, dy = scratch.y - hp.y, dz = scratch.z - hp.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best2) { best2 = d2; bestHand = i; }
      }
      if (bestHand < 0 || best2 > r.radius * r.radius) continue;
      reacting++;
      const dist = Math.sqrt(best2);
      r.onNear && r.onNear(dist, bestHand);
      if (best2 <= r.pokeRadius * r.pokeRadius && r.cool <= 0) {
        r.cool = r.cooldownMs;
        r.onPoke && r.onPoke(dist, bestHand);
      }
    }
  }

  return { add, remove, tick, get count() { return list.length; }, _list: list };
}

// The app-wide singleton + its reactor registry.
export const choreo = createChoreo();
export const reactors = choreo.reactors;

// ─────────────────────────────────────────────────────────────────────────────
// WAVE 2 — porting the three existing animations onto choreo (docs/MOTION.md
// "Retrofit"). None of these touch this file; they edit the owning modules.
//
// 1) BUTTON SMOOSH  (easel.js  — replaces buttonAnim/pressButton/update math):
//      In Easel.pressButton():
//        choreo.play(par(
//          squash(this.button, 0.35, 250, 0.15),                          // 35% squash / 0.15 flare = today's numbers
//          tween(this.button, 'py', this._buttonRestY - 0.03, 125, Curves.squashHit) // the 3 cm sink dips + returns
//        ), { root: this.button, tag: 'print-btn' });                     // re-tap cancels its predecessor
//      Delete Easel.buttonAnim and its branch in update(dt). It IS SQUASH_HIT.
//
// 2) PRINT PEEL  (prints.js — replaces the per-print t/peeling lerp in update):
//      On spawn, instead of pushing {t,peeling,...}:
//        choreo.play(seq(
//          par(tween(g,'px',end.x,700,Curves.glide), tween(g,'py',end.y,700,Curves.glide), tween(g,'pz',end.z,700,Curves.glide),
//              tween(g,'rx',eEnd.x,700,Curves.glide), tween(g,'ry',eEnd.y,700,Curves.glide), tween(g,'rz',eEnd.z,700,Curves.glide)),
//          tween(g,'py',end.y,330,Curves.wobble)),                         // the little settle wobble
//          { root: g, tag: 'peel-' + g.id });
//      Grab = the canonical hand-wins test: VrInput.onGrab → choreo.handWins(g)
//      BEFORE grip.attach(g). The peel dies that frame, the hand takes over — no
//      p.peeling flag, no per-frame branch. (Euler rz≈0.06 etc. are tiny, so the
//      per-axis number tweens read identically to today's quaternion slerp.)
//
// 3) BRUSH-RETURN ARC  (main.js sendBrushHome / onRelease — an UPGRADE, it teleports today):
//      const h = new THREE.Vector3(); easel.brushHome.getWorldPosition(h);
//      choreo.play(seq(
//        par(tween(brush,'px',h.x,200,Curves.glide), tween(brush,'py',h.y,200,Curves.glide), tween(brush,'pz',h.z,200,Curves.glide)),
//        call(() => sfx.play('tack', easel.canvasMesh, { volume: 0.3 })),  // §6: sound at the IMPACT (arrival) frame, not launch
//        springTo(brush,'rz', brushHomeRz, Springs.GOO)),                  // gooey tip settle on landing
//        { root: brush, tag: 'brush-home' });
//      Grabbing the brush mid-return → choreo.handWins(brush): it dies instantly,
//      zero fight-back. Keep the input cooldowns in main.js as-is (debounce, not motion).
//
// Frame loop (main.js renderer.setAnimationLoop, after the existing updates):
//   choreo.tick(dt);
//   reactors.tick([leftHandWorldPos, rightHandWorldPos], camera);   // dt taken from the last tick()
// ─────────────────────────────────────────────────────────────────────────────
