import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventBus, Progress, EVENTS, MILESTONES } from './eventBus.js';

// F2 event bus is the decoupling seam for celebrations/onboarding/the Pal.
// These lock down the pub/sub contract (subscribe, unsubscribe, once) and the
// Progress tracker (milestone flags latch on first occurrence, counts tick).

describe('EventBus pub/sub', () => {
  let bus;
  beforeEach(() => {
    bus = new EventBus();
  });

  it('delivers the payload to a subscriber', () => {
    const fn = vi.fn();
    bus.on('painted', fn);
    const payload = { u: 0.5, v: 0.5, isStart: true };
    bus.emit('painted', payload);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(payload);
  });

  it('fans out to every subscriber of a name', () => {
    const a = vi.fn();
    const b = vi.fn();
    bus.on('dipped', a).on('dipped', b);
    bus.emit('dipped', { color: '#ff2438' });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('does not cross-deliver between names', () => {
    const painted = vi.fn();
    const dipped = vi.fn();
    bus.on('painted', painted);
    bus.on('dipped', dipped);
    bus.emit('painted', {});
    expect(painted).toHaveBeenCalledTimes(1);
    expect(dipped).not.toHaveBeenCalled();
  });

  it('emitting a name with no listeners is a safe no-op', () => {
    expect(() => bus.emit('nobody-home', { x: 1 })).not.toThrow();
  });

  it('emits with an undefined payload without throwing', () => {
    const fn = vi.fn();
    bus.on('printed', fn);
    expect(() => bus.emit('printed')).not.toThrow();
    expect(fn).toHaveBeenCalledWith(undefined);
  });

  it('ignores a non-function subscriber', () => {
    expect(() => bus.on('painted', null)).not.toThrow();
    expect(bus.listenerCount('painted')).toBe(0);
  });

  describe('off()', () => {
    it('detaches a listener so it stops receiving', () => {
      const fn = vi.fn();
      bus.on('grabbed', fn);
      bus.emit('grabbed', {});
      bus.off('grabbed', fn);
      bus.emit('grabbed', {});
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('only detaches the matching function', () => {
      const keep = vi.fn();
      const drop = vi.fn();
      bus.on('released', keep);
      bus.on('released', drop);
      bus.off('released', drop);
      bus.emit('released', {});
      expect(keep).toHaveBeenCalledTimes(1);
      expect(drop).not.toHaveBeenCalled();
    });

    it('off() for an unknown name or fn is a harmless no-op', () => {
      const fn = vi.fn();
      expect(() => bus.off('never-registered', fn)).not.toThrow();
      bus.on('painted', fn);
      expect(() => bus.off('painted', () => {})).not.toThrow();
      bus.emit('painted', {});
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('reports a live listener count that drops after off()', () => {
      const fn = vi.fn();
      bus.on('tacked', fn);
      expect(bus.listenerCount('tacked')).toBe(1);
      bus.off('tacked', fn);
      expect(bus.listenerCount('tacked')).toBe(0);
    });
  });

  describe('once()', () => {
    it('fires exactly once across multiple emits', () => {
      const fn = vi.fn();
      bus.once('printed', fn);
      bus.emit('printed', { print: 1 });
      bus.emit('printed', { print: 2 });
      bus.emit('printed', { print: 3 });
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn).toHaveBeenCalledWith({ print: 1 });
    });

    it('can be detached with off() before it ever fires', () => {
      const fn = vi.fn();
      bus.once('tacked', fn);
      bus.off('tacked', fn);
      bus.emit('tacked', {});
      expect(fn).not.toHaveBeenCalled();
    });

    it('coexists with a persistent on() listener for the same name', () => {
      const persistent = vi.fn();
      const single = vi.fn();
      bus.on('painted', persistent);
      bus.once('painted', single);
      bus.emit('painted', {});
      bus.emit('painted', {});
      expect(persistent).toHaveBeenCalledTimes(2);
      expect(single).toHaveBeenCalledTimes(1);
    });
  });

  describe('mutation during emit', () => {
    it('does not fire a listener added by another listener in the same emit', () => {
      const late = vi.fn();
      bus.on('painted', () => bus.on('painted', late));
      bus.emit('painted', {});
      expect(late).not.toHaveBeenCalled();
      bus.emit('painted', {});
      expect(late).toHaveBeenCalledTimes(1);
    });

    it('honors off() called from within an emit for a not-yet-run listener', () => {
      const second = vi.fn();
      bus.on('painted', () => bus.off('painted', second));
      bus.on('painted', second);
      bus.emit('painted', {});
      expect(second).not.toHaveBeenCalled();
    });

    it('supports a handler emitting a different event (nested emit)', () => {
      const milestone = vi.fn();
      bus.on('milestone', milestone);
      bus.on('painted', () => bus.emit('milestone', { name: 'firstPaint' }));
      bus.emit('painted', {});
      expect(milestone).toHaveBeenCalledWith({ name: 'firstPaint' });
    });
  });

  describe('clear()', () => {
    it('clears one name', () => {
      const a = vi.fn();
      const b = vi.fn();
      bus.on('painted', a);
      bus.on('dipped', b);
      bus.clear('painted');
      bus.emit('painted', {});
      bus.emit('dipped', {});
      expect(a).not.toHaveBeenCalled();
      expect(b).toHaveBeenCalledTimes(1);
    });

    it('clears everything when called with no name', () => {
      const a = vi.fn();
      bus.on('painted', a);
      bus.clear();
      bus.emit('painted', {});
      expect(a).not.toHaveBeenCalled();
    });
  });
});

describe('EVENTS / MILESTONES constants', () => {
  it('exposes the documented gameplay event names', () => {
    expect(EVENTS.PAINTED).toBe('painted');
    expect(EVENTS.DIPPED).toBe('dipped');
    expect(EVENTS.PRINTED).toBe('printed');
    expect(EVENTS.TACKED).toBe('tacked');
    expect(EVENTS.GRABBED).toBe('grabbed');
    expect(EVENTS.RELEASED).toBe('released');
    expect(EVENTS.MILESTONE).toBe('milestone');
  });

  it('is frozen so names cannot drift at runtime', () => {
    expect(Object.isFrozen(EVENTS)).toBe(true);
    expect(Object.isFrozen(MILESTONES)).toBe(true);
  });
});

describe('Progress tracker', () => {
  let bus;
  let progress;
  beforeEach(() => {
    bus = new EventBus();
    progress = new Progress(bus);
  });

  it('starts with all flags false and all counts zero', () => {
    expect(Object.values(progress.flags).every((v) => v === false)).toBe(true);
    expect(Object.values(progress.counts).every((v) => v === 0)).toBe(true);
  });

  it('latches hasPainted on the first painted event and keeps it', () => {
    expect(progress.flags.hasPainted).toBe(false);
    bus.emit(EVENTS.PAINTED, { isStart: true });
    expect(progress.flags.hasPainted).toBe(true);
    // Still true after later frames.
    bus.emit(EVENTS.PAINTED, { isStart: false });
    expect(progress.flags.hasPainted).toBe(true);
  });

  it('counts strokes only on stroke starts, not every painted frame', () => {
    bus.emit(EVENTS.PAINTED, { isStart: true }); // stroke 1 begins
    bus.emit(EVENTS.PAINTED, { isStart: false }); // same stroke continues
    bus.emit(EVENTS.PAINTED, { isStart: false });
    bus.emit(EVENTS.PAINTED, { isStart: true }); // stroke 2 begins
    expect(progress.counts.strokes).toBe(2);
    expect(progress.flags.hasPainted).toBe(true);
  });

  it('latches each flag and increments each count for its event', () => {
    bus.emit(EVENTS.DIPPED, { color: '#18b4ff' });
    bus.emit(EVENTS.PRINTED, { print: {} });
    bus.emit(EVENTS.TACKED, { object: {} });
    bus.emit(EVENTS.GRABBED, { object: {}, kind: 'brush' });
    bus.emit(EVENTS.RELEASED, { object: {}, kind: 'brush' });

    expect(progress.flags).toMatchObject({
      hasDipped: true,
      hasPrinted: true,
      hasTacked: true,
      hasGrabbed: true,
      hasReleased: true,
    });
    expect(progress.counts).toMatchObject({
      dips: 1,
      prints: 1,
      tacks: 1,
      grabs: 1,
      releases: 1,
    });
  });

  it('accumulates counts across repeated events', () => {
    bus.emit(EVENTS.DIPPED, {});
    bus.emit(EVENTS.DIPPED, {});
    bus.emit(EVENTS.DIPPED, {});
    expect(progress.counts.dips).toBe(3);
    expect(progress.flags.hasDipped).toBe(true);
  });

  it('emits a milestone event exactly once, the first time a flag flips', () => {
    const onMilestone = vi.fn();
    bus.on(EVENTS.MILESTONE, onMilestone);
    bus.emit(EVENTS.PRINTED, {});
    bus.emit(EVENTS.PRINTED, {}); // second print: no new milestone
    expect(onMilestone).toHaveBeenCalledTimes(1);
    expect(onMilestone).toHaveBeenCalledWith({ name: MILESTONES.FIRST_PRINT });
  });

  it('emits the matching milestone name for each first event', () => {
    const seen = [];
    bus.on(EVENTS.MILESTONE, (p) => seen.push(p.name));
    bus.emit(EVENTS.PAINTED, { isStart: true });
    bus.emit(EVENTS.DIPPED, {});
    bus.emit(EVENTS.TACKED, {});
    expect(seen).toEqual([
      MILESTONES.FIRST_PAINT,
      MILESTONES.FIRST_DIP,
      MILESTONES.FIRST_TACK,
    ]);
  });

  it('reset() zeros flags and counts', () => {
    bus.emit(EVENTS.PAINTED, { isStart: true });
    bus.emit(EVENTS.DIPPED, {});
    progress.reset();
    expect(Object.values(progress.flags).every((v) => v === false)).toBe(true);
    expect(Object.values(progress.counts).every((v) => v === 0)).toBe(true);
  });

  it('detach() stops the tracker from reacting to the bus', () => {
    progress.detach();
    bus.emit(EVENTS.PAINTED, { isStart: true });
    expect(progress.flags.hasPainted).toBe(false);
    expect(progress.counts.strokes).toBe(0);
  });

  it('attach() re-wires the tracker after a detach', () => {
    progress.detach();
    progress.attach(bus);
    bus.emit(EVENTS.GRABBED, {});
    expect(progress.flags.hasGrabbed).toBe(true);
    expect(progress.counts.grabs).toBe(1);
  });
});
