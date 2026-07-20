#!/usr/bin/env node
// Quest dev loop (roadmap E12).
//
// Runs `adb reverse tcp:5173 tcp:5173` so the headset browser can load the app
// at http://localhost:5173 — a secure context for WebXR, with no self-signed
// cert interstitial and working chrome://inspect DevTools — then starts Vite in
// plain-HTTP mode (QUEST_DEV=1 disables basic-ssl in vite.config.js).
//
// Usage:  npm run dev:quest
// Requires: Android platform-tools (adb) on PATH and the Quest connected over
// USB with developer mode + USB debugging authorized.

import { spawn, spawnSync } from 'node:child_process';

const PORT = 5173;

console.log('\n🎨  Splat Studio — Quest dev loop\n');
console.log(
  `Tunnelling localhost:${PORT} to the headset over USB. http://localhost:${PORT}`
);
console.log(
  'is a secure context, so WebXR works with no cert prompt and chrome://inspect'
);
console.log('remote DevTools attach cleanly.\n');

// 1. adb reverse — best-effort. Never abort the dev server just because adb is
//    missing or no headset is attached (you may just want the HTTP server).
const adb = spawnSync('adb', ['reverse', `tcp:${PORT}`, `tcp:${PORT}`], {
  stdio: 'inherit',
});
if (adb.error) {
  console.warn(
    '⚠  Could not run `adb` — is Android platform-tools installed and on PATH?'
  );
  console.warn(
    `   Once it is, run manually:  adb reverse tcp:${PORT} tcp:${PORT}\n`
  );
} else if (adb.status !== 0) {
  console.warn(
    `⚠  \`adb reverse\` exited ${adb.status} — is a headset connected and authorized?`
  );
  console.warn('   Check `adb devices`. Starting Vite anyway.\n');
} else {
  console.log(`✓  adb reverse tcp:${PORT} tcp:${PORT} established.\n`);
}

console.log(`On the Quest browser open →  http://localhost:${PORT}`);
console.log('On this machine open      →  chrome://inspect  (Discover USB devices)\n');

// 2. Start Vite (plain HTTP via QUEST_DEV=1). `--no-install` keeps npx offline.
const vite = spawn('npx', ['--no-install', 'vite'], {
  stdio: 'inherit',
  env: { ...process.env, QUEST_DEV: '1' },
});

vite.on('exit', (code) => process.exit(code ?? 0));
vite.on('error', (err) => {
  console.error('Failed to start Vite:', err.message);
  process.exit(1);
});
