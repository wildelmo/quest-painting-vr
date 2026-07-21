import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROOM, CANVAS } from './constants.js';
import { toyMat, glossMat, knob } from './toyStyle.js';

// The art cart: a chunky side table to the easel's right that carries the
// rest of the kit — pots for the watercolor and marker brushes, the water
// cup for washing, and a row of squeeze tubes standing nozzle-up.

const TABLE_TOP = 0.625;
const WATER_Y = TABLE_TOP + 0.105; // water meniscus height

export class SideTable extends THREE.Group {
  constructor() {
    super();
    this.name = 'sideTable';
    this.waterBounce = 0;

    const wood = toyMat(ROOM.easelWood);
    const woodDark = toyMat(ROOM.easelWoodDark);
    const cream = toyMat(ROOM.trim);

    const top = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.05, 0.44, 4, 0.02), wood);
    top.position.y = 0.6;
    this.add(top);
    for (const [x, z] of [[-0.24, -0.15], [0.24, -0.15], [-0.24, 0.15], [0.24, 0.15]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.56, 14), woodDark);
      leg.position.set(x, 0.3, z);
      this.add(leg);
      const foot = knob(0.042, woodDark, x, 0.035, z);
      foot.scale.set(1.1, 0.65, 1.1);
      this.add(foot);
    }
    this.add(knob(0.035, woodDark, -0.28, 0.6, 0.19));
    this.add(knob(0.035, woodDark, 0.28, 0.6, 0.19));

    // Brush pots (homes for the watercolor + marker brushes)
    this.brushHomes = [];
    const potColors = ['#18b4ff', '#1fd75c'];
    potColors.forEach((hex, i) => {
      const x = -0.17 + i * 0.2;
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.042, 0.1, 18, 1, true),
        toyMat(hex, { side: THREE.DoubleSide })
      );
      pot.position.set(x, TABLE_TOP + 0.05, -0.12);
      this.add(pot);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 10, 20), cream);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, TABLE_TOP + 0.1, -0.12);
      this.add(rim);
      const home = new THREE.Group();
      home.position.set(x, TABLE_TOP + 0.13, -0.12);
      home.rotation.x = Math.PI / 2.3;
      this.add(home);
      this.brushHomes.push(home);
    });

    // Water cup: dunk any brush to wash it back to clean paper color
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.052, 0.11, 20, 1, true),
      toyMat('#fdf8ee', { side: THREE.DoubleSide })
    );
    cup.position.set(0.21, TABLE_TOP + 0.055, -0.06);
    this.add(cup);
    const cupBand = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.03, 20), toyMat('#18b4ff'));
    cupBand.position.set(0.21, TABLE_TOP + 0.045, -0.06);
    this.add(cupBand);
    const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.008, 10, 20), cream);
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.set(0.21, TABLE_TOP + 0.11, -0.06);
    this.add(cupRim);
    this.water = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 20, 12),
      glossMat('#4fc7ff', { emissive: new THREE.Color('#4fc7ff').multiplyScalar(0.15), transparent: true, opacity: 0.9 })
    );
    this.water.scale.set(1, 0.3, 1);
    this.water.position.set(0.21, WATER_Y, -0.06);
    this.add(this.water);

    // Squeeze-tube parking spots, front row, standing nozzle-up with a lean
    this.tubeHomes = [];
    [-0.2, -0.08, 0.04, 0.16].forEach((x, i) => {
      const home = new THREE.Group();
      home.position.set(x, TABLE_TOP + 0.118, 0.14);
      home.rotation.x = Math.PI / 2;
      home.rotation.z = (i % 2 ? 1 : -1) * 0.08;
      this.add(home);
      this.tubeHomes.push(home);
    });

    this._waterWorld = new THREE.Vector3();
  }

  /** True if the given world point is dunked in the wash water. */
  isWashing(tipWorld) {
    this.water.getWorldPosition(this._waterWorld);
    return tipWorld.distanceTo(this._waterWorld) < 0.075;
  }

  splashWater() {
    this.waterBounce = 1;
  }

  update(dt) {
    if (this.waterBounce > 0) {
      this.waterBounce = Math.max(0, this.waterBounce - dt * 2);
      const b = this.waterBounce;
      const slosh = Math.sin(b * Math.PI * 3.5) * b;
      this.water.scale.set(1 + slosh * 0.25, 0.3 * (1 - slosh * 0.5), 1 + slosh * 0.25);
      this.water.position.y = WATER_Y - slosh * 0.015;
      this.water.rotation.z = slosh * 0.2;
    }
  }
}

/** The color a washed brush paints with: clean water on paper. */
export const WASH_COLOR = CANVAS.background;
