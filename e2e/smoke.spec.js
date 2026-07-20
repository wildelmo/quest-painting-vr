import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────────
// Desktop smoke test — the deploy gate from the roadmap's testing discipline.
//
// It boots the real app, waits for the WebGL canvas + three.js VRButton to
// mount (proof the renderer initialised), then drags across the middle of the
// viewport where the easel canvas sits. src/desktopInput.js paints on left-drag
// when the pointer ray hits the canvas mesh, so this exercises the live
// stamp path end-to-end.
//
// Assertions are deliberately robust rather than clever: a <canvas> is present,
// the VR button rendered, and NO uncaught page error fired during load + drag.
// We can't read painted pixels back without a window test hook, and we must not
// add one to production code — so pixel-diffing is intentionally out of scope
// (documented in docs/DEV.md).
// ─────────────────────────────────────────────────────────────────────────────

test('desktop smoke: app boots, canvas + VR button render, drag paints without errors', async ({
  page,
}) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err));

  await page.goto('/', { waitUntil: 'load' });

  // 1. WebGL canvas mounted (renderer.domElement appended to <body>).
  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible({ timeout: 15_000 });

  // 2. three.js VRButton rendered — its label is one of ENTER VR /
  //    VR NOT SUPPORTED / WEBXR NOT AVAILABLE, so match on VR|XR. Its presence
  //    means main.js ran past renderer construction without throwing.
  const vrButton = page.locator('button', { hasText: /VR|XR/i });
  await expect(vrButton).toBeVisible({ timeout: 15_000 });

  // Let the animation loop settle a couple of frames.
  await page.waitForTimeout(500);

  // 3. Drag across the easel canvas area. The easel sits ahead of the camera,
  //    so the middle of the viewport rays onto the paintable canvas mesh.
  const box = await canvas.boundingBox();
  expect(box, 'canvas should have a layout box').not.toBeNull();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await page.mouse.move(cx - 70, cy - 25);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(
      cx - 70 + i * 12,
      cy - 25 + Math.sin(i / 2) * 18,
      { steps: 2 }
    );
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);

  // 4. Nothing threw during load or the drag stroke.
  expect(
    pageErrors,
    `uncaught page errors: ${pageErrors.map((e) => e.message).join(' | ')}`
  ).toEqual([]);

  // Canvas still there after painting.
  await expect(canvas).toBeVisible();
});
