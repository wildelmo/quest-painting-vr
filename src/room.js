import * as THREE from 'three';
import { ROOM, PAINT_COLORS } from './constants.js';
import { toyMat, glossMat } from './toyStyle.js';
import { buildVista } from './vista.js';

// ─────────────────────────────────────────────────────────────────────────────
// The Splat & Sons paint room — "Stage pass 1" (STAGE_DESIGN.md S1–S3).
//
//   S1  Atmosphere: two faked sun shafts (window + skylight), warm floor light
//       pools, and one ~44-point dust-mote cloud drifting in the window shaft —
//       the cheap "the air is real" win. All additive/transparent, zero shadow
//       maps, one Points draw for the motes.
//   S2  The west "postcard": the wall is rebuilt around a widened 2.6 m casement
//       (sill 0.95 m) that opens onto a real 3-layer parallax bay (src/vista.js)
//       with a bobbing sailboat, a hazed lighthouse, and drifting clouds.
//   S3  The ceiling: two blond beams, three mint cone pendants, a paint-color
//       pennant string, and a riveted skylight (real hole in the ceiling) with
//       one slow cloud — the diegetic source of the second light shaft.
//
// Built ON TOP of the existing Phase-0 lighting (rebalanced hemi/key + the 3-band
// toon ramp) — that balance is preserved untouched at the bottom of the file.
//
// ── CONTRACT ────────────────────────────────────────────────────────────────
//   buildRoom(scene) → { galleryWall, update(dt) }
//   * galleryWall  — the coral north wall Mesh; prints.js tacks prints onto it
//                    (unchanged meaning from Phase 0).
//   * update(dt)   — NEW. Drives the vista parallax, dust motes, skylight cloud,
//                    and pennant sway. The frame loop MUST call it once per frame
//                    (e.g. `room.update(dt)` alongside easel.update / prints.update).
//                    If it is never called nothing crashes — the scene just sits
//                    still. Nothing self-drives on a global timer.
// ─────────────────────────────────────────────────────────────────────────────

export function buildRoom(scene) {
  const S = ROOM.size;
  const H = ROOM.wallHeight;

  scene.background = new THREE.Color(ROOM.fogColor);
  scene.fog = new THREE.Fog(ROOM.fogColor, 6, 16);

  // Big flat surfaces (walls, floor, ceiling, rug) stay flat-shaded: the banded
  // toon gradient shows curved seams across large planes. Props use toyMat.
  const flat = (color) => new THREE.MeshToonMaterial({ color });
  const mat = (color) => toyMat(color);

  // West picture-window opening (S2) — sill 0.95 m, ~2.6 m wide double casement.
  const WIN = { cz: 0.3, halfW: 1.3, sill: 0.95, head: 2.35 };
  // Skylight opening in the ceiling (S3).
  const SKY = { x: 1.2, z: -1.2, half: 0.45 };

  // ── Floor + rug ──────────────────────────────────────────────────────────
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), flat(ROOM.floor));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  for (let i = 0; i < 5; i++) {
    const plank = new THREE.Mesh(new THREE.PlaneGeometry(S, 0.18), flat('#dda75c'));
    plank.rotation.x = -Math.PI / 2;
    plank.position.set(0, 0.002, -S / 2 + (i + 0.5) * (S / 5));
    scene.add(plank);
  }
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40), flat(ROOM.rug));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.004, -0.4);
  scene.add(rug);
  const rugBorder = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.72, 40), flat('#4fbfa4'));
  rugBorder.rotation.x = -Math.PI / 2;
  rugBorder.position.set(0, 0.004, -0.4);
  scene.add(rugBorder);

  // ── Walls ──────────────────────────────────────────────────────────────────
  // North = coral gallery wall, South + East solid mint, West rebuilt in four
  // pieces around the window opening. Baseboard trim rings all four.
  const wallMeta = [
    { pos: [0, H / 2, -S / 2], rotY: 0, color: ROOM.accentWall, gallery: true }, // N
    { pos: [0, H / 2, S / 2], rotY: Math.PI, color: ROOM.wall }, // S
    { pos: [S / 2, H / 2, 0], rotY: -Math.PI / 2, color: ROOM.wall }, // E
    { pos: [-S / 2, H / 2, 0], rotY: Math.PI / 2, color: ROOM.wall, west: true }, // W
  ];
  let galleryWall = null;
  for (const w of wallMeta) {
    if (!w.west) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(S, H), flat(w.color));
      wall.position.set(...w.pos);
      wall.rotation.y = w.rotY;
      scene.add(wall);
      if (w.gallery) galleryWall = wall;
    }
    // Baseboard trim (all four walls; the west one sits below the sill).
    const trim = new THREE.Mesh(new THREE.BoxGeometry(S, 0.18, 0.05), mat(ROOM.trim));
    trim.position.set(w.pos[0], 0.09, w.pos[2]);
    trim.rotation.y = w.rotY;
    trim.translateZ(0.015);
    scene.add(trim);
  }

  // West wall around the opening (all face +X, so PlaneGeometry(zSpan, ySpan)).
  const westX = -S / 2;
  const winW = WIN.halfW * 2;
  const westPieces = [
    { w: S, h: WIN.sill, y: WIN.sill / 2, z: 0 }, // below sill
    { w: S, h: H - WIN.head, y: (WIN.head + H) / 2, z: 0 }, // above header
    { w: WIN.cz - WIN.halfW - -S / 2, h: WIN.head - WIN.sill, y: (WIN.sill + WIN.head) / 2, z: (-S / 2 + (WIN.cz - WIN.halfW)) / 2 },
    { w: S / 2 - (WIN.cz + WIN.halfW), h: WIN.head - WIN.sill, y: (WIN.sill + WIN.head) / 2, z: ((WIN.cz + WIN.halfW) + S / 2) / 2 },
  ];
  for (const p of westPieces) {
    const piece = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), flat(ROOM.wall));
    piece.position.set(westX, p.y, p.z);
    piece.rotation.y = Math.PI / 2;
    scene.add(piece);
  }

  // ── Ceiling with a real skylight hole (S3) ─────────────────────────────────
  // ShapeGeometry local (x, y) maps to world (x, H, y) after the tilt, so the
  // hole is punched at (SKY.x, SKY.z). The sky quad + cloud live above it.
  const ceilShape = new THREE.Shape();
  ceilShape.moveTo(-S / 2, -S / 2);
  ceilShape.lineTo(S / 2, -S / 2);
  ceilShape.lineTo(S / 2, S / 2);
  ceilShape.lineTo(-S / 2, S / 2);
  ceilShape.closePath();
  const skyHole = new THREE.Path();
  skyHole.moveTo(SKY.x - SKY.half, SKY.z - SKY.half);
  skyHole.lineTo(SKY.x - SKY.half, SKY.z + SKY.half);
  skyHole.lineTo(SKY.x + SKY.half, SKY.z + SKY.half);
  skyHole.lineTo(SKY.x + SKY.half, SKY.z - SKY.half);
  skyHole.closePath();
  ceilShape.holes.push(skyHole);
  const ceiling = new THREE.Mesh(new THREE.ShapeGeometry(ceilShape), flat(ROOM.ceiling));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  scene.add(ceiling);

  // ── West window frame + planter box + tulips (L0 of the postcard) ──────────
  const frameMat = mat(ROOM.trim);
  const winFrame = [
    { g: [0.24, 0.12, winW + 0.3], p: [westX + 0.08, WIN.sill - 0.02, WIN.cz] }, // sill (protrudes in)
    { g: [0.16, 0.14, winW + 0.3], p: [westX + 0.03, WIN.head + 0.05, WIN.cz] }, // header
    { g: [0.14, WIN.head - WIN.sill + 0.1, 0.12], p: [westX + 0.03, (WIN.sill + WIN.head) / 2, WIN.cz - WIN.halfW - 0.03] }, // left jamb
    { g: [0.14, WIN.head - WIN.sill + 0.1, 0.12], p: [westX + 0.03, (WIN.sill + WIN.head) / 2, WIN.cz + WIN.halfW + 0.03] }, // right jamb
    { g: [0.1, WIN.head - WIN.sill, 0.1], p: [westX + 0.02, (WIN.sill + WIN.head) / 2, WIN.cz] }, // center mullion
    { g: [0.09, 0.09, winW], p: [westX + 0.02, (WIN.sill + WIN.head) / 2, WIN.cz] }, // mid muntin
  ];
  for (const f of winFrame) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(...f.g), frameMat);
    bar.position.set(...f.p);
    scene.add(bar);
  }

  // Planter box + three fat tulips just outside the sill.
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 1.3), mat('#8a5a34'));
  box.position.set(westX - 0.14, WIN.sill - 0.02, WIN.cz);
  scene.add(box);
  const tulipCols = [PAINT_COLORS[0], PAINT_COLORS[2], PAINT_COLORS[6]]; // red, yellow, pink
  const stemMat = mat('#3f9d4e');
  tulipCols.forEach((col, i) => {
    const tz = WIN.cz - 0.45 + i * 0.45;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 8), stemMat);
    stem.position.set(westX - 0.14, WIN.sill + 0.14, tz);
    scene.add(stem);
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), glossMat(col));
    bloom.scale.set(1, 1.2, 1);
    bloom.position.set(westX - 0.14, WIN.sill + 0.3, tz);
    scene.add(bloom);
  });

  // ── The bay vista, dropped just outside the opening (S2) ───────────────────
  const { group: vistaGroup, update: vistaUpdate } = buildVista();
  vistaGroup.rotation.y = Math.PI / 2; // local +Z faces into the room (+X)
  vistaGroup.position.set(westX, (WIN.sill + WIN.head) / 2, WIN.cz);
  scene.add(vistaGroup);

  // ── S1: sun shafts, floor light pools, dust motes ──────────────────────────
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTexture(),
    color: '#ffe9c0',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  // Window shaft — vertical soft beam standing just inside the opening.
  const winShaft = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.9), shaftMat);
  winShaft.position.set(-2.5, 1.45, WIN.cz);
  winShaft.rotation.y = Math.PI / 2;
  winShaft.renderOrder = 2;
  scene.add(winShaft);
  // Skylight shaft — angled toward the standing spot.
  const skyShaft = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 3.2), shaftMat);
  skyShaft.position.set(SKY.x, 1.6, SKY.z);
  skyShaft.rotation.y = -0.5;
  skyShaft.renderOrder = 2;
  scene.add(skyShaft);

  // Warm floor light-pools where each shaft lands.
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTexture(),
    color: '#ffe6b3',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    fog: false,
  });
  const winPool = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.9), poolMat);
  winPool.rotation.x = -Math.PI / 2;
  winPool.position.set(-2.2, 0.006, 0.4);
  winPool.renderOrder = 1;
  scene.add(winPool);
  const skyPool = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), poolMat);
  skyPool.rotation.x = -Math.PI / 2;
  skyPool.position.set(SKY.x, 0.006, SKY.z);
  skyPool.renderOrder = 1;
  scene.add(skyPool);

  // Dust motes — one Points cloud drifting in the window shaft (1 draw call).
  const MOTES = 44;
  const motePos = new Float32Array(MOTES * 3);
  const moteBX = new Float32Array(MOTES);
  const moteBZ = new Float32Array(MOTES);
  const moteY = new Float32Array(MOTES);
  const motePh = new Float32Array(MOTES);
  const moteVY = new Float32Array(MOTES);
  const MOTE_Y0 = 0.7;
  const MOTE_Y1 = 2.5;
  for (let i = 0; i < MOTES; i++) {
    moteBX[i] = -3.35 + Math.random() * 1.65; // within the window shaft box
    moteBZ[i] = -0.8 + Math.random() * 2.1;
    moteY[i] = MOTE_Y0 + Math.random() * (MOTE_Y1 - MOTE_Y0);
    motePh[i] = Math.random() * Math.PI * 2;
    moteVY[i] = 0.008 + Math.random() * 0.022;
    motePos[i * 3] = moteBX[i];
    motePos[i * 3 + 1] = moteY[i];
    motePos[i * 3 + 2] = moteBZ[i];
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: moteTexture(),
    color: '#fff2cf',
    size: 0.05,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.renderOrder = 3;
  scene.add(motes);

  // ── S3: ceiling dressing — beams, pendants, pennants, skylight ─────────────
  // Two blond beams.
  for (const bz of [-1.1, 1.3]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(S, 0.2, 0.16), mat(ROOM.easelWood));
    beam.position.set(0, H - 0.18, bz);
    scene.add(beam);
  }

  // Three mint cone pendants, staggered off-spawn.
  const cordMat = mat('#3a3f47');
  const shadeMat = mat('#a9e0cf');
  for (const [px, pz] of [[-1.7, -1.0], [1.6, 0.6], [0.3, 1.8]]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 6), cordMat);
    cord.position.set(px, H - 0.22, pz);
    scene.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.3, 20), shadeMat);
    shade.position.set(px, 2.8, pz); // apex up, wide mouth down
    scene.add(shade);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 12, 10),
      glossMat('#fff3c0', { emissive: new THREE.Color('#ffdf8a'), emissiveIntensity: 0.6 })
    );
    bulb.position.set(px, 2.68, pz);
    scene.add(bulb);
  }

  // Pennant string in the paint colors, built as one vertex-colored geometry so
  // it costs a single draw. Verts are stored relative to the string centroid so
  // the whole garland can sway about its own axis.
  const pennA = new THREE.Vector3(-2.9, 3.25, -0.4);
  const pennB = new THREE.Vector3(2.9, 3.05, -1.6);
  const pennCentroid = pennA.clone().lerp(pennB, 0.5).add(new THREE.Vector3(0, -0.28, 0));
  const nPen = 12;
  const sag = 0.42;
  const pennPos = [];
  const pennCol = [];
  const linePt = (u) => {
    const p = pennA.clone().lerp(pennB, u);
    p.y -= sag * Math.sin(Math.PI * u);
    return p;
  };
  for (let i = 0; i < nPen; i++) {
    const tl = linePt(i / nPen).sub(pennCentroid);
    const tr = linePt((i + 1) / nPen).sub(pennCentroid);
    const apex = tl.clone().lerp(tr, 0.5).add(new THREE.Vector3(0, -0.24, 0));
    const c = new THREE.Color(PAINT_COLORS[i % PAINT_COLORS.length]);
    for (const v of [tl, apex, tr]) {
      pennPos.push(v.x, v.y, v.z);
      pennCol.push(c.r, c.g, c.b);
    }
  }
  const pennGeo = new THREE.BufferGeometry();
  pennGeo.setAttribute('position', new THREE.Float32BufferAttribute(pennPos, 3));
  pennGeo.setAttribute('color', new THREE.Float32BufferAttribute(pennCol, 3));
  const pennants = new THREE.Mesh(
    pennGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  const pennantGroup = new THREE.Group();
  pennantGroup.position.copy(pennCentroid);
  pennantGroup.add(pennants);
  scene.add(pennantGroup);

  // Skylight: sky quad + cloud above the ceiling hole, riveted frame below it.
  const skyQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({ color: '#bfe6ff', fog: false })
  );
  skyQuad.rotation.x = Math.PI / 2; // faces down, visible through the hole
  skyQuad.position.set(SKY.x, H + 0.2, SKY.z);
  scene.add(skyQuad);
  const skyCloud = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 8),
    new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })
  );
  skyCloud.scale.set(1.5, 0.4, 1);
  skyCloud.position.set(SKY.x, H + 0.09, SKY.z);
  scene.add(skyCloud);
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-0.6, -0.6);
  frameShape.lineTo(0.6, -0.6);
  frameShape.lineTo(0.6, 0.6);
  frameShape.lineTo(-0.6, 0.6);
  frameShape.closePath();
  const frameHole = new THREE.Path();
  frameHole.moveTo(-SKY.half, -SKY.half);
  frameHole.lineTo(-SKY.half, SKY.half);
  frameHole.lineTo(SKY.half, SKY.half);
  frameHole.lineTo(SKY.half, -SKY.half);
  frameHole.closePath();
  frameShape.holes.push(frameHole);
  const skyFrame = new THREE.Mesh(new THREE.ShapeGeometry(frameShape), mat(ROOM.trim));
  skyFrame.rotation.x = Math.PI / 2;
  skyFrame.position.set(SKY.x, H - 0.01, SKY.z);
  scene.add(skyFrame);

  // Gallery picture-rail (unchanged) — the tack zone the prints land on.
  const rail = new THREE.Mesh(new THREE.BoxGeometry(S * 0.8, 0.1, 0.07), mat(ROOM.trim));
  rail.position.set(0, 2.4, -S / 2 + 0.045);
  scene.add(rail);

  // ── Lighting — PRESERVED from Phase 0 (ART §6). Do not re-flatten. ─────────
  const hemi = new THREE.HemisphereLight('#fff3d6', '#d9be9a', 0.55);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight('#fff1c9', 0.9);
  sunLight.position.set(-3, 4, 2);
  scene.add(sunLight);

  // ── Per-frame life (call from the frame loop; see contract note above) ─────
  let time = 0;
  const skyCloudBase = SKY.x;
  function update(dt) {
    time += dt;
    vistaUpdate(dt);

    // Dust motes: slow rise + gentle sway, wrapping at the top of the shaft.
    for (let i = 0; i < MOTES; i++) {
      moteY[i] += moteVY[i] * dt;
      if (moteY[i] > MOTE_Y1) moteY[i] = MOTE_Y0;
      motePos[i * 3] = moteBX[i] + Math.sin(time * 0.5 + motePh[i]) * 0.05;
      motePos[i * 3 + 1] = moteY[i];
      motePos[i * 3 + 2] = moteBZ[i] + Math.cos(time * 0.4 + motePh[i]) * 0.05;
    }
    moteGeo.attributes.position.needsUpdate = true;

    // Skylight cloud drifts slowly across the opening.
    skyCloud.position.x += 0.05 * dt;
    if (skyCloud.position.x > skyCloudBase + 0.7) skyCloud.position.x = skyCloudBase - 0.7;

    // Pennants sway in a faint breeze about their own axis.
    pennantGroup.rotation.z = Math.sin(time * 0.8) * 0.02;
    pennantGroup.rotation.x = Math.sin(time * 0.55) * 0.015;
  }

  return { galleryWall, update };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cheap canvas alpha textures for the atmosphere pass (created lazily, memoized).
// ─────────────────────────────────────────────────────────────────────────────

let _shaftTex = null;
function shaftTexture() {
  if (_shaftTex) return _shaftTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  // Bright at the top (the light source) fading down the beam.
  const vg = ctx.createLinearGradient(0, 0, 0, 128);
  vg.addColorStop(0, 'rgba(255,255,255,0.9)');
  vg.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 64, 128);
  // Soft left/right edges so the beam has no hard sides.
  const hg = ctx.createLinearGradient(0, 0, 64, 0);
  hg.addColorStop(0, 'rgba(0,0,0,0)');
  hg.addColorStop(0.5, 'rgba(0,0,0,1)');
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 64, 128);
  _shaftTex = new THREE.CanvasTexture(c);
  _shaftTex.colorSpace = THREE.NoColorSpace;
  return _shaftTex;
}

let _poolTex = null;
function poolTexture() {
  if (_poolTex) return _poolTex;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  _poolTex = new THREE.CanvasTexture(c);
  _poolTex.colorSpace = THREE.NoColorSpace;
  return _poolTex;
}

let _moteTex = null;
function moteTexture() {
  if (_moteTex) return _moteTex;
  const s = 32;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  _moteTex = new THREE.CanvasTexture(c);
  _moteTex.colorSpace = THREE.NoColorSpace;
  return _moteTex;
}
