// Counter-checks: each mutation puts one deliberate fault into the bundled sources (in memory, while bundling; no file
// is changed) and its test file (field test, default tests/hub-count.test.mjs) must then fail. One mutation per promise.
// `node tests/run.mjs --mutation-<name>` runs one, `npm run test:gegenproben` runs all (tests/gegenproben.mjs).
const HUB_SYNC = 'src/shared/hubSync.ts';
const STELLEN = 'src/qa/stellen.ts';
const STELLEN_TEST = 'tests/stellen.test.mjs';

const KI = 'src/llm/providers.ts';
const KI_TEST = 'tests/hub-ki.test.mjs';

const KOMPAKT = 'src/content/panel/compact.ts';
const KOMPAKT_TEST = 'tests/kompakt.test.mjs';

const DETAIL = 'src/content/detailView.ts';
const DETAIL_TEST = 'tests/detailansicht.test.mjs';

export const MUTATIONEN = {
  // Detail view of one element (2026-12-11): no guessed dot, no invented fix, nothing from other elements
  'detail-mehrdeutig': { file: DETAIL, from: 'return treffer.length === 1 && istSichtbar', to: 'return treffer.length >= 1 && istSichtbar', test: DETAIL_TEST },
  'detail-unsichtbar': { file: DETAIL, from: 'return el.offsetParent !== null && !el.closest', to: 'return !el.closest', test: DETAIL_TEST },
  'detail-ng-hide': { file: DETAIL, from: " && !el.closest('.ng-hide');", to: ';', test: DETAIL_TEST },
  'detail-typ-unbekannt': { file: DETAIL, from: 'if (!GEMESSENE_TYPEN.has(typ) || !/^\\w+$/.test(feld)) return null;', to: 'if (!/^\\w+$/.test(feld)) return null;', test: DETAIL_TEST },
  'detail-tabellenzeile': { file: DETAIL, from: 'if (!GEMESSENE_TYPEN.has(typ) || !/^\\w+$/.test(feld)) return null;', to: 'if (!GEMESSENE_TYPEN.has(typ)) return null;', test: DETAIL_TEST },
  'detail-trigger-typ': { file: DETAIL, from: "kind === 'variable' ? snap.variables[id]?.type : undefined", to: "kind === 'variable' ? snap.variables[id]?.type : 'gaawe'", test: DETAIL_TEST },
  'detail-ohne-stelle': { file: DETAIL, from: 's.entity.id !== id || !s.feld) continue;', to: 's.entity.id !== id) continue;', test: DETAIL_TEST },
  'detail-fremde-stelle': { file: DETAIL, from: 'if (s.entity.kind !== kind || s.entity.id !== id || !s.feld) continue;', to: 'if (!s.feld) continue;', test: DETAIL_TEST },
  'detail-fix-erfunden': { file: DETAIL, from: 'fix: e.fix ? e.fix.suggestion : null', to: 'fix: e.fix ? e.fix.suggestion : e.finding.message', test: DETAIL_TEST },
  'detail-fix-fremd': { file: DETAIL, from: 'x.entity.kind === kind && x.entity.id === id && ', to: '', test: DETAIL_TEST },
  'detail-naming-farbe': { file: DETAIL, from: "return naming ? 'info' : f.severity;", to: 'return f.severity;', test: DETAIL_TEST },
  'detail-liste-als-element': { file: DETAIL, from: String.raw`(tags|triggers|variables)\/(\d+)(?:[/?]|$)/`, to: String.raw`(tags|triggers|variables)\/?(\d*)/`, test: DETAIL_TEST },
  // Opened from a list (Cowork test 2026-12-11): the element by its name in the view
  'detail-nur-adresse': { file: DETAIL, from: 'if (!name || !snap) return route;', to: 'return route;', test: DETAIL_TEST },
  'detail-name-mehrdeutig': { file: DETAIL, from: 'return treffer.length === 1 ? treffer[0] : null;', to: 'return treffer[0] ?? null;', test: DETAIL_TEST },
  'detail-liste-egal': { file: DETAIL, from: 'filter((k) => !liste || KIND_LISTE[k] === liste)', to: 'filter(() => true)', test: DETAIL_TEST },
  'detail-adresse-gegen-ansicht': { file: DETAIL, from: 'if (bekannt === undefined || nameNorm(bekannt) === name) return route;', to: 'return route;', test: DETAIL_TEST },
  'detail-leerzeichen': { file: DETAIL, from: "s.replace(/\\s+/g, ' ').trim()", to: 's', test: DETAIL_TEST },
  // Compact panel (2026-12-11): top five, fix line, team fields, Create report with and without AI
  'kompakt-reihenfolge': { file: KOMPAKT, from: 'ORDER[a.f.severity] - ORDER[b.f.severity] || a.i - b.i', to: 'a.i - b.i', test: KOMPAKT_TEST },
  'kompakt-fix-fremd': { file: KOMPAKT, from: 'x.suggestion.trim() && f.entities.some(', to: 'x.suggestion.trim() || f.entities.some(', test: KOMPAKT_TEST },
  'kompakt-teamfeld-eigen': { file: KOMPAKT, from: "origin[k] === 'team' || origin[k] === 'team+mine'", to: 'false', test: KOMPAKT_TEST },
  'kompakt-ki-fehlt': { file: KOMPAKT, from: 'const text = await steps.build(summary);', to: "const text = await steps.build('');", test: KOMPAKT_TEST },
  'kompakt-fehler-ohne-kopie': { file: KOMPAKT, from: "ai = { state: 'failed', why: e instanceof Error ? e.message : String(e) };", to: 'throw e;', test: KOMPAKT_TEST },
  // Daniel's test of 0.6.0 (2026-12-11): report keeps the Checker result, button copies on the second click, element first
  'bericht-ueberschreibt-pruefung': { file: KOMPAKT, from: 'const lint = await ctl.checkForReport(', to: 'const lint = await (ctl as any).runQa(', test: KOMPAKT_TEST },
  'bericht-knopf-bleibt': { file: KOMPAKT, from: "(copied ? 'create' : 'copy')", to: "('create' as ReportButtonMode)", test: KOMPAKT_TEST },
  'kopie-nach-warten': { file: KOMPAKT, from: 'pending = clipboard.writeText(text);', to: 'pending = Promise.resolve().then(() => clipboard.writeText(text));', test: KOMPAKT_TEST },
  'kopie-ohne-ersatz': { file: KOMPAKT, from: '() => fallback(text),\n  );', to: '() => false,\n  );', test: KOMPAKT_TEST },
  'element-zeile-fehlt': { file: KOMPAKT, from: 'return f.entities.length ? { name: f.entities[0].name, more: f.entities.length - 1 } : null;', to: 'return null;', test: KOMPAKT_TEST },
  'kompakt-ohne-hub': { file: KOMPAKT, from: 'if (await steps.aiAvailable().catch(() => false)) {', to: 'if (true) {', test: KOMPAKT_TEST },
  // Daniel's test of 0.7.0 in real Chrome (2026-12-11): one click copies, prepared in the background
  'bericht-kopie-mit-await': { file: KOMPAKT, from: "if (o.ready !== null) return { path: 'ready', done: copyNow(o.ready, o.clipboard, o.fallback)", to: "if (o.ready !== null) return { path: 'ready', done: Promise.resolve().then(() => copyNow(o.ready!, o.clipboard, o.fallback))", test: KOMPAKT_TEST },
  'bericht-ohne-clipboarditem': { file: KOMPAKT, from: 'if (o.item && write) {', to: 'if (false) {', test: KOMPAKT_TEST },
  'bericht-cache-ohne-schluessel': { file: KOMPAKT, from: 'const done = this.current?.key === key ? this.current.done : null;', to: 'const done = this.current ? this.current.done : null;', test: KOMPAKT_TEST },
  'bericht-cache-ohne-aenderungen': { file: KOMPAKT, from: 'if (now !== done.changes) {', to: 'if (false) {', test: KOMPAKT_TEST },
  'bericht-cache-ohne-neustart': { file: KOMPAKT, from: 'if (this.current?.key === key) return this.current.promise;', to: 'if (this.current) return this.current.promise;', test: KOMPAKT_TEST },
  'bericht-ueberschreibt-diff': { file: KOMPAKT, from: 'diff = await ctl.diffForReport(request, onDiff);', to: 'diff = await (ctl as any).runDiff(request, onDiff);', test: KOMPAKT_TEST },
  // Daniel 2026-12-11: report prepared in the background, AI only on the click
  'ki-im-hintergrund': { file: KOMPAKT, from: "const text = await s.build('', lint, diff);", to: 'const text = await s.build(await (s as any).summarize(lint, diff), lint, diff);', test: KOMPAKT_TEST },
  'ki-sofort-kopiert': { file: KOMPAKT, from: 'if (!base.aiPossible) return base;', to: 'return base;', test: KOMPAKT_TEST },
  'ki-doppelt': { file: KOMPAKT, from: 'if (entry.ai) return entry.ai;', to: '', test: KOMPAKT_TEST },
  'ki-fehler-gemerkt': { file: KOMPAKT, from: "if (r.ai.state === 'failed') forget();", to: "if (false) forget();", test: KOMPAKT_TEST },
  // Test build with auto-reload (2026-12-11): never in the default build or the package
  'testfassung-standard': { file: 'build.config.mjs', from: "env.TESTFASSUNG === '1'", to: 'true', test: 'tests/testfassung.test.mjs' },
  // AI through the Hub (2026-12-11): form of the call, cleaning, the three messages
  'ki-kennwort': { file: KI, from: 'Authorization: `Bearer ${hub.password}`', to: 'Authorization: `Bearer`', test: KI_TEST },
  'ki-bereinigung': { file: KI, from: 'inhalt: bereinigeText(user)', to: 'inhalt: user', test: KI_TEST },
  'ki-aus': { file: KI, from: "if (res.status === 403) throw new Error(t('aiOff'));", to: '', test: KI_TEST },
  'ki-gekoppelt': { file: KI, from: "if (res.status === 401) throw new Error(t('notLinked'));", to: '', test: KI_TEST },
  'ki-limit': { file: KI, from: "if (res.status === 429) throw new Error(t('limit'));", to: '', test: KI_TEST },
  'ki-ohne-kopplung': { file: KI, from: "if (!hub) throw new Error(t('notLinked'));", to: "if (!hub) hub = { url: '', password: '' };", test: KI_TEST },
  // Pairs
  'paare-summe': { file: HUB_SYNC, from: 'const set = elemente.get(regel) ?? new Set<string>();', to: 'const set = new Set<string>();' },
  'mindestens-eins': { file: HUB_SYNC, from: 'if (!f.entities.length) set.add(`befund:${f.key}`);', to: '' },
  // 2026-12-03: per element without duplicates (a rule split per field counts the tag once)
  'doppelte-elemente': { file: HUB_SYNC, from: 'for (const e of f.entities) set.add(`${e.kind}:${e.id}`);', to: 'for (const e of f.entities) set.add(`${e.kind}:${e.id}:${f.key}`);' },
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
  // Exact place of a finding (2026-12-03), tests/stellen.test.mjs
  'stelle-hub-felder': { test: STELLEN_TEST, file: 'src/qa/hubRules.ts', from: 'stellen: e.treffer.flatMap((x) => hubStellen(snap, refOf(x.tag_id, x.tag), x.felder ?? {})),', to: 'stellen: [],' },
  'stelle-testcode-wert': { test: STELLEN_TEST, file: STELLEN, from: 'out.push({ ...stelle(snap, entity, str(felder.feld)!, undefined, via), laenge: felder.zeichen });', to: 'out.push(stelle(snap, entity, str(felder.feld)!, String(felder.zeichen), via));' },
  'stelle-testcode-laenge': { test: STELLEN_TEST, file: STELLEN, from: 'if (TEST_FELD.test(name)) return { laenge: wert.length };', to: '' },
  'maske-nummer': { test: STELLEN_TEST, file: STELLEN, from: String.raw`.replace(/(^|[^\w])((\+|0)\d[\d\s\-/().]{6,}\d)/g, '$1[number]')`, to: '' },
  'maske-email': { test: STELLEN_TEST, file: STELLEN, from: ".replace(/[^\\s@<>\"'(),;]+@[^\\s@<>\"'(),;]+\\.[a-z]{2,}/gi, '[e-mail]')", to: '' },
  'code-nie': { test: STELLEN_TEST, file: STELLEN, from: 'if (CODE_FELD.test(name)) return {};', to: '' },
  'ursache-uebergeben': { test: STELLEN_TEST, file: STELLEN, from: 'const causes = [...ursache];', to: 'const causes: EntityRef[] = [];' },
  'ursache-aus-wert': { test: STELLEN_TEST, file: STELLEN, from: 'for (const v of variablenIn(snap, wert))', to: 'for (const v of [] as EntityRef[])' },
  'abschnitt-tabelle': { test: STELLEN_TEST, file: STELLEN, from: "[/^gaawe$/, /^(eventSettingsTable|eventSettingsVariable|eventParameters)\\b/, 'eventParameters'],", to: '' },
  'pii-teilung': { test: STELLEN_TEST, file: 'src/qa/rules.ts', from: 'key: `${tag.id}|${l.path}`,', to: 'key: tag.id,' },
  'kauf-teilung': { test: STELLEN_TEST, file: 'src/qa/sst.ts', from: 'key: `${r.tag.id}|${path}`,', to: 'key: r.tag.id,' },
  'verfallen-still': { test: STELLEN_TEST, file: 'src/qa/suppress.ts', from: "FELD_REGELN.has(s.rule) && !s.findingKey.includes('|')", to: 'false' },
  'grenze-aelteste': { file: HUB_SYNC, from: 'return drop > 0 ? entries.filter((e) => !(isCount(e) && drop-- > 0)) : entries;', to: 'return drop > 0 ? entries.slice(0, entries.length - drop) : entries;' },
};
