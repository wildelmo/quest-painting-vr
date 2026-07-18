import * as THREE from 'three';
import { CANVAS, ROOM } from './constants.js';

// Peel-off prints: smack the green button and a copy of your painting peels
// off the canvas, floats out toward you, and can be grabbed and tacked onto
// the gallery wall (release it near the wall and it snaps flat with a little
// red tack). Release it anywhere else and it just floats there — no gravity,
// no mess, very kid.

const PEEL_TIME = 0.7;

export class PrintManager {
  constructor(scene, galleryWall) {
    this.scene = scene;
    this.galleryWall = galleryWall;
    this.prints = [];
    this._wallNormal = new THREE.Vector3();
    this._wallPoint = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  /** Spawn a print of `texture` starting at the canvas mesh's world pose. */
  spawn(texture, canvasMesh) {
    const group = new THREE.Group();
    group.name = 'print';
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(CANVAS.width + 0.03, CANVAS.height + 0.03, 0.006),
      new THREE.MeshToonMaterial({ color: '#ffffff' })
    );
    group.add(paper);
    const picture = new THREE.Mesh(
      new THREE.PlaneGeometry(CANVAS.width, CANVAS.height),
      new THREE.MeshBasicMaterial({ map: texture })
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
    this.prints.push({ group, t: 0, start, end, startQuat, endQuat, peeling: true });
    return group;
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
      const tack = new THREE.Mesh(
        new THREE.SphereGeometry(0.014, 12, 8),
        new THREE.MeshPhongMaterial({ color: ROOM.accentRed, shininess: 90 })
      );
      tack.scale.set(1, 1, 0.55);
      tack.position.set(0, CANVAS.height / 2 + 0.005, 0.012);
      group.add(tack);
      group.userData.grabbable = false; // it's art now, it lives there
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
