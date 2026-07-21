import * as THREE from 'three';
import { BRUSH, CANVAS } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// The canvas is a WebGLRenderTarget we stamp soft-edged "dabs" into. We never
// touch a 2D <canvas> per frame (CanvasTexture updates stall inside XR
// sessions on Quest) — everything stays on the GPU. Because dabs accumulate
// with alpha blending, dwell-time saturation falls out for free, exactly like
// the Vacation Simulator "transparency gradient" behavior.
// ─────────────────────────────────────────────────────────────────────────────

function makeDabTexture(stops) {
  // One-time gradient generation on a 2D canvas is fine; it's re-uploaded once.
  const size = 128;
  const cnv = document.createElement('canvas');
  cnv.width = cnv.height = size;
  const ctx = cnv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, alpha] of stops) {
    g.addColorStop(offset, `rgba(255,255,255,${alpha})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cnv);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// Dab edge profiles, one per paint type: watercolor feathers out, the round
// brush has a soft-but-solid core, the marker is nearly crisp.
const DAB_PROFILES = {
  soft: [[0, 0.65], [0.45, 0.42], [1, 0]],
  medium: [[0, 1], [0.62, 0.92], [1, 0]],
  hard: [[0, 1], [0.85, 0.95], [1, 0]],
};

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
    this.dabMaterials = {};
    for (const [name, stops] of Object.entries(DAB_PROFILES)) {
      this.dabMaterials[name] = new THREE.MeshBasicMaterial({
        map: makeDabTexture(stops),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
    }
    this.dabMaterial = this.dabMaterials.medium;
    this.dab = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.dabMaterial);
    this.stampScene.add(this.dab);

    // Fullscreen quad used for snapshots (prints) and background fills
    this.copyScene = new THREE.Scene();
    this.copyMaterial = new THREE.MeshBasicMaterial();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.copyMaterial);
    quad.position.set(0.5, 0.5, 0);
    this.copyScene.add(quad);

    this.flood = null;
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
  stampStroke(from, to, radius, color, alpha, { hardness = 'medium', dabSpacing = BRUSH.dabSpacing } = {}) {
    const du = (to.u - from.u) * this.width;
    const dv = (to.v - from.v) * this.height;
    const dist = Math.hypot(du, dv);
    const spacing = Math.max(radius * dabSpacing, 0.0015);
    const steps = Math.min(Math.max(1, Math.ceil(dist / spacing)), BRUSH.maxDabsPerFrame);

    this.dabMaterial = this.dabMaterials[hardness] ?? this.dabMaterials.medium;
    this.dab.material = this.dabMaterial;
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

  /** A juicy paint-tube splat: one fat blob plus scattered satellites. */
  stampSplat(u, v, color) {
    const main = 0.045 + Math.random() * 0.02;
    const at = { u, v };
    this.stampStroke(at, at, main, color, 0.95, { hardness: 'hard' });
    const count = 6 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = main * 0.9 + Math.random() * 0.06;
      const s = {
        u: u + (Math.cos(ang) * d) / this.width,
        v: v + (Math.sin(ang) * d) / this.height,
      };
      this.stampStroke(s, s, 0.006 + Math.random() * 0.014, color, 0.95, { hardness: 'hard' });
    }
  }

  /** Start an animated flood-fill of the whole canvas (fresh-start bucket). */
  startFlood(colorHex) {
    this.flood = { color: colorHex, t: 0 };
  }

  /** Advance the flood animation; call once per frame. */
  updateFlood(dt) {
    if (!this.flood) return;
    this.flood.t += dt / 0.55;
    const t = Math.min(1, this.flood.t);
    // A growing splat from low on the canvas that swallows the picture
    const radius = 0.05 + t * t * 0.95;
    const uv = { u: 0.5, v: 0.12 };
    this.stampStroke(uv, uv, radius, this.flood.color, 0.9);
    if (t >= 1) {
      // Finish exact: the soft dab edge never quite reaches full coverage
      this.clear(this.flood.color);
      this.flood = null;
    }
  }

  /** Download the current painting as a PNG (desktop only). */
  savePNG(filename = 'splat-studio.png') {
    const { width, height } = this.rt;
    const pixels = new Uint8Array(width * height * 4);
    this.renderer.readRenderTargetPixels(this.rt, 0, 0, width, height, pixels);
    const cnv = document.createElement('canvas');
    cnv.width = width;
    cnv.height = height;
    const ctx = cnv.getContext('2d');
    const img = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      // GL reads rows bottom-up; PNG wants top-down
      img.data.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4);
    }
    ctx.putImageData(img, 0, 0);
    cnv.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, 'image/png');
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
