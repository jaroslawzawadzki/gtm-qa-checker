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
 * Store build 0.9.0 (npm run package:store, Daniel 14.12.2026): ONE store version WITH the write part. The manifest is
 * the source manifest (version from public/manifest.json) without "key" (the Web Store rejects a package with it),
 * with the description of the listing. Never the test build (no self reload, no stamp file).
 * The earlier variant without the write part stays as a switch: npm run package:store -- --ohne-schreibteil.
 */
/** Description of the Web Store listing, as in 0.6.0. */
export const STORE_DESCRIPTION = 'Finds tracking errors in Google Tag Manager containers and Preview, shows how to fix them and builds a change report.';
const WRITE_HOST = 'https://tagmanager.googleapis.com/';
export const WRITE_SCOPE = 'https://www.googleapis.com/auth/tagmanager.edit.containers';
/** Placeholder of oauth2.client_id in public/manifest.json (same text as src/background/gtmSchreiben.ts). */
export const CLIENT_ID_PLATZHALTER = 'OAUTH_CLIENT_ID_FEHLT_BITTE_EINTRAGEN';
/** Only the self-reload code of the test build contains these (src/background/testReload.ts, src/content/testReload.ts). */
export const SELBST_NEULADEN = ['[gtmqa:testfassung]', STAMP_FILE, 'chrome.runtime.reload(', 'testBuildStamp'];

/** The manifest of the store build. schreibteil false: no oauth2 block, no identity permission, no Tag Manager API host. */
export function storeManifest(m, { schreibteil = true } = {}) {
  const { key: _key, ...rest } = m;
  if (schreibteil) return { ...rest, description: STORE_DESCRIPTION };
  const { oauth2: _oauth2, ...ohne } = rest;
  return {
    ...ohne,
    description: STORE_DESCRIPTION,
    permissions: (m.permissions ?? []).filter((p) => p !== 'identity'),
    host_permissions: (m.host_permissions ?? []).filter((h) => !h.startsWith(WRITE_HOST)),
  };
}

/** Is the OAuth client id of this manifest a real one (not missing, not the placeholder)? */
export const clientIdGesetzt = (m) => {
  const id = m?.oauth2?.client_id;
  return typeof id === 'string' && id.trim() !== '' && !id.includes(CLIENT_ID_PLATZHALTER);
};

/** The message when the store package is refused because the client id is missing. */
export const CLIENT_ID_MELDUNG =
  'Store package refused: oauth2.client_id is still the placeholder. Enter the client id in public/manifest.json ' +
  '(oauth2.client_id, Client-ID in public/manifest.json eintragen), then run npm run package:store again.';

/**
 * Everything that stands between a built store package and the upload; empty = ready. m: the manifest in dist,
 * dateien: the names in dist, code: the text of all bundles.
 */
export function storeMaengel(m, { schreibteil = true, dateien = [], code = '' } = {}) {
  const perms = m.permissions ?? [];
  const hosts = m.host_permissions ?? [];
  const mit = (h) => hosts.some((x) => x.startsWith(h));
  const aus = [];
  if ('key' in m) aus.push('key in the manifest');
  if (dateien.includes('INSTALL.txt')) aus.push('INSTALL.txt');
  if (dateien.includes(STAMP_FILE)) aus.push(STAMP_FILE);
  for (const s of SELBST_NEULADEN) if (code.includes(s)) aus.push(`self reload code in a bundle (${s})`);
  if (!perms.includes('storage')) aus.push('permission storage missing');
  for (const h of ['https://tagmanager.google.com/', 'https://tagassistant.google.com/', 'https://hub-db.smarketer.de/']) if (!mit(h)) aus.push(`host ${h} missing`);
  if (schreibteil) {
    if (!clientIdGesetzt(m)) aus.push(CLIENT_ID_MELDUNG);
    if (!(m.oauth2?.scopes ?? []).includes(WRITE_SCOPE)) aus.push('oauth2 scope tagmanager.edit.containers missing');
    if (!perms.includes('identity')) aus.push('permission identity missing');
    if (!mit(WRITE_HOST)) aus.push('host tagmanager.googleapis.com missing');
  } else {
    if (m.oauth2) aus.push('oauth2 block');
    if (perms.includes('identity')) aus.push('permission identity');
    if (mit(WRITE_HOST)) aus.push('host tagmanager.googleapis.com');
  }
  return aus;
}

/** Vite config of one entry point, bundled as a standalone IIFE. schreibteil false: build without the write part. */
export function entryConfig(name, entry, { outDir, prod = false, watch = false, test = false, schreibteil = true, publicDir = false, plugins = [] }) {
  return {
    configFile: false,
    logLevel: 'warn',
    publicDir,
    // Compile-time switches: false drops src/background/testReload.ts (test build) and the write path (build without
    // the write part, src/shared/fassung.ts) from the bundle (dead branches, unused modules).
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
