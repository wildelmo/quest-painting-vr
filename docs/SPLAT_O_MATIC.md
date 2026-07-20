# The Splat-o-Matic Mk.1 — Hero Machine Spec

The easel rebuilt as a big, chunky, wide-framed 1950s appliance that is itself a toy. Built by
*Splat & Sons Paintworks* (see `STAGE_DESIGN.md`); every mode, canvas type, and magic paint is a
physical knob, crank, or lever on its body — it is the game's only "UI". Colors per
`ART_DIRECTION.md` (cream `#FBF3E2` / turquoise `#3EC6B7` two-tone, chrome, gunmetal plates, brass
for fun-only controls, cherry-red accents; legs keep the heritage stripes in red/cream).

## Concept

A 1950s kitchen appliance that dreams of being an art museum — grandma's oven, a diner jukebox,
and a Polaroid camera merged at the factory and given the personality of a golden retriever. It
doesn't hold canvases; it **serves** them like a soda fountain serves milkshakes — ceremony, steam
puffs, a bell ding, a marquee flash — and it is wigglingly proud of everything you paint (its
Masterpiece Meter fills as you work). Half its controls exist purely to make it dance, boing, or honk.

## Form breakdown

Envelope ~1.55 w × 2.05 h (antenna tip) × 0.60 d. Canvas center height-adaptive (default ~1.25 m,
auto-fit per player). Worktop shelf at 0.95 m. Silhouette: a wide symmetrical **jukebox
proscenium** — big framed canvas up top, chunky appliance torso below, splayed atomic legs, finned
crown. All parts procedural (`RoundedBoxGeometry`, lathe, cylinder, sphere, torus, capsule) in the
`toyStyle.js` idiom; ~70 meshes sharing ~8 materials, segments 16–24; ~90 draw calls unmerged,
~40 merged; all animation transform-only.

| Part | Build |
|---|---|
| **Proscenium frame** | 4 fat cream rails (~0.19 m of visual frame on every side of the canvas), chrome corner-boss knobs hiding the joints, chrome capsule piping lining the opening, turquoise backing plate for a two-tone reveal |
| **Corner tacks** | 4 glossy red gumdrops at canvas corners — the transformation "pop" actors |
| **Torso** | 1.16 × 0.62 × 0.50 rounded box; turquoise lower panel; **chrome beltline** across the seam like a '57 fridge; 3 chrome speed-lines on one cheek |
| **Side pods** | 2 rounded boxes flanking the frame (carry the controls), turquoise faces, cream surrounds, chrome outline piping, fat struts with ball-knob joints |
| **Crown / marquee** | Header bar + 7 gumball bulbs (per-bulb emissive, chase animations) + 2 swept fins + **bobble antenna** (chrome rod, red ball) |
| **Legs** | 4 splayed tapered cylinders (0.16→0.10 m), red with cream bands, 12° tilt, flared chrome feet **computed from the rotated leg transform** (fixes the floating-feet bug), chrome bumper skirt |
| **Worktop shelf** | Existing shelf kept; palette sits unchanged |
| **Brush home** | Chrome milkshake-cup holder clamped by a C-arm; same `brushHome` transform contract |
| **Masterpiece Meter** | Chrome-rimmed gauge, red needle: creeps with dabs this session, wobbles on a spring when you stop, spins 360° during printing, panics if tapped |
| **Toaster slot** | Chrome-lipped slit behind the canvas — transformation C actor + receipt tongue |
| **Exhaust stack** | Chrome cylinder + hinged flap + 3 pooled steam-puff spheres |
| **Back hatch** | Riveted hatch with a comically large cartoon keyhole (kids will walk behind it) |

1950s cue checklist: two-tone + beltline (fridge), splayed legs + flared feet (atomic TV console),
fins + gumball bulbs (jukebox), rotary channel dial (TV), toaster slot + lever, analog gauge
(washer), exhaust flap (toy tractor).

## The controls

All follow the existing interaction grammar: proximity smack, grab-and-twist, `vr.pulse` haptics,
±12% pitch wiggle on every sound. Prerequisite: the **controls registry** (grab-angle tracking +
detent solver + smack-to-advance).

### Canvas Changer (left pod) — the transformation trigger
A saucer-sized TV-channel dial: chrome stepped skirt, fat cream knob, cherry-red **pointer bar**
(grabbable *and* smackable — a whack advances one detent). Five icon pucks at 40° detents: regular
canvas / butterfly wings (mirror canvas) / striped disc (spin-art) / open book (coloring) / teddy
(3D-toy mode — greyed until unlocked; selecting it makes the dial wobble sadly and spring back).
Spring-loaded between detents (easeOutBack snap ~120 ms). Detent = clack + pulse 0.5/30 ms. Landing
on a new type: dial double-bounce, puck lights, chime — 0.3 s later the transformation fires.
Painting locked during the swap.

### Magic Mixer (right pod) — the paint-magic dial
A glass gumball dome (transparent, opacity ~0.35) on a chrome ring with a brass twist knob. Three
detents: **PLAIN / GLITTER / GLOW**. Glitter: the dome fills with ~14 tumbling glitter tetrahedra,
shaker-rattle sound. Glow: dome + every bucket meniscus boost emissive, rising "vwooom". Plain:
drain-swirl, cork pop. Sets the dab preset (per DESIGN.md's paint-types-as-presets plan).

### Size-o-Tron (right pod, outboard) — the size crank
A meat-grinder crank with a red ball handle and an S/M/L plate. One full turn = one size step
(S 0.45×0.35, M 0.62×0.48, L 0.90×0.70). Ratchet ticks every 45°. On completing a turn the frame
rails **stretch with squash-and-stretch** (8% overshoot, 0.5 s, rubbery creak); texture preserved
and letterboxed; dab radii scale with canvas size. Overcrank at the ends: the crank winds up,
springs back half a turn with a "boing," and the whole machine shrugs.

### The Big Green GO — print button, upgraded
The existing green mushroom dome grown to r 0.09 on a chrome pedestal with a red-striped ring and
3 tiny marquee bulbs that chase during the cooldown (wordless "recharging"). Press sequence
wrapping the existing peel: dome smoosh → the machine **gulps** (torso 1.04/0.96, 150 ms) → meter
needle spins 360° → crown bulbs chase → exhaust puffs twice → a receipt tongue zips out of the
toaster slot and retracts → the print peels as today. Sounds: pop → motor-whir ramp → camera
"ka-shick" at the peel.

### Fun controls (do nothing; matter enormously)
- **Bobble Antenna**: flick the red ball — it wobbles on the brush's own spring constants,
  "boinnng" pitched by flick speed, sympathetic marquee chase.
- **Tickle Switch**: a half-hidden brass lever with a music-note puck. Flip it: bell + honk, then a
  2-second **happy dance** (legs alternate squash ±6%, torso sways ±3°, fins waggle, exhaust toots
  on the beat) while the **frame and canvas stay perfectly world-still** — the machine dances
  around its own artwork like a waiter holding a tray. No comfort issues, painting never disrupted.
  Flip mid-dance for double-time.

## The transformations

Shared staging: dial lands on a new type → 0.3 s anticipation → 1.7–2.1 s transform → settle +
marquee chase → painting unlocked. **Rigid-part choreography only** (position/rotation/scale
keyframes + squash-stretch via `choreo.js` — see `MOTION.md` for the beat grammar and the fully
timed Gift-Box table). The current painting is snapshotted onto the transforming stand-in parts so
*your art* visibly folds/spins/toasts; the new canvas type arrives blank. Each canvas type owns a
signature arrival so switching stays fresh:

**A. The Gift-Box Fold** (regular canvas). Tacks pop off in sequence with confetti winks → the
canvas drops 2 cm and sways → folds in half over a center hinge (snapshot texture split via UV
offsets, paper "fwip") → crunches into a chunky parcel → the parcel gets *excited* (two shakes, two
hops, maraca rattle — what's in there?!) → bulges, holds… → **POP**: 12 confetti shards, the new
canvas unfolds in reverse at 1.6× speed with an overshoot flare and a party-popper "thoomp" → tacks
fly back in arcs and thunk home → one torso bounce → marquee chase.

**B. The Trivision Drum** (spin-art / mirror). A 3-sided prism hides behind the frame (front face
live, other two wear cheap static previews). Tacks pop → chrome clamps retract ("psst") → canvas
sinks and seats ("chunk") → the drum rotates 120° with 8° overshoot and three clacks while the
whole machine **leans back 2° under the momentum** → dizzy meter-needle slap, two-bounce wobble →
new face rises proud, clamps home "cha-chunk" → tacks return.

**C. The Toast-Up** (coloring book). Tacks pop → the canvas takes a little anticipation breath
(+2 cm) → drops into the glowing toaster slot (lips bulge and wobble, deep "shoonk") → the machine
**chews** (torso yaws ±2.5° three times, pods alternate cheek-squashes, "domp domp domp", one steam
ring) → the side lever snaps down and latches; 0.25 s of loaded silence, needle winding up →
**DING** — the new canvas launches 12 cm past its seat, hangs with a vertical stretch, drops back
with a squash and one bounce; slot lips clap shut → proud little puff.

## Secondary stations (same design language)

- **The Flavor Bar** (palette): a soda-fountain counter — cream slab, chrome front rail and end
  domes, buckets in chrome cup-rings, turquoise backsplash with a brass "FLAVORS" gauge pointing at
  the last-dipped color. When the Magic Mixer switches, all ten menisci slosh in a left-to-right
  wave (60 ms stagger) with sparkle motes (glitter) or emissive bloom (glow).
- **The Gallery-Tron** (gallery wall): a cream proscenium with chrome piping and a 5-bulb mini
  marquee frames the tack zone; beside it, a waist-high **tack gumball machine** (glass dome of red
  gumdrop tacks, brass twist handle) visibly dispenses one tack down a chrome chute
  (clink-clink-thunk) each time a print is tacked — replacing today's tack-from-nowhere. Bulbs do a
  two-flash applause; the dispenser hop-squashes.
- **The Hummingbird Hi-Fi** (radio): a knee-high bakelite radio — coral body, cream face, grille of
  7 chrome capsules pulsing with the beat, a big 4-detent tuning dial (off + 3 ambient loops), a
  brass volume knob that is secretly a squash-toy (press it: the radio smooshes 10% and the music
  pitch-dips), its own bobble antenna, a gentle ±1.5° sway.

## Build order

0. `choreo.js` + controls registry first (see `MOTION.md`) — everything below consumes them.
1. `toyStyle.js` additions (S): `chromeMat`, `brassMat`, `dial()`, `crank()`, `lever()`,
   `bulbRow()`, `gumdropTack()`, `iconPuck()`.
2. Static form rebuild `easel.js → paintOMatic.js` (L) — **keep the public API** (`paintSurface`,
   `canvasMesh`, `palette`, `brushHome`, `isPressingButton`, `pressButton`, `update`) so `main.js`
   only renames; add a `MACHINE` block to `constants.js` (dims, detent angles, timings — the
   portable spec).
3. Print-button upgrade (S–M).
4. Canvas Changer + Gift-Box Fold + Butterfly canvas type (L; mirrored stamping is S on top of the
   instanced stamper).
5. Drum + Toast-Up (M each; shared staging from 4) — land with the spin-art / coloring stations.
6. Magic Mixer (M) — lands with the FX-layer paints.
7. Size-o-Tron (M).
8. Fun controls (S + S).
9. Sound pass (S): ~10 CC0 clips — clack, ratchet tick, chime, crease-crunch, maraca rattle,
   party-pop, pneumatic psst, shoonk, bicycle ding, boing, honk, motor whir.
10. Secondary stations (M, M, S–M), phased with the features they serve.
