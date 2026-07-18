import * as THREE from 'three';
import { BRUSH, ROOM } from './constants.js';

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

    // Chunky cartoon handle: red with pink stripes, like the reference easel pole
    const handleMat = new THREE.MeshToonMaterial({ color: ROOM.accentRed });
    const stripeMat = new THREE.MeshToonMaterial({ color: ROOM.accentPink });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.17, 16), handleMat);
    handle.geometry.rotateX(-Math.PI / 2);
    handle.geometry.translate(0, 0, 0.115);
    this.add(handle);
    for (const z of [0.07, 0.115, 0.16]) {
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.018, 16), stripeMat);
      stripe.geometry.rotateX(-Math.PI / 2);
      stripe.position.z = z;
      this.add(stripe);
    }
    const butt = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), handleMat);
    butt.position.z = 0.2;
    this.add(butt);

    const ferrule = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.014, 0.03, 16),
      new THREE.MeshToonMaterial({ color: '#f2c14e' })
    );
    ferrule.geometry.rotateX(-Math.PI / 2);
    ferrule.geometry.translate(0, 0, 0.015);
    this.add(ferrule);

    // Bristle tip — shows the loaded paint color across the whole tip so kids
    // always know what they're about to get
    this.tipMaterial = new THREE.MeshToonMaterial({ color: this.color });
    this.tipGroup = new THREE.Group();
    const bristles = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.0125, BRUSH.bristleLength * 0.85, 14),
      this.tipMaterial
    );
    bristles.geometry.rotateX(-Math.PI / 2);
    bristles.geometry.translate(0, 0, -(BRUSH.bristleLength * 0.85) / 2);
    this.tipGroup.add(bristles);
    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), this.tipMaterial);
    tipCap.position.z = -BRUSH.bristleLength * 0.88;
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
