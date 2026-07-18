import * as THREE from 'three';
import { PAINT_COLORS, ROOM } from './constants.js';

// Candy palette: two rows of glossy gumdrop blobs on a wooden tray. Dipping is
// proximity-based — touch a blob with the brush tip and it squash-bounces,
// the brush takes the color. No buttons, no menus. Kid rules.

const BLOB_RADIUS = 0.026;
const DIP_RADIUS = BLOB_RADIUS + 0.018;

export class Palette extends THREE.Group {
  constructor() {
    super();
    this.name = 'palette';
    this.wells = [];

    const trayMat = new THREE.MeshToonMaterial({ color: ROOM.easelWood });
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.024, 0.16), trayMat);
    tray.geometry.translate(0, -0.012, 0);
    this.add(tray);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.014), trayMat);
    lip.position.set(0, 0.003, 0.085);
    this.add(lip);

    const perRow = Math.ceil(PAINT_COLORS.length / 2);
    PAINT_COLORS.forEach((hex, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const blobMat = new THREE.MeshPhongMaterial({
        color: hex,
        shininess: 90,
        specular: new THREE.Color('#ffffff'),
      });
      const blob = new THREE.Mesh(new THREE.SphereGeometry(BLOB_RADIUS, 18, 14), blobMat);
      blob.scale.set(1, 0.62, 1);
      blob.position.set(
        (col - (perRow - 1) / 2) * 0.1,
        0.008,
        (row - 0.5) * 0.072
      );
      this.add(blob);
      this.wells.push({ mesh: blob, hex, bounce: 0 });
    });

    this._tipWorld = new THREE.Vector3();
    this._blobWorld = new THREE.Vector3();
  }

  /** Returns a hex color if the given world-space tip position dips a blob. */
  tryDip(tipWorld) {
    for (const well of this.wells) {
      well.mesh.getWorldPosition(this._blobWorld);
      if (tipWorld.distanceTo(this._blobWorld) < DIP_RADIUS) {
        well.bounce = 1;
        return well.hex;
      }
    }
    return null;
  }

  update(dt) {
    for (const well of this.wells) {
      if (well.bounce > 0) {
        well.bounce = Math.max(0, well.bounce - dt * 3);
        // Squash-and-stretch: dip → flatten, then wobble back up
        const b = well.bounce;
        const wobble = Math.sin(b * Math.PI * 3) * 0.25 * b;
        well.mesh.scale.set(1 + wobble, 0.62 * (1 - wobble), 1 + wobble);
      }
    }
  }
}
