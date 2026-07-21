import * as THREE from 'three';

// Positional sound effects, all sourced from free/CC0 packs (see
// public/sounds/CREDITS.md). Missing files degrade gracefully to silence so
// the app never breaks while we iterate on the sound set. Every play gets a
// random pitch wiggle — repetition kills squishiness.

const SOUNDS = {
  dip: 'sounds/dip.ogg',        // wet squish — brush into a paint blob
  stroke: 'sounds/stroke.ogg',  // short slosh — stroke start
  pop: 'sounds/pop.ogg',        // button press
  peel: 'sounds/peel.ogg',      // print peeling off
  tack: 'sounds/tack.ogg',      // print snapping onto the wall
};

export class Sfx {
  constructor(camera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.buffers = {};
    this.pool = [];

    const loader = new THREE.AudioLoader();
    for (const [name, url] of Object.entries(SOUNDS)) {
      loader.load(
        url,
        (buffer) => { this.buffers[name] = buffer; },
        undefined,
        () => console.warn(`[sfx] missing sound: ${url}`)
      );
    }
  }

  /** Play `name` positioned at `object3d` (or flat if omitted). */
  play(name, object3d, { volume = 1, rate } = {}) {
    const buffer = this.buffers[name];
    if (!buffer) return;
    const audio = object3d
      ? new THREE.PositionalAudio(this.listener)
      : new THREE.Audio(this.listener);
    if (object3d) {
      audio.setRefDistance(1.2);
      object3d.add(audio);
    }
    audio.setBuffer(buffer);
    audio.setVolume(volume);
    audio.setPlaybackRate(rate ?? 0.9 + Math.random() * 0.25);
    audio.play();
    // Chain onto three's own onended handler so isPlaying bookkeeping survives
    const prevOnEnded = audio.source.onended;
    audio.source.onended = () => {
      prevOnEnded?.();
      if (object3d) object3d.remove(audio);
    };
  }

  /**
   * Start `name` looping at `object3d`. Returns a handle with setVolume /
   * setRate / stop, or null if the buffer hasn't loaded yet (callers just
   * retry next frame).
   */
  startLoop(name, object3d, { volume = 1, rate = 1 } = {}) {
    const buffer = this.buffers[name];
    if (!buffer) return null;
    const audio = object3d
      ? new THREE.PositionalAudio(this.listener)
      : new THREE.Audio(this.listener);
    if (object3d) {
      audio.setRefDistance(1.2);
      object3d.add(audio);
    }
    audio.setBuffer(buffer);
    audio.setLoop(true);
    audio.setVolume(volume);
    audio.setPlaybackRate(rate);
    audio.play();
    return {
      setVolume: (v) => audio.setVolume(v),
      setRate: (r) => audio.setPlaybackRate(r),
      stop: () => {
        if (audio.isPlaying) audio.stop();
        if (object3d) object3d.remove(audio);
      },
    };
  }
}
