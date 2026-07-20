import * as THREE from 'three';
import { CANVAS } from './constants.js';
import { PaintSurface } from './paintSurface.js';
import { Palette } from './palette.js';
import { shadowBlob } from './toyStyle.js';
import {
  materials,
  roundedBox,
  chromeKnob,
  buildLeg,
  buildProscenium,
  buildMarquee,
  buildMeter,
  buildSidePod,
  buildDial,
  buildMagicMixer,
  buildCrank,
  buildToasterSlot,
  buildExhaust,
  buildLever,
  buildGoButton,
} from './machineParts.js';

// ─────────────────────────────────────────────────────────────────────────────
// The Splat-o-Matic Mk.1 — the hero machine (docs/SPLAT_O_MATIC.md).
//
// The old A-frame easel is gone. This is a wide, chunky 1950s appliance: a
// jukebox proscenium framing the canvas, a two-tone torso split by a chrome
// beltline, control-carrying side pods, a finned marquee crown, four splayed
// atomic legs that visibly REST ON THE FLOOR, a Masterpiece Meter, and a
// toaster slot. Colours obey the art-bible "3 colours + chrome" rule (cream
// body + turquoise identity + cherry-red accent + chrome trim; gunmetal
// grounds the controls).
//
// PUBLIC API (main.js depends on all of these — unchanged from the A-frame):
//   new Easel(renderer)      → a scene-addable Object3D (extends Group)
//   .paintSurface            → PaintSurface
//   .canvasMesh              → the paintable plane
//   .brushHome               → Object3D the brush parks in (pos + quat)
//   .palette                 → Palette (tryDip(worldPos), .update(dt), .wells)
//   .button                  → the print-button mesh (raycast + world-pos target)
//   .pressButton()           → kick the button smoosh
//   .isPressingButton(world) → bool
//   .update(dt)              → per-frame (palette slosh + button smoosh)
//
// This wave is a STATIC form rebuild. No transformation choreography runs yet —
// but every animatable sub-assembly is exposed as a named hook (this.marquee,
// this.meter, this.toasterSlot, this.crank, …) so Wave 2 can drive it.
// ─────────────────────────────────────────────────────────────────────────────

// Layout constants (easel-local; the machine faces +z toward the player).
const CANVAS_Y = 1.25; // canvas centre height (kid-adaptive default)
const FRONT_Z = 0.205; // machine front plane (rails / panels sit here)

const TORSO = { w: 1.16, h: 0.62, d: 0.5, cy: 0.71, cz: -0.05 };
const BELT_Y = 0.7; // chrome beltline / two-tone seam
const SHELF_Y = 0.955; // worktop shelf top

export class Easel extends THREE.Group {
  constructor(renderer) {
    super();
    this.name = 'easel';
    const M = materials();

    this._buildLegs(M);
    this._buildTorso(M);
    this._buildProscenium(renderer, M);
    this._buildCrown(M);
    this._buildPods(M);
    this._buildTopDeck(M);
    this._buildWorktop(M);
    this._buildShadows();

    this._buttonWorld = new THREE.Vector3();
  }

  // ── Splayed atomic legs (fixes the floating-feet bug) ──────────────────────
  // Each foot is a child of its rotated leg group, so it lands wherever the
  // tilted leg actually points; the length is solved so the foot centre sits at
  // ~0.03 (its flat base rests at y≈0.005, just on the rug). We assert the
  // contact height and place a shadow blob under the *computed* foot position.
  _buildLegs(M) {
    this.legs = [];
    this._footPositions = [];

    const yTop = 0.46;
    const spreadX = 0.5;
    const spreadZ = 0.18;
    const tilt = THREE.MathUtils.degToRad(12);
    const footCenterY = 0.03;
    const length = (yTop - footCenterY) / Math.cos(tilt);

    for (const [sx, sz] of [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ]) {
      const topPos = new THREE.Vector3(sx * spreadX, yTop, TORSO.cz + sz * spreadZ);
      // Horizontal "outward" from the leg cluster centre, then tilt down.
      const outward = new THREE.Vector3(topPos.x, 0, topPos.z - TORSO.cz).normalize();
      const dir = outward.multiplyScalar(Math.sin(tilt));
      dir.y = -Math.cos(tilt); // dir is unit: sin²+cos²=1

      const { group, footPos } = buildLeg({
        topPos,
        dir,
        length,
        topR: 0.085,
        botR: 0.055,
        M,
      });
      this.add(group);
      this.legs.push(group);
      this._footPositions.push(footPos);
    }

    // Chrome bumper skirt tying the leg tops into one grounded base.
    for (const [w, h, d, x, z] of [
      [TORSO.w + 0.04, 0.06, 0.06, 0, FRONT_Z + 0.005],
      [0.06, 0.06, TORSO.d, TORSO.w / 2 + 0.02, TORSO.cz],
      [0.06, 0.06, TORSO.d, -(TORSO.w / 2 + 0.02), TORSO.cz],
      [TORSO.w + 0.04, 0.06, 0.06, 0, TORSO.cz - TORSO.d / 2],
    ]) {
      const bumper = roundedBox(w, h, d, M.chrome, 4, 0.3);
      bumper.position.set(x, 0.43, z);
      this.add(bumper);
    }
  }

  // ── Two-tone torso + upper neck ────────────────────────────────────────────
  _buildTorso(M) {
    this.body = new THREE.Group();
    this.body.name = 'body';
    this.add(this.body);

    // Main torso mass (cream).
    this.torso = roundedBox(TORSO.w, TORSO.h, TORSO.d, M.cream, 5, 0.2);
    this.torso.position.set(0, TORSO.cy, TORSO.cz);
    this.body.add(this.torso);

    // Turquoise lower front panel (the two-tone lower half of a '57 fridge).
    const panel = roundedBox(TORSO.w - 0.06, BELT_Y - 0.42, 0.03, M.turquoise, 4, 0.14);
    panel.position.set(0, (BELT_Y + 0.42) / 2, FRONT_Z + 0.002);
    this.body.add(panel);

    // Chrome beltline across the seam (front + both cheeks).
    this.beltline = roundedBox(TORSO.w + 0.03, 0.05, 0.04, M.chrome, 4, 0.3);
    this.beltline.position.set(0, BELT_Y, FRONT_Z + 0.004);
    this.body.add(this.beltline);
    for (const sx of [-1, 1]) {
      const side = roundedBox(0.05, 0.05, TORSO.d + 0.02, M.chrome, 4, 0.3);
      side.position.set(sx * (TORSO.w / 2 + 0.005), BELT_Y, TORSO.cz);
      this.body.add(side);
    }

    // 3 chrome speed-lines on the left cheek.
    for (let i = 0; i < 3; i++) {
      const line = roundedBox(0.22, 0.014, 0.01, M.chrome, 3, 0.3);
      line.position.set(-0.32, 0.84 + i * 0.04, FRONT_Z + 0.004);
      this.body.add(line);
    }

    // Script badge lozenge (cream on turquoise), a couple chrome studs.
    const badge = roundedBox(0.34, 0.1, 0.02, M.cream, 4, 0.4);
    badge.position.set(0, 0.585, FRONT_Z + 0.006);
    this.body.add(badge);
    this.body.add(chromeKnob(0.014, M, -0.13, 0.585, FRONT_Z + 0.02));
    this.body.add(chromeKnob(0.014, M, 0.13, 0.585, FRONT_Z + 0.02));

    // Masterpiece Meter on the lower-right turquoise panel.
    const meter = buildMeter({ M });
    meter.group.position.set(0.34, 0.62, FRONT_Z + 0.01);
    this.body.add(meter.group);
    this.meter = meter.group;
    this.meterNeedle = meter.needle;

    // Upper neck bridging the torso top to the crown, giving the head real mass
    // behind the proscenium (so the frame is not a floating billboard).
    const neck = roundedBox(1.0, 0.58, 0.3, M.cream, 5, 0.18);
    neck.position.set(0, 1.3, TORSO.cz + 0.03);
    this.body.add(neck);

    // Riveted back hatch with a cartoon keyhole (kids walk behind it).
    const hatch = roundedBox(0.5, 0.5, 0.03, M.gunmetal, 4, 0.16);
    hatch.position.set(0, 0.72, TORSO.cz - TORSO.d / 2 - 0.005);
    this.body.add(hatch);
    for (const [rx, ry] of [
      [-0.2, 0.9],
      [0.2, 0.9],
      [-0.2, 0.54],
      [0.2, 0.54],
    ]) {
      this.body.add(chromeKnob(0.012, M, rx, ry, TORSO.cz - TORSO.d / 2 - 0.02));
    }
    const keyholeR = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), M.chrome);
    keyholeR.position.set(0, 0.74, TORSO.cz - TORSO.d / 2 - 0.02);
    keyholeR.rotation.y = Math.PI; // face -z (out the back)
    this.body.add(keyholeR);
  }

  // ── Proscenium frame + the paintable canvas ────────────────────────────────
  // canvasMesh, tacks and piping all live inside `this.frame` so Wave 2 can hold
  // the frame + artwork world-still while the body dances around it.
  _buildProscenium(renderer, M) {
    this.paintSurface = new PaintSurface(renderer);

    const pros = buildProscenium({
      canvasW: CANVAS.width,
      canvasH: CANVAS.height,
      centerY: CANVAS_Y,
      frontZ: FRONT_Z,
      M,
    });
    this.frame = pros.group;
    this.tacks = pros.tacks;

    this.canvasMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.width, CANVAS.height),
      new THREE.MeshBasicMaterial({ map: this.paintSurface.texture })
    );
    this.canvasMesh.position.set(0, CANVAS_Y, pros.railZ + 0.02);
    this.frame.add(this.canvasMesh);

    this.add(this.frame);
    this._prosOuterHalfH = pros.outerHalfH;
  }

  // ── Finned marquee crown ───────────────────────────────────────────────────
  _buildCrown(M) {
    const topY = CANVAS_Y + this._prosOuterHalfH; // frame outer top
    const marquee = buildMarquee({ width: 1.0, baseY: topY + 0.08, frontZ: 0.14, M });
    this.add(marquee.group);
    this.marquee = marquee.group;
    this.marqueeBulbs = marquee.bulbs;
    this.fins = marquee.fins;
    this.antenna = marquee.antenna;
    this.antennaBall = marquee.antennaBall;
  }

  // ── Control-carrying side pods ─────────────────────────────────────────────
  _buildPods(M) {
    this.sidePods = [];
    const podX = 0.64;
    const podY = 1.2;
    const podZ = 0.1;

    for (const sx of [-1, 1]) {
      const pod = buildSidePod({ w: 0.24, h: 0.42, d: 0.3, M });
      pod.group.position.set(sx * podX, podY, podZ);
      this.add(pod.group);
      this.sidePods.push(pod.group);

      // Fat strut with ball-knob joints tying the pod to the frame.
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 20), M.chrome);
      strut.rotation.z = Math.PI / 2;
      strut.position.set(sx * (podX - 0.11), podY, podZ);
      this.add(strut);
      this.add(chromeKnob(0.04, M, sx * 0.54, podY, podZ));

      if (sx < 0) {
        // Left pod → Canvas Changer dial.
        const dial = buildDial({ M });
        dial.group.position.set(0, 0.04, pod.faceZ);
        pod.group.add(dial.group);
        this.canvasChanger = dial.group;
        this.dialPointer = dial.pointer;
      } else {
        // Right pod → Magic Mixer (face) + Size-o-Tron crank (outboard side).
        const mixer = buildMagicMixer({ M });
        mixer.group.position.set(0, 0.08, pod.faceZ);
        pod.group.add(mixer.group);
        this.magicMixer = mixer.group;

        const crank = buildCrank({ M });
        crank.group.position.set(0.13, -0.05, 0); // pod-local, outboard side
        crank.group.rotation.y = Math.PI / 2; // face +x (outboard)
        pod.group.add(crank.group);
        this.crank = crank.group;
        this.crankHandle = crank.handle;
      }
    }
  }

  // ── Top deck: toaster slot + exhaust stack ─────────────────────────────────
  _buildTopDeck(M) {
    const slot = buildToasterSlot({ M });
    slot.group.position.set(0, 1.585, TORSO.cz + 0.03);
    this.add(slot.group);
    this.toasterSlot = slot.group;
    this.receiptTongue = slot.tongue;

    const exhaust = buildExhaust({ M });
    exhaust.group.position.set(0.34, 1.5, TORSO.cz - 0.02);
    this.add(exhaust.group);
    this.exhaust = exhaust.group;
    this.exhaustFlap = exhaust.flap;
    this.steamPuffs = exhaust.puffs;
  }

  // ── Worktop: palette, brush cup, the Big Green GO, tickle switch ───────────
  _buildWorktop(M) {
    // The soda-fountain shelf slab with a chrome front rail.
    const shelf = roundedBox(1.18, 0.055, 0.3, M.cream, 4, 0.12);
    shelf.position.set(0, SHELF_Y - 0.028, 0.29);
    this.add(shelf);
    const rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 1.14, 8, 18), M.chrome);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, SHELF_Y - 0.01, 0.44);
    this.add(rail);
    for (const sx of [-1, 1]) this.add(chromeKnob(0.045, M, sx * 0.59, SHELF_Y - 0.02, 0.44));

    // Paint buckets (unchanged Palette) — the Flavor Bar, centred on the shelf.
    this.palette = new Palette();
    this.palette.position.set(0, SHELF_Y + 0.005, 0.3);
    this.add(this.palette);

    // Brush home: a chrome milkshake-cup holder clamped by a C-arm (right end).
    const cupX = 0.46;
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.044, 0.11, 24, 1, true),
      M.chrome
    );
    cup.position.set(cupX, SHELF_Y + 0.055, 0.3);
    this.add(cup);
    const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 10, 22), M.chrome);
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.set(cupX, SHELF_Y + 0.11, 0.3);
    this.add(cupRim);
    // C-arm clamp hugging the cup.
    const cArm = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 10, 20, Math.PI * 1.3), M.gunmetal);
    cArm.position.set(cupX, SHELF_Y + 0.07, 0.3);
    cArm.rotation.y = Math.PI / 2;
    this.add(cArm);

    // Same transform contract as the old pot: bristles down in the cup, handle up.
    this.brushHome = new THREE.Group();
    this.brushHome.position.set(cupX, SHELF_Y + 0.075, 0.3);
    this.brushHome.rotation.x = Math.PI / 2.3;
    this.add(this.brushHome);

    // The Big Green GO — the print button (left end of the worktop).
    const go = buildGoButton({ M });
    go.group.position.set(-0.46, SHELF_Y, 0.3);
    this.add(go.group);
    this.button = go.dome; // public press target (raycast + world-pos)
    this.buttonBulbs = go.bulbs;
    this._buttonRestY = go.restY;
    this.buttonAnim = 0;

    // Tickle switch (fun-only brass lever), half-hidden on the left cheek.
    const lever = buildLever({ M });
    lever.group.position.set(-(TORSO.w / 2 + 0.01), BELT_Y + 0.12, TORSO.cz + 0.12);
    lever.group.rotation.y = -Math.PI / 2; // face +... left cheek
    this.add(lever.group);
    this.tickleSwitch = lever.group;
    this.tickleArm = lever.arm;
  }

  // ── Contact-shadow blobs so the machine is grounded, not floating ──────────
  _buildShadows() {
    const pool = shadowBlob(0.66, 0.16);
    pool.position.set(0, 0.005, TORSO.cz);
    this.add(pool);
    for (const foot of this._footPositions) {
      const blob = shadowBlob(0.13, 0.4);
      blob.position.set(foot.x, 0.006, foot.z);
      this.add(blob);
    }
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
      // Smoosh: the dome squashes wider as it goes down, like soft rubber.
      this.button.scale.set(1 + press * 0.15, 0.62 * (1 - press * 0.35), 1 + press * 0.15);
    }
  }
}
