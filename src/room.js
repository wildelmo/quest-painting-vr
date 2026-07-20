import * as THREE from 'three';
import { ROOM } from './constants.js';
import { toyMat } from './toyStyle.js';

// Placeholder studio shell with the real art direction baked in: mint walls,
// one coral accent wall, blond wood floor, soft haze, a sunny window with
// blobby clouds, and a trimmed "gallery wall" where prints get tacked up.
// Geometry stays chunky and outline-free; polish comes in a later phase.

export function buildRoom(scene) {
  const S = ROOM.size;
  const H = ROOM.wallHeight;

  scene.background = new THREE.Color(ROOM.fogColor);
  scene.fog = new THREE.Fog(ROOM.fogColor, 6, 16);

  // Big flat surfaces (walls, floor, ceiling, rug) stay flat-shaded: the banded
  // toon gradient shows curved seams across large planes. Props use toyMat.
  const flat = (color) => new THREE.MeshToonMaterial({ color });
  const mat = (color) => toyMat(color);

  // Floor + rug
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), flat(ROOM.floor));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  // Painterly plank stripes: a few darker strips, cheap and cheerful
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

  // Walls: back wall (behind easel) is the coral gallery wall
  const walls = [
    { pos: [0, H / 2, -S / 2], rotY: 0, color: ROOM.accentWall },  // gallery
    { pos: [0, H / 2, S / 2], rotY: Math.PI, color: ROOM.wall },
    { pos: [-S / 2, H / 2, 0], rotY: Math.PI / 2, color: ROOM.wall },
    { pos: [S / 2, H / 2, 0], rotY: -Math.PI / 2, color: ROOM.wall },
  ];
  let galleryWall = null;
  for (const w of walls) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(S, H), flat(w.color));
    wall.position.set(...w.pos);
    wall.rotation.y = w.rotY;
    scene.add(wall);
    if (w.color === ROOM.accentWall) galleryWall = wall;
  }

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(S, S), flat(ROOM.ceiling));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  scene.add(ceiling);

  // Baseboard trim
  for (const w of walls) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(S, 0.18, 0.05), mat(ROOM.trim));
    trim.position.set(w.pos[0], 0.09, w.pos[2]);
    trim.rotation.y = w.rotY;
    trim.translateZ(0.015);
    scene.add(trim);
  }

  // Sunny window on the left wall: sky, sun, blobby clouds
  const windowGroup = new THREE.Group();
  windowGroup.position.set(-S / 2 + 0.02, 1.7, 0.6);
  windowGroup.rotation.y = Math.PI / 2;
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.2),
    new THREE.MeshBasicMaterial({ color: '#7ed4ff', fog: false })
  );
  windowGroup.add(sky);
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe45c', fog: false })
  );
  sun.position.set(0.45, 0.35, 0.01);
  windowGroup.add(sun);
  for (const [x, y, s] of [[-0.4, 0.25, 0.14], [-0.25, 0.3, 0.11], [0.05, -0.1, 0.12]]) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(s, 12, 8),
      new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })
    );
    puff.scale.set(1.4, 0.8, 0.3);
    puff.position.set(x, y, 0.02);
    windowGroup.add(puff);
  }
  const sill = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.13, 0.16), mat(ROOM.trim));
  sill.position.y = -0.67;
  windowGroup.add(sill);
  for (const [w, h, x, y] of [[1.85, 0.13, 0, 0.65], [0.13, 1.4, -0.86, 0], [0.13, 1.4, 0.86, 0], [0.09, 1.35, 0, 0]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), mat(ROOM.trim));
    bar.position.set(x, y, 0.045);
    windowGroup.add(bar);
  }
  scene.add(windowGroup);

  // Gallery wall trim: a picture-rail so the tack zone reads as intentional
  const rail = new THREE.Mesh(new THREE.BoxGeometry(S * 0.8, 0.1, 0.07), mat(ROOM.trim));
  rail.position.set(0, 2.4, -S / 2 + 0.045);
  scene.add(rail);

  // Lighting (§6): one warm key + a gentle hemi, NO ambient. The old flat 0.5
  // ambient + hemi 1.1 + key 1.6 over-lit everything into the top toon bands so
  // the ramp never showed. Dropping ambient and halving the fills lets undersides
  // fall a full band darker; the warm-wood hemi ground bounce (not mint, which
  // reads chalky) keeps the shadow side warm.
  const hemi = new THREE.HemisphereLight('#fff3d6', '#d9be9a', 0.55);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight('#fff1c9', 0.9);
  sunLight.position.set(-3, 4, 2);
  scene.add(sunLight);

  return { galleryWall };
}
