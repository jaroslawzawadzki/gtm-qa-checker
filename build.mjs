// Builds every extension entry point as a standalone IIFE bundle.
// Content scripts and MAIN-world scripts cannot use ES module imports,
// so each entry is bundled separately into dist/.
// TESTFASSUNG=1: test build, the extension reloads itself after every new build (build-stamp.txt, see build.config.mjs).
import { build } from 'vite';
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ENTRIES, entryConfig, manifestFuer, STAMP_FILE, storeManifest, testfassung } from './build.config.mjs';

const watch = process.argv.includes('--watch');
// --prod: smaller bundles for distribution (no inline source maps, minified).
const prod = process.argv.includes('--prod');
// --store: store build 0.9.0 with the write part (manifest without key, see build.config.mjs). Never with the test build.
// --store --ohne-schreibteil: the earlier store variant without the write part (manifest and bundles).
const store = process.argv.includes('--store');
const test = testfassung();
if (store && (test || watch)) throw new Error('--store is a package build: not with TESTFASSUNG=1 or --watch');
const schreibteil = !(store && process.argv.includes('--ohne-schreibteil'));
const outDir = resolve('dist');
const writeStamp = () => writeFile(resolve(outDir, STAMP_FILE), `${Date.now()}\n`);

// Watch mode of the test build: a new stamp once the rebuilt bundles are written (one stamp per burst of rebuilds).
let stampTimer = null;
const stampAfterRebuild = {
  name: 'build-stamp',
  writeBundle() {
    clearTimeout(stampTimer);
    stampTimer = setTimeout(() => void writeStamp(), 1500);
  },
};

await rm(outDir, { recursive: true, force: true });

let first = true;
for (const [name, entry] of Object.entries(ENTRIES)) {
  // public/ (manifest.json) is copied once, with the first bundle.
  await build(entryConfig(name, entry, { outDir, prod, watch, test, schreibteil, publicDir: first ? 'public' : false, plugins: test && watch ? [stampAfterRebuild] : [] }));
  console.log(`✓ ${name}.js`);
  first = false;
}

if (store) {
  const file = resolve(outDir, 'manifest.json');
  const m = storeManifest(JSON.parse(await readFile(file, 'utf8')), { schreibteil });
  await writeFile(file, `${JSON.stringify(m, null, 2)}\n`);
  console.log(`✓ manifest.json (store build ${m.version}: ${schreibteil ? 'with the write part, without key' : 'without oauth2, identity and the Tag Manager API host'})`);
}

// Installation guide (kept in the repo root so it is visible on GitHub) goes into the team ZIP. Not into the store
// build (Daniel 14.12.2026): it says the extension is not in the Chrome Web Store.
if (!store) await copyFile('INSTALL.txt', resolve(outDir, 'INSTALL.txt'));

// Test build: the manifest gets the store key (same ID as the store build, see build.config.mjs).
if (test) {
  const datei = resolve(outDir, 'manifest.json');
  await writeFile(datei, `${JSON.stringify(manifestFuer(JSON.parse(await readFile(datei, 'utf8')), true), null, 2)}\n`);
  console.log('✓ manifest.json (test build: store key, ID of the store build)');
}

// Test build: the stamp comes last, after every bundle is written, so the extension never reloads half a build.
if (test) {
  await writeStamp();
  console.log(`✓ ${STAMP_FILE} (test build: reloads itself after every new build)`);
}

if (watch) console.log('Watching for changes…');
