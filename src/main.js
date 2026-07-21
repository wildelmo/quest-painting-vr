import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { HAPTICS } from './constants.js';
import { buildRoom } from './room.js';
import { Easel } from './easel.js';
import { Brush } from './brush.js';
import { computeBrushContact, makeContactResult } from './brushModel.js';
import { PrintManager } from './prints.js';
import { FloodBucket } from './floodBucket.js';
import { VrInput } from './vrInput.js';
import { DesktopInput } from './desktopInput.js';
import { Sfx } from './audio.js';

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
const { galleryWall } = buildRoom(scene);

const easel = new Easel(renderer);
easel.position.set(0, 0, -0.9); // arm's reach from room center
scene.add(easel);

const brush = new Brush();
brush.userData.grabbable = true;
brush.userData.snapToHand = true;
sendBrushHome();
scene.add(brush);

// Fresh-start bucket on the floor beside the easel: it mirrors the brush's
// color; dunk the brush in it to flood the whole canvas with that color
const floodBucket = new FloodBucket('#' + brush.color.getHexString());
floodBucket.position.set(-0.85, 0, -0.5);
scene.add(floodBucket);

const prints = new PrintManager(scene, galleryWall);
const sfx = new Sfx(camera);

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
let floodCooldown = 0;
let strokeLoop = null;

function setBrushColor(hex) {
  brush.setColor(hex);
  floodBucket.setColor(hex);
}

function applyStroke(c, isStart) {
  if (isStart) {
    lastUV.u = c.u;
    lastUV.v = c.v;
    sfx.play('stroke', easel.canvasMesh, { volume: 0.5 + c.squish * 0.5 });
  }
  easel.paintSurface.stampStroke(lastUV, c, c.radius, brush.color, c.alpha);
  lastUV.u = c.u;
  lastUV.v = c.v;
}

function doPrint() {
  if (buttonCooldown > 0) return;
  buttonCooldown = 1.2;
  easel.pressButton();
  sfx.play('pop', easel.button);
  const texture = easel.paintSurface.snapshot();
  prints.spawn(texture, easel.canvasMesh);
  sfx.play('peel', easel.canvasMesh);
}

function doFlood() {
  if (floodCooldown > 0) return;
  floodCooldown = 1.5;
  floodBucket.splash();
  easel.paintSurface.startFlood('#' + brush.color.getHexString());
  sfx.play('dip', floodBucket, { volume: 1, rate: 0.7 });
}

// ── Input ────────────────────────────────────────────────────────────────────
const vr = new VrInput(renderer, scene, {
  grabbables: () => [brush, ...prints.prints.map((p) => p.group)],
  onGrab: (obj, hand) => {
    vr.pulse(hand, 0.4, 30);
    if (obj !== brush) sfx.play('peel', obj, { volume: 0.4 });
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
      }
    }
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
    setBrushColor(hex);
    sfx.play('dip', easel.palette);
  },
  onButton: doPrint,
  floodBucket,
  onFlood: doFlood,
});

// Desktop: S saves the painting as a PNG (no keyboard in the headset)
window.addEventListener('keydown', (e) => {
  if ((e.key === 's' || e.key === 'S') && !renderer.xr.isPresenting) {
    easel.paintSurface.savePNG();
  }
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
  floodCooldown = Math.max(0, floodCooldown - dt);

  const holdingHand = vr.handHolding(brush);
  if (holdingHand) {
    brush.visible = true;
    computeBrushContact(brush, easel.canvasMesh, easel.paintSurface, contact);

    if (contact.contact) {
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
        setBrushColor(hex);
        sfx.play('dip', easel.palette);
        vr.pulse(holdingHand, HAPTICS.dip, 60);
      }
    }
    if (buttonCooldown <= 0 && easel.isPressingButton(tipWorld)) doPrint();
    if (floodCooldown <= 0 && floodBucket.isDunking(tipWorld)) {
      doFlood();
      vr.pulse(holdingHand, HAPTICS.dip, 80);
    }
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

  // Looping slosh while the brush is dragging on the canvas, pitch and
  // volume riding the squish (desktop uses its synthetic squish levels)
  const paintingNow = (holdingHand && contact.contact) || (!renderer.xr.isPresenting && desktop.painting);
  const loopSquish = holdingHand ? contact.squish : (desktop.fat ? 0.85 : 0.35);
  if (paintingNow) {
    if (!strokeLoop) strokeLoop = sfx.startLoop('stroke', easel.canvasMesh, { volume: 0.2 });
    strokeLoop?.setVolume(0.15 + loopSquish * 0.55);
    strokeLoop?.setRate(0.8 + loopSquish * 0.35);
  } else if (strokeLoop) {
    strokeLoop.stop();
    strokeLoop = null;
  }

  brush.update(dt, contact.contact ? contact.squish : 0);
  easel.update(dt);
  easel.paintSurface.updateFlood(dt);
  floodBucket.update(dt);
  prints.update(dt);

  renderer.render(scene, camera);
});
