// Production build + ZIP for distribution (Chrome Web Store upload or sharing with the team).
// Output: release/gtm-qa-checker-<version>.zip
// --store: store build without the write part (build.config.mjs, STORE_VERSION and storeManifest): no oauth2 block, no
// identity permission, no Tag Manager API host, no Yes or No on proposal cards.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAMP_FILE } from './build.config.mjs';

const store = process.argv.includes('--store');
// Never the test build in a package: TESTFASSUNG is switched off for this build, whatever the shell has set.
execFileSync(process.execPath, ['build.mjs', '--prod', ...(store ? ['--store'] : [])], { stdio: 'inherit', env: { ...process.env, TESTFASSUNG: '0' } });
if (existsSync(resolve('dist', STAMP_FILE))) throw new Error(`${STAMP_FILE} in dist: a test build must not be packaged`);

const manifest = JSON.parse(readFileSync(resolve('dist', 'manifest.json'), 'utf8'));
if (store) {
  const rest = [
    manifest.oauth2 ? 'oauth2 block' : null,
    (manifest.permissions ?? []).includes('identity') ? 'permission identity' : null,
    (manifest.host_permissions ?? []).some((h) => h.startsWith('https://tagmanager.googleapis.com/')) ? 'host tagmanager.googleapis.com' : null,
    'key' in manifest ? 'key in the manifest' : null,
    existsSync(resolve('dist', 'INSTALL.txt')) ? 'INSTALL.txt' : null,
  ].filter(Boolean);
  if (rest.length) throw new Error(`store build still has: ${rest.join(', ')}`);
}

const releaseDir = resolve('release');
const zip = resolve(releaseDir, `gtm-qa-checker-${manifest.version}.zip`);
mkdirSync(releaseDir, { recursive: true });
rmSync(zip, { force: true });
// bsdtar ships with Windows 10+ and macOS; -a picks the ZIP format from the extension.
// On Windows call it by full path: Git Bash puts GNU tar (no ZIP support) first on PATH.
// The entries of dist by name, not ".": with "." every path starts with "./" and the Web Store finds no manifest.json
// in the root.
const tar = process.platform === 'win32' ? `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\tar.exe` : 'tar';
execFileSync(tar, ['-a', '-c', '-f', zip, '-C', 'dist', ...readdirSync('dist').sort()], { stdio: 'inherit' });

console.log(`✓ ${zip} (${Math.round(statSync(zip).size / 1024)} KB)`);
