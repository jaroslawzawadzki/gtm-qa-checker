// npm test: 1. the Hub rule copy is unchanged (checksums), 2. bundle the QA modules, 3. run the node:test files.
// node tests/run.mjs --mutation-<name>: bundle with one deliberate fault from tests/mutationen.mjs and run only the
// test file it names (default: the count test) against it (a counter-check: it must fail). Exit code 3: the mutation
// no longer matches the source.
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MUTATIONEN } from './mutationen.mjs';

const mutationArg = process.argv.slice(2).find((a) => a.startsWith('--mutation-'));
const mutationName = mutationArg?.slice('--mutation-'.length);
const mutation = mutationName ? MUTATIONEN[mutationName] : null;
if (mutationName && !mutation) {
  console.error(`unknown mutation ${mutationName}; known: ${Object.keys(MUTATIONEN).join(', ')}`);
  process.exit(3);
}

const check = spawnSync(process.execPath, ['scripts/hub-sync.mjs', '--check'], { stdio: 'inherit' });
if (check.status !== 0) process.exit(check.status ?? 1);

let applied = false;
const mutate = mutation && {
  name: 'gegenprobe',
  transform(code, id) {
    if (!id.replace(/\\/g, '/').endsWith(`/${mutation.file}`)) return null;
    const src = code.replace(/\r\n/g, '\n');
    if (!src.includes(mutation.from)) return null;
    applied = true;
    return { code: src.replace(mutation.from, mutation.to), map: null };
  },
};

const outDir = resolve(mutation ? `tests/.build/mutation-${mutationName}` : 'tests/.build');
rmSync(outDir, { recursive: true, force: true });
await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  plugins: mutate ? [{ ...mutate, enforce: 'pre' }] : [],
  build: { outDir, emptyOutDir: true, minify: false, sourcemap: false, target: 'node20', lib: { entry: resolve('tests/entry.ts'), formats: ['es'], fileName: () => 'qa.mjs' } },
});
// The service worker as the extension ships it (with the write module, default build without the test reload), for the
// probe in tests/schreiben-bundle.test.mjs: it must not contain a path for container versions, their release, a quick
// preview or a submit.
await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  define: { __TESTFASSUNG__: 'false' },
  plugins: mutate ? [{ ...mutate, enforce: 'pre' }] : [],
  build: { outDir: `${outDir}/sw`, emptyOutDir: true, minify: false, sourcemap: false, target: 'chrome114', lib: { entry: resolve('src/background/serviceWorker.ts'), formats: ['iife'], name: 'sw', fileName: () => 'background.js' } },
});
// A mutation of the build settings (build.config.mjs, not part of the bundle): a changed copy next to the bundle, its
// path for the test in BUILD_CONFIG.
let buildConfig;
if (mutation?.file === 'build.config.mjs') {
  const src = readFileSync(mutation.file, 'utf8').replace(/\r\n/g, '\n');
  if (src.includes(mutation.from)) {
    applied = true;
    buildConfig = resolve(outDir, 'build.config.mjs');
    writeFileSync(buildConfig, src.replace(mutation.from, mutation.to));
  }
}
if (mutation && !applied) {
  console.error(`mutation ${mutationName}: text not found in ${mutation.file}`);
  process.exit(3);
}
const files = mutation ? [mutation.test ?? 'tests/hub-count.test.mjs'] : readdirSync('tests').filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/${f}`);
const env = mutation ? { ...process.env, QA_BUNDLE: `${outDir}/qa.mjs`, SW_BUNDLE: `${outDir}/sw/background.js`, ...(buildConfig ? { BUILD_CONFIG: buildConfig } : {}) } : process.env;
// A counter-check reports in TAP, so tests/gegenproben.mjs can read which test failed.
const run = spawnSync(process.execPath, ['--test', ...(mutation ? ['--test-reporter=tap'] : []), ...files], { stdio: 'inherit', env });
process.exit(run.status ?? 1);
