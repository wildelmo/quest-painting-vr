import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { HAPTICS, PAINT_COLORS } from './constants.js';
import { buildRoom } from './room.js';
import { Easel } from './easel.js';
import { Brush } from './brush.js';
import { computeBrushContact, makeContactResult } from './brushModel.js';
import { PrintManager } from './prints.js';
import { FloodBucket } from './floodBucket.js';
import { SideTable, WASH_COLOR } from './sideTable.js';
import { PaintTube, TUBE_PARAMS } from './paintTube.js';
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

// The art cart: watercolor + marker pots, wash cup, squeeze tubes
const sideTable = new SideTable();
sideTable.position.set(1.05, 0, -0.72);
sideTable.rotation.y = -0.35;
scene.add(sideTable);

// Three paint types, each its own grabbable brush living in its own pot
const brushes = [new Brush('round'), new Brush('watercolor'), new Brush('marker')];
const tubes = [PAINT_COLORS[0], PAINT_COLORS[2], PAINT_COLORS[4], PAINT_COLORS[3]].map(
  (hex) => new PaintTube(hex)
);
const homes = new Map([
  [brushes[0], easel.brushHome],
  [brushes[1], sideTable.brushHomes[0]],
  [brushes[2], sideTable.brushHomes[1]],
  ...tubes.map((t, i) => [t, sideTable.tubeHomes[i]]),
]);

function sendHome(obj) {
  const home = homes.get(obj);
  if (!home) return;
  home.getWorldPosition(obj.position);
  home.getWorldQuaternion(obj.quaternion);
}

for (const b of brushes) {
  b.userData.grabbable = true;
  b.userData.snapToHand = true;
  b.contact = makeContactResult();
  b.dipCooldown = 0;
  scene.add(b);
  sendHome(b);
}
for (const t of tubes) {
  t.contact = makeContactResult();
  t.cooldown = 0;
  scene.add(t);
  sendHome(t);
}

// Fresh-start bucket on the floor beside the easel: it mirrors the last
// loaded color; dunk a brush in it to flood the whole canvas with that color
const floodBucket = new FloodBucket('#' + brushes[0].color.getHexString());
floodBucket.position.set(-0.85, 0, -0.5);
scene.add(floodBucket);

const prints = new PrintManager(scene, galleryWall);
const sfx = new Sfx(camera);

// ── Painting state ───────────────────────────────────────────────────────────
let buttonCooldown = 0;
let floodCooldown = 0;
let strokeLoop = null;

// Desktop paints with one brush at a time; 1/2/3 switch it
let activeBrushIndex = 0;
const activeBrush = () => brushes[activeBrushIndex];

function setBrushColor(brush, hex) {
  brush.setColor(hex);
  floodBucket.setColor(hex);
}

function applyStroke(brush, c, isStart) {
  const s = brush.stroke;
  if (isStart) {
    s.lastUV.u = c.u;
    s.lastUV.v = c.v;
    sfx.play('stroke', easel.canvasMesh, { volume: 0.5 + c.squish * 0.5 });
  }
  easel.paintSurface.stampStroke(s.lastUV, c, c.radius, brush.color, c.alpha, {
    hardness: brush.params.hardness,
    dabSpacing: brush.params.dabSpacing,
  });
  s.lastUV.u = c.u;
  s.lastUV.v = c.v;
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

function doFlood(brush) {
  if (floodCooldown > 0) return;
  floodCooldown = 1.5;
  floodBucket.setColor('#' + brush.color.getHexString());
  floodBucket.splash();
  easel.paintSurface.startFlood('#' + brush.color.getHexString());
  sfx.play('dip', floodBucket, { volume: 1, rate: 0.7 });
}

function doWash(brush) {
  setBrushColor(brush, WASH_COLOR);
  sideTable.splashWater();
  sfx.play('dip', sideTable.water, { rate: 1.25 });
}

function doSplat(tube, u, v) {
  easel.paintSurface.stampSplat(u, v, tube.hex);
  tube.squirt();
  tube.cooldown = 0.5;
  sfx.play('pop', easel.canvasMesh, { rate: 0.8 });
}

// ── Input ────────────────────────────────────────────────────────────────────
const vr = new VrInput(renderer, scene, {
  grabbables: () => [...brushes, ...tubes, ...prints.prints.map((p) => p.group)],
  onGrab: (obj, hand) => {
    vr.pulse(hand, 0.4, 30);
    if (obj.userData.print) sfx.play('peel', obj, { volume: 0.4 });
  },
  onRelease: (obj, hand) => {
    if (obj instanceof Brush || obj.userData.tube) {
      sendHome(obj);
      if (obj.stroke) obj.stroke.wasPainting = false;
      if (obj.contact) {
        obj.contact.contact = false;
        obj.contact.squish = 0;
      }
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
  sideTable,
  tubes,
  floodBucket,
  getBrush: activeBrush,
  onPaint: (c, isStart) => {
    const b = activeBrush();
    applyStroke(b, c, isStart || !b.stroke.wasPainting);
    b.stroke.wasPainting = true;
  },
  onDip: (hex) => {
    setBrushColor(activeBrush(), hex);
    sfx.play('dip', easel.palette);
  },
  onWash: () => doWash(activeBrush()),
  onTubeSplat: (tube) => {
    if (tube.cooldown <= 0) doSplat(tube, 0.3 + Math.random() * 0.4, 0.3 + Math.random() * 0.4);
  },
  onButton: doPrint,
  onFlood: () => doFlood(activeBrush()),
});

// Desktop keys: 1/2/3 pick the brush, S saves the painting as a PNG
window.addEventListener('keydown', (e) => {
  if (renderer.xr.isPresenting) return;
  if (e.key === 's' || e.key === 'S') easel.paintSurface.savePNG();
  const idx = ['1', '2', '3'].indexOf(e.key);
  if (idx >= 0) activeBrushIndex = idx;
});

// ── Frame loop ───────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
const tipWorld = new THREE.Vector3();
const tipForward = new THREE.Vector3();
const heldQuat = new THREE.Quaternion();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  buttonCooldown = Math.max(0, buttonCooldown - dt);
  floodCooldown = Math.max(0, floodCooldown - dt);
  for (const b of brushes) b.dipCooldown = Math.max(0, b.dipCooldown - dt);
  for (const t of tubes) t.cooldown = Math.max(0, t.cooldown - dt);

  let anyVrPainting = false;
  let loopSquish = 0;

  for (const hand of vr.hands) {
    const held = hand.held;
    if (!held) continue;

    if (held instanceof Brush) {
      computeBrushContact(held, easel.canvasMesh, easel.paintSurface, held.contact, held.params);
      if (held.contact.contact) {
        applyStroke(held, held.contact, !held.stroke.wasPainting);
        vr.pulse(hand, HAPTICS.strokeBase + HAPTICS.strokeScale * held.contact.squish, 30);
        held.stroke.wasPainting = true;
        anyVrPainting = true;
        loopSquish = Math.max(loopSquish, held.contact.squish);
      } else {
        held.stroke.wasPainting = false;
      }

      // Dips, washes, dunks, and button presses use the bristle-tip position
      held.getWorldPosition(tipWorld);
      held.getWorldQuaternion(heldQuat);
      tipForward.set(0, 0, -1).applyQuaternion(heldQuat);
      tipWorld.addScaledVector(tipForward, held.params.bristleLength * 0.85);

      if (held.dipCooldown <= 0) {
        const hex = easel.palette.tryDip(tipWorld);
        if (hex) {
          held.dipCooldown = 0.35;
          setBrushColor(held, hex);
          sfx.play('dip', easel.palette);
          vr.pulse(hand, HAPTICS.dip, 60);
        } else if (sideTable.isWashing(tipWorld)) {
          held.dipCooldown = 0.5;
          doWash(held);
          vr.pulse(hand, HAPTICS.dip, 60);
        } else if (floodCooldown <= 0 && floodBucket.isDunking(tipWorld)) {
          doFlood(held);
          vr.pulse(hand, HAPTICS.dip, 80);
        }
      }
      if (buttonCooldown <= 0 && easel.isPressingButton(tipWorld)) doPrint();
    } else if (held.userData.tube) {
      // Smack a squeeze tube against the canvas → splat!
      computeBrushContact(held, easel.canvasMesh, easel.paintSurface, held.contact, TUBE_PARAMS);
      if (held.cooldown <= 0 && held.contact.contact) {
        doSplat(held, held.contact.u, held.contact.v);
        vr.pulse(hand, 0.9, 60);
      }
    }
  }

  // Empty-handed button smacks
  for (const hand of vr.hands) {
    if (hand.held) continue;
    vr.grabPoint(hand, tipWorld);
    if (buttonCooldown <= 0 && easel.isPressingButton(tipWorld)) {
      doPrint();
      vr.pulse(hand, HAPTICS.button, 60);
    }
  }

  // Looping slosh while any brush drags on the canvas, pitch and volume
  // riding the squish (desktop uses its synthetic squish levels)
  const desktopPainting = !renderer.xr.isPresenting && desktop.painting;
  if (desktopPainting) loopSquish = Math.max(loopSquish, desktop.fat ? 0.85 : 0.35);
  if (anyVrPainting || desktopPainting) {
    if (!strokeLoop) strokeLoop = sfx.startLoop('stroke', easel.canvasMesh, { volume: 0.2 });
    strokeLoop?.setVolume(0.15 + loopSquish * 0.55);
    strokeLoop?.setRate(0.8 + loopSquish * 0.35);
  } else if (strokeLoop) {
    strokeLoop.stop();
    strokeLoop = null;
  }

  for (const b of brushes) {
    const holding = vr.handHolding(b);
    b.update(dt, holding && b.contact.contact ? b.contact.squish : 0);
  }
  for (const t of tubes) t.update(dt);
  easel.update(dt);
  easel.paintSurface.updateFlood(dt);
  floodBucket.update(dt);
  sideTable.update(dt);
  prints.update(dt);

  renderer.render(scene, camera);
});
