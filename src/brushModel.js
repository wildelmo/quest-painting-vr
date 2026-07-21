import * as THREE from 'three';
import { BRUSH } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// The Owlchemy trick, distilled: the brush is a straight line shot at the
// canvas. Nothing about the bristles is physical — where the ideal (rigid) tip
// would end up *behind* the canvas plane, that penetration depth becomes
// "squish", and squish drives dab size, dab opacity, the visual squash of the
// tip, and haptic strength. Pure math in, stroke parameters out.
//
// This module is deliberately engine-agnostic in spirit: one function, no
// scene-graph side effects, so it can be transcribed to Unity/C# verbatim.
// ─────────────────────────────────────────────────────────────────────────────

const _base = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * @param brushObj  Object3D whose origin is the bristle base (ferrule mouth)
 *                  and whose local -Z points along the bristles.
 * @param canvasMesh Plane mesh, local XY = surface, +Z faces the painter.
 * @param size      { width, height } of the canvas in meters.
 * @param out       Result object, reused to avoid per-frame allocation.
 * @param params    Dab-parameter preset (a BRUSH_TYPES entry); defaults to
 *                  the base BRUSH tuning.
 * @returns out = { contact, u, v, squish, radius, alpha }
 */
export function computeBrushContact(brushObj, canvasMesh, size, out, params = BRUSH) {
  brushObj.getWorldPosition(_base);
  brushObj.getWorldQuaternion(_quat);
  _dir.set(0, 0, -1).applyQuaternion(_quat);
  _tip.copy(_base).addScaledVector(_dir, params.bristleLength);

  // Into canvas-local space, where the surface is z=0 and the painter is at z>0
  canvasMesh.worldToLocal(_base);
  canvasMesh.worldToLocal(_tip);

  const halfW = size.width / 2;
  const halfH = size.height / 2;
  const margin = params.maxRadius;

  const touching =
    _tip.z < params.touchEpsilon &&
    _base.z > 0.015 && // base still in front: you can't paint through the canvas
    Math.abs(_tip.x) < halfW + margin &&
    Math.abs(_tip.y) < halfH + margin;

  if (!touching) {
    out.contact = false;
    out.squish = 0;
    return out;
  }

  const penetration = Math.max(0, params.touchEpsilon - _tip.z);
  const squish = Math.min(1, penetration / params.maxSquishDepth);
  const shaped = Math.pow(squish, params.radiusCurve);

  out.contact = true;
  out.u = _tip.x / size.width + 0.5;
  out.v = _tip.y / size.height + 0.5;
  out.squish = squish;
  out.radius = params.minRadius + (params.maxRadius - params.minRadius) * shaped;
  out.alpha = params.minAlpha + (params.maxAlpha - params.minAlpha) * squish;
  return out;
}

export function makeContactResult() {
  return { contact: false, u: 0, v: 0, squish: 0, radius: 0, alpha: 0 };
}
