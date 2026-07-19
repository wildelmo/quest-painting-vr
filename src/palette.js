import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PAINT_COLORS, ROOM } from './constants.js';
import { toyMat, glossMat } from './toyStyle.js';

// Sloshy paint buckets: two rows of fat little pots on a rounded tray. Each
// bucket is cream with a candy label band in its color, a glossy bulging
// paint surface proud of the rim, and a drip running down the side. Dipping
// is proximity-based — poke the brush into the paint and it sloshes, the
// bucket squash-bounces, the brush takes the color. No buttons, no menus.

const BUCKET_R = 0.036;       // rim radius
const DIP_RADIUS = 0.055;     // how close the tip must get to the paint surface
const PAINT_REST_Y = 0.078;   // paint meniscus height above bucket base

export class Palette extends THREE.Group {
  constructor() {
    super();
    this.name = 'palette';
    this.wells = [];

    const tray = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.04, 0.24, 4, 0.015), toyMat(ROOM.trim));
    tray.position.y = 0.02;
    this.add(tray);

    const creamMat = toyMat('#fdf8ee');
    const bodyGeo = new THREE.CylinderGeometry(0.034, 0.029, 0.075, 16);
    const bandGeo = new THREE.CylinderGeometry(0.0365, 0.0365, 0.028, 16);
    const rimGeo = new THREE.TorusGeometry(BUCKET_R - 0.003, 0.006, 10, 18);
    const paintGeo = new THREE.SphereGeometry(0.033, 18, 12);
    const dripGeo = new THREE.SphereGeometry(0.011, 10, 8);

    const perRow = Math.ceil(PAINT_COLORS.length / 2);
    PAINT_COLORS.forEach((hex, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;

      const bucket = new THREE.Group();
      bucket.position.set((col - (perRow - 1) / 2) * 0.13, 0.04, (row - 0.5) * 0.115);
      this.add(bucket);

      const body = new THREE.Mesh(bodyGeo, creamMat);
      body.position.y = 0.0375;
      bucket.add(body);

      const band = new THREE.Mesh(bandGeo, toyMat(hex));
      band.position.y = 0.034;
      bucket.add(band);

      const rim = new THREE.Mesh(rimGeo, creamMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.073;
      bucket.add(rim);

      // Wet paint: glossy, slightly emissive so it reads candy-bright, bulging
      // above the rim like an overfull bucket
      const paintMat = glossMat(hex, {
        emissive: new THREE.Color(hex).multiplyScalar(0.22),
      });
      const paint = new THREE.Mesh(paintGeo, paintMat);
      paint.scale.set(1, 0.45, 1);
      paint.position.y = PAINT_REST_Y;
      bucket.add(paint);

      // A drip down the side, angled differently per bucket so the shelf
      // doesn't look machine-stamped
      const a = (i * 2.4) % (Math.PI * 2);
      const drip = new THREE.Mesh(dripGeo, paintMat);
      drip.position.set(Math.sin(a) * 0.033, 0.052, Math.cos(a) * 0.033);
      drip.scale.set(0.55, 1.7, 0.55);
      bucket.add(drip);

      this.wells.push({ mesh: bucket, paint, hex, bounce: 0 });
    });

    this._tipWorld = new THREE.Vector3();
    this._paintWorld = new THREE.Vector3();
  }

  /** Returns a hex color if the given world-space tip position dips a bucket. */
  tryDip(tipWorld) {
    for (const well of this.wells) {
      well.paint.getWorldPosition(this._paintWorld);
      if (tipWorld.distanceTo(this._paintWorld) < DIP_RADIUS) {
        well.bounce = 1;
        return well.hex;
      }
    }
    return null;
  }

  update(dt) {
    for (const well of this.wells) {
      if (well.bounce > 0) {
        well.bounce = Math.max(0, well.bounce - dt * 2.2);
        const b = well.bounce;
        // Slosh: the paint surface dunks, wobbles back up, and tilts side to
        // side; the whole bucket squash-bounces underneath it
        const slosh = Math.sin(b * Math.PI * 3.5) * b;
        well.paint.scale.set(1 + slosh * 0.35, 0.45 * (1 - slosh * 0.55), 1 + slosh * 0.35);
        well.paint.position.y = PAINT_REST_Y - slosh * 0.012;
        well.paint.rotation.z = slosh * 0.28;
        well.paint.rotation.x = Math.sin(b * Math.PI * 2.3) * b * 0.2;
        const squash = Math.sin(b * Math.PI) * b * 0.12;
        well.mesh.scale.set(1 + squash, 1 - squash, 1 + squash);
      }
    }
  }
}
