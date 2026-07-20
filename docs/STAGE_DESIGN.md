# Stage Design — "The Splat & Sons Paintworks"

The whole scene, staged: what the place is, how every direction the player looks composes as a
shot, what lives outside the windows, and how the set grows without clutter. Owlchemy staging
principles applied throughout: density lives in hand-composed pockets at waist-to-chest height
around a fixed standing spot; stations sit in a ~270° arc so the player turns instead of walks;
every facing gets exactly one "postcard" focal; vistas are flat painted layers pre-hazed into the
fog; behind the player stays deliberately calm.

## The concept

**The top-floor paint room of a 1950s candy-colored tin-toy factory** — the room where every toy in
Toyburg comes to get its colors. Santa's-workshop warmth, not industry. A corner room with a big
picture window west over Gullwing Bay, a porthole east over the Toyburg hills, a skylight above,
and a candy-striped freight door in the south wall where crated machines arrive by conveyor. The
easel is the factory's pride — the **Splat-o-Matic Mk.1** — which is *why* it has a mushroom PRINT
button that peels off copies.

Why this concept won (over a 1950s TV art-show set and a seaside boathouse): painting is the room's
*purpose* in fiction; the 1950s-machine language is native (rivets, ball knobs, striped poles,
gauges, conveyors — `toyStyle.js`'s overbuilt-tin-toy rules become the fiction, not just the
style); a top-floor corner room legitimately has three exposures; and growth is built into the
architecture — new stations arrive as crates through the freight door.

## Floor plan (7×7 m; north = −Z coral gallery wall; player faces north)

```
                    NORTH (−Z) — CORAL GALLERY WALL
        x=−3.5                                            x=+3.5
z=−3.5  ┌──────┬──────────[ picture rail y=2.4 ]──────────┬──────┐
        │trophy│  ● tacked prints accumulate here ●       │clock │
        │shelf │           (showroom wall)                │      │
        ├──────┘                                          └──────┤
        │                    ╔═══════╗                           │
   W    │  ((SPIN-ART))     ║SPLAT-O-║ ~~drying line~~~~~~►      │
   E    │   future stn      ║ MATIC  ║  post(0.95,−0.2)→E wall   │
   S  ┌─┤   (−1.5,−0.6)     ╚═══╤═══╝                          ○─┤ porthole
   T  │B│                 ┌ ─ ─ ┴ ─ ─ ┐                        │ │ window
      │I│                 ¦   RUG     ¦   ((COLORING           └─┤ (+X wall,
  (−X)│G│  window box     ¦  ✛SPAWN   ¦     DESK))       pegboard│  z=−0.6)
      │ │  w/ tulips      ¦  (0,+0.2) ¦   future stn     + paper │
      │W│  (outside)      ¦ guardian  ¦   (1.5,−0.4)     roll    │  EAST
      │I│                 └ ─ 2×2m ─ ─┘                          │  (+X)
      │N│  supply cart                                           │
      │D│  (−2.6,+1.0)                                           │
      ├─┘                                        coat pegs       │
      │   ((TOY-PAINT))   ladder                 + mat           │
      │    future stn      │   ┌────────────┐ ▬▬▬conveyor        │
      │    (−1.6,+1.9)     │   │  FREIGHT   │  stub (0.9,+3.3)   │
z=+3.5└────────────────────┴───┤   DOOR     ├────────────────────┘
                               └─transom────┘
                    SOUTH (+Z) — DELIVERY WALL
```

**VR constraints honored:**
- **2×2 m guardian** centered on spawn (0, +0.2). Inside it: the canvas plane, palette + brush +
  PRINT on the shelf, and the near drying-line post at (0.95, −0.2) so a print can be clothespinned
  without stepping. The rug border is the soft guardian echo.
- **Radial stations, turn-don't-walk**: machine dead ahead; spin-art ~60° left; coloring desk ~55°
  right; toy-painting ~130° left-rear (fed by the conveyor); freight door behind. Future stations
  sit 0.6–1.0 m past the guardian edge — one step forward when engaged.
- **Circulation**: a clear 1 m lane rings the rug; nothing between spawn and the gallery wall, so
  walking a print over (release within 0.4 m per `prints.js`) is a clean two-step celebratory
  stroll. The reachable drying-line post is the no-walk alternative.
- **Kid reach band**: interactables at 0.6–1.6 m; nothing critical above 1.9 m.

## The five shots

**NORTH — "The Masterpiece Shot"** (default facing). Focal: the Splat-o-Matic. Support: trophy
shelf high-left, paintbrush-hands wall clock high-right. Far layer: the coral showroom wall with a
cream picture rail at y=2.4 where the player's prints accumulate salon-style — the reward space
starts empty on purpose and the composition *self-improves with play*. Alive: the clock's
brush-hands tick; a rosette ribbon sways when a print is tacked.

**WEST — "The Big Window Shot"** (postcard). The window widens from 1.6 m to a ~2.6 m double
casement, sill at 0.95 m so seated/short kids see out. Diorama-box vista in flat layers: L0 real
sill + mullions + three fat tulips; L1 (+0.5 m) sea plane with a **bobbing sailboat** and a buoy;
L2 (+1.2 m) headland silhouette with a **lighthouse**, pre-hazed; L3 (+2.5 m) sky-gradient backdrop
(`fog:false`) with sun disc and two clouds drifting ~0.02 m/s. Forever 10 a.m. Saturday, agreeing
with the interior key light. A two-triangle gull loops past every ~45 s.

**EAST — "The Making Wall Shot"**. Focal: the drying line — red cord from the reachable near post
up to a wall cleat, hung with 4–5 clothespinned pre-authored kid-art sheets at jaunty angles, plus
empty pins inviting the player's prints. Support: pegboard with painted tool silhouettes (fat
roller, spare brushes), butcher-paper roll with a wavy torn edge; the coloring desk parks beneath.
Far: the **porthole** (0.7 m riveted ring) showing vista #2 — gumdrop hills, **Toyburg** (tiny
gabled houses + water tower), and a toy train crossing every ~90 s puffing three sphere-puffs.

**SOUTH — "The Delivery Wall"** (behind the player; deliberately the calmest shot). Focal: the
candy-striped freight roller door with "SPLAT & SONS PAINTWORKS — EST. 1957" arched above. Support:
the conveyor stub through rubber flaps with a crate on its rollers; two stenciled crates under dust
sheets (future-station placeholders); coat pegs with two tiny smocks and a beret; a "WIPE 'EM!"
mat; a step ladder; a giant 1.6 m comic paintbrush in the corner. Far: a transom window with a
blimp towing a "FRESH PAINT!" banner every ~2 minutes. Turning around never startles — and the
calm makes delivery events land big.

**CEILING — "The Lie-Down Shot"**. Cream beadboard, two blond beams, three mint cone pendants
staggered off-spawn, a pennant string in the paint colors, a toy biplane on a string, and a 0.9 m
riveted **skylight** with one slow cloud — the vertical vista and the diegetic source of the light
shaft.

## Prop dressing (30 items)

Hero: drying line · freight door · conveyor stub · west vista set · porthole vista. Secondary:
supply cart · paint-tube pyramid · trophy shelf · brush-hands clock · pegboard · coat pegs ·
crates + dust sheets · tulip window box · pendants ×3 · skylight · giant paintbrush · bakelite
radio (the Hummingbird Hi-Fi). Filler: leaning blank canvases · fat pencil jar · paper dispenser ·
paint-can shelf with drips · ladder · welcome mat · pennants · biplane · gull · blimp · floor splat
decals + comic footprint trail · "FOUNDER" framed portrait of a paint bucket · paint-o-meter wall
gauge. All procedural-primitive in the `toyStyle.js` idiom; S–M effort each.

## Lighting & atmosphere (zero shadow maps)

Per `ART_DIRECTION.md` §6 (rebalanced key/hemi, no ambient). The dressing kit: two sun-shaft
additive quads (window + skylight) + two floor light-pools; one ~40-point dust-mote cloud drifting
in the shafts (the single biggest "the air is real" win); shared blob shadows under everything;
wall-base vertex gradient; mint fog kept, vista layers pre-hazed toward fog color (L1 ~15%,
L2 ~40%, L3 ~65%) so the painted outside obeys the room's aerial perspective.

**Night mode ("Lights Out")** — a frog-green wall lever by the freight door, ~1.5 s lerp: hemi
→0.05, key →0, ambient →deep teal, fog →near-black teal; the vista swaps to its night set (star
Points, moon, Toyburg windows lit, **the lighthouse beam sweeping** — the west window's night
showpiece); pendants off with faint mint rims. Free win discovered in the current build: the canvas
and prints are `MeshBasicMaterial` and the bucket menisci are already emissive — **the kid's
paintings and the paint itself glow in the dark automatically**. Boost meniscus emissive ×3 and the
palette becomes the room's lantern. Everything is intensity/color lerps + one alternate vista
material set.

## Staging for growth

**Everything arrives through the freight door, in a crate.**
1. *Pre-staged anticipation*: from day one the future footprints hold stenciled crates under cream
   dust sheets — "SPIN-O-MATIC", "COLOR-TRON", "TOY LINE". The room reads staged and expectant, not
   sparse, and honest about what's coming.
2. *Delivery event*: the door rattles up, rollers spin, a crate trundles through the flaps with a
   thunk-and-squash, slides to its footprint.
3. *Unpack*: dust sheet whips off, lid cork-pops, the four sides fall flat and sink away, the
   machine rises with the house squash-bounce. Three seconds, all transforms, zero new systems.
4. *Clutter guardrails*: each station owns a rug island; max one hero + two secondary props per
   island; **every wall keeps ≥30% rest space forever**; nothing new ever enters the spawn guardian.

**What never changes** (the room always reads as home): the machine at center-north on its rug
mark, the coral showroom wall with the player's accumulated art, the west window and its bay, the
palette and brush pot, spawn orientation, and the 10 a.m. light.

## Implementation notes

Build order (each step ships a visibly better room): **S1** atmosphere pass (shafts, motes, pools,
blob shadows, splat decals — biggest mood-per-hour) → **S2** west postcard (wall rebuilt around the
opening, diorama box, sailboat/gull/clouds) → **S3** ceiling → **M1** east wall (porthole vista,
drying line, pegboard) → **M2** south wall (freight door, conveyor, crates, pegs, transom) →
**M3** dressing passes → **L1** night lever + night vista → **L2** the delivery/unpack system (only
when the first station lands).

Draw-call discipline: merge all static props per-material (`mergeGeometries`) — the ~12-color toon
palette compresses the *entire* static dressing to ~12–15 draw calls, room shell 2–3 more. Keep
≤12 movers unmerged (sailboat, gull, train, blimp, clouds, biplane, motes, lever, clock hands).
Vista layers are unlit `MeshBasicMaterial`. Targets: **≤100 draw calls, ≤120 k tris** total scene;
transparent overdraw only the 4 shaft/pool quads + motes.
