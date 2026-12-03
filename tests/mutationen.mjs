// Counter-checks for tests/hub-count.test.mjs: each mutation puts one deliberate fault into the bundled sources
// (in memory, while bundling; no file is changed) and the test file must then fail. One mutation per promise.
// `node tests/run.mjs --mutation-<name>` runs one, `npm run test:gegenproben` runs all (tests/gegenproben.mjs).
const HUB_SYNC = 'src/shared/hubSync.ts';

export const MUTATIONEN = {
  // Pairs
  'paare-summe': { file: HUB_SYNC, from: 'sums.set(regel, (sums.get(regel) ?? 0) + Math.max(1, f.entities.length));', to: 'sums.set(regel, Math.max(1, f.entities.length));' },
  'mindestens-eins': { file: HUB_SYNC, from: '(sums.get(regel) ?? 0) + Math.max(1, f.entities.length)', to: '(sums.get(regel) ?? 0) + f.entities.length' },
  'hub-schluessel': { file: HUB_SYNC, from: 'const regel = regelSchluessel(f.rule);', to: "const regel = 'extension.' + f.rule.replace(/^hub:/, '');" },
  // Form of the call
  'geraet-funktion': { file: HUB_SYNC, from: "agenten_befunde_zaehlen: 'agenten_geraet_befunde_zaehlen',", to: '' },
  'lauf-id-fest': { file: HUB_SYNC, from: 'p_lauf_id: this.uuid(),', to: "p_lauf_id: '00000000-0000-4000-8000-000000000001'," },
  // When nothing is sent
  'ohne-schalter': { file: HUB_SYNC, from: "if (!(await this.o.enabled())) return { queued: false, sent: false, why: 'off' };\n    if (!(await (this.o.linked", to: 'if (!(await (this.o.linked' },
  'ohne-kopplung': { file: HUB_SYNC, from: 'if (!(await (this.o.linked ?? (() => true))())) return', to: 'if (false) return' },
  'nur-geaendert': { file: HUB_SYNC, from: 'if (input.result.limitedTo !== undefined) return', to: 'if (false) return' },
  // General outbox
  'alte-eintraege': { file: HUB_SYNC, from: '!isCount(e) && !!(e as MarkEntry).meldung', to: "e.art === 'markierung'" },
  'zaehlen-ohne-leeren': { file: HUB_SYNC, from: 'limitCounts([...(await this.outbox()), entry]));\n    const r = await this.flush();', to: 'limitCounts([...(await this.outbox()), entry]));\n    const r = { lastError: undefined };' },
  'refresh-ohne-leeren': { file: HUB_SYNC, from: 'this.countOff = false;\n    return this.flush();', to: 'this.countOff = false;\n    return { sent: 0, left: 0, refused: 0 };' },
  // 55000
  '55000-wiederholen': { file: HUB_SYNC, from: 'if (isCount(entry) && isCountOff(e)) this.countOff = true;', to: 'if (isCount(entry) && isCountOff(e)) { this.countOff = true; left.push(entry); }' },
  '55000-ohne-sperre': { file: HUB_SYNC, from: 'if (isCount(entry) && isCountOff(e)) this.countOff = true;', to: 'if (isCount(entry) && isCountOff(e)) this.countOff = false;' },
  '55000-sperrt-markierungen': { file: HUB_SYNC, from: 'if (stopped || (isCount(entry) && this.countOff))', to: 'if (stopped || this.countOff)' },
  'refresh-ohne-freigabe': { file: HUB_SYNC, from: 'this.countOff = false;\n    return this.flush();', to: 'return this.flush();' },
  // Limit 50
  'grenze-50': { file: HUB_SYNC, from: 'return drop > 0 ? entries.filter((e) => !(isCount(e) && drop-- > 0)) : entries;', to: 'return entries;' },
  'grenze-aelteste': { file: HUB_SYNC, from: 'return drop > 0 ? entries.filter((e) => !(isCount(e) && drop-- > 0)) : entries;', to: 'return drop > 0 ? entries.slice(0, entries.length - drop) : entries;' },
};
