# Developing Splat Studio

Practical dev-loop notes for the WebXR + three.js build. See `README.md` for the
player-facing controls and `ROADMAP.md` for the plan.

## Prerequisites

```bash
npm install
```

Node 18+ (CI runs on Node 22). Everything is ESM (`"type": "module"`), Vite 8,
three 0.185.

---

## Desktop preview

```bash
npm run dev
```

Vite serves over **HTTPS** (self-signed, via `@vitejs/plugin-basic-ssl`) because
WebXR needs a secure context. Open `https://localhost:5173` and accept the cert
warning once.

Desktop input (`src/desktopInput.js`): left-drag on the canvas to paint,
Shift-drag for a fat squishy stroke, click a paint blob to change color, click
the green button to print, right-drag to look around.

To build / preview the production bundle:

```bash
npm run build
npm run preview
```

---

## On a Quest headset

### Option A — LAN over Wi-Fi (quickest, has a cert prompt)

Put the headset on the same Wi-Fi, run `npm run dev`, and open the `Network:`
URL Vite prints (e.g. `https://192.168.x.x:5173`) in the Quest browser. Accept
the self-signed cert warning, then **Enter VR**.

### Option B — `adb reverse` over USB (recommended for iterating: `npm run dev:quest`)

```bash
npm run dev:quest
```

This runs `adb reverse tcp:5173 tcp:5173` and then starts Vite in **plain-HTTP**
mode (it sets `QUEST_DEV=1`, which disables `basic-ssl` in `vite.config.js`).

Why HTTP here is not a downgrade: **`http://localhost` is a secure context** in
Chromium, and `adb reverse` makes the headset's own `localhost:5173` tunnel to
your dev machine over USB. So on the Quest browser you open:

```
http://localhost:5173
```

Benefits over the LAN route:

- **No self-signed-cert interstitial** — `localhost` is trusted, WebXR just works.
- **HMR** streams over the USB tunnel, so editing `src/constants.js` re-tunes the
  brush feel without leaving VR.
- **Remote DevTools work** — see below.

Requirements: Android **platform-tools** (`adb`) installed and on `PATH`, the
Quest in developer mode with USB debugging authorized (accept the "Allow USB
debugging" prompt inside the headset). Verify with `adb devices`. If `adb` is
missing the script warns and starts the HTTP server anyway; run
`adb reverse tcp:5173 tcp:5173` yourself once it's available.

### Remote debugging with `chrome://inspect`

With the headset connected over USB (Option B), open `chrome://inspect` in
desktop Chrome, enable **Discover USB devices**, and the Quest browser tab
appears with full DevTools (console, network, profiler) — the real reason to
prefer the `adb reverse` loop.

---

## Tests

### Unit tests (Vitest)

```bash
npm test          # one-shot, CI-friendly (vitest run)
npm run test:watch
```

Config: `vitest.config.js` (Node environment; discovers `src/**/*.test.js`).
The tests are pure-logic and construct real `THREE` objects without a renderer —
they call `updateMatrixWorld()` by hand.

- `src/brushModel.test.js` — the portable spec `computeBrushContact`: contact
  detection, the touch-epsilon boundary, base-behind-canvas rejection, the
  bounds margin, and the squish→radius / squish→alpha response curves.
- `src/paintSurface.test.js` — stamp-spacing / stroke-planning math (co-located
  with `paintSurface.js`).

Vitest isolates per file, so a failure in one test file does not stop the others
from running and reporting.

### Desktop smoke test (Playwright)

```bash
npm run test:e2e
```

Config: `playwright.config.js`, spec in `e2e/smoke.spec.js`. It boots the real
Vite dev server (via the config's `webServer`), loads the app in headless
Chromium, waits for the WebGL canvas + VRButton to mount, drags a stroke across
the easel canvas, and asserts **no uncaught page errors** fired during load +
drag and the canvas is present.

Environment notes:

- Uses the pre-installed Chromium at `/opt/pw-browsers/chromium` via
  `launchOptions.executablePath` (override with `PW_CHROMIUM_PATH`). We do **not**
  run `playwright install`.
- HTTPS is self-signed, so the browser launches with `ignoreHTTPSErrors: true`.
- Chromium is launched with SwiftShader GL flags so WebGL initialises without a
  GPU in headless/CI containers.
- **Limitation:** the smoke test asserts on error-free load + drag + canvas/VR
  presence, not on changed pixels. Reading back painted pixels would require a
  `window`-exposed test hook in production code, which we deliberately avoid.
  A future `window.__splat` debug hook (guarded by dev mode) could upgrade this
  to a real pixel-diff assertion.
- The run is bounded by a 60 s server-start timeout and 60 s per-test timeout so
  a broken dev server can't hang CI.
