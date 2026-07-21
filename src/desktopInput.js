import * as THREE from 'three';

// Desktop dev fallback so we can iterate without a headset: left-drag on the
// canvas paints (hold Shift for a fat squishy stroke), 1/2/3 pick the brush,
// click a paint bucket to pick a color, click the water cup to wash, click a
// squeeze tube for a splat, click the floor bucket to flood the canvas, click
// the green button to print, right-drag to look around. This drives the same
// brush model inputs as VR — a virtual brush is placed at the mouse hit point
// with a synthetic penetration depth.

export class DesktopInput {
  constructor(renderer, camera, {
    canvasMesh, easel, sideTable, tubes, floodBucket, getBrush,
    onPaint, onDip, onWash, onTubeSplat, onButton, onFlood,
  }) {
    this.camera = camera;
    this.canvasMesh = canvasMesh;
    this.easel = easel;
    this.sideTable = sideTable;
    this.tubes = tubes;
    this.floodBucket = floodBucket;
    this.getBrush = getBrush;
    this.onPaint = onPaint;
    this.onDip = onDip;
    this.onWash = onWash;
    this.onTubeSplat = onTubeSplat;
    this.onButton = onButton;
    this.onFlood = onFlood;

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

  /** Walk up from a hit child to the entry in `list` that owns it. */
  _findOwner(hits, list) {
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj) {
      const owner = list.find((o) => o === obj || o.mesh === obj);
      if (owner) return owner;
      obj = obj.parent;
    }
    return null;
  }

  _down(e) {
    if (e.button === 2) { this.looking = true; return; }
    this._cast(e);

    const wells = this.easel.palette.wells;
    const well = this._findOwner(
      this.raycaster.intersectObjects(wells.map((w) => w.mesh)),
      wells.map((w) => w.mesh)
    );
    if (well) {
      const entry = wells.find((w) => w.mesh === well);
      this.onDip(entry.hex);
      entry.bounce = 1;
      return;
    }
    if (this.raycaster.intersectObject(this.easel.button).length) {
      this.onButton();
      return;
    }
    if (this.sideTable && this.raycaster.intersectObject(this.sideTable.water).length) {
      this.onWash();
      return;
    }
    if (this.tubes) {
      const tube = this._findOwner(this.raycaster.intersectObjects(this.tubes, true), this.tubes);
      if (tube) {
        this.onTubeSplat(tube);
        return;
      }
    }
    if (this.floodBucket && this.raycaster.intersectObject(this.floodBucket, true).length) {
      this.onFlood();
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
    const p = this.getBrush().params;
    const squish = this.fat ? 0.85 : 0.35;
    const shaped = Math.pow(squish, p.radiusCurve);
    this.onPaint({
      contact: true,
      u: hit.uv.x,
      v: hit.uv.y,
      squish,
      radius: p.minRadius + (p.maxRadius - p.minRadius) * shaped,
      alpha: p.minAlpha + (p.maxAlpha - p.minAlpha) * squish,
    }, isStart);
  }
}
