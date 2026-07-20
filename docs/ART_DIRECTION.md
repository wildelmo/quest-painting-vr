# Splat Studio — Art Bible v1

Vacation-Simulator-inspired direction for a kid-first VR painting app (WebXR / three.js, Quest).

**Provenance:** grounded in verified Owlchemy sources — their stated pillars "Vibrant, Organic, and
Toony", "Simplify and exaggerate shapes — playful believability over realism", the canonical shape
note "Smooth those edges, taper it, and chonk it up!", their documented principle that toony form
exists to make interactability legible, and their Quest-port discipline (no real-time shadows,
aggressive cheapness). Owlchemy screenshots could not be fetched in this environment, so *specific*
visual numbers (bevel radii, color counts) are design inference, not citation. The **gap analysis
(§7) is fully verified**: it comes from screenshots of our own running build
(`npm run dev` + Playwright, five angles).

---

## 1. Style pillars

1. **CHONK** — Nothing spindly, ever. If a silhouette could be drawn with a ballpoint pen, it's too
   thin; it should need a fat marker.
2. **APPLIANCE, NOT FURNITURE** — Equipment is a proud 1950s machine with a body, a face, and
   controls. The easel is not sticks holding a canvas; it's a Splat-o-Matic that *presents* one.
3. **FORM IS THE TUTORIAL** — Exaggeration shouts affordance: grabbable = oversized, pressable =
   dome, twistable = pointer knob. A 5-year-old knows what to do before any UI.
4. **CANDY ON CREAM** — Saturation is a budget spent only on interactables and hero accents; the
   environment is high-value, low-saturation rest area so the candy pops.
5. **CHEAP MAGIC** — Everything runs on a mobile GPU: banded toon ramps, blob shadows, squash-and-
   stretch instead of particles, faked light shafts.

## 2. Shape language

**Proportions**
- Hero machine reads **wider than tall at the base**: footprint ≥ 1.1 m, visual mass at 0.4–1.1 m
  (kid belly height) — not floating at 1.7 m like the old A-frame beam.
- **Minimum structural thickness 0.14 m** in the thinnest visual dimension (the 0.09 m legs read as
  broomsticks — verified). Decorative bits may hit 0.06 m only when flush against a mass.
- Blocking ratios 2:1 or 3:2; no 5:1+ stick aspect ratios in any silhouette element.

**Bevel / roundness**
- Every box is a `RoundedBoxGeometry`, bevel radius ≥ 20% of smallest dimension.
- Cylinders ≥ 24 segments within arm's reach (16-segment pots show facets under the ramp — verified).
- Ends never stop flat: domes, finials, or flares.

**Silhouette**
- One-glance test at 3 m: target is **one closed chunky mass** — a cabinet with rounded shoulders
  holding a fat-framed canvas. (Current easel silhouettes as "A-frame sticks + separate barber
  pole" — verified.)
- No two hero elements may visually merge from the default play position.
- Feet visibly connect to legs (current ball feet float detached — a placement bug; compute foot
  positions from the rotated leg transform).

**The 1950s appliance kit of parts**
- **Bull-nose edges** on every panel (Frigidaire door).
- **Two-tone body panels** (cream upper + color lower, or inverse) split by a **chrome belt-line**.
- **Tapered dowel legs**, splayed, ending in **flared cylindrical feet** (Formica-table, not spheres).
- **Pointer knobs & rotary dials** on contrasting escutcheon plates with tick marks.
- **Analog gauges**: cream face, thick colored needle, chrome bezel.
- **Mushroom push-buttons** on raised pill control plates.
- **Script badge**: a lozenge nameplate ("Splat-o-Matic").
- **Atomic garnish** (sparingly): starburst / boomerang / pill inlays.
- Minimum kit per machine: **body + belt line + legs + one control cluster + one badge.**

## 3. Color system

**Environment neutrals** (high value, 15–40% saturation — the rest area)

| Role | Hex |
|---|---|
| Cream (trim, appliance upper bodies) | `#FBF3E2` |
| Warm white (canvas paper — keep) | `#FDF8EE` |
| Mint wall, upper | `#C9EBDD` |
| Mint wainscot / wall base shade | `#93D6BE` |
| Coral gallery wall | `#F59E85` |
| Coral wall shade (base gradient) | `#DE8069` |
| Blond wood | `#E5B571` |
| Wood shadow / plank seam | `#C08A4C` |
| Floor contact-shadow blob | `#A06F3C` @ ~35% |
| Ceiling beadboard | `#FFF6E5` |

**Hero accents** (the 100%-saturation budget — interactables and machine identity only)

| Role | Hex |
|---|---|
| Cherry red (the "look here" color — one per station) | `#F03A34` |
| Appliance turquoise (the 1950s signature; machine two-tone) | `#3EC6B7` |
| Butter yellow (dial plates, gauge needles) | `#FFD95C` |
| Bubblegum (soft accents) | `#FF9ECB` |
| Chrome (belt lines, bezels, ferrules) | `#E9EFF4` + hot white specular |
| Gunmetal (control plates, button housings) | `#3A3F47` |
| Brass (fun-only controls — signals "non-essential, delightful") | `#FFD400` gloss |

**Paint candy colors:** keep the existing 10 `PAINT_COLORS` — already punchy, distinguishable, kid-named.

**Rules**
- **Saturation gradient by importance**: environment ≤ 40% → equipment accents 70–100% → paint
  itself 100% + gloss + slight emissive. Saturation literally points at what you can touch.
- **3 colors + chrome per object**: body neutral, one identity accent, one dark grounding tone,
  chrome trim. (The current easel fails inversely — five cream elements mush together; the room
  fails by giving every surface a different mid-pastel so nothing leads. Both verified.)
- **Value does the composition**: the hero zone sits light-on-dark or dark-on-light; white canvas
  on cream frame on cream tray is near-zero contrast (verified).
- Leg stripes are red with **cream** stripes (pale pink bands read as bandages).

## 4. Materials & shading

**The toon ramp**: current 4 bands `[110,165,215,255]` under hemi 1.1 + dir 1.6 + ambient 0.5 is so
overlit that everything sits in the top two bands — the ramp is invisible and the scene reads as
flat vector fills (verified). Fix: **3 fat bands `[95,190,255]`** + the §6 light rebalance, so a
sphere shows ~30% lit / ~60% mid / ~10% real shadow foot.

**Assignment**
- **Matte toon** (`toyMat`): wood, painted metal bodies, fabric, wall-adjacent props.
- **Candy gloss** (`glossMat`): wet paint menisci, drips, button domes, knob *tips*. Gloss means
  "wet or pressable".
- **Chrome** (new): Phong, near-white, very high specular, low diffuse — no env map needed; a hot
  specular ping on a toon scene reads as cartoon chrome.
- **Emissive budget**: paint menisci keep their 0.22 emissive (the best-reading element in the
  current build — verified); window sky stays `MeshBasicMaterial`. Nothing else glows *at rest* —
  glows are moments (button ready-pulse, first-dip, print poof), except Lights Out night mode.
- **Flat-shaded large planes** stay ungraded (correct call) but get **vertex-color gradients**
  (darker at the floor line) so flat ≠ empty.

## 5. Framing & staging

- **The machine owns the sightline**: cabinet mass + a stage — shrink the rug to ~1.1 m radius,
  saturate its border, center it under the machine.
- **Backdrop contrast**: a large cream arch/sunburst panel on the coral wall behind the machine so
  it silhouettes light-on-coral instead of dissolving (canvas cream currently blends into wall
  trim at glancing angles — verified).
- **Vignette props** frame the hero at ≤ 60% of its visual weight, in environment saturation, just
  outside the rug (supply cart left, plant/striped floor lamp right).
- **Gallery wall as trophy case**: thicken the picture rail to a 0.12 m bull-nosed ledge with
  visible tack dots — kids see where art will live before their first print.
- **Station grammar**: each station = own rug island + own accent color + own control cluster, all
  facing room center; the player turns, never walks far.
- **Scale feel**: equipment 1.2–1.5× real-world chunkiness; oversized-but-reachable.

## 6. Lighting

- One warm directional key + hemisphere + **no shadow maps** (correct architecture already).
- **Key**: from the window `(-3, 4, 2)`, `#FFF1C9`, intensity **1.6 → ~0.9**.
- **Hemi**: sky `#FFF3D6` / ground `#D9BE9A` (warm wood bounce — mint ground bounce makes shadows
  chalky), ~0.55.
- **Ambient: delete it.** The flat 0.5 ambient is the #1 reason the ramp never shows (verified).
- **Faked soft-studio kit**: contact-shadow blobs under every foot/pot/prop (the single biggest
  grounded-vs-floating lever — the build currently has none); wall-base vertex gradient (fake AO);
  warm window light-pool quad on the floor; keep the mint distance fog.

## 7. Gap analysis — top 10 changes, ranked by impact (all verified on screenshots)

1. **Rebalance lights + fatten the ramp** (`room.js`, `toyStyle.js`) — cheapest change, largest delta.
2. **Contact-shadow blobs** — new `shadowBlob(radius)` helper; instances under everything.
3. **Rebuild the easel as the Splat-o-Matic** — cabinet base, tapered splayed legs, rounded
   shoulders; the 1.74 m A-frame beam disappears. (Full spec: `SPLAT_O_MATIC.md`.)
4. **Enforce 3-colors+chrome in the hero zone** — frame → turquoise w/ chrome bezel, tray →
   gunmetal, button base → chrome ring; canvas paper becomes the only large cream element.
5. **Add the dial cluster** — canvas-tilt knob, raise/lower lever, painted-% gauge; the appliance
   read arrives even before deeper mechanics.
6. **Fat paint cans, one readable row** — 1.6× scale, 24+ segments, flush label bands, stepped
   riser; keep the meniscus + slosh exactly as-is (the best thing in the build).
7. **Integrate or delete the barber-pole mast** — as the canvas support column (red/cream candy
   spiral, ball finial as antenna) or cut it and spend red on the frame bezel.
8. **Fix the floating feet** (bug): compute foot positions from the rotated leg transform; flared
   cylinder feet.
9. **Stage dressing pass** — rug stage mat, wall-base gradient, light pool, tack ledge, two
   vignette props; fix floor planks (0.18 m beige stripes → ~0.04 m dark seams, or drop).
10. **Gloss/facet discipline** — 24-32 segments near the player; chrome material for trim; gloss
    confined to paint/domes/tips; two-tone the brush pot (parked brush currently reads as a
    traffic cone in a cup).

**Explicitly keep (already on-reference):** the squishy-brush model and constants, the sloshing
overfull menisci, the mushroom PRINT button smoosh, the 10 candy colors, mint fog, warm-paper
canvas, flat-shaded large planes, and the tack-to-gallery loop.
