// npm test: 1. the Hub rule copy is unchanged (checksums), 2. bundle the QA modules, 3. run the node:test files.
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const check = spawnSync(process.execPath, ['scripts/hub-sync.mjs', '--check'], { stdio: 'inherit' });
if (check.status !== 0) process.exit(check.status ?? 1);

const outDir = resolve('tests/.build');
rmSync(outDir, { recursive: true, force: true });
await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: { outDir, emptyOutDir: true, minify: false, sourcemap: false, target: 'node20', lib: { entry: resolve('tests/entry.ts'), formats: ['es'], fileName: () => 'qa.mjs' } },
});
const files = readdirSync('tests').filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/${f}`);
const run = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(run.status ?? 1);
