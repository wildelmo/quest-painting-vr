import { describe, it, expect } from 'vitest';
import { planStroke } from './paintSurface.js';
import { BRUSH, CANVAS } from './constants.js';

// planStroke is the pure step/spacing core of stampStroke — no three.js / GPU.
// These lock down the properties stampStroke (and the F1 instanced stamper)
// depend on: monotonic step growth, the per-frame dab cap, the spacing floor,
// and a guaranteed dab for a zero-length (single-point) stroke.

const W = CANVAS.width;
const H = CANVAS.height;
const RADIUS = 0.012; // a mid-press dab radius (m)

const uv = (u, v) => ({ u, v });

describe('planStroke', () => {
  it('returns at least one step for a zero-length stroke', () => {
    const { steps } = planStroke(uv(0.5, 0.5), uv(0.5, 0.5), RADIUS, W, H);
    expect(steps).toBeGreaterThanOrEqual(1);
    expect(steps).toBe(1);
  });

  it('reports zero distance for a zero-length stroke', () => {
    const { dist } = planStroke(uv(0.3, 0.7), uv(0.3, 0.7), RADIUS, W, H);
    expect(dist).toBe(0);
  });

  it('grows the step count as the stroke gets longer', () => {
    const short = planStroke(uv(0.5, 0.5), uv(0.52, 0.5), RADIUS, W, H).steps;
    const mid = planStroke(uv(0.5, 0.5), uv(0.7, 0.5), RADIUS, W, H).steps;
    const long = planStroke(uv(0.5, 0.5), uv(0.95, 0.5), RADIUS, W, H).steps;
    // Strictly increasing across these well-separated distances (all below cap).
    expect(mid).toBeGreaterThan(short);
    expect(long).toBeGreaterThan(mid);
  });

  it('never returns fewer steps for a longer stroke (monotonic)', () => {
    let prev = 0;
    for (let d = 0; d <= 1; d += 0.05) {
      const { steps } = planStroke(uv(0, 0.5), uv(d, 0.5), RADIUS, W, H);
      expect(steps).toBeGreaterThanOrEqual(prev);
      prev = steps;
    }
  });

  it('caps the step count at BRUSH.maxDabsPerFrame for a fast full-width swipe', () => {
    // Tiny radius -> spacing hits the floor -> raw step count would be ~400.
    const { steps } = planStroke(uv(0, 0.5), uv(1, 0.5), 0.001, W, H);
    expect(steps).toBe(BRUSH.maxDabsPerFrame);
    expect(steps).toBeLessThanOrEqual(BRUSH.maxDabsPerFrame);
  });

  it('applies the spacing floor (0.0015 m) when radius * dabSpacing is smaller', () => {
    // radius 0 -> radius * dabSpacing = 0, so spacing is clamped to the floor.
    const { spacing } = planStroke(uv(0, 0), uv(0, 0), 0, W, H);
    expect(spacing).toBe(0.0015);
  });

  it('uses radius * dabSpacing for spacing once it clears the floor', () => {
    const radius = 0.02; // 0.02 * 0.35 = 0.007 m, above the 0.0015 floor
    const { spacing } = planStroke(uv(0, 0), uv(0, 0), radius, W, H);
    expect(spacing).toBeCloseTo(radius * BRUSH.dabSpacing, 12);
    expect(spacing).toBeGreaterThan(0.0015);
  });

  it('spaces dabs by radius * dabSpacing (fewer, fatter dabs at larger radius)', () => {
    const line = { from: uv(0.1, 0.5), to: uv(0.6, 0.5) };
    const thin = planStroke(line.from, line.to, 0.006, W, H).steps;
    const fat = planStroke(line.from, line.to, 0.024, W, H).steps;
    // Bigger radius -> bigger spacing -> fewer dabs for the same path length.
    expect(fat).toBeLessThan(thin);
  });
});
