import * as THREE from 'three';
import { toyMat, glossMat } from './toyStyle.js';

// Squeeze tubes: grab one and smack it against the canvas for a fat splat of
// its color. Same rig convention as the brush — origin at the nozzle base,
// nozzle extends along local -Z, body along +Z — so the same contact math
// works. Tubes are single-color and never run out (kid rules).

// Contact preset for computeBrushContact: the nozzle is short and stiff.
export const TUBE_PARAMS = {
  bristleLength: 0.035,
  touchEpsilon: 0.004,
  maxSquishDepth: 0.04,
  minRadius: 0.04,
  maxRadius: 0.06,
  minAlpha: 0.95,
  maxAlpha: 0.95,
  radiusCurve: 1,
};

export class PaintTube extends THREE.Group {
  constructor(hex) {
    super();
    this.name = 'paintTube';
    this.hex = hex;
    this.anim = 0;

    const cream = toyMat('#fdf8ee');
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.015, 0.035, 14), cream);
    nozzle.geometry.rotateX(Math.PI / 2);
    nozzle.geometry.translate(0, 0, -0.0175);
    this.add(nozzle);
    const nozzleTip = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 10, 8), glossMat(hex));
    nozzleTip.position.z = -0.035;
    this.add(nozzleTip);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.005, 8, 16), cream);
    collar.position.z = 0;
    this.add(collar);

    // Fat colored body, squashed flat at the crimped end
    this.body = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.11, 16), toyMat(hex));
    this.body.geometry.rotateX(-Math.PI / 2);
    this.body.geometry.translate(0, 0, 0.058);
    this.add(this.body);
    const crimp = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.011, 0.018), toyMat(hex));
    crimp.position.z = 0.12;
    this.add(crimp);

    this.userData.grabbable = true;
    this.userData.snapToHand = true;
    this.userData.tube = true;
  }

  /** Squash-pulse when a splat fires. */
  squirt() {
    this.anim = 1;
  }

  update(dt) {
    if (this.anim > 0) {
      this.anim = Math.max(0, this.anim - dt * 5);
      const squeeze = Math.sin(this.anim * Math.PI) * 0.3;
      this.body.scale.set(1 + squeeze, 1 + squeeze, 1 - squeeze * 0.5);
    }
  }
}
