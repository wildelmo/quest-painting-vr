import * as THREE from 'three';
import { BRUSH, BRUSH_TYPES } from './constants.js';
import { toyMat } from './toyStyle.js';

// ─────────────────────────────────────────────────────────────────────────────
// The visible brushes. Origin = bristle base (ferrule mouth), bristles extend
// along local -Z, handle extends +Z. Three paint types share the same rig but
// wear different bodies:
//   round      — the red/pink striped all-rounder
//   watercolor — fat blue mop, lays big feathered washes
//   marker     — chunky green chisel, dense crisp lines
// Two pieces of theater sell the feel on all of them:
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
  constructor(type = 'round') {
    super();
    this.name = `brush-${type}`;
    this.type = type;
    this.params = BRUSH_TYPES[type];
    this.color = new THREE.Color(this.params.handleColor);

    const handleMat = toyMat(this.params.handleColor);
    const stripeMat = toyMat(this.params.stripeColor);

    if (type === 'marker') {
      // Fat marker body with a colored cap band at the back
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.15, 18), handleMat);
      body.geometry.rotateX(-Math.PI / 2);
      body.geometry.translate(0, 0, 0.095);
      this.add(body);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.045, 18), stripeMat);
      cap.geometry.rotateX(-Math.PI / 2);
      cap.position.z = 0.185;
      this.add(cap);
      const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10), stripeMat);
      capDome.scale.z = 0.55;
      capDome.position.z = 0.207;
      this.add(capDome);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.03, 18), stripeMat);
      collar.geometry.rotateX(-Math.PI / 2);
      collar.geometry.translate(0, 0, 0.008);
      this.add(collar);
    } else {
      // Wooden-handle brushes: fat handle, stripes, ball butt, gold ferrule
      const fat = type === 'watercolor' ? 1.15 : 1;
      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.021 * fat, 0.025 * fat, 0.18, 18), handleMat
      );
      handle.geometry.rotateX(-Math.PI / 2);
      handle.geometry.translate(0, 0, 0.12);
      this.add(handle);
      for (const z of [0.075, 0.125, 0.175]) {
        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0255 * fat, 0.0255 * fat, 0.026, 18), stripeMat
        );
        stripe.geometry.rotateX(-Math.PI / 2);
        stripe.position.z = z;
        this.add(stripe);
      }
      const butt = new THREE.Mesh(new THREE.SphereGeometry(0.028 * fat, 14, 10), handleMat);
      butt.position.z = 0.215;
      this.add(butt);

      const metal = toyMat(type === 'watercolor' ? '#cfd4da' : '#f2c14e');
      const ferrule = new THREE.Mesh(
        new THREE.CylinderGeometry(0.017 * fat, 0.021 * fat, 0.035, 18), metal
      );
      ferrule.geometry.rotateX(-Math.PI / 2);
      ferrule.geometry.translate(0, 0, 0.0175);
      this.add(ferrule);
      const ferruleRim = new THREE.Mesh(new THREE.TorusGeometry(0.017 * fat, 0.004, 8, 18), metal);
      ferruleRim.position.z = 0.002;
      this.add(ferruleRim);
    }

    // Bristle tip — shows the loaded paint color across the whole tip so kids
    // always know what they're about to get
    const len = this.params.bristleLength;
    this.tipMaterial = toyMat(this.color);
    this.tipGroup = new THREE.Group();
    if (type === 'watercolor') {
      // Big soft mop: rounded and blobby
      const mop = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), this.tipMaterial);
      mop.scale.set(1, 1, len / 0.02 / 2 + 0.6);
      mop.position.z = -len * 0.45;
      this.tipGroup.add(mop);
    } else {
      const baseR = type === 'marker' ? 0.019 : 0.017;
      const tipR = type === 'marker' ? 0.009 : 0.006;
      const bristles = new THREE.Mesh(
        new THREE.CylinderGeometry(tipR, baseR, len * 0.85, 16), this.tipMaterial
      );
      bristles.geometry.rotateX(-Math.PI / 2);
      bristles.geometry.translate(0, 0, -(len * 0.85) / 2);
      this.tipGroup.add(bristles);
      const tipCap = new THREE.Mesh(
        new THREE.SphereGeometry(type === 'marker' ? 0.0095 : 0.008, 12, 8), this.tipMaterial
      );
      tipCap.position.z = -len * 0.87;
      this.tipGroup.add(tipCap);
    }
    this.add(this.tipGroup);

    // Jiggle spring state (world space)
    this.springPos = new THREE.Vector3();
    this.springVel = new THREE.Vector3();
    this.springInit = false;
    this.smoothedSquish = 0;

    // Per-brush stroke state, owned here so two hands can paint at once
    this.stroke = { lastUV: { u: 0, v: 0 }, wasPainting: false };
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
    const p = this.params;

    this.getWorldPosition(_idealTip);
    this.getWorldQuaternion(_quat);
    _springDir.set(0, 0, -1).applyQuaternion(_quat);
    _idealTip.addScaledVector(_springDir, p.bristleLength);

    if (!this.springInit) {
      this.springPos.copy(_idealTip);
      this.springInit = true;
    }

    if (s > 0.02) {
      // On canvas: squash + flare, no jiggle
      this.tipGroup.quaternion.identity();
      this.tipGroup.scale.set(
        1 + p.flareAmount * s,
        1 + p.flareAmount * s,
        Math.max(0.2, 1 - p.squashAmount * s)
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
