import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toyMat, glossMat } from './toyStyle.js';

// ─────────────────────────────────────────────────────────────────────────────
// Splat-o-Matic Mk.1 — part factory.
//
// The easel is rebuilt as the hero appliance (see docs/SPLAT_O_MATIC.md and
// docs/ART_DIRECTION.md). This module owns the shared material palette and the
// procedural builders for every chunky sub-assembly so easel.js can stay a
// readable assembly + public-API file.
//
// Colour discipline — the art-bible "3 colours + chrome" rule (§3):
//   body neutral  → CREAM      #FBF3E2   (the only large cream mass besides paper)
//   identity      → TURQUOISE  #3EC6B7   (the 1950s two-tone signature)
//   "look here"   → CHERRY RED #F03A34   (one warm accent — tacks, needle, stripes)
//   trim          → CHROME     #E9EFF4 + hot-white specular
//   grounding     → GUNMETAL   #3A3F47   (control escutcheons / housings)
//   fun-only      → BRASS      #FFD400   (tickle switch — signals "non-essential")
//   plate accent  → BUTTER     #FFD95C   (gauge face) — used sparingly
// Everything shares ~10 materials; near-hand cylinders use 24 segments.
// ─────────────────────────────────────────────────────────────────────────────

let _M = null;

/** Shared, cached material palette (built once). */
export function materials() {
  if (_M) return _M;
  const chrome = () =>
    new THREE.MeshPhongMaterial({
      color: '#E9EFF4',
      shininess: 120,
      specular: new THREE.Color('#ffffff'),
    });
  _M = {
    cream: toyMat('#FBF3E2'),
    turquoise: toyMat('#3EC6B7'),
    red: toyMat('#F03A34'),
    redGloss: glossMat('#F03A34'),
    chrome: chrome(),
    gunmetal: toyMat('#3A3F47'),
    brass: new THREE.MeshPhongMaterial({
      color: '#FFD400',
      shininess: 90,
      specular: new THREE.Color('#fff3b0'),
    }),
    butter: toyMat('#FFD95C'),
    green: glossMat('#1fd75c'),
    paper: toyMat('#FDF8EE'),
    glass: new THREE.MeshPhongMaterial({
      color: '#bfeee8',
      transparent: true,
      opacity: 0.32,
      shininess: 110,
      specular: new THREE.Color('#ffffff'),
      depthWrite: false,
    }),
  };
  return _M;
}

/** A bull-nosed rounded box (bevel ≥ 20% of the smallest dimension, art §2). */
export function roundedBox(w, h, d, mat, seg = 4, radiusFrac = 0.22) {
  const minDim = Math.min(w, h, d);
  const r = Math.min(minDim * radiusFrac, minDim * 0.49);
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, r), mat);
}

/** A friendly chrome ball knob / boss (Owlchemy joint detail). */
export function chromeKnob(r, M, x = 0, y = 0, z = 0) {
  const k = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), M.chrome);
  k.position.set(x, y, z);
  return k;
}

/** A glossy red "gumdrop" — the corner-tack transformation actor. */
export function gumdropTack(r, M) {
  const t = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), M.redGloss);
  t.scale.set(1, 0.72, 1); // squashed dome
  return t;
}

// ── Legs ─────────────────────────────────────────────────────────────────────
// A splayed, tapered dowel leg whose FOOT is a child of the rotated leg group,
// so the flared foot lands wherever the rotated leg actually points — this is
// the fix for the historic "floating feet" bug (art §2 / §7 #8). The foot is
// counter-rotated back to vertical so its flat face rests flush on the floor.
//
// Returns { group, footPos } where footPos is the easel-local contact point,
// used by the caller to drop a contact-shadow blob directly under it.
export function buildLeg({ topPos, dir, length, topR, botR, M }) {
  const group = new THREE.Group();
  group.position.copy(topPos);
  // Orient local +y down the leg (along dir, which points down-and-outward).
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  group.quaternion.copy(q);

  // Tapered shaft: fat at the torso, slimmer at the foot. Geometry +y end
  // (radiusTop param) is the foot end in local space, so pass botR there.
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(botR, topR, length, 24),
    M.red
  );
  shaft.position.set(0, length / 2, 0);
  group.add(shaft);

  // Heritage cream bands (red leg + cream stripes — pale pink reads as bandages,
  // art §3). Rings ride along the leg axis at three heights.
  for (const t of [0.24, 0.46, 0.68]) {
    const rr = THREE.MathUtils.lerp(topR, botR, t) + 0.006;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.03, 24), M.cream);
    band.position.set(0, length * t, 0);
    group.add(band);
  }

  // Flared chrome foot (Formica-table foot, not a ball). Counter-rotate to
  // vertical so the flat base sits flush on the floor.
  const footH = 0.05;
  const foot = new THREE.Mesh(
    new THREE.CylinderGeometry(botR * 0.85, botR * 1.5, footH, 24),
    M.chrome
  );
  foot.position.set(0, length, 0);
  foot.quaternion.copy(q.clone().invert());
  group.add(foot);

  const footPos = topPos.clone().addScaledVector(dir, length);
  return { group, footPos };
}

// ── Proscenium frame ─────────────────────────────────────────────────────────
// The jukebox proscenium around the canvas: turquoise backing plate (two-tone
// reveal), four fat cream rails, chrome corner bosses hiding the joints, chrome
// capsule piping lining the opening, and four red gumdrop corner tacks.
//
// Returns { group, tacks } — the group is kept as `easel.frame` (a Wave-2 hook:
// it must stay world-still during the happy-dance while the body sways).
export function buildProscenium({ canvasW, canvasH, centerY, frontZ, M }) {
  const group = new THREE.Group();
  group.name = 'proscenium';

  const gap = 0.03; // turquoise reveal that shows around the canvas
  const openHalfW = canvasW / 2 + gap;
  const openHalfH = canvasH / 2 + gap;
  const railW = 0.19; // visual frame width on every side
  const railD = 0.13;
  const railZ = frontZ; // rails sit at the machine's front plane
  const outerHalfW = openHalfW + railW;
  const outerHalfH = openHalfH + railW;

  // Turquoise backing plate — the two-tone reveal behind the opening.
  const backing = roundedBox(
    openHalfW * 2 + railW,
    openHalfH * 2 + railW,
    0.1,
    M.turquoise,
    4,
    0.12
  );
  backing.position.set(0, centerY, railZ - 0.11);
  group.add(backing);

  // Four fat cream rails.
  const top = roundedBox(outerHalfW * 2, railW, railD, M.cream);
  top.position.set(0, centerY + openHalfH + railW / 2, railZ);
  const bot = roundedBox(outerHalfW * 2, railW, railD, M.cream);
  bot.position.set(0, centerY - openHalfH - railW / 2, railZ);
  const left = roundedBox(railW, openHalfH * 2, railD, M.cream);
  left.position.set(-(openHalfW + railW / 2), centerY, railZ);
  const right = roundedBox(railW, openHalfH * 2, railD, M.cream);
  right.position.set(openHalfW + railW / 2, centerY, railZ);
  group.add(top, bot, left, right);

  // Chrome corner-boss knobs hide the rail joints.
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      group.add(chromeKnob(0.062, M, sx * outerHalfW, centerY + sy * outerHalfH, railZ + 0.02));
    }
  }

  // Chrome capsule piping lining the opening (a hot-specular inner lip).
  const pipeR = 0.016;
  const hPipe = new THREE.CapsuleGeometry(pipeR, openHalfW * 2, 6, 16);
  const vPipe = new THREE.CapsuleGeometry(pipeR, openHalfH * 2, 6, 16);
  const pipeZ = railZ + 0.035;
  const pTop = new THREE.Mesh(hPipe, M.chrome);
  pTop.rotation.z = Math.PI / 2;
  pTop.position.set(0, centerY + openHalfH, pipeZ);
  const pBot = new THREE.Mesh(hPipe, M.chrome);
  pBot.rotation.z = Math.PI / 2;
  pBot.position.set(0, centerY - openHalfH, pipeZ);
  const pLeft = new THREE.Mesh(vPipe, M.chrome);
  pLeft.position.set(-openHalfW, centerY, pipeZ);
  const pRight = new THREE.Mesh(vPipe, M.chrome);
  pRight.position.set(openHalfW, centerY, pipeZ);
  group.add(pTop, pBot, pLeft, pRight);

  // Red gumdrop corner tacks at the canvas corners (transformation "pop" actors).
  const tacks = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const tack = gumdropTack(0.03, M);
      tack.position.set(sx * (canvasW / 2), centerY + sy * (canvasH / 2), railZ + 0.05);
      group.add(tack);
      tacks.push(tack);
    }
  }

  return { group, tacks, railZ, outerHalfW, outerHalfH };
}

// ── Crown / marquee ──────────────────────────────────────────────────────────
// Header bar + 7 gumball bulbs + 2 swept fins + a bobble antenna. Bulbs get
// their own materials (per-bulb emissive) so a Wave-2 chase can light them.
//
// Returns { group, bulbs, fins, antenna, antennaBall }.
export function buildMarquee({ width, baseY, frontZ, M }) {
  const group = new THREE.Group();
  group.name = 'marquee';

  const header = roundedBox(width, 0.14, 0.18, M.cream);
  header.position.set(0, baseY, frontZ - 0.02);
  group.add(header);

  // 7 gumball bulbs marching across the header (candy accents, tiny emissive).
  const bulbs = [];
  const bulbColors = ['#F03A34', '#FFD95C', '#3EC6B7'];
  for (let i = 0; i < 7; i++) {
    const hex = bulbColors[i % bulbColors.length];
    const mat = glossMat(hex, { emissive: new THREE.Color(hex).multiplyScalar(0.28) });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), mat);
    const x = (i - 3) * (width / 8);
    bulb.position.set(x, baseY + 0.02, frontZ + 0.08);
    group.add(bulb);
    bulbs.push(bulb);
  }

  // Two swept turquoise fins (jukebox / atomic garnish).
  const fins = [];
  for (const sx of [-1, 1]) {
    const fin = roundedBox(0.30, 0.09, 0.05, M.turquoise, 4, 0.28);
    fin.position.set(sx * (width / 2 - 0.02), baseY + 0.07, frontZ - 0.04);
    fin.rotation.z = sx * -0.5; // swept up and outward
    group.add(fin);
    // chrome tip cap on each fin
    group.add(chromeKnob(0.03, M, sx * (width / 2 + 0.11), baseY + 0.14, frontZ - 0.04));
    fins.push(fin);
  }

  // Bobble antenna: chrome rod + red ball finial (also a Wave-2 boing hook).
  const antenna = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.22, 24), M.chrome);
  rod.position.set(0, 0.11, 0);
  antenna.add(rod);
  const antennaBall = new THREE.Mesh(new THREE.SphereGeometry(0.04, 18, 14), M.redGloss);
  antennaBall.position.set(0, 0.24, 0);
  antenna.add(antennaBall);
  antenna.position.set(0, baseY + 0.07, frontZ - 0.02);
  group.add(antenna);

  return { group, bulbs, fins, antenna, antennaBall };
}

// ── Masterpiece Meter ────────────────────────────────────────────────────────
// Chrome-rimmed analog gauge with a butter face and a cherry-red needle. The
// needle lives in its own pivot group so Wave 2 can creep / spin / panic it.
//
// Returns { group, needle }. Faces +z; position it at the call site.
export function buildMeter({ M }) {
  const group = new THREE.Group();
  group.name = 'masterpieceMeter';

  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 12, 28), M.chrome);
  group.add(bezel);

  const face = new THREE.Mesh(new THREE.CircleGeometry(0.07, 28), M.butter);
  face.position.z = -0.005;
  group.add(face);

  // A few gunmetal tick marks around the top arc.
  for (let i = -2; i <= 2; i++) {
    const a = Math.PI / 2 + i * 0.5;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.016, 0.004), M.gunmetal);
    tick.position.set(Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0.001);
    tick.rotation.z = a - Math.PI / 2;
    group.add(tick);
  }

  const needle = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.062, 0.006), M.red);
  arm.position.y = 0.026; // pivot at the base of the needle
  needle.add(arm);
  needle.rotation.z = 0.6; // resting low-left (an empty meter)
  needle.position.z = 0.004;
  group.add(needle);
  group.add(chromeKnob(0.012, M, 0, 0, 0.006)); // hub

  return { group, needle };
}

// ── Side pod ─────────────────────────────────────────────────────────────────
// A rounded cream box with a turquoise face plate and chrome outline piping.
// Carries the control clusters. Returns { group, faceZ } (front-face z, local).
export function buildSidePod({ w, h, d, M }) {
  const group = new THREE.Group();
  group.name = 'sidePod';

  const body = roundedBox(w, h, d, M.cream);
  group.add(body);

  const faceZ = d / 2 + 0.005;
  const plate = roundedBox(w * 0.72, h * 0.72, 0.03, M.turquoise, 4, 0.18);
  plate.position.set(0, 0, faceZ);
  group.add(plate);

  // Chrome piping outlining the turquoise face.
  const pw = w * 0.72;
  const ph = h * 0.72;
  const hP = new THREE.CapsuleGeometry(0.012, pw, 6, 14);
  const vP = new THREE.CapsuleGeometry(0.012, ph, 6, 14);
  const pz = faceZ + 0.01;
  for (const sy of [-1, 1]) {
    const p = new THREE.Mesh(hP, M.chrome);
    p.rotation.z = Math.PI / 2;
    p.position.set(0, (sy * ph) / 2, pz);
    group.add(p);
  }
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(vP, M.chrome);
    p.position.set((sx * pw) / 2, 0, pz);
    group.add(p);
  }

  return { group, faceZ };
}

// ── Canvas Changer dial (TV-channel dial) ────────────────────────────────────
// Chrome stepped skirt, fat cream knob, cherry-red pointer bar, 5 icon pucks.
// Faces +z. Returns { group, pointer, pucks }. Static (Wave-4 detent logic).
export function buildDial({ M }) {
  const group = new THREE.Group();
  group.name = 'canvasChanger';

  const skirt1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 24), M.chrome);
  skirt1.rotation.x = Math.PI / 2;
  group.add(skirt1);
  const skirt2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 24), M.chrome);
  skirt2.rotation.x = Math.PI / 2;
  skirt2.position.z = 0.02;
  group.add(skirt2);

  // 5 icon pucks at 40° detents around the skirt.
  const pucks = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 - (i - 2) * (Math.PI / 4.5);
    const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 16), M.paper);
    puck.rotation.x = Math.PI / 2;
    puck.position.set(Math.cos(a) * 0.088, Math.sin(a) * 0.088, 0.03);
    group.add(puck);
    pucks.push(puck);
  }

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.05, 24), M.cream);
  knob.rotation.x = Math.PI / 2;
  knob.position.z = 0.06;
  group.add(knob);

  // Cherry-red pointer bar (grabbable + smackable in Wave 4).
  const pointer = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.02), M.redGloss);
  bar.position.y = 0.03;
  pointer.add(bar);
  pointer.position.z = 0.085;
  group.add(pointer);
  group.add(chromeKnob(0.016, M, 0, 0, 0.085));

  return { group, pointer, pucks };
}

// ── Magic Mixer (glass gumball dome) ─────────────────────────────────────────
// Transparent dome on a chrome ring with a brass twist knob. Faces +z.
// Returns { group, dome, knob }. Static (Wave-6 glitter/glow fill).
export function buildMagicMixer({ M }) {
  const group = new THREE.Group();
  group.name = 'magicMixer';

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.03, 24), M.chrome);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 16), M.glass);
  dome.position.z = 0.05;
  group.add(dome);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.04, 20), M.brass);
  knob.rotation.x = Math.PI / 2;
  knob.position.z = 0.12;
  group.add(knob);

  return { group, dome, knob };
}

// ── Size-o-Tron crank (meat-grinder crank) ───────────────────────────────────
// Gunmetal escutcheon + an offset crank arm with a red ball handle. The arm is
// its own group (the Wave-7 turn hook). Faces +x (mounts on a pod's outboard
// side). Returns { group, handle }.
export function buildCrank({ M }) {
  const group = new THREE.Group();
  group.name = 'sizeOTron';

  const plate = roundedBox(0.11, 0.14, 0.03, M.gunmetal, 4, 0.2);
  group.add(plate);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 20), M.chrome);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 0.03;
  group.add(hub);

  // Crank arm: a short radial bar ending in a chrome peg + red ball handle.
  const handle = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.018), M.chrome);
  bar.position.set(0, 0.04, 0.055);
  handle.add(bar);
  const grip = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 14), M.redGloss);
  grip.position.set(0, 0.08, 0.075);
  handle.add(grip);
  group.add(handle);

  return { group, handle };
}

// ── Toaster slot ─────────────────────────────────────────────────────────────
// Chrome-lipped slit on the machine's top deck with a receipt tongue that Wave 2
// can zip out. Slot opening faces up. Returns { group, tongue }.
export function buildToasterSlot({ M }) {
  const group = new THREE.Group();
  group.name = 'toasterSlot';

  for (const sz of [-1, 1]) {
    const lip = roundedBox(0.42, 0.05, 0.06, M.chrome, 4, 0.24);
    lip.position.set(0, 0, sz * 0.05);
    group.add(lip);
  }
  // Dark throat between the lips.
  const throat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.07), M.gunmetal);
  throat.position.y = -0.02;
  group.add(throat);

  const tongue = roundedBox(0.34, 0.012, 0.09, M.paper, 3, 0.2);
  tongue.position.set(0, 0.01, 0); // parked flush in the slot (Wave-2 zip hook)
  group.add(tongue);

  return { group, tongue };
}

// ── Exhaust stack ────────────────────────────────────────────────────────────
// Chrome cylinder + hinged flap + a pool of steam-puff spheres. Returns
// { group, flap, puffs }.
export function buildExhaust({ M }) {
  const group = new THREE.Group();
  group.name = 'exhaust';

  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.2, 24), M.chrome);
  stack.position.y = 0.1;
  group.add(stack);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 10, 20), M.chrome);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.2;
  group.add(rim);

  const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24), M.gunmetal);
  flap.position.set(0, 0.205, 0.02);
  flap.rotation.x = -0.5; // hinged open
  group.add(flap);

  // Three pooled steam puffs (soft, translucent) resting above the stack.
  const puffs = [];
  const puffMat = new THREE.MeshToonMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.5,
    gradientMap: M.cream.gradientMap,
    depthWrite: false,
  });
  for (const [px, py, ps] of [
    [-0.02, 0.28, 0.05],
    [0.03, 0.33, 0.065],
    [0.0, 0.39, 0.045],
  ]) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(ps, 14, 10), puffMat);
    puff.position.set(px, py, 0);
    group.add(puff);
    puffs.push(puff);
  }

  return { group, flap, puffs };
}

// ── Tickle Switch (fun-only brass lever) ─────────────────────────────────────
// Half-hidden brass lever with a music-note puck. Returns { group, arm }.
export function buildLever({ M }) {
  const group = new THREE.Group();
  group.name = 'tickleSwitch';

  const plate = roundedBox(0.05, 0.08, 0.02, M.gunmetal, 4, 0.2);
  group.add(plate);

  const arm = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 16), M.brass);
  stem.position.y = 0.035;
  arm.add(stem);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), M.brass);
  knob.position.y = 0.075;
  arm.add(knob);
  arm.rotation.z = 0.35; // flicked to one side
  arm.position.z = 0.012;
  group.add(arm);

  return { group, arm };
}

// ── The Big Green GO (print button, upgraded) ────────────────────────────────
// Chrome pedestal + red-striped ring + green mushroom dome + 3 tiny marquee
// bulbs. The dome is returned as `dome` and becomes `easel.button` (the public
// press target). restY is the dome's local rest height. Returns
// { group, dome, bulbs, restY }.
export function buildGoButton({ M }) {
  const group = new THREE.Group();
  group.name = 'goButton';

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.05, 24), M.chrome);
  pedestal.position.y = 0.025;
  group.add(pedestal);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 12, 24), M.redGloss);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);

  // 3 tiny "recharging" marquee bulbs around the ring.
  const bulbs = [];
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i - 1) * 0.7;
    const mat = glossMat('#FFF3D6', { emissive: new THREE.Color('#ffcf6b').multiplyScalar(0.2) });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 14, 10), mat);
    bulb.position.set(Math.cos(a) * 0.088, 0.055, Math.sin(a) * 0.088);
    group.add(bulb);
    bulbs.push(bulb);
  }

  const restY = 0.11;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 16), M.green);
  dome.scale.set(1, 0.62, 1);
  dome.position.y = restY;
  group.add(dome);

  return { group, dome, bulbs, restY };
}
