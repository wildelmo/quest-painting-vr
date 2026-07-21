import * as THREE from 'three';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';

// Controller input, kid-proofed: BOTH grip and trigger grab (kids squeeze
// everything), grabbing snaps the brush into a natural in-hand pose, and
// hands render as chunky white cartoon gloves. Haptics helpers included.
// Experimental: bare-hand tracking — put the controllers down and pinch
// (thumb + index) to grab; tracked hands render as simple sphere joints.

function makeGlove() {
  const glove = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({ color: '#ffffff' });
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), mat);
  palm.scale.set(1, 0.75, 1.15);
  glove.add(palm);
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), mat);
  thumb.position.set(0.035, 0.005, 0.01);
  glove.add(thumb);
  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.04, 0.03, 12),
    new THREE.MeshToonMaterial({ color: '#f0f0f0' })
  );
  cuff.rotation.x = Math.PI / 2.6;
  cuff.position.set(0, -0.01, 0.05);
  glove.add(cuff);
  return glove;
}

export class VrInput {
  /**
   * @param onRelease  (object, hand) → called after an object is dropped
   */
  constructor(renderer, scene, { grabbables, onGrab, onRelease }) {
    this.renderer = renderer;
    this.scene = scene;
    this.grabbables = grabbables;
    this.onGrab = onGrab;
    this.onRelease = onRelease;
    this.hands = [];
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();

    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      const glove = makeGlove();
      grip.add(glove);
      scene.add(grip);
      const hand = { grip, glove, held: null, inputSource: null };

      grip.addEventListener('connected', (e) => { hand.inputSource = e.data; });
      grip.addEventListener('disconnected', () => { hand.inputSource = null; });
      const grab = () => this._tryGrab(hand);
      const drop = () => this._release(hand);
      grip.addEventListener('squeezestart', grab);
      grip.addEventListener('squeezeend', drop);
      grip.addEventListener('selectstart', grab);
      grip.addEventListener('selectend', drop);

      this.hands.push(hand);
    }

    // Tracked hands (no controllers): pinch = grab. These are extra pseudo-
    // hands alongside the controller pair; whichever the headset is actually
    // tracking delivers events.
    const handFactory = new XRHandModelFactory();
    for (let i = 0; i < 2; i++) {
      const xrHand = renderer.xr.getHand(i);
      xrHand.add(handFactory.createHandModel(xrHand, 'spheres'));
      scene.add(xrHand);
      const hand = { grip: xrHand, glove: null, held: null, inputSource: null, tracked: true };
      xrHand.addEventListener('connected', (e) => { hand.inputSource = e.data; });
      xrHand.addEventListener('disconnected', () => { hand.inputSource = null; });
      xrHand.addEventListener('pinchstart', () => this._tryGrab(hand));
      xrHand.addEventListener('pinchend', () => this._release(hand));
      this.hands.push(hand);
    }
  }

  /** Where this hand grabs/presses from: controller grip, or index fingertip. */
  grabPoint(hand, out) {
    const tipJoint = hand.tracked && hand.grip.joints?.['index-finger-tip'];
    (tipJoint || hand.grip).getWorldPosition(out);
    return out;
  }

  _tryGrab(hand) {
    if (hand.held) return;
    this.grabPoint(hand, this._tmp);
    let best = null;
    let bestDist = 0.16; // grab radius
    for (const obj of this.grabbables()) {
      if (!obj.userData.grabbable) continue;
      obj.getWorldPosition(this._tmp2);
      const d = this._tmp.distanceTo(this._tmp2);
      if (d < bestDist) { best = obj; bestDist = d; }
    }
    if (!best) return;
    hand.held = best;
    best.userData.held = true;
    if (best.userData.snapToHand) {
      // Snap into a canonical, comfortable pose (pen grip, tip forward-down)
      hand.grip.add(best);
      best.position.set(0, 0.01, -0.05);
      best.quaternion.setFromEuler(new THREE.Euler(-0.5, 0, 0));
    } else {
      hand.grip.attach(best); // prints keep their relative pose for placement
    }
    if (hand.glove) hand.glove.visible = false;
    this.onGrab?.(best, hand);
  }

  _release(hand) {
    if (!hand.held) return;
    const obj = hand.held;
    hand.held = null;
    obj.userData.held = false;
    if (hand.glove) hand.glove.visible = true;
    this.scene.attach(obj);
    this.onRelease?.(obj, hand);
  }

  pulse(hand, intensity, ms = 40) {
    const actuator = hand.inputSource?.gamepad?.hapticActuators?.[0];
    actuator?.pulse(Math.min(1, intensity), ms);
  }

  handHolding(obj) {
    return this.hands.find((h) => h.held === obj) ?? null;
  }
}
