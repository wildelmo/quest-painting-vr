import * as THREE from 'three';
import { BRUSH, CANVAS } from './constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// The canvas is a WebGLRenderTarget we stamp soft-edged "dabs" into. We never
// touch a 2D <canvas> per frame (CanvasTexture updates stall inside XR
// sessions on Quest) — everything stays on the GPU. Because dabs accumulate
// with alpha blending, dwell-time saturation falls out for free, exactly like
// the Vacation Simulator "transparency gradient" behavior.
//
// F1: a whole stroke's dabs are written into ONE THREE.InstancedMesh and drawn
// with a SINGLE renderer.render() call, instead of one render() per dab (which
// tanked the Quest frame time — the old loop could issue up to 80 renders per
// stampStroke, and Phase-2 features like kaleidoscope×8 would have multiplied
// that). Per-instance color AND alpha plumbing is built in now so per-dab
// color paints (rainbow / Unicorn Juice, Phase 2) drop in without a rewrite.
// ─────────────────────────────────────────────────────────────────────────────

// Reused scratch objects — stampStroke is not reentrant, so module-level is safe
// and keeps the hot path allocation-free.
const _dabDummy = new THREE.Object3D();
const _dabColor = new THREE.Color();

function makeDabTexture() {
  // One-time gradient generation on a 2D canvas is fine; it's re-uploaded once.
  const size = 128;
  const cnv = document.createElement('canvas');
  cnv.width = cnv.height = size;
  const ctx = cnv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.92)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cnv);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// ─────────────────────────────────────────────────────────────────────────────
// F3 persistence helper. WebGL reads/writes framebuffers bottom-up (row 0 is the
// BOTTOM of the image), while <canvas> ImageData / PNG are top-down (row 0 is the
// TOP). flipRowsRGBA converts between the two so a persisted PNG is a correctly
// oriented image AND the exportPixels() → PNG → importPixels() round trip is
// pixel-exact. Used only on the debounced persistence path (never per frame).
// ─────────────────────────────────────────────────────────────────────────────
function flipRowsRGBA(src, width, height) {
  const rowBytes = width * 4;
  const out = new Uint8Array(src.length);
  for (let y = 0; y < height; y++) {
    const from = y * rowBytes;
    const to = (height - 1 - y) * rowBytes;
    out.set(src.subarray(from, from + rowBytes), to);
  }
  return out;
}

/**
 * Pure step/spacing math for a stroke — NO three.js / GPU dependency, so it is
 * unit-testable in isolation (E11 hook). `stampStroke` calls this.
 *
 * @param from   {u,v} start in UV space [0,1]²
 * @param to     {u,v} end in UV space [0,1]²
 * @param radius dab radius in meters
 * @param width  canvas width in meters
 * @param height canvas height in meters
 * @returns { steps, spacing, dist } — dist in meters, spacing in meters,
 *          steps clamped to [1, BRUSH.maxDabsPerFrame].
 */
export function planStroke(from, to, radius, width, height) {
  const du = (to.u - from.u) * width;
  const dv = (to.v - from.v) * height;
  const dist = Math.hypot(du, dv);
  const spacing = Math.max(radius * BRUSH.dabSpacing, 0.0015);
  const steps = Math.min(Math.max(1, Math.ceil(dist / spacing)), BRUSH.maxDabsPerFrame);
  return { steps, spacing, dist };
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

    // Stamp scene: an ortho camera over UV space [0,1]² and ONE instanced quad
    // that holds every dab of a stroke, drawn in a single render() call.
    this.stampScene = new THREE.Scene();
    this.stampCamera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);

    const maxDabs = BRUSH.maxDabsPerFrame;
    this.maxDabs = maxDabs;

    this.dabGeometry = new THREE.PlaneGeometry(1, 1);
    // Per-instance alpha lives in a custom InstancedBufferAttribute consumed by
    // the material below (per-instance color rides three's setColorAt path).
    this._dabAlphas = new Float32Array(maxDabs);
    this.dabGeometry.setAttribute(
      'aDabAlpha',
      new THREE.InstancedBufferAttribute(this._dabAlphas, 1).setUsage(THREE.DynamicDrawUsage)
    );

    this.dabMaterial = new THREE.MeshBasicMaterial({
      map: makeDabTexture(),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    // Inject per-instance color + alpha into the stock MeshBasic shader:
    //  - `vColor` is produced by three's USE_INSTANCING_COLOR path in the
    //    vertex stage (from instanceColor / setColorAt) but this three build
    //    does NOT consume it in the fragment stage unless vertexColors is on,
    //    so we forward + multiply it ourselves.
    //  - `aDabAlpha` is our own per-instance attribute; it multiplies the dab
    //    texture's soft falloff so alpha accumulation matches the old per-dab
    //    `material.opacity = alpha` behavior exactly.
    this.dabMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aDabAlpha;\nvarying float vDabAlpha;'
        )
        .replace('#include <color_vertex>', '#include <color_vertex>\n\tvDabAlpha = aDabAlpha;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec4 vColor;\nvarying float vDabAlpha;'
        )
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n\tdiffuseColor.rgb *= vColor.rgb;\n\tdiffuseColor.a *= vDabAlpha;'
        );
    };

    this.dabMesh = new THREE.InstancedMesh(this.dabGeometry, this.dabMaterial, maxDabs);
    this.dabMesh.frustumCulled = false;
    this.dabMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Allocate instanceColor (setColorAt) so USE_INSTANCING_COLOR is defined and
    // `vColor` exists at shader-compile time. Seeded white; overwritten per dab.
    const white = _dabColor.setRGB(1, 1, 1);
    for (let i = 0; i < maxDabs; i++) this.dabMesh.setColorAt(i, white);
    this.dabMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.stampScene.add(this.dabMesh);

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

  /**
   * Stamp a line of dabs from uv A to uv B (each {u,v}), in ONE RT pass.
   * Signature and visual result are identical to the pre-F1 per-dab loop.
   */
  stampStroke(from, to, radius, color, alpha) {
    const { steps } = planStroke(from, to, radius, this.width, this.height);

    // Dab is sized in meters, converted to UV units per-axis so strokes stay
    // round on a non-square canvas.
    const sx = (radius * 2) / this.width;
    const sy = (radius * 2) / this.height;
    _dabColor.set(color);

    // Write one instance per dab. We start at i=1 (t>0) so we never re-stamp the
    // seam already laid down by the previous call's endpoint — same as before.
    for (let i = 1; i <= steps; i++) {
      const idx = i - 1;
      const t = i / steps;
      _dabDummy.position.set(
        from.u + (to.u - from.u) * t,
        from.v + (to.v - from.v) * t,
        0
      );
      _dabDummy.scale.set(sx, sy, 1);
      _dabDummy.updateMatrix();
      this.dabMesh.setMatrixAt(idx, _dabDummy.matrix);
      this.dabMesh.setColorAt(idx, _dabColor);
      this._dabAlphas[idx] = alpha;
    }

    // Only the first `steps` instances draw; they draw in index (path) order so
    // overlapping dabs alpha-blend exactly like the old sequential loop.
    this.dabMesh.count = steps;
    this.dabMesh.instanceMatrix.needsUpdate = true;
    this.dabMesh.instanceColor.needsUpdate = true;
    this.dabGeometry.getAttribute('aDabAlpha').needsUpdate = true;

    this._withTarget(this.rt, (r) => {
      r.render(this.stampScene, this.stampCamera);
    });
  }

  /**
   * Copy the current painting into a fresh render target (for peel-off prints).
   * Returns the WebGLRenderTarget itself so the caller OWNS it and can dispose
   * it (E2 leak fix). Its texture is still reachable as `rt.texture`.
   */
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
    return copy;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // F3 persistence: pixel export/import. Both are ADDITIVE — they touch no
  // existing state and leave the public stamp/snapshot API unchanged.
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Read the painting's pixels off the GPU (RGBA8), returned top-down so the
   * buffer drops straight into a <canvas> ImageData / PNG.
   *
   * ⚠️ This is a SYNCHRONOUS GPU readback (`readRenderTargetPixels`) and stalls
   * the pipeline — it is ONLY legal on the debounced persistence / camera-capture
   * path (see ROADMAP "No mid-session GPU readbacks"). Never call it per frame.
   *
   * @returns {{ width:number, height:number, pixels:Uint8Array }} top-down RGBA.
   */
  exportPixels() {
    const { width, height } = this.rt;
    const raw = new Uint8Array(width * height * 4);
    // Origin (0,0) = bottom-left; rows come back bottom-up.
    this.renderer.readRenderTargetPixels(this.rt, 0, 0, width, height, raw);
    return { width, height, pixels: flipRowsRGBA(raw, width, height) };
  }

  /**
   * Blit a top-down RGBA image back into the paint RT (F3 restore / E13
   * context-restore). Reuses the fullscreen-quad copy pass, so a source whose
   * dimensions differ from the current RT is rescaled by the linear blit rather
   * than rejected — resolution can change between saves without data loss.
   *
   * @param image {{ width:number, height:number, pixels:Uint8Array|Uint8ClampedArray }}
   *        top-down RGBA, as produced by exportPixels() / decoded from a PNG.
   */
  importPixels(image) {
    const { width, height, pixels } = image;
    // Back to bottom-up for the DataTexture (DataTexture ignores flipY, so the
    // row order must already match the GL sampling convention).
    const bottomUp = flipRowsRGBA(pixels, width, height);
    const tex = new THREE.DataTexture(bottomUp, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    // Match the RT texture's color space so the copy introduces no color shift.
    tex.colorSpace = this.rt.texture.colorSpace;
    tex.needsUpdate = true;

    const prevMap = this.copyMaterial.map;
    this.copyMaterial.map = tex;
    this._withTarget(this.rt, (r) => {
      r.render(this.copyScene, this.stampCamera);
    });
    this.copyMaterial.map = prevMap;
    tex.dispose();
  }
}
