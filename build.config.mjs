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

/** Vite config of one entry point, bundled as a standalone IIFE. */
export function entryConfig(name, entry, { outDir, prod = false, watch = false, test = false, publicDir = false, plugins = [] }) {
  return {
    configFile: false,
    logLevel: 'warn',
    publicDir,
    // Compile-time switch: false drops src/background/testReload.ts from the bundle (dead branch, unused module).
    define: { __TESTFASSUNG__: JSON.stringify(test) },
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
