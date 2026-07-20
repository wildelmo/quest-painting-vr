import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CANVAS, ROOM } from './constants.js';
import { PaintSurface } from './paintSurface.js';
import { Palette } from './palette.js';
import { toyMat, glossMat, knob, shadowBlob } from './toyStyle.js';

// The easel assembly, Owlchemy-proportioned: nothing thinner than a wrist.
// Fat rounded A-frame legs with ball feet, big knobs at every joint, a wide
// workbench shelf carrying the paint buckets, a thick beveled canvas frame
// held by a clamp knob, the red-striped mast with a ball finial, and one big
// mushroom-dome PRINT button.

export class Easel extends THREE.Group {
  constructor(renderer) {
    super();
    this.name = 'easel';

    const wood = toyMat(ROOM.easelWood);
    const woodDark = toyMat(ROOM.easelWoodDark);
    const red = toyMat(ROOM.accentRed);
    const pink = toyMat(ROOM.accentPink);
    const cream = toyMat(ROOM.trim);

    // Fat A-frame front legs + squashed ball feet
    const legGeo = new RoundedBoxGeometry(0.09, 1.78, 0.09, 4, 0.032);
    for (const [x, tilt] of [[-0.46, 0.13], [0.46, -0.13]]) {
      const leg = new THREE.Mesh(legGeo, wood);
      leg.position.set(x, 0.88, 0);
      leg.rotation.z = tilt;
      this.add(leg);
      const foot = knob(0.06, woodDark, x + Math.sign(x) * 0.115, 0.045, 0);
      foot.scale.set(1.1, 0.62, 1.1);
      this.add(foot);
    }
    // Back leg, same heft
    const backLeg = new THREE.Mesh(legGeo, woodDark);
    backLeg.position.set(0, 0.86, -0.32);
    backLeg.rotation.x = -0.35;
    this.add(backLeg);
    const backFoot = knob(0.06, woodDark, 0, 0.045, -0.62);
    backFoot.scale.set(1.1, 0.62, 1.1);
    this.add(backFoot);

    // Top beam where the legs meet, with big joint knobs on each end
    const beam = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.1, 0.12, 4, 0.035), wood);
    beam.position.set(0, 1.74, 0);
    this.add(beam);
    this.add(knob(0.055, woodDark, -0.36, 1.74, 0.065));
    this.add(knob(0.055, woodDark, 0.36, 1.74, 0.065));

    // Red-striped mast with a ball finial (the loud accent pole)
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.95, 18), red);
    mast.position.set(0.58, 0.975, -0.08);
    this.add(mast);
    for (const y of [0.45, 0.95, 1.45]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.14, 18), pink);
      band.position.set(0.58, y, -0.08);
      this.add(band);
    }
    this.add(knob(0.085, red, 0.58, 2.0, -0.08));

    // Thick beveled canvas frame + the paintable canvas. Kid height: ~1.25m.
    this.paintSurface = new PaintSurface(renderer);
    const frame = new THREE.Mesh(
      new RoundedBoxGeometry(CANVAS.width + 0.14, CANVAS.height + 0.14, 0.07, 3, 0.025),
      cream
    );
    frame.position.set(0, 1.25, 0.02);
    this.add(frame);

    this.canvasMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.width, CANVAS.height),
      new THREE.MeshBasicMaterial({ map: this.paintSurface.texture })
    );
    this.canvasMesh.position.set(0, 1.25, 0.057);
    this.add(this.canvasMesh);

    // Clamp holding the canvas from above: fat stem + big red ball knob
    const clampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 12), cream);
    clampStem.position.set(0, 1.6, 0.02);
    this.add(clampStem);
    this.add(knob(0.042, red, 0, 1.68, 0.02));

    // Workbench shelf: wide rounded slab with a fat front lip and corner knobs
    const shelf = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.055, 0.34, 4, 0.02), wood);
    shelf.position.set(0, 0.9, 0.15);
    this.add(shelf);
    const lip = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.065, 0.03, 4, 0.012), woodDark);
    lip.position.set(0, 0.93, 0.315);
    this.add(lip);
    this.add(knob(0.04, woodDark, -0.5, 0.9, 0.3));
    this.add(knob(0.04, woodDark, 0.5, 0.9, 0.3));

    // Paint buckets live on the shelf, flat (sloshy paint stays believable)
    this.palette = new Palette();
    this.palette.position.set(0, 0.928, 0.13);
    this.add(this.palette);

    // Brush home: a chunky pink pot at the shelf's right end
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.042, 0.1, 18, 1, true),
      toyMat(ROOM.accentPink, { side: THREE.DoubleSide })
    );
    pot.position.set(0.44, 0.98, 0.23);
    this.add(pot);
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 10, 20), cream);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.set(0.44, 1.03, 0.23);
    this.add(potRim);
    this.brushHome = new THREE.Group();
    this.brushHome.position.set(0.44, 1.06, 0.23);
    this.brushHome.rotation.x = Math.PI / 2.3; // handle up, bristles in the pot
    this.add(this.brushHome);

    // The big green PRINT button — a proper mushroom dome begging to be smooshed
    this.buttonBase = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.045, 24), cream);
    this.buttonBase.position.set(-0.42, 0.95, 0.2);
    this.add(this.buttonBase);
    this.button = new THREE.Mesh(new THREE.SphereGeometry(0.078, 24, 16), glossMat('#1fd75c'));
    this.button.scale.set(1, 0.6, 1);
    this._buttonRestY = 0.985;
    this.button.position.set(-0.42, this._buttonRestY, 0.2);
    this.add(this.button);
    this.buttonAnim = 0;

    // Contact-shadow blobs so the easel touches the ground instead of floating
    // (§6 / §7 #2). Positioned under where the feet ACTUALLY render — the feet
    // are known to be mis-placed (Phase-1 bug), so these match the current foot
    // x/z above (front feet at x±0.575, z0; back foot at 0,-0.62), NOT the ideal
    // leg-base positions. The easel stands on the rug (y≈0.004), so the blobs
    // sit at y≈0.006 to clear it; depthWrite is off so there's no z-fighting.
    const pool = shadowBlob(0.62, 0.16); // faint pool tying the whole footprint down
    pool.position.set(0, 0.005, -0.2);
    this.add(pool);
    for (const [bx, bz] of [[-0.575, 0], [0.575, 0], [0, -0.62]]) {
      const blob = shadowBlob(0.12, 0.4); // one soft, darker blob under each foot
      blob.position.set(bx, 0.006, bz);
      this.add(blob);
    }

    this._buttonWorld = new THREE.Vector3();
  }

  /** True if the given world point is pressing the print button. */
  isPressingButton(worldPos) {
    this.button.getWorldPosition(this._buttonWorld);
    return worldPos.distanceTo(this._buttonWorld) < 0.1;
  }

  pressButton() {
    this.buttonAnim = 1;
  }

  update(dt) {
    this.palette.update(dt);
    if (this.buttonAnim > 0) {
      this.buttonAnim = Math.max(0, this.buttonAnim - dt * 4);
      const press = Math.sin(this.buttonAnim * Math.PI);
      this.button.position.y = this._buttonRestY - press * 0.03;
      // Smoosh: the dome squashes wider as it goes down, like soft rubber
      this.button.scale.set(1 + press * 0.15, 0.6 * (1 - press * 0.35), 1 + press * 0.15);
    }
  }
}
