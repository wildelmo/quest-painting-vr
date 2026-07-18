import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTPS is required for WebXR on the Quest browser. `host: true` exposes the
// dev server on the LAN so the headset can reach it at https://<your-ip>:5173
export default defineConfig({
  plugins: [basicSsl()],
  server: {
    host: true,
    port: 5173,
  },
});
