import * as THREE from 'three';
import { CANVAS, ROOM } from './constants.js';
import { PaintSurface } from './paintSurface.js';
import { Palette } from './palette.js';

// The easel assembly: A-frame legs in blond wood, the paintable canvas, the
// candy palette tray, a brush rest, and one big irresistible green button that
// peels a print off the canvas. The red-striped mast is the loud accent from
// the reference image.

export class Easel extends THREE.Group {
  constructor(renderer) {
    super();
    this.name = 'easel';

    const wood = new THREE.MeshToonMaterial({ color: ROOM.easelWood });
    const woodDark = new THREE.MeshToonMaterial({ color: '#c08849' });

    // A-frame legs
    const legGeo = new THREE.BoxGeometry(0.05, 1.7, 0.05);
    for (const [x, tilt] of [[-0.36, 0.13], [0.36, -0.13]]) {
      const leg = new THREE.Mesh(legGeo, wood);
      leg.position.set(x, 0.85, 0);
      leg.rotation.z = tilt;
      this.add(leg);
    }
    const backLeg = new THREE.Mesh(legGeo, woodDark);
    backLeg.position.set(0, 0.85, -0.3);
    backLeg.rotation.x = -0.35;
    this.add(backLeg);

    // Red-striped mast (the accent pole)
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 1.9, 12),
      new THREE.MeshToonMaterial({ color: ROOM.accentRed })
    );
    mast.position.set(0.5, 0.95, -0.06);
    this.add(mast);
    for (const y of [0.5, 0.95, 1.4]) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.09, 12),
        new THREE.MeshToonMaterial({ color: ROOM.accentPink })
      );
      band.position.set(0.5, y, -0.06);
      this.add(band);
    }

    // Canvas board + frame. Kid height: center ~1.25m.
    this.paintSurface = new PaintSurface(renderer);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(CANVAS.width + 0.06, CANVAS.height + 0.06, 0.035),
      new THREE.MeshToonMaterial({ color: ROOM.trim })
    );
    frame.position.set(0, 1.25, 0.03);
    this.add(frame);

    this.canvasMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.width, CANVAS.height),
      new THREE.MeshBasicMaterial({ map: this.paintSurface.texture })
    );
    this.canvasMesh.position.set(0, 1.25, 0.049);
    this.add(this.canvasMesh);

    // Palette tray at kid-reach height, tilted slightly toward the painter
    this.palette = new Palette();
    this.palette.position.set(0, 0.92, 0.14);
    this.palette.rotation.x = 0.18;
    this.add(this.palette);

    // Brush rest: a little cup on the tray's right
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.026, 0.07, 14, 1, true),
      new THREE.MeshToonMaterial({ color: ROOM.accentPink, side: THREE.DoubleSide })
    );
    cup.position.set(0.34, 0.95, 0.22);
    this.add(cup);
    this.brushHome = new THREE.Group();
    this.brushHome.position.set(0.34, 1.0, 0.22);
    this.brushHome.rotation.x = Math.PI / 2.3; // handle up, bristles in the cup
    this.add(this.brushHome);

    // The big green PRINT button — chunky, glossy, begging to be smooshed
    this.buttonBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 0.03, 20),
      new THREE.MeshToonMaterial({ color: ROOM.trim })
    );
    this.buttonBase.position.set(-0.38, 0.94, 0.16);
    this.add(this.buttonBase);
    this.button = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.035, 20),
      new THREE.MeshPhongMaterial({ color: '#34c759', shininess: 80 })
    );
    this.button.position.set(-0.38, 0.965, 0.16);
    this.add(this.button);
    this.buttonAnim = 0;

    this._buttonWorld = new THREE.Vector3();
  }

  /** True if the given world point is pressing the print button. */
  isPressingButton(worldPos) {
    this.button.getWorldPosition(this._buttonWorld);
    return worldPos.distanceTo(this._buttonWorld) < 0.075;
  }

  pressButton() {
    this.buttonAnim = 1;
  }

  update(dt) {
    this.palette.update(dt);
    if (this.buttonAnim > 0) {
      this.buttonAnim = Math.max(0, this.buttonAnim - dt * 4);
      const down = Math.sin(this.buttonAnim * Math.PI) * 0.018;
      this.button.position.y = 0.965 - down;
    }
  }
}
