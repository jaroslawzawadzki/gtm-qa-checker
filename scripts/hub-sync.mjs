// Keeps the Hub rule code in this extension identical to the Tracking Hub.
//
//   node scripts/hub-sync.mjs <path to a checkout of smarketer-tracking-hub>   copy + record
//   node scripts/hub-sync.mjs --check                                          verify the recorded checksums
//
// The six container rules live in ONE place: backend-n8n/agenten/container-regeln.mjs in the Hub repo.
// This script copies that file (and its examples) into src/hub/ unchanged and writes src/hub/STAND.json with the
// Hub commit and a SHA-256 per file. `npm test` runs --check, so an edited or outdated copy fails the tests.
// Never edit the files in src/hub/ by hand: change the Hub, then sync.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DATEIEN = {
  'container-regeln.mjs': 'backend-n8n/agenten/container-regeln.mjs',
  'container-beispiele.json': 'backend-n8n/agenten/fixtures/container-beispiele.json',
  // Shared test set of Hub rules, GTM Auditor and this extension: one known real error and one known false alarm per question.
  'pruefset-gemeinsam.json': 'backend-n8n/agenten/fixtures/pruefset-gemeinsam.json',
  // Markings ("not an error", thumbs) as verdicts in the Hub: the logic both sides must agree on.
  'markierungen.mjs': 'backend-n8n/agenten/markierungen.mjs',
  // Cleaning before any AI call: the extension cleans before sending, the Hub again before forwarding (plan "KI ein Weg").
  'ki-bereinigung.mjs': 'backend-n8n/agenten/ki-bereinigung.mjs',
  // AI assessment of a container (2026-12-14): allowlist for the payload, placeholders for measurement ids, the fixed
  // form of the answer. Imports ./ki-bereinigung.mjs, so both are copied together.
  'ki-einschaetzung.mjs': 'backend-n8n/agenten/ki-einschaetzung.mjs',
};
const ZIEL = resolve('src/hub');
const sha = (pfad) => createHash('sha256').update(readFileSync(pfad)).digest('hex');
const arg = process.argv[2];

if (!arg) {
  console.error('Usage: node scripts/hub-sync.mjs <hub checkout> | --check');
  process.exit(2);
}
if (arg === '--check') {
  const stand = JSON.parse(readFileSync(resolve(ZIEL, 'STAND.json'), 'utf8'));
  let rot = 0;
  for (const [name, soll] of Object.entries(stand.sha256)) {
    const ist = sha(resolve(ZIEL, name));
    if (ist !== soll) { rot++; console.error(`src/hub/${name}: checksum differs from STAND.json (edited by hand or not synced)`); }
  }
  console.log(rot ? `hub-sync --check: ${rot} file(s) differ` : `hub-sync --check: ok, Hub commit ${stand.hubCommit}, rule state ${stand.regelstand}`);
  process.exit(rot ? 1 : 0);
}

const hub = resolve(arg);
const git = (...a) => execFileSync('git', a, { cwd: hub, encoding: 'utf8' }).trim();
const schmutzig = git('status', '--porcelain', '--', ...Object.values(DATEIEN));
const stand = { quelle: 'smarketer-tracking-hub', hubCommit: git('rev-parse', '--short', 'HEAD') + (schmutzig ? ' (uncommitted changes)' : ''), hubBranch: git('rev-parse', '--abbrev-ref', 'HEAD'), syncedAt: new Date().toISOString().slice(0, 10), regelstand: '', sha256: {} };
for (const [name, quelle] of Object.entries(DATEIEN)) {
  copyFileSync(resolve(hub, quelle), resolve(ZIEL, name));
  stand.sha256[name] = sha(resolve(ZIEL, name));
}
const { regelstand } = await import(new URL(`file:///${resolve(ZIEL, 'container-regeln.mjs').replace(/\\/g, '/')}`).href);
stand.regelstand = regelstand();
writeFileSync(resolve(ZIEL, 'STAND.json'), JSON.stringify(stand, null, 2) + '\n');
console.log(`synced from ${hub} @ ${stand.hubCommit}: ${stand.regelstand}`);
