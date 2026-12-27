import { defineConfig } from '@playwright/test'

// Compares pictures of the same scenes: Canvas, WebGL, PNG and SVG export with
// each other, and Canvas with the stored references. Needs built packages.
// `UPDATE_VISUALS=1 pnpm test:visual` writes new references.
export default defineConfig({
  testDir: './tests/visual',
  fullyParallel: true,
  reporter: 'list',
  use: {
    viewport: { width: 640, height: 480 },
    launchOptions: {
      // Some machines smooth text of the page in color, but never on a canvas
      // that lets the page shine through. scripts.spec.ts compares the two.
      args: ['--enable-unsafe-swiftshader', '--disable-lcd-text'],
      ...(process.env.SOTA_CHROMIUM
        ? { executablePath: process.env.SOTA_CHROMIUM }
        : {})
    }
  }
})
