import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const APP_ROOT = path.resolve(__dirname, '..', '..');
const MAIN_ENTRY = path.join(APP_ROOT, 'dist', 'main', 'index.js');
const RENDERER_HTML = path.join(APP_ROOT, 'dist', 'renderer', 'index.html');
const BUILD_AVAILABLE = fs.existsSync(MAIN_ENTRY) && fs.existsSync(RENDERER_HTML);

test.describe.configure({ mode: 'serial' });

test.describe('IRIS Browser E2E smoke', () => {
  test('launches the built Electron app and renders the shell', async () => {
    test.skip(
      !BUILD_AVAILABLE,
      `Built app not found (need ${MAIN_ENTRY} and ${RENDERER_HTML}). Run "npm run build" first.`
    );

    const app = await electron.launch({ args: ['.'], cwd: APP_ROOT });
    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded');

      // The built main entry may render either the renderer bundle or a simple
      // inline document, so accept either a matching title or a mounted root.
      await expect
        .poll(async () => {
          const title = await window.title();
          const hasRoot = (await window.locator('#root').count()) > 0;
          return /IRIS/i.test(title) || hasRoot;
        })
        .toBe(true);

      const bodyText = await window.locator('body').innerText();
      expect(bodyText.length).toBeGreaterThan(0);
    } finally {
      await app.close();
    }
  });
});
