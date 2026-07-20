import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { computeBrushContact, makeContactResult } from './brushModel.js';
import { BRUSH, CANVAS } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests for the PORTABLE SPEC: computeBrushContact.
//
// Fixture geometry (must mirror the contract in brushModel.js):
//   • The canvas is a plane at the world origin with identity rotation, so its
//     local +Z faces the painter and canvas-local space == world space. In that
//     space the surface is z=0 and the painter stands at z>0.
//   • The brush is an Object3D whose local -Z points along the bristles. With
//     identity rotation, -Z maps to world -Z, i.e. the bristles point straight
//     into the canvas. Placing the ferrule base at world z = B puts the rigid
//     tip at z = B - BRUSH.bristleLength.
//
// Because these are standalone objects (not added to a Scene) we call
// updateMatrixWorld() by hand so worldToLocal() has a valid matrix — no
// renderer or animation loop involved.
// ─────────────────────────────────────────────────────────────────────────────

const SIZE = { width: CANVAS.width, height: CANVAS.height };

function makeCanvas() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE.width, SIZE.height),
    new THREE.MeshBasicMaterial()
  );
  // Identity transform at the origin: canvas-local == world.
  mesh.updateMatrixWorld(true);
  return mesh;
}

/**
 * Brush with local -Z pointing straight at the canvas.
 * @param baseZ  world z of the ferrule base (the tip lands at baseZ - bristleLength)
 * @param x,y    lateral offset of the base (and thus the tip) in world/canvas space
 */
function makeBrush(baseZ, x = 0, y = 0) {
  const obj = new THREE.Object3D();
  obj.position.set(x, y, baseZ);
  // identity quaternion → local -Z == world -Z
  obj.updateMatrixWorld(true);
  return obj;
}

// z of the ferrule base that puts the rigid tip exactly at a target tip.z
const baseZForTip = (tipZ) => tipZ + BRUSH.bristleLength;

describe('computeBrushContact — contact detection', () => {
  it('(a) reports no contact when the brush hovers far in front of the canvas', () => {
    const canvas = makeCanvas();
    // Tip well in front of the surface: tip.z = 0.2 - 0.07 = 0.13 >> touchEpsilon
    const brush = makeBrush(0.2);
    const out = computeBrushContact(brush, canvas, SIZE, makeContactResult());

    expect(out.contact).toBe(false);
    expect(out.squish).toBe(0);
  });

  it('(b) reports contact with squish>0 when the rigid tip penetrates the plane', () => {
    const canvas = makeCanvas();
    // Tip at z = -0.02 (2 cm behind the surface), base at z = 0.05 (in front).
    const brush = makeBrush(baseZForTip(-0.02));
    const out = computeBrushContact(brush, canvas, SIZE, makeContactResult());

    expect(out.contact).toBe(true);
    expect(out.squish).toBeGreaterThan(0);
    // penetration = touchEpsilon - tip.z = 0.003 - (-0.02) = 0.023
    // squish = 0.023 / maxSquishDepth(0.05) = 0.46
    const expectedSquish = (BRUSH.touchEpsilon - -0.02) / BRUSH.maxSquishDepth;
    expect(out.squish).toBeCloseTo(expectedSquish, 6);
    // Centered brush lands at the canvas centre.
    expect(out.u).toBeCloseTo(0.5, 6);
    expect(out.v).toBeCloseTo(0.5, 6);
  });

  it('(c) respects the touch-epsilon boundary (strict <)', () => {
    const canvas = makeCanvas();

    // Exactly at the epsilon plane: tip.z === touchEpsilon → NOT touching.
    const atEps = computeBrushContact(
      makeBrush(baseZForTip(BRUSH.touchEpsilon)),
      canvas,
      SIZE,
      makeContactResult()
    );
    expect(atEps.contact).toBe(false);

    // A hair inside the epsilon plane → touching, with near-zero squish.
    const justInside = computeBrushContact(
      makeBrush(baseZForTip(BRUSH.touchEpsilon - 1e-4)),
      canvas,
      SIZE,
      makeContactResult()
    );
    expect(justInside.contact).toBe(true);
    expect(justInside.squish).toBeGreaterThan(0);
    expect(justInside.squish).toBeLessThan(0.01);
    // At the barest touch the radius/alpha sit just above their floors.
    expect(justInside.radius).toBeGreaterThanOrEqual(BRUSH.minRadius);
    expect(justInside.radius).toBeLessThan(BRUSH.minRadius + 0.001);
    expect(justInside.alpha).toBeGreaterThanOrEqual(BRUSH.minAlpha);
    expect(justInside.alpha).toBeLessThan(BRUSH.minAlpha + 0.01);
  });

  it('(d) rejects a stroke when the base is behind the canvas (no painting through it)', () => {
    const canvas = makeCanvas();
    // Base at z = -0.02: the ferrule mouth is *behind* the surface. The tip
    // penetrates deeply, but you cannot paint through the canvas.
    const brush = makeBrush(-0.02);
    const out = computeBrushContact(brush, canvas, SIZE, makeContactResult());

    expect(out.contact).toBe(false);
    expect(out.squish).toBe(0);
  });

  it('(d.2) rejects when the base sits within the front dead-zone (base.z <= 0.015)', () => {
    const canvas = makeCanvas();
    // Base only 1 cm in front — below the 0.015 threshold that guards against
    // paint-through. Tip is deep behind, but the base gate rejects it.
    const brush = makeBrush(0.01);
    const out = computeBrushContact(brush, canvas, SIZE, makeContactResult());

    expect(out.contact).toBe(false);
  });

  it('(e) rejects when the tip lands outside the canvas bounds + margin', () => {
    const canvas = makeCanvas();
    const halfW = SIZE.width / 2;
    const margin = BRUSH.maxRadius; // the model's bounds margin

    // Tip penetrating (z=-0.02) but shoved sideways past halfW + margin.
    const outsideX = halfW + margin + 0.01;
    const brushOut = makeBrush(baseZForTip(-0.02), outsideX, 0);
    expect(
      computeBrushContact(brushOut, canvas, SIZE, makeContactResult()).contact
    ).toBe(false);

    // Just inside the margin → still contacts (confirms the margin is real,
    // not that everything off-centre is rejected).
    const insideX = halfW + margin - 0.01;
    const brushIn = makeBrush(baseZForTip(-0.02), insideX, 0);
    expect(
      computeBrushContact(brushIn, canvas, SIZE, makeContactResult()).contact
    ).toBe(true);
  });
});

describe('computeBrushContact — squish response curves', () => {
  // Sample increasing penetration depths (deeper tip.z = larger squish).
  //
  // Geometric ceiling: base = tip + bristleLength(0.07), and the base must stay
  // in front of the 0.015 dead-zone (base.z > 0.015). So the tip can only reach
  // z > 0.015 - 0.07 = -0.055 before the "can't paint through it" gate rejects
  // the stroke. Full squish arrives at tip.z = touchEpsilon - maxSquishDepth =
  // -0.047 (base.z = 0.023), comfortably inside that window — the design leaves
  // just enough travel to bottom out the brush without punching the base
  // through the canvas.
  const FULL_SQUISH_TIP = BRUSH.touchEpsilon - BRUSH.maxSquishDepth; // -0.047
  const tipDepths = [-0.001, -0.005, -0.01, -0.02, -0.03, -0.04, FULL_SQUISH_TIP];

  function sample(tipZ) {
    const canvas = makeCanvas();
    const brush = makeBrush(baseZForTip(tipZ));
    return computeBrushContact(brush, canvas, SIZE, makeContactResult());
  }

  it('(f) squish→radius is monotonic and clamped within [minRadius, maxRadius]', () => {
    let prev = -Infinity;
    for (const tipZ of tipDepths) {
      const out = sample(tipZ);
      expect(out.contact).toBe(true);
      expect(out.radius).toBeGreaterThanOrEqual(BRUSH.minRadius - 1e-9);
      expect(out.radius).toBeLessThanOrEqual(BRUSH.maxRadius + 1e-9);
      expect(out.radius).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = out.radius;
    }
    // Full-squish sample → radius pinned at the max.
    const deep = sample(FULL_SQUISH_TIP);
    expect(deep.squish).toBeCloseTo(1, 6);
    expect(deep.radius).toBeCloseTo(BRUSH.maxRadius, 6);
  });

  it('(f) squish→alpha is monotonic and clamped within [minAlpha, maxAlpha]', () => {
    let prev = -Infinity;
    for (const tipZ of tipDepths) {
      const out = sample(tipZ);
      expect(out.alpha).toBeGreaterThanOrEqual(BRUSH.minAlpha - 1e-9);
      expect(out.alpha).toBeLessThanOrEqual(BRUSH.maxAlpha + 1e-9);
      expect(out.alpha).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = out.alpha;
    }
    // alpha is a *linear* ramp in squish; at full squish it hits maxAlpha.
    const deep = sample(FULL_SQUISH_TIP);
    expect(deep.alpha).toBeCloseTo(BRUSH.maxAlpha, 6);
    // Light touch sits at the alpha floor.
    const light = sample(-0.001);
    expect(light.alpha).toBeGreaterThanOrEqual(BRUSH.minAlpha);
    expect(light.alpha).toBeLessThan(BRUSH.minAlpha + 0.1);
  });

  it('squish saturates at 1 at maxSquishDepth and never exceeds it', () => {
    // tip.z = touchEpsilon - maxSquishDepth is exactly full squish.
    const full = sample(FULL_SQUISH_TIP);
    expect(full.squish).toBeCloseTo(1, 6);
    // A touch deeper still (tip.z = -0.05, base.z = 0.02 — still in front of the
    // 0.015 gate) over-drives penetration but squish stays clamped at 1.
    const beyond = sample(-0.05);
    expect(beyond.contact).toBe(true);
    expect(beyond.squish).toBe(1);
  });
});

describe('makeContactResult', () => {
  it('returns a zeroed, non-contacting result object', () => {
    const r = makeContactResult();
    expect(r).toMatchObject({ contact: false, u: 0, v: 0, squish: 0, radius: 0, alpha: 0 });
  });
});
