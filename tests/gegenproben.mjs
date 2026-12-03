// npm run test:gegenproben: every mutation in tests/mutationen.mjs must make tests/hub-count.test.mjs fail.
// One line per mutation; exit code 1 when a mutation stays green or no longer matches the source.
import { spawnSync } from 'node:child_process';
import { MUTATIONEN } from './mutationen.mjs';

let bad = 0;
for (const name of Object.keys(MUTATIONEN)) {
  const r = spawnSync(process.execPath, ['tests/run.mjs', `--mutation-${name}`], { encoding: 'utf8' });
  const out = `${r.stdout}\n${r.stderr}`;
  const failed = /^# fail (\d+)/m.exec(out)?.[1] ?? '?';
  const firstFail = /^not ok \d+ - (.*)$/m.exec(out)?.[1] ?? '';
  if (r.status === 3) {
    bad++;
    console.log(`FEHLER  ${name}: mutation text not found`);
  } else if (r.status === 0) {
    bad++;
    console.log(`GRUEN   ${name}: the test did not notice the fault`);
  } else {
    console.log(`ROT     ${name}: ${failed} failing, first: ${firstFail}`);
  }
}
console.log(bad ? `${bad} counter-check(s) not red` : `all ${Object.keys(MUTATIONEN).length} counter-checks red`);
process.exit(bad ? 1 : 0);
