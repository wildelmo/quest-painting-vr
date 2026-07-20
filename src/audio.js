import * as THREE from 'three';

// Positional sound effects, all sourced from free/CC0 packs (see
// public/sounds/CREDITS.md). Missing files degrade gracefully to silence so
// the app never breaks while we iterate on the sound set. Every play gets a
// random pitch wiggle — repetition kills squishiness.
//
// E10: the WebAudio context starts suspended and can re-suspend when leaving/
// entering an XR session or on a system-menu pause (the classic "silent in the
// headset" bug) — attachUnlock()/resume() keep it running. And instead of
// allocating a fresh node per play (GC churn during rapid-fire squishes), a
// small fixed pool of PositionalAudio nodes is recycled.

const SOUNDS = {
  dip: 'sounds/dip.ogg',        // wet squish — brush into a paint blob
  stroke: 'sounds/stroke.ogg',  // short slosh — stroke start
  pop: 'sounds/pop.ogg',        // button press
  peel: 'sounds/peel.ogg',      // print peeling off
  tack: 'sounds/tack.ogg',      // print snapping onto the wall
};

const POOL_SIZE = 8;
// User gestures that are allowed to unlock a suspended AudioContext.
const GESTURES = ['pointerdown', 'touchstart', 'click', 'keydown'];

export class Sfx {
  constructor(camera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.buffers = {};
    this._unlockAttached = false;

    // Fixed pool of reusable positional voices. A node detaches itself from
    // whatever it was parented to when it finishes (see onEnded override), so
    // it never keeps a removed print/canvas alive and is instantly reclaimable.
    this.pool = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const audio = new THREE.PositionalAudio(this.listener);
      audio.setRefDistance(1.2);
      audio.onEnded = () => {
        audio.isPlaying = false;              // keep three's bookkeeping intact
        if (audio.parent) audio.parent.remove(audio);
      };
      this.pool.push(audio);
    }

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

  /** Resume the AudioContext if a suspend has silenced us. */
  resume() {
    const ctx = this.listener.context;
    if (ctx && ctx.state !== 'running') {
      // Rejects if there's been no gesture yet — harmless, try again later.
      ctx.resume?.().catch(() => {});
    }
  }

  /**
   * Wire up every path that can un-silence audio. Call once from main.js:
   *   sfx.attachUnlock(renderer);
   * (a) first pointer/touch/click gesture on the document unlocks the context;
   * (b) entering XR and returning to a visible session (system-menu pause)
   *     resume it — this is what kills the "silent in the headset" bug.
   */
  attachUnlock(renderer) {
    if (this._unlockAttached) return;
    this._unlockAttached = true;

    // (a) first user gesture — then stop listening.
    const onGesture = () => {
      this.resume();
      for (const type of GESTURES) document.removeEventListener(type, onGesture);
    };
    for (const type of GESTURES) {
      document.addEventListener(type, onGesture, { passive: true });
    }

    // (b) XR session start + becoming visible again.
    if (renderer?.xr) {
      renderer.xr.addEventListener('sessionstart', () => {
        this.resume();
        const session = renderer.xr.getSession();
        session?.addEventListener('visibilitychange', () => {
          if (session.visibilityState === 'visible') this.resume();
        });
      });
    }
  }

  /** Play `name` positioned at `object3d` (or flat if omitted). */
  play(name, object3d, { volume = 1, rate } = {}) {
    const buffer = this.buffers[name];
    if (!buffer) return;               // missing sound → silence

    const audio = this._acquire();
    if (!audio) return;                // every voice busy → drop this one-shot

    // Positional voices live under the target object; a flat play head-locks
    // onto the listener (distance ~0 → no spatialization), preserving the
    // positional-vs-flat distinction with the same pooled node.
    const parent = object3d ?? this.listener;
    if (audio.parent !== parent) {
      if (audio.parent) audio.parent.remove(audio);
      parent.add(audio);
    }

    audio.setBuffer(buffer);
    audio.setVolume(volume);
    audio.setPlaybackRate(rate ?? 0.9 + Math.random() * 0.25); // ±~12% wiggle
    audio.play();
    return audio;
  }

  /** First voice that isn't currently playing, or null if all are busy. */
  _acquire() {
    for (const audio of this.pool) {
      if (!audio.isPlaying) return audio;
    }
    return null;
  }
}
