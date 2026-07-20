# Motion Style Guide & the `choreo.js` Framework

How everything in Splat Studio moves, and the tiny procedural animation framework that makes rich
transformation animations cheap to author. Derived from the code that already feels right: the
brush jiggle spring (k=220, c=14 in `constants.js`) works out to damping ratio ζ ≈ 0.47 at
**≈ 2.4 Hz — the house frequency**. Everything else tunes relative to it.

## Motion pillars

1. **Everything is slightly overfull.** Every scale change conserves volume: squash Y ⇒ flare XZ
   (the bucket bounce in `palette.js` is the reference).
2. **Nothing moves linearly.** Spring, back-ease, or damped sine. A straight lerp is a bug. (Only
   exception: constant-speed motion *inside* a ratchet step.)
3. **Anticipation before transformation.** 15–30% counter-motion first. In VR this doubles as
   safety: the wind-up tells the kid something's coming.
4. **Overshoot, then wobble to rest.** Arrivals go 8–15% past target and ring down at 2.4 Hz,
   ~2 visible bounces. Things settle, never stop.
5. **Crowds move in canon, never unison.** 40–80 ms stagger per part, in the order a kid would
   predict (cause → effect, root → tip). Unison reads robotic.
6. **Motion makes sound makes haptics** — at the *impact* frame, not the start frame, always with
   the ±12% pitch wiggle. A silent transform is an unfinished transform.
7. **The hand always wins.** A grab overrides any animation instantly — zero fade, zero fight-back.

## The house curves

Unit-mass springs (ζ = c/2√k), semi-implicit Euler like `brush.js`; the existing dt clamp (0.05 s)
keeps k ≤ 600 stable.

| Name | Spec | Use |
|---|---|---|
| `GOO` | spring k=220 c=14 (**the brush constants — import, don't duplicate**) | wet floppy things: bristles, drips, antennas, critter ears |
| `SETTLE` | spring k=300 c=22 | solid-prop arrivals; one clear bounce |
| `SNAP` | spring k=600 c=44 | latches, lids; ~120 ms to rest |
| `POP_IN` | back-ease out s=1.7, 220 ms (~9% overshoot) | things appearing |
| `POP_OUT` | back-ease in s=1.7, 160 ms | things leaving (faster than they arrive) |
| `GLIDE` | easeOutCubic, 250–700 ms | travel through space (print peel = the 700 end) |
| `SQUASH_HIT` | half-sine, 250 ms; squash 35% / flare 15%, volume-conserving | impacts, button presses |
| `WOBBLE` | damped sine `A·e^(−t/0.12)·sin(2π·2.4·t)`, ~330 ms | the settle tail after any landing |
| `SLOSH` | the `palette.js` envelope, extracted | liquids |
| `RATCHET(n)` | n steps × (40 ms snap + 30 ms hold), tick + 0.15 haptic per step | dials, knobs, cranks — the appliance feel |
| `SHIMMY` | rotation ±8° @ 9 Hz, amplitude ramping, 300–500 ms | drum-roll anticipation, "something's inside" |
| `BREATHE` | scale ±1.5% @ 0.4 Hz, phase-offset per object, sleepable | idle life |

**Timing law:** interaction *feedback* starts within one frame and completes in 150–350 ms; watched
*transformations* run 1.2–2.5 s. Anything over 3 s loses a six-year-old.

## Transformation grammar

**Attention** (200–450 ms; skipped when the player triggered it by touch — their hand *is* the
attention beat) → **Anticipation** (120–250 ms counter-motion) → **Transform** (300–900 ms, parts
staggered 40–80 ms, total stagger spread ≤ 250 ms) → **Overshoot** (built into the curves) →
**Settle** (200–400 ms WOBBLE, plus *sympathetic* wobble on neighbors at 30–50% amplitude rippling
outward 50 ms/prop — the whole machine acknowledges the event) → **Idle** (BREATHE).

### Fully timed example: the canvas-swap (Gift-Box Fold, ≈1.9 s)

| t (ms) | Part | Motion | Sound / haptic |
|---|---|---|---|
| 0–270 | clamp knob | RATCHET(6) full spin | tick ×6, pulse 0.15 each |
| 270–410 | frame + canvas | anticipation squash (scaleY 0.94, sink 1.5 cm) | low creak |
| 410–590 | canvas | un-pops +6 cm toward player, POP_IN | soft pop |
| 590–870 | canvas → box | three fold beats staggered 60 ms (scaleX→0.5, scaleY→0.55, swap to parcel with landing squash) | paper crinkles, pitch rising |
| 870–1290 | box | SHIMMY drum-roll, amplitude ramping | rattle, pitch rising |
| 1290–1380 | box | pre-pop squash (1.25, 0.7, 1.25) | **silence — the gap sells the pop** |
| 1380–1600 | box → new canvas | pops open, new canvas 0.2→1 POP_IN + WOBBLE | big pop, haptic 0.9 both near hands |
| 1430+ | neighbors | frame bounce +50 ms; buckets `sloshAll` staggered 40 ms; finial GOO | tiny slosh chorus |
| 1600–1930 | new canvas | settle, 2 bounces | |

## The framework — `src/choreo.js` (~200 lines, zero deps)

Pure-function curves, pooled tween records, one `tick(dt)` in the existing animation loop,
cancellation by root object, sound/haptic hooks as fire-once `call()` steps.

```js
// API sketch
Curves = { popIn, popOut, glide, squashHit, wobble, slosh }
Springs = { GOO /* = BRUSH.jiggle* */, SETTLE, SNAP }

tween(obj, ch, to, ms, curve)   // ch: 'px'..'rz'; captures `from` lazily at start → interruption-safe
squash(obj, amount, ms)         // volume-conserving squash+flare in one call
springTo(obj, ch, to, preset)   // runs until at-rest
shimmy(obj, deg, hz, ms); ratchet(obj, ch, steps, total, stepMs, onStep)
delay(ms); call(fn); seq(...); par(...); stagger(msOffset, ...)

choreo.play(step, { root, tag, onDone }) → handle
choreo.cancel(rootOrTag, 'snap' | 'freeze')
choreo.handWins(obj)            // called from VrInput.onGrab BEFORE attaching
choreo.tick(dt); choreo.activeCount

reactors.add(obj, { radius, onPoke, onNear, cooldownMs: 350, sleepBeyond: 2.5 })
reactors.tick(hands, camera)    // one linear scan, squared distances, scratch vectors
```

**Interruption rules (priority order):**
1. `VrInput.onGrab` calls `choreo.handWins(obj)` — the grabbed node's tweens die *that frame*.
2. Gameplay-state transforms **snap** to the end state; pure flourishes **freeze** and let springs
   carry parts home. This works because of rule 4.
3. Re-triggering a tagged sequence cancels its predecessor — no stacking.
4. **State changes live in `call()` beats mid-sequence, never in `onDone`** — the texture/type/
   grabbable flip happens at the pop, so an interrupted animation can never leave half-state.

**The reactor pattern** is how "dozens of micro-interactions" stay one line each: every prop
enrolls with `reactors.add(...)` and gets poke/near micro-reactions (knob wiggles when brushed,
buckets micro-slosh at an approaching hand, the finial boops) driven from the hand positions the
frame loop already computes.

## Performance rules (Quest, ~4 ms JS budget)

- **No per-frame allocation**: pooled tween records (64 slots), module scratch vectors, number
  channels not vector targets.
- **Transforms only**: never geometry rebuilds, material clones, or texture `needsUpdate`.
- **`matrixAutoUpdate = false` on everything static**; the framework flips it on during a
  choreography and off at rest. (Today everything auto-updates — this retrofit is the single
  biggest free win.)
- **Pool audio**: 8 `PositionalAudio` nodes; `Sfx.play` must stop allocating per call before
  transform-heavy content ships.
- **Budgets**: ≤24 concurrent tweens + 8 live springs + 32 reactors (≤6 reacting); **one hero
  transformation at a time** — a second request queues or snap-completes the first.
- **Sleep rules**: idles (BREATHE, fidgets) sleep beyond 2.5 m or outside a ~110° view cone (cheap
  dot test), and stop their matrix updates. Interaction feedback never sleeps — if a hand can
  touch it, it must react.

## Retrofit of existing animations

| Animation | Verdict |
|---|---|
| Brush jiggle + squish (`brush.js`) | **Keep as-is** — a continuous simulation, and the calibrated reference feel. Export its constants as `Springs.GOO`. |
| Bucket slosh (`palette.js`) | **Keep the sim**; extract the envelope into `Curves.slosh`; enroll wells as reactors; add `palette.sloshAll(amount, staggerMs)` for sympathetic beats. |
| Print peel (`prints.js`) | **Port** — it's a one-shot `seq(par(glide, glide), wobble)` with hand-wins hand-rolled in; ~6 lines in the framework and the canonical hand-wins test case. Feel preserved exactly. |
| Button smoosh (`easel.js`) | **Port** — it *is* `SQUASH_HIT`; every future button becomes one line. |
| Brush return home (`main.js`) | **Upgrade** — it currently teleports. 200 ms GLIDE arc into the cup + GOO tip wobble + the tack sound moved to arrival. Cheapest proof the framework raises baseline juice. |
| Input cooldowns (`main.js`) | **Keep** — debounce logic, not animation. |

**Migration order:** land `choreo.js` + tick → port button smoosh (smallest) → port print peel
(proves hand-wins) → animate brush-home (new juice) → build the canvas-swap as the first hero
transformation → the `matrixAutoUpdate` sweep.
