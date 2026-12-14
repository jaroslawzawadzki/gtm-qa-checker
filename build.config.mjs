// Build settings shared by build.mjs and tests/testfassung.test.mjs (which checks that only the test build reloads
// itself).
import { resolve } from 'node:path';

export const ENTRIES = {
  injected: 'src/injected/injected.ts',
  content: 'src/content/content.ts',
  preview: 'src/preview/preview.ts',
  background: 'src/background/serviceWorker.ts',
};

/** Written into dist by the test build only; src/background/testReload.ts polls it. */
export const STAMP_FILE = 'build-stamp.txt';

/**
 * Test build (TESTFASSUNG=1 npm run build): the extension reloads itself after every new build. Off for the default
 * build, npm run dev without the variable, and npm run package (store and team ZIP).
 */
export const testfassung = (env = process.env) => env.TESTFASSUNG === '1';

/**
 * Store build without the write part (npm run package:store, Daniel 14.12.2026): proposal cards stay, read only.
 * Version above 0.6.0 (Web Store); the later store version with the write part goes above it (0.9.0 or higher).
 */
export const STORE_VERSION = '0.8.1';
/** Description of the Web Store listing, as in 0.6.0. */
export const STORE_DESCRIPTION = 'Finds tracking errors in Google Tag Manager containers and Preview, shows how to fix them and builds a change report.';
const WRITE_HOST = 'https://tagmanager.googleapis.com/';

/** The manifest of the store build: no oauth2 block, no identity permission, no Tag Manager API host, STORE_VERSION. */
export function storeManifest(m) {
  const { oauth2: _oauth2, ...rest } = m;
  return {
    ...rest,
    version: STORE_VERSION,
    description: STORE_DESCRIPTION,
    permissions: (m.permissions ?? []).filter((p) => p !== 'identity'),
    host_permissions: (m.host_permissions ?? []).filter((h) => !h.startsWith(WRITE_HOST)),
  };
}

/** Vite config of one entry point, bundled as a standalone IIFE. schreibteil false: store build without the write part. */
export function entryConfig(name, entry, { outDir, prod = false, watch = false, test = false, schreibteil = true, publicDir = false, plugins = [] }) {
  return {
    configFile: false,
    logLevel: 'warn',
    publicDir,
    // Compile-time switches: false drops src/background/testReload.ts (test build) and the write path (store build,
    // src/shared/fassung.ts) from the bundle (dead branches, unused modules).
    define: { __TESTFASSUNG__: JSON.stringify(test), __SCHREIBTEIL__: JSON.stringify(schreibteil) },
    plugins,
    build: {
      outDir,
      // Never empty per-entry: in watch mode a rebuild would wipe the other bundles.
      emptyOutDir: false,
      minify: prod,
      sourcemap: prod ? false : 'inline',
      target: 'chrome114',
      lib: {
        entry: resolve(entry),
        formats: ['iife'],
        name: `gtmqa_${name}`,
        fileName: () => `${name}.js`,
      },
      watch: watch ? {} : null,
    },
  };
}
