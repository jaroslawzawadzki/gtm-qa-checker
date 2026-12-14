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

/** Item ID of the store build (Chrome Web Store, private). The OAuth client of type Chrome extension hangs on it. */
export const STORE_ID = 'ikclfncgcicfkbpahgkdokokmgppbomd';
/**
 * Public key of the store build (manifest "key" of the installed store version 0.8.1). Public by design, not a
 * secret. Only the test build carries it, so the unpacked test build has the store ID and the same OAuth client works.
 * The store and team ZIP must not carry it: the Chrome Web Store rejects a package with a "key" field.
 */
export const STORE_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv5AzTBVFAfy8IRUrCM6z+vdJNt6MRD5eiirOBMxH1Eel4CAhKT4MLdQwkbh6KWO6eMpGvxyIjb1K21DkYIi89UJ1Q0/ajcBmfWgh1O/uvireHvBCM5CirqCjdjBT5qiimgIFk+pEeZwVGIPtqHmctJqbF5KBCUbyIerEa0xlYJa5EVdQcjBf1+EeTCYtPsQL3P9Nm35XxWmTunaGIyb5yFOfJ+Dxu2b8zcZn7YseXLNpgpRHCbplIapn78m3/Z+Yye2OHUdVQjl/4c410+5Ca5SmLOCMkKQ8HRe5/i/nAiRo/klt7itCJWNqxQ8EogOHXCImI/GD9O8mXM6cjeAoeQIDAQAB';

/** The manifest of one build variant: the test build gets the store key, every other build stays unchanged. */
export function manifestFuer(manifest, test) {
  return test ? { ...manifest, key: STORE_KEY } : manifest;
}

/** Extension ID that Chrome derives from a manifest key (sha256 of the key, first 32 hex digits as a to p). */
export async function idAusKey(key) {
  const { createHash } = await import('node:crypto');
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/**
 * Store build without the write part (npm run package:store, Daniel 14.12.2026): proposal cards stay, read only.
 * Version above 0.6.0 (Web Store); the later store version with the write part goes above it (0.9.0 or higher).
 */
export const STORE_VERSION = '0.8.3';
/** Description of the Web Store listing, as in 0.6.0. */
export const STORE_DESCRIPTION = 'Finds tracking errors in Google Tag Manager containers and Preview, shows how to fix them and builds a change report.';
const WRITE_HOST = 'https://tagmanager.googleapis.com/';

/** The manifest of the store build: no oauth2 block, no key, no identity permission, no Tag Manager API host, STORE_VERSION. */
export function storeManifest(m) {
  const { oauth2: _oauth2, key: _key, ...rest } = m;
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
