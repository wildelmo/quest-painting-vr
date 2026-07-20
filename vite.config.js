import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTPS is required for WebXR on the Quest browser over the LAN. `host: true`
// exposes the dev server so the headset can reach it at https://<your-ip>:5173
// (self-signed — accept the interstitial once per session).
//
// QUEST_DEV=1 (used by `npm run dev:quest`) switches to plain HTTP instead.
// Paired with `adb reverse tcp:5173 tcp:5173`, the headset loads
// http://localhost:5173, which is itself a secure context for WebXR — so there
// is no cert interstitial and chrome://inspect remote DevTools work. Only the
// dev/preview server is affected; `vite build` output is identical either way.
const questDev = process.env.QUEST_DEV === '1';

export default defineConfig({
  plugins: questDev ? [] : [basicSsl()],
  server: {
    host: true,
    port: 5173,
  },
});
