# Splat Studio — Production Roadmap: 1/10 → 10/10

This is the master plan for taking Splat Studio from a milestone-1 proof of concept to a
production-ready, feature-rich, visually beautiful VR painting app for Meta Quest.

**How it was made:** five parallel design agents brainstormed ~80 ideas across five lenses
(impossible paints, canvases & scale, activities, juice & polish, production engineering); a
creative-director pass and a tech-lead pass then culled, merged, and sequenced them (both critiques
verified their claims against the actual source); and a four-agent art-direction team (art bible,
hero-machine design, stage design, motion language) defined the look — including screenshotting the
current build to ground the gap analysis. This document is the synthesis. The full specs live in:

| Doc | What's in it |
|---|---|
| [`docs/ART_DIRECTION.md`](docs/ART_DIRECTION.md) | Style pillars, shape language, color system, materials, lighting — plus the verified top-10 visual gap fixes |
| [`docs/SPLAT_O_MATIC.md`](docs/SPLAT_O_MATIC.md) | The hero easel-machine: form, dials/knobs/levers, three canvas-swap transformations |
| [`docs/STAGE_DESIGN.md`](docs/STAGE_DESIGN.md) | "The Splat & Sons Paintworks" — floor plan, the five composed shots, vistas, props, growth staging |
| [`docs/MOTION.md`](docs/MOTION.md) | Motion pillars, house curves, transformation grammar, the `choreo.js` framework spec |

---

## The identity

> **Splat Studio is the toy-box studio where paint is *alive* — it glows, wobbles, sneezes, and
> literally comes to life — and everything you make becomes a permanent citizen of a room you
> painted yourself.**

Tilt Brush owns "draw in 3D space." Vermillion owns "realistic oil painting." Color Space owns
"relaxing coloring." Nobody owns **living paint in a living room**. Every feature below auditions
against this sentence; the ones that failed are in the Graveyard at the end.

The three features that ARE the identity:

1. **Lights Out** (glow-in-the-dark neon paint + a physical wall lever that darkens the room +
   a blacklight torch that reveals secret ink) — the flagship impossible paint and the trailer thumbnail.
2. **Doodlebugs** — close a painted loop and it blinks awake, sprouts legs, walks off your canvas,
   and *graduates to the windowsill*, where your creatures accumulate across sessions.
3. **Paint Everything** — the studio itself is paintable. Over weeks it becomes a hand-painted
   home. The room is the save file.

**The fiction that holds it together:** the studio is the top-floor paint room of *Splat & Sons
Paintworks*, a 1950s candy-colored toy factory, and the easel is the factory's pride — the
**Splat-o-Matic Mk.1**, a chunky cream-and-turquoise appliance with dials, a crank, a toaster slot,
and a marquee, which *serves* canvases the way a soda fountain serves milkshakes. New activity
stations arrive as stenciled crates through the freight door. (Full specs in the docs above.)

---

## The ladder

| Phase | Name | Score after | One-line goal |
|---|---|---|---|
| 0 | Stop the Bleeding | 2/10 | Crash-free, smooth, debuggable, visually rebalanced |
| 1 | The Machine Awakens | 4/10 | The Splat-o-Matic + staged room + art never lost + first magic |
| 2 | Impossible Paints | 6/10 | Glow, glitter, Lights Out, undo, export — and on the store |
| 3 | The Living Studio | 7.5/10 | A Paint Pal, activity stations, daily ritual, hands-only play |
| 4 | Only-in-VR Scale | 9/10 | Step inside your painting, shrink the room, paint the sky and walls |
| 5 | Alive | 10/10 | Doodlebugs, paint your companion, the fully painted home |

Every phase ends demoable. High-wow/low-cost wins are front-loaded deliberately.

---

## Foundations (build these once, in this order)

The tech review's core finding: half the feature pool's estimates silently depend on shared
infrastructure. Dependency-sorted:

| # | Foundation | What | Effort |
|---|---|---|---|
| F0 | **Bug fixes** | E2 snapshot RT leak (`paintSurface.js` — ~3.2 MB GPU leaked per print, crash in the field); E3 controller-disconnect strands held objects (`vrInput.js`) + session lifecycle | S |
| F1 | **Instanced dab stamper** | Replace up-to-80 `renderer.render()` calls/frame with one `InstancedMesh` draw; per-instance color/alpha; dab-shape atlas (soft/splat/spike/star). **Load-bearing, not an optimization** — the current 80-dab cap is per-*call*, so kaleidoscope×8 would issue ~640 renders/frame without this | S/M |
| F2 | **Event bus** | `painted/dipped/printed/tacked/grabbed` events + progress flags. Celebrations, attract loops, and the Pal all assume it; today `main.js` hard-wires everything | S |
| F3 | **Persistence** | Debounced `readRenderTargetPixels` → PNG blob → IndexedDB; `restore()` blit; `navigator.storage.persist()`. Version the schema day one (later persists {base, fx, height} × N surfaces) | M |
| F4 | **Particle pool** | One instanced-quad confetti/sparkle/steam burst system | S |
| F5 | **CPU paint-state grid** | ~64×48 mirror of {colorId, paintType} written during stamping. Kills every mid-session GPU readback three features would otherwise need (slurp color, coverage stats, color histograms) | S |
| F6 | **Paintable-surface registry** | Brush-vs-N-surfaces routing + per-frame dab budget owned by the stamper | S |
| F7 | **FX layer** | Half-res FX render target + canvas ubershader. **Channel design decided up front:** FX RT = RGB color + A = quantized effect ID; puffy height gets a separate lazy R-channel RT. Snapshot must composite base+FX so printed glow art doesn't go dead | M |
| F8 | **Delayed-stamp agents** | CPU agents enqueue dabs with priority (live stroke > echoes > bursts > agents) — drips, frost, doodlebug footprints | S |
| F9 | **Mesh brush contact** | Raycast + `intersection.uv` as a *second pure function* beside `computeBrushContact` (keeps the portable-spec/testability contract) | M |
| F10 | **Critter kit** | Procedural character system: eyes/gaze/blink → toy-primitive body with squash/hop states → (much later) skinned variant | M |
| F11 | **Ping-pong RT** | Read-write passes for smear/toaster filters/undo keyframes | S/M |
| — | **`choreo.js`** | The motion framework (see `docs/MOTION.md`): seq/par/stagger combinators, house curves, ratchet/detent primitives, hand-always-wins interruption, reactor registry. Both the machine transformations and every micro-interaction consume it | M |
| — | **Controls registry** | Grab-angle tracking + detent solver + smack-to-advance for dials/cranks/levers, wired into VR + desktop input | M |

---

## Phase 0 — Stop the Bleeding (→ 2/10)

Engineering:
- **E2** Fix the snapshot RT leak; prints get disposed, capped (~20-30), and downscaled to 512 when tacked.
- **E3** Release held objects on controller disconnect; handle `sessionend`/visibility/recenter; gate
  stroking on session visibility so system-menu pauses don't smear paint.
- **F1** Instanced dab stamper (with color attribute + shape atlas designed in now).
- **E10** Audio: resume AudioContext on session start/visibility; pool ~8 PositionalAudio nodes.
- **E12** Dev loop: `npm run dev:quest` scripting `adb reverse` (no cert interstitial, real DevTools
  via `chrome://inspect`); HMR for `constants.js` so brush feel tunes without leaving VR.
- **E11-min** Vitest on the pure core: `computeBrushContact` contact/squish curves, stamp spacing math.

Art (the two cheapest, biggest visual deltas — both verified against screenshots):
- **Light rebalance + fatter ramp**: hemi 1.1→0.55, key 1.6→0.9, delete the 0.5 ambient; toon ramp
  `[110,165,215,255]` → 3 fat bands `[95,190,255]`. The ramp finally *shows*.
- **Contact-shadow blobs** under everything. Nothing floats anymore.

*Player notices: fast swipes stop hitching, mashing print doesn't crash, sound never dies, and the
whole scene suddenly has depth and grounding.*

## Phase 1 — The Machine Awakens (→ 4/10)

The visual overhaul + never lose art + first magic.

- **Splat-o-Matic static rebuild** (`docs/SPLAT_O_MATIC.md`): the A-frame easel becomes the
  cream/turquoise appliance — proscenium frame, torso with chrome beltline, side pods, marquee
  crown, splayed legs (fixes the floating-feet bug), Masterpiece Meter, toaster slot. Same public
  API so `main.js` barely changes. 3-colors+chrome rule enforced (no more cream-on-cream mush).
- **Stage pass 1** (`docs/STAGE_DESIGN.md` S1-S3): sun shafts + dust motes + floor light pools;
  the widened west "postcard" window with the 3-layer bay vista (bobbing sailboat, lighthouse,
  drifting clouds); ceiling beams, pendants, pennants, skylight.
- **`choreo.js`** lands; ports button smoosh + print peel; brush-return-home gets its 200 ms arc
  (it currently teleports).
- **Controls registry** + **Canvas Changer dial** + the **Gift-Box Fold** transformation, shipping
  with canvas type #2: the **Butterfly Canvas** (live-mirrored strokes — instant mandalas; a tiny
  stamp change post-F1).
- **F2 events** + **F3 persistence** (art survives closing the headset — the single biggest trust
  feature for a kid app) + **E13** error handling/context-loss restore (save before crash-reload).
- **Juice batch**: **D1** wet stroke audio loop (continuous squelch, pitch = speed, wetness =
  squish — the biggest "this brush is wet" gap-closer), **F4 + D12** tack party (confetti in the
  print's dominant colors, neighbor prints jostle), **D3** attract loops (zero-text onboarding),
  **D2** proximity reactors (the world greets your hand), **A1** Unicorn Juice (rainbow-cycling
  stroke — trivial post-F1), **B1** Projector Pete (smack a toy projector, your canvas beams 4×6 m
  onto the far wall live — near-free, giant-canvas wow).

*Player notices: the easel is a proud machine that folds their canvas into a gift box and pops out
a new one; the room is a place with a bay out the window; their art survives; every stroke sounds
wet; a mirror canvas makes anything beautiful; their painting projects wall-sized.*

## Phase 2 — Impossible Paints (→ 6/10, on the store)

The identity paints + the ship-it engineering.

- **F7 FX layer**, built via **A3 Glow Goo** — then **Lights Out**: the frog-green wall lever by
  the freight door lerps the room to night, the night vista set kicks in (stars, moon, the
  lighthouse beam sweeping, Toyburg windows lit), and the free win lands: the kid's paintings and
  the bucket menisci *already* self-illuminate — boost meniscus emissive ×3 and the palette becomes
  the room's lantern. **A5 Sneaky Ink + Moonbeam Torch** completes the beat (secret drawings
  revealed in the torch cone).
- **A8 Sparkle Sauce** (view-dependent glitter shader), **A2 Kaleidobrush** (radial-echo strokes),
  **A10 Jiggle Jam** or **A7 Peekaboo Portal** (pick one more FX paint this phase).
- **Magic Mixer dial** on the machine (PLAIN / GLITTER / GLOW with the tumbling-glitter dome).
- **Size-o-Tron crank**: S/M/L canvas with squash-stretch frame resizing — the first "bigger
  canvas" answer.
- **F8 agents** via **A11 Gravity Gloop** (paint that drips in real time, drips obey real gravity
  when you tilt the print).
- **C3 Stamp Stampede** (rubber stamps + ink pads; sticker sheets).
- **Splat Physics v1 = D5 Flick Splats** (whip the brush, paint flings off, starburst decals
  accumulate — the studio slowly becomes yours).
- **Slurp Undo**: **E8** stroke-history replay engine (record final stamped dabs + periodic
  keyframes; doubles as save format and future watch-it-paint-itself replay) surfaced as **D9**'s
  flip-the-brush-and-slurp gesture. Record format frozen only after F7's channel design.
- **The Toy Camera** (D7): grab, squeeze, shutter-clack — a Polaroid ejects, shake it to develop.
  It IS the save/share system: **E5** PNG export + Web Share rides its pipeline.
- **E7** perf instrumentation + foveation 0.8-1.0 + 90 Hz request; **E4** PWA manifest + service
  worker + Meta Horizon Store packaging (`ovr-platform-util create-pwa`), privacy policy, store art.

*Player notices: neon that burns in the dark, glitter that twinkles as they move their head, secret
ink under a blacklight, paint that drips for real, undo by slurping, and a Polaroid camera whose
photos end up on their real device. And the app is installable from the store.*

## Phase 3 — The Living Studio (→ 7.5/10)

Retention: characters, stations, ritual, hands.

- **F10 critter kit** → **D8 Brush Buddy** (eyes on the ferrule; watches, blinks, dozes) → **Your
  Paint Pal** (merged C7+C4+B13): a round critter on a perch who requests art ("paint me a hat!"),
  *never grades, always celebrates*, wears your prints as capes, fills a nest over sessions — and
  whose sneeze (feed it a paint-dipped cracker) is the splatter tool.
- **Stations arrive via the freight door** (crate-delivery reveal from `docs/STAGE_DESIGN.md`),
  selected on the Canvas Changer dial with their own transformations (**Trivision Drum**,
  **Toast-Up**): **C5 Spin Station** (pedal-spun disc — spirals for free from existing contact
  math) and **C6 The Big Coloring Book** × **C10 Sparkle Trails** as one content pipeline (line-art
  page + region-ID mask + firefly guide polyline = one authored asset; magic-dropper flood fill).
- **C2 Toast-a-Masterpiece**: drop any print in the toaster slot — filters draw from the same FX
  system (glitter-ify/glow-ify yesterday's art; rare golden-toast frame).
- **The Celebration System** (merged C12+D12+D3): the Ticket Booth's dated daily doodle-prompt
  ticket delivered by the Pal; sticker poster fills over ~30 sessions; no-guilt streaks.
- **The designed first session** (the critique's #1 gap): sheet-pull title (D4) → palm-smoosh
  first mark → dip → stroke → print → tack → party, guaranteed in under 3 minutes, zero text.
- **The session ending** (gap #2): after ~20 min, the Pal yawns, lights warm, tomorrow's ticket
  glows — a wind-down ritual parents will trust.
- **Hands-first**: **D6/E9** hand tracking (one work item) — finger painting with per-finger
  colors, palm-smoosh stamps; the first 90 seconds designed for bare hands, brush as graduation.
- **D10** height fit (machine glides to your height; lefty tray re-dock), **D13** ambience,
  **D11** the room drinks your colors, **D14** the Hummingbird Hi-Fi radio, **E15** draw-call
  merging (the room is busier now; static dressing compresses to ~12-15 calls).

*Player notices: a buddy who cares about their art, a daily ticket, coloring pages and spin art
arriving as crate deliveries, painting with bare hands, and a studio that fits their body and
remembers their colors.*

## Phase 4 — Only-in-VR Scale (→ 9/10)

The "impossible in real life" canvas fantasies, in verified-feasible order:

- **B3 Step Inside**: press the purple door button, the canvas becomes a doorway, walk *into* your
  painting (snapshot on a BackSide dome; opaque shimmer door v1 — no stencil portal).
- **B2 Grow Juice**: dunk and the room shrinks 0.15× around you (worldRoot scale tween + the full
  parameter checklist: brush radii, squish depths, near plane, audio rolloff).
- **B5 Sky Wand**: paint the sky dome over the whole room (analytic ray-sphere UV — doesn't wait
  for F9); your weather persists.
- **B15-lite Paint Everything**: walls/floor/ceiling as paintable planes (existing plane-contact
  math per wall — the M-sized version that delivers most of the fantasy). Combined with Grow
  Juice: **giant paints the dollhouse** — shrink the room, paint the back wall in one arm-swing.
- **Splat Physics v2 = A9 Splat Balloons** (dunk, wind up, throw, SPLAT).
- **F9 mesh raycast** + **B11 Toy Dip**: blank toys clipped into a holder arm, painted, shelved
  with idle animations — delivered as "TOY LINE" crates on the conveyor, unlocking the dial's
  teddy puck.
- **B4 Planet Popper**: painted mini-globes thrown skyward join a solar system outside the window;
  past planets rise as tonight's moon during Lights Out.
- **Grandma's Gallery** (gap #3): paintings sync to a private QR-linked web gallery a parent scans
  once — COPPA-clean, no kid accounts. The kid's deepest motivation is showing someone.
- **Sibling profiles** (gap #4): pick-your-door-hook smocks; per-profile gallery walls.

*Player notices: they can walk inside their own painting, shrink to paint a dollhouse, paint the
actual sky, throw paint balloons, paint real 3D toys, and grandma sees everything on her phone.*

## Phase 5 — Alive (→ 10/10)

- **A16 Doodlebugs** (the identity apex; budgeted L+): closed loops wake up, sprout legs, toddle,
  giggle when poked — and graduate to the windowsill collection that persists forever.
- **Pal body-painting** (B13 as the Pal's late-game upgrade): the payoff of the whole tech tree —
  painting your own companion.
- **A15 Swizzle Stick** (in-canvas smear/marbling via scissored advection; forced undo keyframe).
- **B15-full**: the prop atlas — every knob and leg paintable (Quest 3-gated if needed).
- **The Museum Album** (gap #7): a chunky windowsill photo album collecting everything ever made.
- **Parent surface** (gap #5): playtime visibility, volume, privacy dashboard — diegetic where
  possible, honest DOM where not.
- **Accessibility depth** (gap #6): seated reach validation per station, one-handed play, mirrored
  lefty layout, colorblind-safe candy-label names/icons on buckets.
- **E14** RT architecture v2 (2048 canvas on Quest 3, quadrant tiling), **E16** asset pipeline
  (KTX2/meshopt) + CI gates (lint + tests + build before deploy).
- **Post-launch content drops**: A12 Frost Fern (December!), A14 Poke-a-Note, B10 Bubble Studio,
  A7/A10 (whichever didn't ship in P2), seasonal coloring-book pages and Pal costumes.

*Player notices: their drawings come alive and live on the windowsill, their companion wears their
art, the entire room is theirs to paint — and the app keeps surprising them monthly.*

---

## Engineering discipline (applies to every phase)

- **VRAM budget**: ≤128 MB RT/texture on Quest 2 (hard ceiling 192). Max 1-2 big-surface features
  active at once; everything shelved/released snapshots to half-res; collections capped (prints
  20-30, bubbles 4, planets ~8).
- **Frame budget**: ≤150 draw calls / ≤11 ms on Quest 2; ~4 ms JS. Foveation 0.8-1.0. In-headset
  perf HUD from Phase 2 on; **no third stacked canvas layer before instrumentation exists**.
- **The Kid-Mash Test** (named perf scenario, run before every release): glitter paint + spin
  station spinning + three balloons in flight + tack-party confetti, simultaneously, on Quest 2 —
  because that is exactly what an 8-year-old does in minute two.
- **No mid-session GPU readbacks** — everything routes through the F5 grid except debounced
  persistence and camera capture (masked by the shutter flash).
- **The hand always wins** — any animation a grab interrupts dies that frame; gameplay state flips
  mid-choreography at the `call()` beat so aborts snap-complete consistently.
- **Choreography over particles, transforms over geometry** — nothing touches vertex buffers at
  runtime; `matrixAutoUpdate = false` on statics (the framework flips it during animation).
- **Testing**: the pure contact/stamp math stays unit-tested (it's the portable spec); a Playwright
  desktop smoke test (drag a stroke, assert pixels changed) gates deploys.

## Metrics

- **North star: 7-day return rate.** Every identity bet (persistent creatures, accumulating room,
  a Pal that misses you, dated tickets) is a wager on this number.
- **Activation proxy: tacked prints per session.** If a first session doesn't end with art on the
  wall, nothing downstream matters.

## The Graveyard (cut deliberately — with reasons, so they stay dead)

| Idea | Why |
|---|---|
| Air Squiggles (mid-air 3D ribbons) | It's Tilt Brush's identity, not ours; forks every system (undo, persistence, FX); abandons the squishy-canvas core |
| Swirl Tub (fluid marbling sim) | L-effort ping-pong fluid sim for one station; Swizzle Stick delivers 70% in-canvas |
| Weather Window | Content treadmill per weather preset; Sky Wand gives weather *authorship* instead of classification |
| Mega Mural Wall / Cyclorama / Big Roll | Three more "bigger canvas" answers, all outclassed by Projector + Grow Juice + Sky Wand + Paint Everything |
| Squawk Box, Disco Sauce | Novelty that dies on second play |
| Stencil Paddles | Bimanual precision-hold is wrong for age 4; stamps + coloring pages cover crisp shapes |
| Scribble Swap (critter paints on YOUR art) | Violates "nothing to cry about" — a mustache on my painting is a tantrum generator |
| The Critic, Bird Mail, Squish Press | Third character / L-effort share wrapper / adult printmaking deep-cut |
| Tripod camera, vertex Puffy Paint (B9), kiddie splat pond | Lost their merge battles to the handheld camera, fragment-shader puffy (A6), and flick splats |
