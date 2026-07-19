import * as THREE from 'three';
import { BRUSH, ROOM } from './constants.js';
import { toyMat } from './toyStyle.js';

// ─────────────────────────────────────────────────────────────────────────────
// The visible brush. Origin = bristle base (ferrule mouth), bristles extend
// along local -Z, handle extends +Z. Two pieces of theater sell the feel:
//   1. contact squish — tip squashes along Z and flares out, driven by the
//      math model's squish value (this is the haptic substitute)
//   2. idle jiggle — a spring-damped lag on the tip while waving it around,
//      which makes the bristles read as gooey/wet
// ─────────────────────────────────────────────────────────────────────────────

const _idealTip = new THREE.Vector3();
const _springDir = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _force = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _ideal = new THREE.Vector3(0, 0, -1);

export class Brush extends THREE.Group {
  constructor() {
    super();
    this.name = 'brush';
    this.color = new THREE.Color('#ff3b30');

    // Chunky cartoon handle: fat, red with pink stripes, big ball on the butt —
    // proportioned like a toy, not a real brush
    const handleMat = toyMat(ROOM.accentRed);
    const stripeMat = toyMat(ROOM.accentPink);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.025, 0.18, 18), handleMat);
    handle.geometry.rotateX(-Math.PI / 2);
    handle.geometry.translate(0, 0, 0.12);
    this.add(handle);
    for (const z of [0.075, 0.125, 0.175]) {
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.0255, 0.026, 18), stripeMat);
      stripe.geometry.rotateX(-Math.PI / 2);
      stripe.position.z = z;
      this.add(stripe);
    }
    const butt = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10), handleMat);
    butt.position.z = 0.215;
    this.add(butt);

    const gold = toyMat('#f2c14e');
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.035, 18), gold);
    ferrule.geometry.rotateX(-Math.PI / 2);
    ferrule.geometry.translate(0, 0, 0.0175);
    this.add(ferrule);
    const ferruleRim = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.004, 8, 18), gold);
    ferruleRim.position.z = 0.002;
    this.add(ferruleRim);

    // Bristle tip — shows the loaded paint color across the whole tip so kids
    // always know what they're about to get
    this.tipMaterial = toyMat(this.color);
    this.tipGroup = new THREE.Group();
    const bristles = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.017, BRUSH.bristleLength * 0.85, 16),
      this.tipMaterial
    );
    bristles.geometry.rotateX(-Math.PI / 2);
    bristles.geometry.translate(0, 0, -(BRUSH.bristleLength * 0.85) / 2);
    this.tipGroup.add(bristles);
    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), this.tipMaterial);
    tipCap.position.z = -BRUSH.bristleLength * 0.87;
    this.tipGroup.add(tipCap);
    this.add(this.tipGroup);

    // Jiggle spring state (world space)
    this.springPos = new THREE.Vector3();
    this.springVel = new THREE.Vector3();
    this.springInit = false;
    this.smoothedSquish = 0;
  }

  setColor(hex) {
    this.color.set(hex);
    this.tipMaterial.color.set(hex);
  }

  /** Call every frame. squish > 0 means the math model says we're on canvas. */
  update(dt, squish) {
    // Smooth the squish a touch so the squash doesn't pop frame to frame
    this.smoothedSquish += (squish - this.smoothedSquish) * Math.min(1, dt * 25);
    const s = this.smoothedSquish;

    this.getWorldPosition(_idealTip);
    this.getWorldQuaternion(_quat);
    _springDir.set(0, 0, -1).applyQuaternion(_quat);
    _idealTip.addScaledVector(_springDir, BRUSH.bristleLength);

    if (!this.springInit) {
      this.springPos.copy(_idealTip);
      this.springInit = true;
    }

    if (s > 0.02) {
      // On canvas: squash + flare, no jiggle
      this.tipGroup.quaternion.identity();
      this.tipGroup.scale.set(
        1 + BRUSH.flareAmount * s,
        1 + BRUSH.flareAmount * s,
        Math.max(0.2, 1 - BRUSH.squashAmount * s)
      );
      this.springPos.copy(_idealTip);
      this.springVel.set(0, 0, 0);
      return;
    }

    // Free in the air: spring-damped tip lag → gooey wobble
    _force.subVectors(_idealTip, this.springPos).multiplyScalar(BRUSH.jiggleStiffness);
    _force.addScaledVector(this.springVel, -BRUSH.jiggleDamping);
    this.springVel.addScaledVector(_force, dt);
    this.springPos.addScaledVector(this.springVel, dt);

    // Point the visual tip at the lagging spring position, clamped
    _localDir.copy(this.springPos);
    this.worldToLocal(_localDir);
    if (_localDir.lengthSq() > 1e-8) {
      _localDir.normalize();
      let angle = _ideal.angleTo(_localDir);
      if (angle > BRUSH.jiggleMaxAngle) {
        _localDir.lerp(_ideal, 1 - BRUSH.jiggleMaxAngle / angle).normalize();
      }
      this.tipGroup.quaternion.setFromUnitVectors(_ideal, _localDir);
    }
    this.tipGroup.scale.set(1, 1, 1);
  }
}
