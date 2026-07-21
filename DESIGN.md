# Splat Studio — Design Spec

A cartoonish VR painting studio for Quest (WebXR now, possible Unity port
later). Bright, punchy, kid-first — Vacation Simulator energy. This document
plus `src/constants.js` is the portable spec: every mechanic below is engine-
agnostic math, deliberately free of three.js-isms.

## The squishy brush (core mechanic)

Based on Owlchemy Labs' Vacation Simulator paintbrush
(https://roadtovr.com/vacation-simulator-virtual-reality-paintbrush-design/).
The brush is **fake physics**: a straight line shot at the canvas.

1. Brush origin = bristle base; bristles extend `bristleLength` (7 cm) along
   the brush's forward axis.
2. Compute where the *rigid* tip would be. If it lands behind the canvas plane
   (and the base is still in front, and within canvas bounds + one dab radius
   of margin), the brush is in contact.
3. `penetration` (how far behind the plane) → `squish = clamp(pen / maxSquishDepth, 0, 1)`.
4. Squish drives everything:
   - **dab radius**: `lerp(minRadius, maxRadius, squish^0.8)` — light touch =
     thin precise line, firm press = fat swab. One brush, expressive width.
   - **dab opacity**: `lerp(0.28, 0.9, squish)` — dabs blend over what's there;
     dwelling builds saturation (Owlchemy's "transparency gradient").
   - **visual squash**: tip scales to `1 - 0.65·squish` along its axis and
     flares `1 + 0.9·squish` sideways. This is the haptic substitute — seeing
     the squish stops players jamming the brush through the canvas.
   - **haptics**: pulse `0.08 + 0.45·squish` while touching.
5. When airborne, the tip lags behind on a spring-damper (k=220, c=14, max
   deflection 0.45 rad) — the "gooey" jiggle that makes bristles feel wet.

All tuning constants: `src/constants.js`. Contact math: `src/brushModel.js`
(one pure function, transcribable to C# verbatim).

### Paint types

Three brushes share the contact model but carry different dab presets
(`BRUSH_TYPES`) and dab edge profiles (soft / medium / hard textures in
`paintSurface.js`):

- **round** (red, lives at the easel) — the expressive all-rounder above.
- **watercolor** (fat blue mop, on the art cart) — long soft bristles, big
  feathered low-alpha dabs; dwelling layers washes.
- **marker** (chunky green chisel, on the art cart) — short stiff tip,
  near-constant width, dense crisp high-alpha dabs.

Each brush keeps its own loaded color and stroke state, so two hands can
paint with two brushes at once.

## Canvas rendering

Strokes are soft-edged radial-gradient dabs stamped into a render texture
(1024 px wide, GPU-only — never a 2D canvas per frame; CanvasTexture updates
stall in Quest XR sessions). Dabs are spaced `0.35 × radius` along the stroke
path, capped at 80/frame. Unity equivalent: blit dabs into a RenderTexture.

## Interactions (kid rules)

- **Grab**: grip OR trigger both grab (kids squeeze everything). Brushes and
  tubes snap into a canonical comfortable pose, never an awkward grab offset.
  Releasing sends the object home to its pot / parking spot. Experimental:
  with controllers down, tracked bare hands can pinch (thumb + index) to
  grab; tracked hands render as simple sphere joints.
- **Color**: dunk the brush tip into a paint bucket. The paint sloshes and the
  bucket squash-bounces, wet-squish sound, haptic thump, whole bristle tip
  shows the color. No UI.
- **Wash**: dunk any brush in the art cart's water cup — the water sloshes
  and the brush comes out clean, painting paper color (a soft eraser).
- **Splat**: grab a squeeze tube from the art cart and smack it against the
  canvas — a fat splat of its color with scattered satellite droplets
  (0.5 s cooldown per tube). Tubes are single-color and never run out.
- **Print**: smack the big green button → the painting peels off the canvas
  (0.7 s ease-out + wobble), floats in air, grabbable. Release it near the
  gallery wall → snaps flat with a red tack and becomes permanent art.
  Release anywhere else → floats where you left it. No gravity, no mess.
- **Fresh start**: a big flood bucket on the floor beside the easel always
  holds the brush's current color. Dunk the brush in it → the canvas floods
  with that color in a growing splat (0.55 s), giving background colors and
  fresh starts per Owlchemy's playtest findings. It lives on the floor away
  from the canvas so dunking is always deliberate; 1.5 s cooldown.
- Desktop extra: press S to download the painting as a PNG.

## Art direction

From the Vacation Simulator reference: mint walls + one coral accent wall,
blond wood, red-with-pink-stripes accent (easel mast, brush handle), zero
outlines, mint distance haze, white glove hands. Palette: 10 punchy colors
(see `PAINT_COLORS`).

Owlchemy proportion rules (see `src/toyStyle.js`): nothing thinner than a
wrist — legs, mast, frame, and handles are 2-3× real-world thickness with
rounded edges; every joint gets a big ball knob; buttons are mushroom domes
on fat bases. All toon materials share a 4-band gradient ramp so shading
reads as soft candy bands, not flat color (big flat room planes stay
ungraded — the bands show seams across large surfaces). Paint lives in
sloshy overfull buckets: cream pot, candy label band in the paint color,
glossy slightly-emissive meniscus bulging above the rim, a drip down the
side; dipping sloshes the surface and squash-bounces the bucket.

## Sounds

All CC0, sourced from OpenGameArt (see `public/sounds/CREDITS.md`). Every
play gets ±12% random pitch so squishes never repeat exactly. While the brush
drags on the canvas a looping slosh plays, with volume and pitch riding the
squish — light touches whisper, hard smooshes glug.

## Deferred / next phases

- Multiple rooms / different easels per paint type.
- Save to PNG from inside VR (desktop S-key save exists).
- Hand tracking polish: pinch-grab is in but untested on-device; needs a
  Quest pass for joint-attach pose tuning.
- Directional oil-paint dab texture (marker currently covers the dense-
  opaque niche).
