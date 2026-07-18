import * as THREE from 'three';
import { BRUSH, CANVAS } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// The canvas is a WebGLRenderTarget we stamp soft-edged "dabs" into. We never
// touch a 2D <canvas> per frame (CanvasTexture updates stall inside XR
// sessions on Quest) — everything stays on the GPU. Because dabs accumulate
// with alpha blending, dwell-time saturation falls out for free, exactly like
// the Vacation Simulator "transparency gradient" behavior.
// ─────────────────────────────────────────────────────────────────────────────

function makeDabTexture() {
  // One-time gradient generation on a 2D canvas is fine; it's re-uploaded once.
  const size = 128;
  const cnv = document.createElement('canvas');
  cnv.width = cnv.height = size;
  const ctx = cnv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cnv);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export class PaintSurface {
  constructor(renderer) {
    this.renderer = renderer;
    this.width = CANVAS.width;
    this.height = CANVAS.height;

    const resX = CANVAS.resolution;
    const resY = Math.round((CANVAS.resolution * this.height) / this.width);
    this.rt = new THREE.WebGLRenderTarget(resX, resY, {
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });

    // Stamp scene: an ortho camera over UV space [0,1]² and a single quad we
    // reposition for every dab.
    this.stampScene = new THREE.Scene();
    this.stampCamera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    this.dabMaterial = new THREE.MeshBasicMaterial({
      map: makeDabTexture(),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.dab = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.dabMaterial);
    this.stampScene.add(this.dab);

    // Fullscreen quad used for snapshots (prints) and background fills
    this.copyScene = new THREE.Scene();
    this.copyMaterial = new THREE.MeshBasicMaterial();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.copyMaterial);
    quad.position.set(0.5, 0.5, 0);
    this.copyScene.add(quad);

    this.clear(CANVAS.background);
  }

  get texture() {
    return this.rt.texture;
  }

  // Rendering into an RT mid-XR-frame requires temporarily disabling the XR
  // camera path or three will try to render the stamp in stereo.
  _withTarget(rt, fn) {
    const r = this.renderer;
    const xrWas = r.xr.enabled;
    const prevTarget = r.getRenderTarget();
    const prevAutoClear = r.autoClear;
    r.xr.enabled = false;
    r.autoClear = false;
    r.setRenderTarget(rt);
    fn(r);
    r.setRenderTarget(prevTarget);
    r.autoClear = prevAutoClear;
    r.xr.enabled = xrWas;
  }

  clear(colorHex) {
    const color = new THREE.Color(colorHex);
    this._withTarget(this.rt, (r) => {
      const prevColor = new THREE.Color();
      r.getClearColor(prevColor);
      const prevAlpha = r.getClearAlpha();
      r.setClearColor(color, 1);
      r.clear(true, false, false);
      r.setClearColor(prevColor, prevAlpha);
    });
  }

  /** Stamp a line of dabs from uv A to uv B (each {u,v}), in one RT pass. */
  stampStroke(from, to, radius, color, alpha) {
    const du = (to.u - from.u) * this.width;
    const dv = (to.v - from.v) * this.height;
    const dist = Math.hypot(du, dv);
    const spacing = Math.max(radius * BRUSH.dabSpacing, 0.0015);
    const steps = Math.min(Math.max(1, Math.ceil(dist / spacing)), BRUSH.maxDabsPerFrame);

    this.dabMaterial.color.set(color);
    this.dabMaterial.opacity = alpha;
    // Dab is sized in meters, converted to UV units per-axis so strokes stay
    // round on a non-square canvas.
    const sx = (radius * 2) / this.width;
    const sy = (radius * 2) / this.height;

    this._withTarget(this.rt, (r) => {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        this.dab.position.set(
          from.u + (to.u - from.u) * t,
          from.v + (to.v - from.v) * t,
          0
        );
        this.dab.scale.set(sx, sy, 1);
        r.render(this.stampScene, this.stampCamera);
      }
    });
  }

  /** Copy the current painting into a fresh texture (for peel-off prints). */
  snapshot() {
    const copy = new THREE.WebGLRenderTarget(this.rt.width, this.rt.height, {
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    this.copyMaterial.map = this.texture;
    this._withTarget(copy, (r) => {
      r.render(this.copyScene, this.stampCamera);
    });
    return copy.texture;
  }
}
