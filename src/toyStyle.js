import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
// The "toy factory": shared material + shape helpers that give every prop the
// same over-built, candy-coated look. Two rules, applied everywhere:
//   1. Toon shading gets a shared 4-step gradient map — soft banded shading
//      instead of flat unlit-looking color (a plain MeshToonMaterial with no
//      gradientMap renders almost flat, which reads as "unfinished").
//   2. Nothing is thinner than a wrist. Slabs are rounded boxes, joints get
//      big ball knobs, poles get finials.
// ─────────────────────────────────────────────────────────────────────────────

let _gradientMap = null;

/** Shared 4-band toon ramp: deep shadow → mid → lit → hot highlight. */
export function toonGradient() {
  if (!_gradientMap) {
    const steps = new Uint8Array([110, 165, 215, 255]);
    _gradientMap = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
    _gradientMap.minFilter = THREE.NearestFilter;
    _gradientMap.magFilter = THREE.NearestFilter;
    _gradientMap.needsUpdate = true;
  }
  return _gradientMap;
}

/** Matte toy plastic / painted wood. */
export function toyMat(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...opts });
}

/** Candy-gloss: wet paint, buttons, tacks. */
export function glossMat(color, opts = {}) {
  return new THREE.MeshPhongMaterial({
    color,
    shininess: 100,
    specular: new THREE.Color('#ffffff'),
    ...opts,
  });
}

/** A big friendly ball knob — the Owlchemy signature joint detail. */
export function knob(radius, material, x = 0, y = 0, z = 0) {
  const k = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), material);
  k.position.set(x, y, z);
  return k;
}
