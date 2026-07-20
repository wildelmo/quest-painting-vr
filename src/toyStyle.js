import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
// The "toy factory": shared material + shape helpers that give every prop the
// same over-built, candy-coated look. Two rules, applied everywhere:
//   1. Toon shading gets a shared 3-step gradient map — soft banded shading
//      instead of flat unlit-looking color (a plain MeshToonMaterial with no
//      gradientMap renders almost flat, which reads as "unfinished").
//   2. Nothing is thinner than a wrist. Slabs are rounded boxes, joints get
//      big ball knobs, poles get finials.
// ─────────────────────────────────────────────────────────────────────────────

let _gradientMap = null;

/** Shared 3-band toon ramp: fat shadow foot → broad mid → lit. Tuned to the
 *  §6 light rebalance so undersides land a full band darker and the banding
 *  finally reads instead of pinning to the top under an over-bright scene. */
export function toonGradient() {
  if (!_gradientMap) {
    const steps = new Uint8Array([95, 190, 255]);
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

// ─────────────────────────────────────────────────────────────────────────────
// Contact-shadow blobs: fake soft-studio grounding without shadow maps (Quest
// can't afford real shadows). A flat faded disk under each prop's ground
// contact so nothing floats. Cheap: one shared alpha texture, one draw each,
// no depth writes.
// ─────────────────────────────────────────────────────────────────────────────

let _shadowTex = null;

/** Shared soft radial-gradient alpha texture for blob shadows (singleton). */
function shadowTexture() {
  if (!_shadowTex) {
    // One-time 2D-canvas gradient, same trick as paintSurface's makeDabTexture:
    // opaque core fading smoothly to transparent at the rim.
    const size = 128;
    const cnv = document.createElement('canvas');
    cnv.width = cnv.height = size;
    const ctx = cnv.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.82)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    _shadowTex = new THREE.CanvasTexture(cnv);
    _shadowTex.colorSpace = THREE.NoColorSpace;
  }
  return _shadowTex;
}

/**
 * A soft contact-shadow blob: a flat disk lying in the XZ plane, faded at the
 * rim by the shared radial alpha texture so it reads as a dark ground smudge
 * (the §3 `#A06F3C @ ~35%` floor-contact tone, rendered as a dark-brown blob).
 * Sits just above the floor at y≈0.003 with depthWrite off to avoid z-fighting;
 * reposition it in x/z (and raise y a touch if it sits on the rug) at the call
 * site. Add it to a prop's group so it tracks the prop.
 */
export function shadowBlob(radius, opacity = 0.35) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 32),
    new THREE.MeshBasicMaterial({
      color: '#3a2a18',
      map: shadowTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      fog: false,
    })
  );
  mesh.rotation.x = -Math.PI / 2; // lie flat, facing up
  mesh.position.y = 0.003;
  mesh.renderOrder = 1; // draw after the floor/rug in the transparent pass
  return mesh;
}
