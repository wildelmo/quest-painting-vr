# 🎨 Splat Studio (quest-painting-vr)

A bright, cartoonish VR painting studio for Quest, built on WebXR + three.js.
Squishy brush, candy palette, peel-off prints you tack on the wall.
See `DESIGN.md` for the mechanics spec, `ROADMAP.md` for the production plan
(1/10 → 10/10), and `docs/` for the art direction, hero-machine, stage, and
motion specs.

## Run it

```bash
npm install
npm run dev
```

- **Desktop preview**: open `https://localhost:5173` (accept the self-signed
  cert). Drag on the canvas to paint, Shift-drag for a fat stroke, click a
  blob to change color, click the green button to print, right-drag to look.
- **On Quest**: make sure the headset is on the same Wi-Fi, open the Quest
  browser at the `Network:` URL vite prints (e.g. `https://192.168.x.x:5173`),
  accept the cert warning, then hit **Enter VR**.

## Controls (VR)

- **Grip or trigger** near the brush: grab it (it snaps into your hand)
- Touch the canvas to paint — press harder for fatter strokes
- Dip the tip into a paint blob to change color
- Smack the green button: a print peels off — grab it and hold it against the
  coral wall to tack it up
- Let go of the brush anywhere: it flies home to its cup
