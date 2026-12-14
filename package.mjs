// Production build + ZIP for distribution (Chrome Web Store upload or sharing with the team).
// Output: release/gtm-qa-checker-<version>.zip
// --store: store build 0.9.0 WITH the write part (Daniel 14.12.2026, build.config.mjs storeManifest / storeMaengel):
// identity, oauth2 block and the Tag Manager API host, no key, no INSTALL.txt, no stamp file, no self reload code,
// manifest.json in the root of the ZIP. Refused while oauth2.client_id in public/manifest.json is the placeholder.
// --store --ohne-schreibteil: the earlier store variant without the write part.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { CLIENT_ID_MELDUNG, clientIdGesetzt, STAMP_FILE, storeMaengel } from './build.config.mjs';

const store = process.argv.includes('--store');
const ohneSchreibteil = store && process.argv.includes('--ohne-schreibteil');

// Before anything is built: the store package with the write part needs the real OAuth client id (one place).
if (store && !ohneSchreibteil && !clientIdGesetzt(JSON.parse(readFileSync(resolve('public', 'manifest.json'), 'utf8')))) {
  console.error(CLIENT_ID_MELDUNG);
  process.exit(1);
}

// Never the test build in a package: TESTFASSUNG is switched off for this build, whatever the shell has set.
execFileSync(process.execPath, ['build.mjs', '--prod', ...(store ? ['--store'] : []), ...(ohneSchreibteil ? ['--ohne-schreibteil'] : [])], { stdio: 'inherit', env: { ...process.env, TESTFASSUNG: '0' } });
if (existsSync(resolve('dist', STAMP_FILE))) throw new Error(`${STAMP_FILE} in dist: a test build must not be packaged`);

const manifest = JSON.parse(readFileSync(resolve('dist', 'manifest.json'), 'utf8'));
if (store) {
  const dateien = readdirSync('dist');
  const code = dateien.filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve('dist', f), 'utf8')).join('\n');
  const rest = storeMaengel(manifest, { schreibteil: !ohneSchreibteil, dateien, code });
  if (rest.length) {
    console.error(`store build refused:\n- ${rest.join('\n- ')}`);
    process.exit(1);
  }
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
