import * as THREE from 'three';
import { ROOM } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// The west "postcard": a shallow diorama of Gullwing Bay seen through the big
// picture window. Three flat, unlit layers at increasing depth give REAL
// head-motion parallax in VR with zero camera-driven code — you just move and
// the near sailboat slides against the far headland against the far-far sky.
//
//   L1 (near)  sea + bobbing sailboat + buoy        ~0.5 m behind the sill
//   L2 (mid)   hazed headland silhouette + lighthouse ~1.3 m
//   L3 (far)   sky backdrop + sun + drifting clouds  ~2.6 m
//
// Everything is `MeshBasicMaterial` (fog:false) hand-hazed toward the room's
// mint fog color per ART_DIRECTION §6 / STAGE_DESIGN — L1 ~15%, L2 ~40%,
// L3 baked hazy near the horizon — so the painted outside still obeys the
// room's aerial perspective.
//
// Local space: the viewer looks along +Z into the box; distance recedes toward
// −Z; local +Y is up; the origin sits at the window CENTER. room.js rotates the
// group so local +Z faces into the room through the opening and drops it just
// outside the wall. Gentle life comes from the returned `update(dt)` — nothing
// self-drives on a global timer.
// ─────────────────────────────────────────────────────────────────────────────

const FOG = new THREE.Color(ROOM.fogColor);

/** Blend a color toward the room fog color for cheap aerial perspective. */
const haze = (hex, amt) => new THREE.Color(hex).lerp(FOG, amt);
const basicMat = (color, extra = {}) =>
  new THREE.MeshBasicMaterial({ color, fog: false, ...extra });

let _skyTex = null;
function skyTexture() {
  if (_skyTex) return _skyTex;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256); // canvas top → plane top
  g.addColorStop(0.0, '#8fd0ff'); // high sky
  g.addColorStop(0.5, '#bfe6f5');
  g.addColorStop(0.82, '#e7f4ee');
  g.addColorStop(1.0, '#f2f6ec'); // hazy horizon (toward cream/mint)
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  _skyTex = new THREE.CanvasTexture(c);
  _skyTex.colorSpace = THREE.SRGBColorSpace;
  return _skyTex;
}

let _seaTex = null;
function seaTexture() {
  if (_seaTex) return _seaTex;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256); // top = horizon
  g.addColorStop(0.0, '#9fd2da'); // hazy near the horizon (L1 ~15%)
  g.addColorStop(0.3, '#59a6c4');
  g.addColorStop(1.0, '#2c6f9e'); // deeper toward the foreground
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  _seaTex = new THREE.CanvasTexture(c);
  _seaTex.colorSpace = THREE.SRGBColorSpace;
  return _seaTex;
}

/** Soft round sprite for the puffy cloud/blob look via one alpha disk. */
let _blobTex = null;
function blobTexture() {
  if (_blobTex) return _blobTex;
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  _blobTex = new THREE.CanvasTexture(c);
  _blobTex.colorSpace = THREE.NoColorSpace;
  return _blobTex;
}

/**
 * Build the bay diorama. Returns { group, update(dt) }.
 * Add `group` to the scene (room.js orients + positions it behind the window)
 * and call `update(dt)` each frame for the gentle parallax life.
 */
export function buildVista() {
  const group = new THREE.Group();
  group.name = 'bayVista';
  const HZ = 0; // horizon, local Y (maps to world eye-level via room.js)

  // ── L3 — sky backdrop (farthest, ~2.6 m) ──────────────────────────────────
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 7.2),
    basicMat('#ffffff', { map: skyTexture() })
  );
  sky.position.set(0, 1.35, -2.6);
  sky.renderOrder = -3;
  group.add(sky);

  // Soft sun: a hot disc plus a broad additive halo. Agrees with the 10 a.m.
  // key light coming from the window (ART §6). Kept within the window's visible
  // cone (the opening only shows a slice of sky around the horizon).
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 32),
    basicMat('#fff3bd', {
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.position.set(0.6, 0.78, -2.56);
  halo.renderOrder = -2;
  group.add(halo);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), basicMat('#ffe79a'));
  sun.position.set(0.6, 0.78, -2.55);
  sun.renderOrder = -2;
  group.add(sun);

  // Two drifting clouds (slow ~0.02–0.05 m/s), just in front of the sky, low
  // enough to sit in the sliver of sky the window reveals.
  const cloudMat = basicMat(haze('#ffffff', 0.14), {
    map: blobTexture(),
    transparent: true,
    depthWrite: false,
  });
  const clouds = [];
  const cloudDefs = [
    { x: -2.6, y: 0.95, s: 1.4, speed: 0.045 },
    { x: 2.2, y: 0.6, s: 1.0, speed: 0.03 },
  ];
  for (const d of cloudDefs) {
    const cloud = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), cloudMat);
    cloud.position.set(d.x, d.y, -2.45);
    cloud.scale.set(d.s, d.s, 1);
    cloud.renderOrder = -2;
    group.add(cloud);
    clouds.push({ mesh: cloud, speed: d.speed });
  }

  // ── L2 — headland silhouette + lighthouse (mid, ~1.3 m, ~40% hazed) ────────
  const landShape = new THREE.Shape();
  landShape.moveTo(-6.5, -0.6);
  landShape.lineTo(-6.5, 0.0);
  landShape.lineTo(-3.5, 0.1);
  landShape.lineTo(-1.8, 0.18);
  landShape.lineTo(-0.6, 0.34); // the headland the lighthouse stands on
  landShape.lineTo(0.4, 0.16);
  landShape.lineTo(1.8, 0.26);
  landShape.lineTo(3.6, 0.12);
  landShape.lineTo(6.5, 0.05);
  landShape.lineTo(6.5, -0.6);
  landShape.closePath();
  const headland = new THREE.Mesh(new THREE.ShapeGeometry(landShape), basicMat(haze('#4a6b63', 0.42)));
  headland.position.set(0, HZ, -1.35);
  headland.renderOrder = -1;
  group.add(headland);

  // Lighthouse — a chunky candy-striped tower on the headland's high point.
  // Kept small so it reads as distant and fits under the window head.
  const lh = new THREE.Group();
  const lhWhite = haze('#f3f1ea', 0.42);
  const lhRed = haze('#e0503f', 0.42);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.24, 14), basicMat(lhWhite));
  body.position.y = 0.12;
  lh.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.06, 14), basicMat(lhRed));
  band.position.y = 0.14;
  lh.add(band);
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), basicMat(haze('#33454f', 0.4)));
  lantern.position.y = 0.28;
  lh.add(lantern);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.08, 4), basicMat(lhRed));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 0.36;
  lh.add(roof);
  lh.position.set(-0.6, HZ + 0.22, -1.32);
  lh.renderOrder = -1;
  group.add(lh);

  // ── L1 — sea + sailboat + buoy (near, ~0.5 m, ~15% hazed) ──────────────────
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 4.6),
    basicMat('#ffffff', { map: seaTexture() })
  );
  sea.position.set(0, HZ - 2.3, -0.6); // top edge lands on the horizon
  group.add(sea);

  // Sailboat — hull + mast + mainsail + jib, bobs in place with a slow drift.
  const boat = new THREE.Group();
  const hullMat = basicMat(haze('#c34433', 0.15));
  const sailMat = basicMat(haze('#fbfaf4', 0.1), { side: THREE.DoubleSide });
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.23, 0.0);
  hullShape.lineTo(0.23, 0.0);
  hullShape.lineTo(0.15, -0.1);
  hullShape.lineTo(-0.15, -0.1);
  hullShape.closePath();
  boat.add(new THREE.Mesh(new THREE.ShapeGeometry(hullShape), hullMat));
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.4, 0.01), basicMat(haze('#7a5a34', 0.15)));
  mast.position.set(0, 0.2, 0.001);
  boat.add(mast);
  const mainShape = new THREE.Shape();
  mainShape.moveTo(-0.02, 0.02);
  mainShape.lineTo(-0.02, 0.38);
  mainShape.lineTo(-0.2, 0.02);
  mainShape.closePath();
  boat.add(new THREE.Mesh(new THREE.ShapeGeometry(mainShape), sailMat));
  const jibShape = new THREE.Shape();
  jibShape.moveTo(0.02, 0.02);
  jibShape.lineTo(0.02, 0.3);
  jibShape.lineTo(0.17, 0.02);
  jibShape.closePath();
  boat.add(new THREE.Mesh(new THREE.ShapeGeometry(jibShape), sailMat));
  const boatBaseY = HZ + 0.015;
  boat.position.set(0.3, boatBaseY, -0.5);
  group.add(boat);

  // Buoy — a little bobbing marker.
  const buoy = new THREE.Group();
  const buoyBody = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 12), basicMat(haze('#e23b2e', 0.15)));
  buoyBody.position.y = 0.06;
  buoy.add(buoyBody);
  const buoyTop = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), basicMat(haze('#ffd84d', 0.15)));
  buoyTop.position.y = 0.14;
  buoy.add(buoyTop);
  const buoyBaseY = HZ - 0.02;
  buoy.position.set(-0.8, buoyBaseY, -0.52);
  group.add(buoy);

  // Gull — a two-triangle silhouette that loops past every ~45 s.
  const gullShape = new THREE.Shape();
  gullShape.moveTo(-0.16, 0);
  gullShape.lineTo(-0.02, 0.07);
  gullShape.lineTo(0, 0.025);
  gullShape.lineTo(0.02, 0.07);
  gullShape.lineTo(0.16, 0);
  gullShape.lineTo(0, 0.05);
  gullShape.closePath();
  const gull = new THREE.Mesh(
    new THREE.ShapeGeometry(gullShape),
    basicMat(haze('#f4f4f4', 0.1), { side: THREE.DoubleSide })
  );
  gull.position.set(-1.6, 0.5, -0.4);
  gull.visible = false;
  group.add(gull);

  // ── gentle life ────────────────────────────────────────────────────────────
  let t = 0;
  function update(dt) {
    t += dt;

    for (const c of clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 7) c.mesh.position.x = -7;
    }

    boat.position.y = boatBaseY + Math.sin(t * 0.9) * 0.05;
    boat.rotation.z = Math.sin(t * 0.9 + 0.5) * 0.06;
    boat.position.x += 0.015 * dt; // ~1.5 cm/s lazy drift, stays near the frame
    if (boat.position.x > 1.3) boat.position.x = -1.3;

    buoy.position.y = buoyBaseY + Math.sin(t * 1.4) * 0.03;
    buoy.rotation.z = Math.sin(t * 1.4 + 1) * 0.08;

    const period = 45;
    const cross = 7; // seconds on screen
    const ph = t % period;
    if (ph < cross) {
      gull.visible = true;
      const f = ph / cross;
      gull.position.x = -1.8 + f * 3.6; // sweeps across the visible frame
      gull.position.y = 0.45 + Math.sin(f * Math.PI) * 0.3; // gentle arc
      gull.scale.y = 0.7 + Math.abs(Math.sin(t * 7)) * 0.5; // wing flap
    } else {
      gull.visible = false;
    }
  }

  return { group, update };
}
