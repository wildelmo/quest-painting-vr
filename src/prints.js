import * as THREE from 'three';
import { CANVAS, ROOM } from './constants.js';
import { toyMat, glossMat } from './toyStyle.js';

// Peel-off prints: smack the green button and a copy of your painting peels
// off the canvas, floats out toward you, and can be grabbed and tacked onto
// the gallery wall (release it near the wall and it snaps flat with a little
// red tack). Release it anywhere else and it just floats there — no gravity,
// no mess, very kid.

const PEEL_TIME = 0.7;

// Hard cap on live prints (E2). Each print pins a full-res snapshot RT (~3.2 MB
// on Quest 2), so an unbounded pile crashes the headset when a kid mashes the
// print button. When spawning would exceed this, the oldest print is disposed.
const MAX_PRINTS = 24;

export class PrintManager {
  constructor(scene, galleryWall) {
    this.scene = scene;
    this.galleryWall = galleryWall;
    this.prints = [];
    this._wallNormal = new THREE.Vector3();
    this._wallPoint = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  /**
   * Spawn a print starting at the canvas mesh's world pose.
   * @param rt WebGLRenderTarget from `PaintSurface.snapshot()`. We read
   *           `rt.texture` for the picture and STORE the rt so it can be
   *           disposed when the print is removed (E2 leak fix).
   */
  spawn(rt, canvasMesh) {
    // Enforce the live-print cap before adding (E2): evict oldest-first.
    while (this.prints.length >= MAX_PRINTS) {
      this._disposePrint(this.prints.shift());
    }

    const group = new THREE.Group();
    group.name = 'print';
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(CANVAS.width + 0.03, CANVAS.height + 0.03, 0.006),
      toyMat('#ffffff')
    );
    group.add(paper);
    const picture = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.width, CANVAS.height),
      new THREE.MeshBasicMaterial({ map: rt.texture })
    );
    picture.position.z = 0.0035;
    group.add(picture);

    canvasMesh.getWorldPosition(group.position);
    canvasMesh.getWorldQuaternion(group.quaternion);
    group.userData.grabbable = true;
    group.userData.print = true;

    const start = group.position.clone();
    const startQuat = group.quaternion.clone();
    // Peel out toward the player and tilt like a page lifting
    const outward = new THREE.Vector3(0, 0, 1).applyQuaternion(startQuat);
    const end = start.clone().addScaledVector(outward, 0.45).add(new THREE.Vector3(0, 0.05, 0));
    const endQuat = startQuat.clone().multiply(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25, 0.15, 0.06))
    );

    this.scene.add(group);
    this.prints.push({ group, rt, t: 0, start, end, startQuat, endQuat, peeling: true });
    return group;
  }

  /** Free a print's GPU resources: meshes (geometry + material) and its RT. */
  _disposePrint(p) {
    if (!p) return;
    this.scene.remove(p.group);
    p.group.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry?.dispose();
      const m = obj.material;
      if (Array.isArray(m)) m.forEach((mm) => mm?.dispose());
      else m?.dispose();
    });
    p.rt?.dispose();
    p.rt = null;
  }

  /** Tear down every print — call on manager destroy / scene teardown. */
  dispose() {
    for (const p of this.prints) this._disposePrint(p);
    this.prints.length = 0;
  }

  /** Called when the player releases a grabbed print. */
  release(group) {
    if (!this.galleryWall) return;
    this.galleryWall.getWorldPosition(this._wallPoint);
    this.galleryWall.getWorldDirection(this._wallNormal); // +Z of the wall plane
    const dist = this._tmp.subVectors(group.position, this._wallPoint).dot(this._wallNormal);
    if (dist > 0 && dist < 0.4) {
      // Snap flat onto the wall, keep x/y, add a tack
      group.position.addScaledVector(this._wallNormal, -(dist - 0.012));
      group.quaternion.copy(this.galleryWall.quaternion);
      const tack = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 10), glossMat(ROOM.accentRed));
      tack.scale.set(1, 1, 0.55);
      tack.position.set(0, CANVAS.height / 2 + 0.005, 0.016);
      group.add(tack);
      group.userData.grabbable = false; // it's art now, it lives there
      // TODO(phase0): downscale tacked prints to 512 — a wall print no longer
      // needs the full-res snapshot RT. Blitting into a 512-wide RT and
      // disposing the full-res one needs a renderer (which PrintManager does
      // not hold); see report for the wiring. Leak fix + cap stand without it.
      return true;
    }
    return false;
  }

  update(dt) {
    for (const p of this.prints) {
      if (p.group.userData.held) {
        p.peeling = false; // grabbed mid-peel: the hand wins
        continue;
      }
      if (!p.peeling) continue;
      p.t = Math.min(1, p.t + dt / PEEL_TIME);
      // Ease-out with a little overshoot wobble at the end
      const e = 1 - Math.pow(1 - p.t, 3);
      const wobble = Math.sin(p.t * Math.PI * 2) * 0.02 * (1 - p.t);
      p.group.position.lerpVectors(p.start, p.end, e);
      p.group.position.y += wobble;
      p.group.quaternion.slerpQuaternions(p.startQuat, p.endQuat, e);
      if (p.t >= 1) p.peeling = false;
    }
  }
}
