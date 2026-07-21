import * as THREE from 'three';
import { ROOM } from './constants.js';
import { toyMat, glossMat, knob } from './toyStyle.js';

// The flood bucket: a big chunky floor bucket that always holds the brush's
// current color. Smack the brush into it and the whole canvas floods with
// that color — Owlchemy's playtest-backed "fresh start" mechanic, done as a
// physical prop instead of a slider. No UI, no confirm dialog: the bucket
// lives on the floor away from the canvas, so dunking it is always deliberate.

const PAINT_Y = 0.235; // paint meniscus height above the floor

export class FloodBucket extends THREE.Group {
  constructor(initialHex) {
    super();
    this.name = 'floodBucket';
    this.bounce = 0;

    const cream = toyMat(ROOM.trim);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.105, 0.22, 22), cream);
    body.position.y = 0.11;
    this.add(body);

    this.bandMat = toyMat(initialHex);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.134, 0.134, 0.075, 22), this.bandMat);
    band.position.y = 0.1;
    this.add(band);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.126, 0.014, 12, 24), cream);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.22;
    this.add(rim);

    // Wooden arch handle with ball ends
    const wood = toyMat(ROOM.easelWoodDark);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.011, 8, 24, Math.PI), wood);
    handle.position.y = 0.22;
    this.add(handle);
    this.add(knob(0.02, wood, -0.135, 0.22, 0));
    this.add(knob(0.02, wood, 0.135, 0.22, 0));

    // The paint itself: glossy, slightly emissive, bulging over the rim
    this.paintMat = glossMat(initialHex);
    this.paint = new THREE.Mesh(new THREE.SphereGeometry(0.122, 24, 14), this.paintMat);
    this.paint.scale.set(1, 0.3, 1);
    this.paint.position.y = PAINT_Y;
    this.add(this.paint);

    // Drips down the side, in the paint color
    this.dripMat = this.paintMat;
    for (const a of [0.7, 2.6, 4.4]) {
      const drip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), this.paintMat);
      drip.position.set(Math.sin(a) * 0.124, 0.17, Math.cos(a) * 0.124);
      drip.scale.set(0.55, 1.9, 0.55);
      this.add(drip);
    }

    this.setColor(initialHex);
    this._paintWorld = new THREE.Vector3();
  }

  /** Mirror the brush's loaded color. */
  setColor(hex) {
    this.bandMat.color.set(hex);
    this.paintMat.color.set(hex);
    this.paintMat.emissive.set(hex).multiplyScalar(0.22);
  }

  /** True if the given world point is dunking into the paint. */
  isDunking(worldPos) {
    this.paint.getWorldPosition(this._paintWorld);
    return worldPos.distanceTo(this._paintWorld) < 0.15;
  }

  splash() {
    this.bounce = 1;
  }

  update(dt) {
    if (this.bounce > 0) {
      this.bounce = Math.max(0, this.bounce - dt * 1.8);
      const b = this.bounce;
      // Big sloppy slosh: the paint surface dunks and wobbles, the bucket
      // squash-bounces under it
      const slosh = Math.sin(b * Math.PI * 3.2) * b;
      this.paint.scale.set(1 + slosh * 0.3, 0.3 * (1 - slosh * 0.5), 1 + slosh * 0.3);
      this.paint.position.y = PAINT_Y - slosh * 0.03;
      this.paint.rotation.z = slosh * 0.22;
      this.paint.rotation.x = Math.sin(b * Math.PI * 2.1) * b * 0.16;
      const squash = Math.sin(b * Math.PI) * b * 0.08;
      this.scale.set(1 + squash, 1 - squash, 1 + squash);
    }
  }
}
