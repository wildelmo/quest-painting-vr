import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { HAPTICS } from './constants.js';
import { buildRoom } from './room.js';
import { Easel } from './easel.js';
import { Brush } from './brush.js';
import { computeBrushContact, makeContactResult } from './brushModel.js';
import { PrintManager } from './prints.js';
import { VrInput } from './vrInput.js';
import { DesktopInput } from './desktopInput.js';
import { Sfx } from './audio.js';
import { bus, progress, EVENTS } from './eventBus.js';
import { createPersistence } from './persistence.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.xr.enabled = true;
renderer.xr.setFoveation(0.5);
document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 60);
camera.position.set(0, 1.5, 0.9); // desktop preview: standing at the easel
scene.add(camera);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ── World ────────────────────────────────────────────────────────────────────
const { galleryWall, update: updateRoom } = buildRoom(scene);

const easel = new Easel(renderer);
easel.position.set(0, 0, -0.9); // arm's reach from room center
scene.add(easel);

const brush = new Brush();
brush.userData.grabbable = true;
brush.userData.snapToHand = true;
sendBrushHome();
scene.add(brush);

const prints = new PrintManager(scene, galleryWall);
const sfx = new Sfx(camera);
sfx.attachUnlock(renderer); // (E10) unlock/resume audio on first gesture + XR visibility

// (F3/E13) Persistence — a kid's art survives closing the headset and a WebGL
// context loss. attach() wires webglcontextlost/restored + beforeunload; init()
// opens IndexedDB; restore() blits the last saved painting back into the canvas.
const persistence = createPersistence({ renderer, paintSurface: easel.paintSurface });
persistence.attach();
(async () => {
  await persistence.init();
  await persistence.restore();
})();

// (F2) Dev hook: poke the event bus / progress / persistence from chrome://inspect.
if (typeof window !== 'undefined') window.__splat = { bus, progress, persistence };

function sendBrushHome() {
  easel.brushHome.getWorldPosition(brush.position);
  easel.brushHome.getWorldQuaternion(brush.quaternion);
}

// ── Painting state ───────────────────────────────────────────────────────────
const contact = makeContactResult();
const lastUV = { u: 0, v: 0 };
let wasPainting = false;
let dipCooldown = 0;
let buttonCooldown = 0;
// Reused payload for the hot `painted` event — allocation-free per frame.
const _painted = { u: 0, v: 0, squish: 0, radius: 0, alpha: 1, color: null, isStart: false };

function applyStroke(c, isStart) {
  if (isStart) {
    lastUV.u = c.u;
    lastUV.v = c.v;
    sfx.play('stroke', easel.canvasMesh, { volume: 0.5 + c.squish * 0.5 });
  }
  easel.paintSurface.stampStroke(lastUV, c, c.radius, brush.color, c.alpha);
  lastUV.u = c.u;
  lastUV.v = c.v;

  // (F2) broadcast the stroke + (F3) schedule a debounced save.
  _painted.u = c.u;
  _painted.v = c.v;
  _painted.squish = c.squish;
  _painted.radius = c.radius;
  _painted.alpha = c.alpha;
  _painted.color = brush.color;
  _painted.isStart = isStart;
  bus.emit(EVENTS.PAINTED, _painted);
  persistence.scheduleSave();
}

function doPrint() {
  if (buttonCooldown > 0) return;
  buttonCooldown = 1.2;
  easel.pressButton();
  sfx.play('pop', easel.button);
  const rt = easel.paintSurface.snapshot(); // caller owns the render target (E2)
  const print = prints.spawn(rt, easel.canvasMesh);
  bus.emit(EVENTS.PRINTED, { print, canvasMesh: easel.canvasMesh });
  sfx.play('peel', easel.canvasMesh);
}

// ── Input ────────────────────────────────────────────────────────────────────
const vr = new VrInput(renderer, scene, {
  grabbables: () => [brush, ...prints.prints.map((p) => p.group)],
  onGrab: (obj, hand) => {
    vr.pulse(hand, 0.4, 30);
    if (obj !== brush) sfx.play('peel', obj, { volume: 0.4 });
    const kind = obj === brush ? 'brush' : obj.userData.print ? 'print' : 'object';
    bus.emit(EVENTS.GRABBED, { object: obj, hand, kind });
  },
  onRelease: (obj, hand) => {
    if (obj === brush) {
      sendBrushHome();
      wasPainting = false;
      contact.contact = false;
      contact.squish = 0;
      sfx.play('tack', easel.canvasMesh, { volume: 0.3 });
    } else if (obj.userData.print) {
      if (prints.release(obj)) {
        sfx.play('tack', obj);
        vr.pulse(hand, HAPTICS.button, 60);
        bus.emit(EVENTS.TACKED, { object: obj, hand });
      }
    }
    const kind = obj === brush ? 'brush' : obj.userData.print ? 'print' : 'object';
    bus.emit(EVENTS.RELEASED, { object: obj, hand, kind });
  },
});

const desktop = new DesktopInput(renderer, camera, {
  canvasMesh: easel.canvasMesh,
  easel,
  onPaint: (c, isStart) => {
    applyStroke(c, isStart || !wasPainting);
    wasPainting = true;
  },
  onDip: (hex) => {
    brush.setColor(hex);
    sfx.play('dip', easel.palette);
    bus.emit(EVENTS.DIPPED, { color: hex });
  },
  onButton: doPrint,
});

// ── Frame loop ───────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
const tipWorld = new THREE.Vector3();
const tipForward = new THREE.Vector3();
const brushQuat = new THREE.Quaternion();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  dipCooldown = Math.max(0, dipCooldown - dt);
  buttonCooldown = Math.max(0, buttonCooldown - dt);

  const holdingHand = vr.handHolding(brush);
  if (holdingHand) {
    brush.visible = true;
    computeBrushContact(brush, easel.canvasMesh, easel.paintSurface, contact);

    if (contact.contact && vr.sessionVisible) {
      applyStroke(contact, !wasPainting);
      vr.pulse(holdingHand, HAPTICS.strokeBase + HAPTICS.strokeScale * contact.squish, 30);
      wasPainting = true;
    } else {
      wasPainting = false;
    }

    // Palette dipping + button pressing use the brush tip position
    brush.getWorldPosition(tipWorld);
    brush.getWorldQuaternion(brushQuat);
    tipForward.set(0, 0, -1).applyQuaternion(brushQuat);
    tipWorld.addScaledVector(tipForward, 0.06);

    if (dipCooldown <= 0) {
      const hex = easel.palette.tryDip(tipWorld);
      if (hex) {
        dipCooldown = 0.35;
        brush.setColor(hex);
        sfx.play('dip', easel.palette);
        vr.pulse(holdingHand, HAPTICS.dip, 60);
        bus.emit(EVENTS.DIPPED, { color: hex });
      }
    }
    if (buttonCooldown <= 0 && easel.isPressingButton(tipWorld)) doPrint();
  } else if (!renderer.xr.isPresenting) {
    // Desktop: nothing to do, painting is mouse-driven
  } else {
    wasPainting = false;
  }

  // Empty-handed button smacks
  for (const hand of vr.hands) {
    if (hand.held) continue;
    hand.grip.getWorldPosition(tipWorld);
    if (buttonCooldown <= 0 && easel.isPressingButton(tipWorld)) {
      doPrint();
      vr.pulse(hand, HAPTICS.button, 60);
    }
  }

  brush.update(dt, contact.contact ? contact.squish : 0);
  easel.update(dt);
  prints.update(dt);
  updateRoom(dt);

  renderer.render(scene, camera);
});
