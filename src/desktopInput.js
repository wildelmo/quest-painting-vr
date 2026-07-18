import * as THREE from 'three';
import { BRUSH } from './constants.js';

// Desktop dev fallback so we can iterate without a headset: left-drag on the
// canvas paints (hold Shift for a fat squishy stroke), click a palette blob to
// pick a color, click the green button to print, right-drag to look around.
// This drives the same brush model inputs as VR — a virtual brush is placed at
// the mouse hit point with a synthetic penetration depth.

export class DesktopInput {
  constructor(renderer, camera, { canvasMesh, easel, onPaint, onDip, onButton }) {
    this.camera = camera;
    this.canvasMesh = canvasMesh;
    this.easel = easel;
    this.onPaint = onPaint;
    this.onDip = onDip;
    this.onButton = onButton;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.painting = false;
    this.looking = false;
    this.yaw = 0;
    this.pitch = 0;
    this.fat = false;

    const el = renderer.domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', () => { this.painting = false; this.looking = false; });
    window.addEventListener('keydown', (e) => { if (e.key === 'Shift') this.fat = true; });
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') this.fat = false; });
  }

  _cast(e) {
    this.pointer.set(
      (e.clientX / window.innerWidth) * 2 - 1,
      -(e.clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  _down(e) {
    if (e.button === 2) { this.looking = true; return; }
    this._cast(e);

    const blobHits = this.raycaster.intersectObjects(
      this.easel.palette.wells.map((w) => w.mesh)
    );
    if (blobHits.length) {
      const well = this.easel.palette.wells.find((w) => w.mesh === blobHits[0].object);
      this.onDip(well.hex);
      well.bounce = 1;
      return;
    }
    if (this.raycaster.intersectObject(this.easel.button).length) {
      this.onButton();
      return;
    }
    if (this.raycaster.intersectObject(this.canvasMesh).length) {
      this.painting = true;
      this._paint(e, true);
    }
  }

  _move(e) {
    if (this.looking) {
      this.yaw -= e.movementX * 0.004;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.004, -1.2, 1.2);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }
    if (this.painting) this._paint(e, false);
  }

  _paint(e, isStart) {
    this._cast(e);
    const hit = this.raycaster.intersectObject(this.canvasMesh)[0];
    if (!hit) return;
    const squish = this.fat ? 0.85 : 0.35;
    const shaped = Math.pow(squish, BRUSH.radiusCurve);
    this.onPaint({
      contact: true,
      u: hit.uv.x,
      v: hit.uv.y,
      squish,
      radius: BRUSH.minRadius + (BRUSH.maxRadius - BRUSH.minRadius) * shaped,
      alpha: BRUSH.minAlpha + (BRUSH.maxAlpha - BRUSH.minAlpha) * squish,
    }, isStart);
  }
}
