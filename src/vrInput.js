import * as THREE from 'three';

// Controller input, kid-proofed: BOTH grip and trigger grab (kids squeeze
// everything), grabbing snaps the brush into a natural in-hand pose, and
// hands render as chunky white cartoon gloves. Haptics helpers included.
//
// Session robustness (E3): a controller that sleeps or drops Bluetooth
// mid-grab, a session that ends, or a recenter must never strand a held
// object on a dead grip — every one of those paths runs the normal release.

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

    // Read-only for main.js: false while a system menu / pause has the session
    // not fully visible, so stroking can be gated (no smearing paint on pause).
    this.sessionVisible = true;

    // Session-scoped handles, wired on sessionstart, torn down on sessionend.
    this._session = null;
    this._refSpace = null;
    this._onXrVisibility = () => {
      const s = this._session;
      this.sessionVisible = !s || s.visibilityState === 'visible';
    };
    this._onRefSpaceReset = () => this._releaseAll();

    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      const glove = makeGlove();
      grip.add(glove);
      scene.add(grip);
      const hand = { grip, glove, held: null, inputSource: null };

      grip.addEventListener('connected', (e) => { hand.inputSource = e.data; });
      grip.addEventListener('disconnected', () => {
        // A controller can sleep or drop Bluetooth mid-grab. Drop whatever it
        // holds FIRST — this sends the object back into the scene and fires the
        // onRelease callback (brush goes home, etc.) — THEN forget the source.
        // _release is a no-op when the hand holds nothing, so this can't
        // double-release.
        this._release(hand);
        hand.inputSource = null;
      });
      const grab = () => this._tryGrab(hand);
      const drop = () => this._release(hand);
      grip.addEventListener('squeezestart', grab);
      grip.addEventListener('squeezeend', drop);
      grip.addEventListener('selectstart', grab);
      grip.addEventListener('selectend', drop);

      this.hands.push(hand);
    }

    // Session lifecycle: never leave an object stranded across a boundary.
    const xr = this.renderer.xr;
    xr.addEventListener('sessionstart', () => this._onSessionStart());
    xr.addEventListener('sessionend', () => this._onSessionEnd());
  }

  _tryGrab(hand) {
    if (hand.held) return;
    hand.grip.getWorldPosition(this._tmp);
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
    hand.glove.visible = false;
    this.onGrab?.(best, hand);
  }

  _release(hand) {
    if (!hand.held) return;
    const obj = hand.held;
    hand.held = null;
    obj.userData.held = false;
    hand.glove.visible = true;
    this.scene.attach(obj);
    this.onRelease?.(obj, hand);
  }

  /** Drop every held object in every hand (session end / recenter). */
  _releaseAll() {
    for (const hand of this.hands) this._release(hand);
  }

  _onSessionStart() {
    const session = this.renderer.xr.getSession();
    this._session = session ?? null;
    if (session) {
      this.sessionVisible = session.visibilityState === 'visible';
      session.addEventListener('visibilitychange', this._onXrVisibility);
    } else {
      this.sessionVisible = true;
    }
    // A recenter (reference-space reset) makes a grabbed object's pose
    // meaningless — drop holds when it fires. The reference space may not exist
    // yet on very early sessionstart, so wire it defensively.
    const refSpace = this.renderer.xr.getReferenceSpace();
    if (refSpace) {
      this._refSpace = refSpace;
      refSpace.addEventListener('reset', this._onRefSpaceReset);
    }
  }

  _onSessionEnd() {
    // Nothing survives the session boundary in-hand.
    this._releaseAll();
    if (this._session) {
      this._session.removeEventListener('visibilitychange', this._onXrVisibility);
      this._session = null;
    }
    if (this._refSpace) {
      this._refSpace.removeEventListener('reset', this._onRefSpaceReset);
      this._refSpace = null;
    }
    this.sessionVisible = true;
  }

  pulse(hand, intensity, ms = 40) {
    const actuator = hand.inputSource?.gamepad?.hapticActuators?.[0];
    actuator?.pulse(Math.min(1, intensity), ms);
  }

  handHolding(obj) {
    return this.hands.find((h) => h.held === obj) ?? null;
  }
}
