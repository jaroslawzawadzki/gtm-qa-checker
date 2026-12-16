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

const PLAN = 'src/preview/auditPlan.ts';
const PLAN_TEST = 'tests/preview-audit.test.mjs';

const SCHREIBEN = 'src/background/gtmSchreiben.ts';
const SCHREIBEN_TEST = 'tests/schreiben.test.mjs';
const BUNDLE_TEST = 'tests/schreiben-bundle.test.mjs';
const VORSCHLAG = 'src/shared/vorschlaege.ts';
const ANZEIGE = 'src/content/vorschlagAnzeige.ts';
const ANZEIGE_TEST = 'tests/vorschlaege.test.mjs';
const AKTIONEN = 'src/content/vorschlagAktionen.ts';
const JA_TEST = 'tests/vorschlag-ja.test.mjs';
const LISTE = 'src/content/vorschlagListe.ts';
const LISTE_TEST = 'tests/vorschlag-liste.test.mjs';
const PRUEFUNG = 'src/content/kiPruefung.ts';
const PRUEFUNG_TEST = 'tests/ki-pruefung.test.mjs';
const EINSCH_TEST = 'tests/ki-einschaetzung.test.mjs';
const haken = (from, to = '') => ({ file: PRUEFUNG, from, to, test: PRUEFUNG_TEST });
const KI_SCHREIBEN = 'src/background/kiSchreiben.ts';
const KI_SCHREIBEN_TEST = 'tests/ki-schreiben.test.mjs';
const KI_FELD = 'src/shared/kiFeld.ts';
const kiS = (from, to = '') => ({ file: KI_SCHREIBEN, from, to, test: KI_SCHREIBEN_TEST });
const kiF = (from, to = '') => ({ file: KI_FELD, from, to, test: KI_SCHREIBEN_TEST });
const STORE = (from, to = '') => ({ file: 'build.config.mjs', from, to, test: 'tests/store-fassung.test.mjs' });
const KI_ANLEGEN = 'src/background/kiAnlegen.ts';
const KARTEN = 'src/content/karten.ts';
const ziel = (file, from, to = '') => ({ file, from, to, test: 'tests/ki-zielzustand.test.mjs' });
const FELD_ANZEIGE = 'src/content/feldAnzeige.ts';
const KARTEN_BLOCK = 'src/content/panel/kartenBlock.ts';
const anzeige = (file, from, to = '') => ({ file, from, to, test: 'tests/feld-anzeige.test.mjs' });

export const MUTATIONEN = {
  'preview-leak': { file: 'src/preview/beleg.ts', from: 'keys: fields.filter(field => names.includes(field))', to: 'keys: names', test: 'tests/preview-beleg.test.mjs' },
  // Check program before any tick on a suggestion of Claude (2026-12-14): one counter-check per rule
  'ki-haken-arbeitsbereich': haken("if (!k.arbeitsbereich) aus.add('kein_arbeitsbereich');"),
  'ki-haken-element': haken("if (!el) aus.add('element_fehlt');"),
  'ki-haken-feld': haken("if (!jetzt) aus.add('feld_fehlt');", "if (!jetzt) aus.delete('feld_fehlt');"),
  'ki-haken-alt': haken("else if (jetzt.art !== v.alt.art || (jetzt.wert ?? null) !== v.alt.wert) aus.add('alt_passt_nicht');"),
  'ki-haken-alt-nur-art': haken("else if (jetzt.art !== v.alt.art || (jetzt.wert ?? null) !== v.alt.wert) aus.add('alt_passt_nicht');", "else if (jetzt.art !== v.alt.art) aus.add('alt_passt_nicht');"),
  'ki-haken-neu-art': haken("if (!(NEU_ARTEN as readonly string[]).includes(neu.art)) aus.add('neu_art');\n  else if", 'if'),
  'ki-haken-variable': haken("|| !BEZUG.test(neu.wert) || !variableDa(k, neu.wert)) aus.add('variable_fehlt');", "|| !BEZUG.test(neu.wert)) aus.add('variable_fehlt');"),
  'ki-haken-variable-eingebaut': haken('...(k.eingebautBekannt ? k.aufbau.eingebaut : [])', '...k.aufbau.eingebaut'),
  'ki-haken-variable-doppelt': haken('.filter((n) => `{{${n}}}` === bezug).length === 1;', '.filter((n) => `{{${n}}}` === bezug).length >= 1;'),
  'ki-haken-auswahl': haken("if (typeof w !== 'string' || !(w === 'true' || w === 'false' || TOKEN.test(w)) || klassifiziere(teile.zeile ?? teile.feld, w).art !== 'auswahl') aus.add('auswahl_form');"),
  'ki-haken-text-zeichen': haken("if (!w.trim() || /[<>]/.test(w) || w.includes('{{')) aus.add('text_zeichen');"),
  'ki-haken-text-code': haken("if (codeText(w)) aus.add('text_code');"),
  'ki-haken-text-laenge': haken("if (w.length > MAX_TEXT) aus.add('text_laenge');"),
  'ki-haken-platzhalter': haken("if (PLATZHALTER.test(w.trim()) && !k.kennt(w.trim())) aus.add('platzhalter_unbekannt');"),
  'ki-haken-leer': haken("else if (neu.wert !== null) aus.add('leer_form');"),
  'ki-haken-html-tag': haken("if (el && v.element_art === 'tag' && el.typ === 'html') aus.add('html_tag');"),
  'ki-haken-js-variable': haken("if (el && v.element_art === 'variable' && el.typ === 'jsm') aus.add('js_variable');"),
  'ki-haken-code-feld': haken("if (istCodeFeld) aus.add('code_feld');\n  else if", 'if'),
  'ki-haken-code-wert': haken("else if (v.alt.art === 'code') aus.add('code_wert');"),
  'ki-haken-schalter': haken("if (!k.schreibenAn) aus.add('schalter_aus');"),
  'ki-haken-schalter-an': haken('return eingerichtet === true && lese?.fresh === true && lese.antwort.ki_schreiben === true;', 'return true;'),
  'ki-haken-schalter-gemerkt': haken('return eingerichtet === true && lese?.fresh === true && lese.antwort.ki_schreiben === true;', 'return eingerichtet === true && lese?.antwort.ki_schreiben === true;'),
  'ki-haken-schalter-ohne-oauth': haken('return eingerichtet === true && lese?.fresh === true && lese.antwort.ki_schreiben === true;', 'return lese?.fresh === true && lese.antwort.ki_schreiben === true;'),
  // Writing suggestions of Claude (2026-12-14): the write path decides which fields get a tick; never pre-ticked
  'ki-haken-schreibweg': haken("    const s = k.schreibweg ? k.schreibweg(v, k.neueVariablen ?? []) : 'feld_nicht_schreibbar';\n    if (s) aus.add(s);"),
  'ki-haken-schreibweg-fehlt-offen': haken("k.schreibweg ? k.schreibweg(v, k.neueVariablen ?? []) : 'feld_nicht_schreibbar'", 'k.schreibweg ? k.schreibweg(v, k.neueVariablen ?? []) : null'),
  'ki-haken-vorausgewaehlt': haken('auswahl.has(v.kennung) && pruefung(v).haken === true', 'pruefung(v).haken === true'),
  'ki-haken-ohne-pruefprogramm': haken('auswahl.has(v.kennung) && pruefung(v).haken === true', 'auswahl.has(v.kennung)'),
  'ki-wert-platzhalter-im-text': { file: KI_FELD, from: 'roh === w && !PLATZHALTER_IRGENDWO.test(w)', to: 'roh === w', test: PRUEFUNG_TEST },
  'ki-wert-variable-geraten': { file: 'src/content/kiUmsetzen.ts', from: 'return treffer.length + neu.length === 1 ?', to: 'return treffer.length + neu.length >= 1 ?', test: KI_SCHREIBEN_TEST },
  'ki-haken-reihenfolge': haken('return GRUENDE.filter((g) => aus.has(g));', 'return [...aus];'),
  'ki-haken-widerspruch': haken('if (s.neu.art === neu.art && s.neu.wert === (neu.wert ?? null)) continue;'),
  // AI assessment, read part: payload, fingerprint, store, answer, call
  'ki-einsch-ohne-platzhalter': { file: 'src/llm/aufbau.ts', from: 'const setze = (s: string): string => karte.setze(s);', to: 'const setze = (s: string): string => s;', test: EINSCH_TEST },
  'ki-einsch-ohne-merkmale': { file: 'src/llm/aufbau.ts', from: "merkmale: v.type === 'jsm' ? merkmaleAusCode(v.parameters.find((p) => p.key === 'javascript')?.value) : [],", to: 'merkmale: [],', test: EINSCH_TEST },
  'ki-einsch-ohne-kuerzen': { file: 'src/llm/aufbau.ts', from: "if (!pausiert) return { status: 'zu_gross' };", to: "return { status: 'zu_gross' };", test: EINSCH_TEST },
  'ki-einsch-abdruck-mit-zeit': { file: 'src/llm/aufbau.ts', from: 'stand: { ...aufbau.stand, gelesen: null }', to: 'stand: { ...aufbau.stand }', test: EINSCH_TEST },
  'ki-einsch-immer-gespeichert': { file: 'src/content/kiEinschaetzung.ts', from: 'if (obj(alt) && alt.abdruck === fingerabdruck &&', to: 'if (obj(alt) &&', test: EINSCH_TEST },
  'ki-einsch-nie-gespeichert': { file: 'src/content/kiEinschaetzung.ts', from: 'if (obj(alt) && alt.abdruck === fingerabdruck &&', to: 'if (false &&', test: EINSCH_TEST },
  'ki-einsch-ohne-pruefung': { file: 'src/content/kiEinschaetzung.ts', from: 'const p = pruefeEinschaetzung(j.einschaetzung, { mitWebsite: !quellen.ohne_website, unbekanntSperren: true, aufbau, ereignisseInDatenschicht: quellen.ereignisse_in_datenschicht, nutzerdatenInDatenschicht: quellen.nutzerdaten_in_datenschicht });', to: 'const p = { ok: true, wert: j.einschaetzung, grund: "", gesperrt: [] };', test: EINSCH_TEST },
  'ki-einsch-immer-mit-website': { file: 'src/content/kiEinschaetzung.ts', from: 'mitWebsite: !quellen.ohne_website', to: 'mitWebsite: true', test: EINSCH_TEST },
  'anlage-pause': {file:'src/background/kiElemente.ts',from:'paused:true',to:'paused:false',test:'tests/ki-elemente.test.mjs'},
  'anlage-gate': {file:'src/background/kiElemente.ts',from:'rechte.ki_element_anlegen !== true',to:'false',test:'tests/ki-elemente.test.mjs'},
  'anlage-name': {file:'src/background/kiElemente.ts',from:'if ((await liste(art)).some(x => x.name === s.name))',to:'if (false)',test:'tests/ki-elemente.test.mjs'},
  'ki-einsch-ohne-kopplung': { file: 'src/content/kiEinschaetzung.ts', from: "if (!(await u.gekoppelt())) return { art: 'kein', grund: 'nicht_gekoppelt' };", to: '', test: EINSCH_TEST },
  // Loading state (Daniel 15.12.2026): a station that pretends, a usual duration that is guessed, a stored answer that
  // counts as a run, "assess again" that does not ask, a time limit that is missing or says "no connection".
  'ki-lade-website-geraten': { file: 'src/content/kiEinschaetzung.ts', from: "return { container: 'fertig', website: 'wartet', claude: 'laeuft' };", to: "return { container: 'fertig', website: 'fertig', claude: 'laeuft' };", test: EINSCH_TEST },
  'ki-lade-ohne-website-als-haken': { file: 'src/content/kiEinschaetzung.ts', from: "website: z.antwort.quellen.ohne_website ? 'ohne' : 'fertig'", to: "website: 'fertig'", test: EINSCH_TEST },
  'ki-lade-ueblich-geraten': { file: 'src/content/kiEinschaetzung.ts', from: 'if (l.length < DAUER_MIN) return null;', to: 'if (!l.length) return null;', test: EINSCH_TEST },
  'ki-lade-dauer-bei-fehler': { file: 'src/content/kiEinschaetzung.ts', from: "if (!r || r.ok !== true) return { art: 'kein', ...grundAus(", to: "if (!r || r.ok !== true) return await u.schreibe(DAUER_SCHLUESSEL, [1]), { art: 'kein', ...grundAus(", test: EINSCH_TEST },
  'ki-lade-neu-aus-speicher': { file: 'src/content/kiEinschaetzung.ts', from: 'const alt = opt.neu ? null : await u.lies(schluessel)', to: 'const alt = await u.lies(schluessel)', test: EINSCH_TEST },
  'ki-lade-anfrage-bei-speicher': { file: 'src/content/kiEinschaetzung.ts', from: 'const fingerabdruck = await abdruck(bau.aufbau);', to: 'const fingerabdruck = await abdruck(bau.aufbau); opt.beiAnfrage?.(0);', test: EINSCH_TEST },
  'ki-lade-ohne-zeitlimit': { file: KI, from: 'signal: abbruch.signal,', to: '', test: EINSCH_TEST },
  'ki-nicht-verfuegbar-ohne-zeile': { file: 'src/content/panel/kiBlock.ts', from: "STOERUNG_HUB.includes(grund) ? { haupt: tki('nichtVerfuegbar'), grund: zustandText(grund, detail) } : ", to: '', test: EINSCH_TEST },
  'ki-nicht-verfuegbar-verworfen-fehlt': { file: 'src/content/panel/kiBlock.ts', from: "const STOERUNG_HUB: readonly KeinGrund[] = ['verworfen', ", to: 'const STOERUNG_HUB: readonly KeinGrund[] = [', test: EINSCH_TEST },
  'ki-lade-zeit-als-verbindung': { file: KI, from: "grund: abbruch.signal.aborted ? 'Zeit ueberschritten' : 'keine Verbindung'", to: "grund: 'keine Verbindung'", test: EINSCH_TEST },
  'ki-einsch-anfrage-roh': { file: KI, from: 'const body = koerper(sauber.container, JSON.stringify(sauber));', to: 'const body = koerper(sauber.container, inhalt);', test: EINSCH_TEST },
  'ki-einsch-kennwort': { file: KI, from: 'Authorization: `Bearer ${kennwort}`', to: 'Authorization: `Bearer`', test: EINSCH_TEST },
  'ki-einsch-anfrage-ohne-hub': { file: KI, from: "if (!hub) return { ok: false, grund: 'nicht gekoppelt' };", to: "if (!hub) hub = { url: 'https://hub.example.invalid', password: '' };", test: EINSCH_TEST },
  // Block "Vorschläge" (2026-12-14): a tick only where the card has a Yes; one write after the other; one reload
  'liste-haken-ohne-ja': { file: LISTE, from: "return schreibenEingerichtet && k.ja === true && etikett(k, stand) === 'vorschlag';", to: "return schreibenEingerichtet && etikett(k, stand) !== 'angenommen' && etikett(k, stand) !== 'abgelehnt';", test: LISTE_TEST },
  'liste-haken-ohne-oauth': { file: LISTE, from: "return schreibenEingerichtet && k.ja === true && etikett(k, stand) === 'vorschlag';", to: "return k.ja === true && etikett(k, stand) === 'vorschlag';", test: LISTE_TEST },
  'liste-haken-entschieden': { file: LISTE, from: "return schreibenEingerichtet && k.ja === true && etikett(k, stand) === 'vorschlag';", to: 'return schreibenEingerichtet && k.ja === true;', test: LISTE_TEST },
  'liste-zahl-alle-haken': { file: LISTE, from: '.filter((k) => auswahl.has(k.vorschlag.vorschlag_id) && waehlbar(k, stand(k.vorschlag.vorschlag_id), schreibenEingerichtet));', to: '.filter((k) => auswahl.has(k.vorschlag.vorschlag_id));', test: LISTE_TEST },
  'liste-alle-ohne-haken': { file: LISTE, from: '.filter((k) => auswahl.has(k.vorschlag.vorschlag_id) && waehlbar(k, stand(k.vorschlag.vorschlag_id), schreibenEingerichtet));', to: '.filter((k) => waehlbar(k, stand(k.vorschlag.vorschlag_id), schreibenEingerichtet));', test: LISTE_TEST },
  'liste-gleichzeitig': { file: LISTE, from: '      r = await ja(k);', to: '      r = { ok: true, text: "" }; void ja(k);', test: LISTE_TEST },
  'liste-ok-locker': { file: LISTE, from: '    if (r.ok === true) angelegt++;', to: '    if (r.ok) angelegt++;', test: LISTE_TEST },
  'liste-stopp-bei-fehler': { file: LISTE, from: "      r = { ok: false, text: '' };\n    }", to: "      r = { ok: false, text: '' };\n    }\n    if (r.ok !== true) { fehler++; melde(k, { ok: false, text: r.text }); break; }", test: LISTE_TEST },
  'liste-gruppen-reihenfolge': { file: LISTE, from: '.sort((a, b) => rang(a.art) - rang(b.art) || a.i - b.i)', to: '.sort((a, b) => a.i - b.i)', test: LISTE_TEST },
  'liste-reload-je-aenderung': { file: AKTIONEN, from: 'if (!opt?.ohneReload) setTimeout(reload, 2500);', to: 'setTimeout(reload, 2500);', test: LISTE_TEST },
  // Yes on a card: only an explicit ok: true counts as written (mockup: nothing shown as accepted on a write error)
  'ja-ok-locker': { file: AKTIONEN, from: 'if (r.ok !== true) return', to: 'if (r.ok === false) return', test: JA_TEST },
  'ja-grund-undefined': { file: AKTIONEN, from: "typeof r.grund === 'string' && r.grund ? grundLabel(r.grund) : g('keine_antwort')", to: 'grundLabel(r.grund)', test: JA_TEST },
  'ja-vor-schreiben': { file: AKTIONEN, from: "      if (!r || typeof r !== 'object') return", to: "      merkeStand(k.vorschlag.vorschlag_id, 'ja');\n      if (!r || typeof r !== 'object') return", test: JA_TEST },
  // Write module (2026-12-11, contract vertrag-vorschlaege.md): every hard bolt
  'schreiben-ohne-schalter': { file: SCHREIBEN, from: "if (antwort.schreiben_an !== true) return nein('schalter_aus');", to: '', test: SCHREIBEN_TEST },
  'schreiben-ohne-ja-erlaubt': { file: SCHREIBEN, from: "if (v.ja_erlaubt !== true) return nein('kein_ja', v.grund_kein_ja ?? undefined);", to: '', test: SCHREIBEN_TEST },
  'schreiben-platzhalter': { file: SCHREIBEN, from: 'if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER))', to: 'if (!clientId)', test: SCHREIBEN_TEST },
  'schreiben-protokoll-egal': { file: SCHREIBEN, from: "await d.protokoll(zeile('beabsichtigt', ''));", to: "await d.protokoll(zeile('beabsichtigt', '')).catch(() => undefined);", test: SCHREIBEN_TEST },
  'schreiben-alt-ungeprueft': { file: SCHREIBEN, from: 'if (!(await altPasst(v, tag))) return', to: 'if (false) return', test: SCHREIBEN_TEST },
  'schreiben-ohne-fingerprint': { file: SCHREIBEN, from: '`${url}?fingerprint=${encodeURIComponent(tag.fingerprint)}`', to: 'url', test: SCHREIBEN_TEST },
  'schreiben-ohne-kontrolle': { file: SCHREIBEN, from: '!neuIstDa(v, nachher.body)', to: 'false', test: SCHREIBEN_TEST },
  'schreiben-element-ungeprueft': { file: SCHREIBEN, from: 'const r2 = riegel(v, tag);', to: 'const r2 = null;', test: SCHREIBEN_TEST },
  'schreiben-t1-wert-ins-protokoll': { file: SCHREIBEN, from: "if (tag.type !== v.element.typ) return ende('fehler', 'anderes_element', 'typ');", to: "if (tag.type !== v.element.typ) return ende('fehler', 'anderes_element', 'typ'); (werte as { alt: unknown }).alt = tag.parameter;", test: SCHREIBEN_TEST },
  'schreiben-pfad-versions': { file: SCHREIBEN, from: 'containers/${a.containerId}/workspaces/${a.workspaceId}/tags/${tagId}', to: 'containers/${a.containerId}/versions/${a.workspaceId}/tags/${tagId}', test: BUNDLE_TEST },
  'schreiben-pfad-publish': { file: SCHREIBEN, from: 'if (put.status !== 200)', to: "if (put.status !== 200 || url.endsWith(':publish'))", test: BUNDLE_TEST },
  'schreiben-pfad-quick-preview': { file: SCHREIBEN, from: 'if (put.status !== 200)', to: "if (put.status !== 200 || url.endsWith(':quick_preview'))", test: BUNDLE_TEST },
  'riegel-art-t4': { file: VORSCHLAG, from: "new Set(['T1', 'T2', 'T3'])", to: "new Set(['T1', 'T2', 'T3', 'T4'])", test: SCHREIBEN_TEST },
  'riegel-html-tag': { file: VORSCHLAG, from: 'const CODE_TYP = /^(html|jsm)$/i;', to: 'const CODE_TYP = /^(jsm)$/i;', test: SCHREIBEN_TEST },
  'riegel-code-feld': { file: VORSCHLAG, from: 'const CODE_FELD = /^(html|javascript)$/i;', to: 'const CODE_FELD = /^$/;', test: SCHREIBEN_TEST },
  'riegel-variable': { file: VORSCHLAG, from: "if (v.element.art !== 'tag') return 'nur_tags';", to: '', test: SCHREIBEN_TEST },
  'riegel-ein-feld': { file: VORSCHLAG, from: '    if (k !== key) return false;\n    anders++;', to: '    anders++;', test: SCHREIBEN_TEST },
  'riegel-consent-nebenbei': { file: VORSCHLAG, from: 'anders === 1 && !consentAnders;', to: 'anders === 1;', test: SCHREIBEN_TEST },
  'riegel-t3-nur-variable': { file: VORSCHLAG, from: "typeof neu.wert !== 'string' || !VARIABLE.test(neu.wert)", to: "typeof neu.wert !== 'string'", test: SCHREIBEN_TEST },
  // Write module for suggestions of Claude (2026-12-14, src/background/kiSchreiben.ts, src/shared/kiFeld.ts)
  'ki-schreiben-ohne-schalter': kiS("if (antwort.ki_schreiben !== true) return nein('schalter_aus');"),
  'ki-schreiben-schalter-fehlt-an': { file: VORSCHLAG, from: 'ki_schreiben: raw.ki_schreiben === true,', to: 'ki_schreiben: raw.ki_schreiben !== false,', test: KI_SCHREIBEN_TEST },
  'ki-schreiben-55000': kiS("return nein(code === '55000' ? 'schalter_aus' : 'protokoll_fehlgeschlagen',", "return nein('protokoll_fehlgeschlagen',"),
  'ki-schreiben-protokoll-egal': kiS("await d.protokoll(zeile('beabsichtigt', ''));", "await d.protokoll(zeile('beabsichtigt', '')).catch(() => undefined);"),
  'ki-schreiben-platzhalter': kiS("if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER)) return nein('oauth_client_fehlt');", "if (!clientId) return nein('oauth_client_fehlt');"),
  'ki-schreiben-alt-ungeprueft': kiS('if (ort.wert !== a.altRoh) return ende(', 'if (false) return ende('),
  'ki-vorpruefen-alt': { file: KI_SCHREIBEN, from: "    if (ort.wert !== a.altRoh) return 'alt_passt_nicht';\n", to: '', test: 'tests/ki-zielzustand.test.mjs' },
  'ki-schreiben-html-tag': kiF('const CODE_TYP = /^(html|jsm)$/i;', 'const CODE_TYP = /^(jsm)$/i;'),
  'ki-schreiben-jsm': kiF('const CODE_TYP = /^(html|jsm)$/i;', 'const CODE_TYP = /^(html)$/i;'),
  'ki-schreiben-code-feld': kiF(".some((n) => CODE_NAME.test(n) || klassifiziere(n, 'x').art === 'code');", '.some(() => false);'),
  'ki-schreiben-code-wert': kiS("if (v.alt.art === 'code' || v.neu.art === 'code') return 'code_wert';"),
  'ki-schreiben-wert-code': kiS("if (!kiWertPasst('', v.neu, a.neuRoh) || klassifiziere(kiFeldTeile(v.feld).zeile ?? v.feld, a.neuRoh).art === 'code') return 'wert_nicht_schreibbar';"),
  'ki-schreiben-integer': kiF("(p.type === 'template' || p.type === 'boolean')", 'true'),
  'ki-schreiben-zeile-mehr': kiF('rest.length === 1 && blatt(rest[0].e)', 'rest.length >= 1 && blatt(rest[0].e)'),
  'ki-schreiben-boolean': kiF("if (typ === 'boolean' && !(neu.art === 'auswahl' && (roh === 'true' || roh === 'false'))) return false;"),
  'ki-schreiben-ein-feld': kiF('return anders.length === 1 && anders[0] === key;', 'return anders.length >= 1;'),
  'ki-schreiben-ohne-fingerprint': kiS('`${url}?fingerprint=${encodeURIComponent(el.fingerprint)}`', 'url'),
  'ki-schreiben-ohne-kontrolle': kiS('|| nOrt.wert !== a.neuRoh)', ')'),
  'ki-schreiben-kennung-ins-protokoll': kiS("if (enthaeltKennung(JSON.stringify([v.alt, v.neu, a.element.name ?? '', v.element_art === 'trigger' ? a.betroffen : []]))) return 'kennung_im_protokoll';"),
  'ki-schreiben-kennung-in-tagnamen': kiS("a.element.name ?? '', v.element_art === 'trigger' ? a.betroffen : []]", "a.element.name ?? '']"),
  'ki-schreiben-entscheidung-ohne-protokoll': kiS('const entschieden = protokolliert\n', 'const entschieden = true\n'),
  'ki-schreiben-aenderung-falsch': kiS('p_aenderung: kennung,', 'p_aenderung: d.uuid(),'),
  'ki-schreiben-transport': { file: HUB_SYNC, from: "  agenten_ki_aenderung_protokollieren: 'agenten_geraet_ki_aenderung_protokollieren',\n", to: '', test: KI_SCHREIBEN_TEST },
  'ki-schreiben-ok-locker': { file: AKTIONEN, from: 'counts as written.\n  if (r.ok !== true)', to: 'counts as written.\n  if (r.ok === false)', test: KI_SCHREIBEN_TEST },
  'ki-schreiben-pfad-versions': { file: KI_SCHREIBEN, from: '/workspaces/${a.workspaceId}/${teil}/${id}', to: '/versions/${a.workspaceId}/${teil}/${id}', test: BUNDLE_TEST },
  // Triggers (correction Daniel 14.12.2026): fields of existing triggers, the list of the tags they act on
  // PFLICHT (Daniel): without the list of the tags a trigger acts on, no tick. This removes exactly that bolt.
  'ki-trigger-zu-viele-haken': haken("  else if (v.element_art === 'trigger' && k.betroffen!(v.element_id)!.length > KI_BETROFFEN_MAX) aus.add('zu_viele_betroffene_tags');\n"),
  'ki-trigger-zu-viele-schreiben': kiS("  if (!kiElementFuerHub({ art: v.element_art, id: v.element_id, typ, name: a.element.name ?? '' }, v.element_art === 'trigger' ? betroffenForm(a.betroffen) : null)) return 'zu_viele_betroffene_tags';\n"),
  'ki-trigger-namen-nicht-weg': kiF('  if (passt(mitNamen)) return mitNamen;', '  return mitNamen;'),
  'ki-trigger-ohne-betroffene-liste': haken("  if (v.element_art === 'trigger' && !(k.betroffen && k.betroffen(v.element_id))) aus.add('betroffene_tags_fehlen');\n"),
  'ki-trigger-unbekannt-als-leer': { file: 'src/content/kiUmsetzen.ts', from: 'if (snap.complete !== true) return null;', to: 'if (snap.complete !== true) return [];', test: PRUEFUNG_TEST },
  'ki-trigger-ohne-bezuege-geraten': { file: 'src/content/kiUmsetzen.ts', from: '  if (!tags.some((t) => t.firingTriggerIds.length > 0 || t.blockingTriggerIds.length > 0)) return null;\n', to: '', test: PRUEFUNG_TEST },
  'ki-trigger-ohne-sperre': { file: 'src/content/kiUmsetzen.ts', from: '.filter((t) => t.firingTriggerIds.includes(triggerId) || t.blockingTriggerIds.includes(triggerId))', to: '.filter((t) => t.firingTriggerIds.includes(triggerId))', test: PRUEFUNG_TEST },
  'ki-trigger-feldform': haken("if (v.element_art === 'trigger' && kiTriggerFeldFehler(v.feld, v.neu) !== null) aus.add(", 'if (false) aus.add('),
  'ki-trigger-unique-id': { file: KI_FELD, from: "return feld === 'uniqueTriggerId' ? 'Feld eines Triggers' : triggerFeldFehler(feld, neu);", to: 'return triggerFeldFehler(feld, neu);', test: PRUEFUNG_TEST },
  'ki-trigger-alt-ohne-not': { file: 'src/llm/aufbau.ts', from: 'operator: c.negate ? `not_${c.op}` : c.op,', to: 'operator: c.op,', test: PRUEFUNG_TEST },
  'ki-trigger-feld-zaehlung': { file: 'src/llm/aufbau.ts', from: 'feld: `${g}:${i + 1}`,', to: 'feld: `${g}:${i}`,', test: EINSCH_TEST },
  'ki-trigger-mehr-als-vier-namen': { file: 'src/content/kiUmsetzen.ts', from: 'return liste.length > MAX_NAMEN ?', to: 'return false ?', test: PRUEFUNG_TEST },
  'ki-schreiben-trigger-liste-ungeprueft': kiS("    if (jetzt.length !== gezeigt.length || jetzt.some((id, i) => id !== gezeigt[i])) return ende('fehler', 'betroffene_tags_geaendert', 'betroffene_tags_geaendert');\n"),
  'ki-schreiben-trigger-nur-erste-seite': kiS('    seite = weiter;\n', '    return [...ids].sort();\n'),
  'ki-schreiben-trigger-ohne-liste': kiS("  if (v.element_art === 'trigger' && !betroffenForm(a.betroffen)) return 'betroffene_tags_fehlen';\n"),
  // Since the limit of 100 tags (bba2d09) the list is put into the element by kiElementFuerHub: the fault hands it none.
  'ki-schreiben-trigger-ohne-tags-im-protokoll': kiS("typ: a.element.typ, name: a.element.name ?? '' }, betroffen)!;", "typ: a.element.typ, name: a.element.name ?? '' }, null)!;"),
  'ki-schreiben-trigger-feldform': kiF('  if (!istObj(tr) || kiTriggerFeldFehler(feld, neu) !== null || istCodeFeld(feld)) return null;', '  if (!istObj(tr) || istCodeFeld(feld)) return null;'),
  'ki-schreiben-trigger-oberste-fremd': kiF('  if (Object.prototype.hasOwnProperty.call(tr, feld) && !TRIGGER_OBERSTE.includes(feld)) return null;\n'),
  'ki-schreiben-trigger-zweimal': kiF('if (treffer.length + (oben ? 1 : 0) !== 1) return null;', 'if (treffer.length + (oben ? 1 : 0) < 1) return null;'),
  'ki-schreiben-trigger-bedingung-mehr': kiF("return ps.every((p) => istObj(p) && !p.list && !p.map && (p.key === 'negate'", "return true || ps.every((p) => istObj(p) && !p.list && !p.map && (p.key === 'negate'"),
  'ki-schreiben-trigger-operator-unbekannt': kiF('    if (!TRIGGER_OPERATOREN.includes((gruppe[index] as ApiBedingung).type)) return null;\n'),
  'ki-schreiben-trigger-negate': kiF('    if (n) n.value = String(verneint);\n', ''),
  'ki-schreiben-trigger-mehr-als-eins': kiF('return a !== null && a === maskiert(nachher, s) &&', 'return a !== null &&'),
  'ki-schreiben-tagliste-versions': { file: KI_SCHREIBEN, from: '/workspaces/${a.workspaceId}/tags`', to: '/versions/${a.workspaceId}/tags`', test: BUNDLE_TEST },
  // Store build 0.9.0 with the write part (build.config.mjs)
  'store-ohne-client-id': STORE('if (!clientIdGesetzt(m)) aus.push(CLIENT_ID_MELDUNG);'),
  'store-platzhalter-gilt': STORE("&& !id.includes(CLIENT_ID_PLATZHALTER);", ';'),
  'store-mit-key': STORE('const { key: _key, ...rest } = m;', 'const rest = m;'),
  'store-selbst-neuladen': STORE('for (const s of SELBST_NEULADEN) if (code.includes(s))', 'for (const s of []) if (code.includes(s))'),
  'store-ohne-schreibweg': STORE('__SCHREIBTEIL__: JSON.stringify(schreibteil)', '__SCHREIBTEIL__: JSON.stringify(false)'),
  'store-testfassung-im-paket': STORE('__TESTFASSUNG__: JSON.stringify(test)', '__TESTFASSUNG__: JSON.stringify(true)'),
  'riegel-t1-sha': { file: VORSCHLAG, from: '(await sha256Hex(ist.wert)) === alt.abdruck.toLowerCase()', to: 'true', test: SCHREIBEN_TEST },
  // Display next to the workspace check (plan section 3) and the Yes button
  'vorschlag-nur-hub-ja': { file: ANZEIGE, from: "              : lage !== 'beide'\n", to: '              : false\n', test: ANZEIGE_TEST },
  'vorschlag-wert-ungeprueft': { file: ANZEIGE, from: "else lage = (await altPasst(v, tag)) ? 'beide' : 'wert_geaendert';", to: "else lage = 'beide';", test: ANZEIGE_TEST },
  'vorschlag-cache-ja': { file: ANZEIGE, from: 'const keinJa: KeinJa = !fresh', to: 'const keinJa: KeinJa = false', test: ANZEIGE_TEST },
  'vorschlag-schalter': { file: ANZEIGE, from: '        : !antwort.schreiben_an\n', to: '        : false\n', test: ANZEIGE_TEST },
  'vorschlag-ja-erlaubt': { file: ANZEIGE, from: '            : !v.ja_erlaubt\n', to: '            : false\n', test: ANZEIGE_TEST },
  'vorschlag-dedup-regel': { file: ANZEIGE, from: 'f.rule === HUB + fall.regel_schluessel && ', to: '', test: ANZEIGE_TEST },
  'vorschlag-wert-bei-nur-hub': { file: ANZEIGE, from: "altLokal: tag && (lage === 'beide' || lage === 'wert_geaendert') ? altText(v, tag) : null,", to: 'altLokal: tag ? altText(v, tag) : null,', test: ANZEIGE_TEST },
  'vorschlag-ohne-parameter': { file: ANZEIGE, from: 'if (!workspace || (lokal && !lokal.paramsComplete))', to: 'if (!workspace)', test: ANZEIGE_TEST },
  'beleg-datum-allein': { file: ANZEIGE, from: "if (out.length && beleg.datum) out.push('datum');", to: "if (beleg.datum) out.push('datum');", test: ANZEIGE_TEST },
  'etikett-immer-vorschlag': { file: ANZEIGE, from: "return k.ja ? 'vorschlag' : 'hinweis';", to: "return 'vorschlag';", test: ANZEIGE_TEST },
  'beleg-text-gelesen': { file: VORSCHLAG, from: 'skeptiker: b.skeptiker === true, onsite: b.onsite === true', to: 'skeptiker: !!b.skeptiker, onsite: !!b.onsite', test: ANZEIGE_TEST },
  // Decisions through the outbox
  'entscheidung-kennung-fest': { file: HUB_SYNC, from: 'p_grund: input.grund, p_kennung: this.uuid() }', to: "p_grund: input.grund, p_kennung: 'fest' }", test: ANZEIGE_TEST },
  'entscheidung-ausgang-zaehlt-nicht': { file: HUB_SYNC, from: 'const waiting = new Map((await this.outbox()).filter(isDecision)', to: 'const waiting = new Map(([] as OutboxEntry[]).filter(isDecision)', test: ANZEIGE_TEST },
  'entscheidung-ohne-grund': { file: HUB_SYNC, from: "if (input.entscheidung === 'nein' && !input.grund.trim()) return", to: 'if (false) return', test: ANZEIGE_TEST },
  'entscheidung-funktion': { file: HUB_SYNC, from: "else if (isDecision(entry)) await this.o.transport.rpc('agenten_vorschlag_entscheiden'", to: "else if (isDecision(entry)) await this.o.transport.rpc('agenten_markierung_melden'", test: ANZEIGE_TEST },
  'entscheidung-grund-code': { file: HUB_SYNC, from: 'return f ? `${grund}: ${f}` : grund;', to: 'return f || grund;', test: ANZEIGE_TEST },
  // Website and single test
  'website-negiert': { file: 'src/content/website.ts', from: 'if (c.negate || !OPS.has(c.op)', to: 'if (!OPS.has(c.op)', test: ANZEIGE_TEST },
  'website-google': { file: 'src/content/website.ts', from: 'return h && !FREMD.test(h) ? h : null;', to: 'return h;', test: ANZEIGE_TEST },
  'einzeltest-ohne-website': { file: 'src/content/panel/websiteZeile.ts', from: "if (!hatWebsite) return tw('nichtMessbar');", to: '', test: ANZEIGE_TEST },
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
  // Panel tab keys and the test build reload (Cowork test 2026-12-11)
  'tasten-kein-umlauf': { file: 'src/content/panel/tabTasten.ts', from: "if (key === 'ArrowRight') return (i + 1) % anzahl;", to: "if (key === 'ArrowRight') return Math.min(i + 1, anzahl - 1);", test: 'tests/panel-tasten.test.mjs' },
  'tasten-links-fehlt': { file: 'src/content/panel/tabTasten.ts', from: "if (key === 'ArrowLeft') return (i + anzahl - 1) % anzahl;", to: '', test: 'tests/panel-tasten.test.mjs' },
  'tasten-alle-tabstopps': { file: 'src/content/panel/tabTasten.ts', from: "return ausgewaehlt ? '0' : '-1';", to: "return '0';", test: 'tests/panel-tasten.test.mjs' },
  'neuladen-trotz-ansicht': { file: 'src/content/testReload.ts', from: "return offeneAnsichten === 0 ? 'neu_laden' : 'hinweis';", to: "return 'neu_laden';", test: 'tests/panel-tasten.test.mjs' },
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
  'kontext-speicher': { file: 'src/shared/extensionContext.ts', from: '&& chrome.storage?.local', to: '', test: 'tests/kontext.test.mjs' },
  'kontext-hinweis': { file: 'src/shared/extensionContext.ts', from: 'notify();', to: 'void notify;', test: 'tests/kontext.test.mjs' },
  'kontext-klick': { file: 'src/shared/extensionContext.ts', from: "button.addEventListener('click', () => location.reload());", to: 'location.reload();', test: 'tests/kontext.test.mjs' },
  'testfassung-standard': { file: 'build.config.mjs', from: "env.TESTFASSUNG === '1'", to: 'true', test: 'tests/testfassung.test.mjs' },
  'testfassung-key-ueberall': { file: 'build.config.mjs', from: 'return test ? { ...manifest, key: STORE_KEY } : manifest;', to: 'return { ...manifest, key: STORE_KEY };', test: 'tests/testfassung.test.mjs' },
  'testfassung-key-falsch': { file: 'build.config.mjs', from: "'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv5Az", to: "'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv5Ay", test: 'tests/testfassung.test.mjs' },
  // AI through the Hub (2026-12-11): form of the call, cleaning, the three messages
  'ki-kennwort': { file: KI, from: 'Authorization: `Bearer ${hub.password}`', to: 'Authorization: `Bearer`', test: KI_TEST },
  'ki-bereinigung': { file: KI, from: 'inhalt: bereinigeStreng(user)', to: 'inhalt: user', test: KI_TEST },
  // Strict allowlist (decision Daniel 2026-12-12): the strict cleaning, not the loose one, and each payload promise
  'ki-streng': { file: KI, from: "import { bereinigeStreng } from '../hub/ki-bereinigung.mjs';", to: "import { bereinigeText as bereinigeStreng } from '../hub/ki-bereinigung.mjs';", test: KI_TEST },
  'payload-versionsname': { file: 'src/llm/payload.ts', from: '({ version: t.versionId, changes: t.changes.length })', to: '({ version: t.versionId, name: t.name, changes: t.changes.length })', test: KI_TEST },
  'payload-stand-name': { file: 'src/llm/payload.ts', from: 'from: diff.plan.base.scope,', to: 'from: diff.plan.base.label,', test: KI_TEST },
  'payload-werte': { file: 'src/llm/payload.ts', from: 'return value === undefined ? undefined : wertOderForm(field, value);', to: 'return value;', test: KI_TEST },
  'payload-befund': { file: 'src/llm/payload.ts', from: 'return befundText(text);', to: 'return text;', test: KI_TEST },
  'dubletten-zaehlen': { file: 'src/preview/dubletten.ts', from: 'anzahl.set(id, (anzahl.get(id) ?? 0) + 1);', to: 'anzahl.set(id, 1);', test: KI_TEST },
  'dubletten-datenlayer': { file: 'src/preview/dubletten.ts', from: "const m = ID_IM_DATENLAYER.exec(d.dataLayer ?? '');", to: 'const m = null as RegExpExecArray | null;', test: KI_TEST },
  'dubletten-anfuehrung': { file: 'src/preview/dubletten.ts', from: `.replace(/^"(.*)"$/, '$1')`, to: '', test: KI_TEST },
  'dubletten-leer': { file: 'src/preview/dubletten.ts', from: 'if (ID_VARIABLE.test(name) && !KEINE_ID.test(w)) return w;', to: 'if (ID_VARIABLE.test(name)) return w;', test: KI_TEST },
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
  'alte-eintraege': { file: HUB_SYNC, from: '!isCount(e) && !isCard(e) && !!(e as MarkEntry).meldung', to: "e.art === 'markierung'" },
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
  // Zielzustand (2026-12-15), tests/ki-zielzustand.test.mjs: per step, creating a variable, cards, Decline and Ignore
  'ki-schritt-anlage-zuerst': ziel(PRUEFUNG, "  if (schritt !== 0) aus.add('anlage_nicht_zuerst');\n"),
  'ki-schritt-name-vergeben': ziel(PRUEFUNG, "|| k.aufbau.eingebaut.includes(s.name)) aus.add('name_vergeben');", '&& false) aus.add(\'name_vergeben\');'),
  'ki-schritt-hub-regel': ziel(PRUEFUNG, '  if (f) aus.add(anlageGrund(f));\n'),
  'ki-schritt-ec-anlage': ziel(PRUEFUNG, "  if (s.typ === 'awec' && k.nutzerdaten !== true) aus.add('ec_ohne_nutzerdaten');\n"),
  'ki-schritt-ec-punkt': ziel(PRUEFUNG, "  if (ec && k.nutzerdaten !== true) return nein(['ec_ohne_nutzerdaten', ...(k.schreibenAn ? [] : (['schalter_aus'] as Grund[]))], 1);\n"),
  'ki-schritt-anlage-schalter': ziel(PRUEFUNG, "  if (s.typ === 'awec' && k.nutzerdaten !== true) aus.add('ec_ohne_nutzerdaten');\n  if (!k.schreibenAn) aus.add('schalter_aus');", "  if (s.typ === 'awec' && k.nutzerdaten !== true) aus.add('ec_ohne_nutzerdaten');"),
  'ki-schritt-doppelt': ziel(PRUEFUNG, "    if (gesehen.has(ort)) return nein(['schritt_doppelt'], i + 1);\n"),
  'ki-schritt-neue-ueberall': ziel(PRUEFUNG, '{ ...k, neueVariablen: neue }', '{ ...k, neueVariablen: [...neue, ...k.aufbau.variablen.map((x) => x.name), "DLV - ecommerce.currency_code"] }'),
  'ki-schritt-nur-erster': ziel(PRUEFUNG, '    if (g.length) return nein(g, i + 1);\n  }\n  return { haken: true };', '    if (g.length && i === 0) return nein(g, i + 1);\n  }\n  return { haken: true };'),
  'ki-anlegen-body-typ': ziel(KI_ANLEGEN, "  if (a.api.type !== v.typ) return 'anlage_typ';\n"),
  'ki-anlegen-body-name': ziel(KI_ANLEGEN, "  if (a.api.name !== v.name) return 'name_praefix';\n"),
  'ki-anlegen-extra-parameter': ziel(KI_ANLEGEN, "  if (a.api.parameter.length !== v.felder.length) return 'anlage_feld';\n"),
  'ki-anlegen-parameter-typ': ziel(KI_ANLEGEN, " || p.type !== (ANLAGE_PARAMETER_TYP[s.feld] ?? 'template')) return 'anlage_feld';", ") return 'anlage_feld';"),
  'ki-anlegen-code': ziel(KI_ANLEGEN, " || klassifiziere(s.feld, p.value).art === 'code')) return 'anlage_feld';", ")) return 'anlage_feld';"),
  'ki-anlegen-kennung': ziel(KI_ANLEGEN, "  if (typeof a.kiKennung !== 'string' || !/^v[0-9]{1,3}\\/[0-9]{1,2}$/.test(a.kiKennung)) return 'ki_kennung';\n"),
  'ki-anlegen-id-zum-hub': ziel(KI_ANLEGEN, "  if (enthaeltKennung(JSON.stringify(v))) return 'kennung_im_protokoll';\n"),
  'ki-anlegen-oauth': ziel(KI_ANLEGEN, "  if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER)) return nein('oauth_client_fehlt');\n"),
  'ki-anlegen-schalter': ziel(KI_ANLEGEN, "  if (antwort.ki_schreiben !== true) return nein('schalter_aus');\n"),
  'ki-anlegen-ohne-protokoll': ziel(KI_ANLEGEN, "    await d.protokoll(zeile('beabsichtigt', null, ''));\n  } catch (e) {", '  } catch (e) {'),
  'ki-anlegen-name-frei': ziel(KI_ANLEGEN, "  if (namen.has(a.api.name)) return ende('abgelehnt_name_vergeben', 'name_vergeben', '');\n"),
  'ki-anlegen-ungelesen-frei': ziel(KI_ANLEGEN, "  if (!namen) return ende('fehler', 'variablen_lesen_fehlgeschlagen', 'variablen_lesen_fehlgeschlagen');\n  if (namen.has(", '  if (namen && namen.has('),
  'ki-anlegen-ohne-kontrolle': ziel(KI_ANLEGEN, ' || !wieGesendet(nachher.body, a.api)) return', ') return'),
  'karten-vormerken-ohne-erlaubnis': ziel(KARTEN, '    if (!erlaubt || this.ergebnis.has(id)) return false;', '    if (this.ergebnis.has(id)) return false;'),
  'karten-vormerken-erledigt': ziel(KARTEN, '    if (!erlaubt || this.ergebnis.has(id)) return false;', '    if (!erlaubt) return false;'),
  'karten-ignoriert-schreiben': ziel(KARTEN, ' && !this.ignoriert.has(k.id) && erlaubt(k));', ' && erlaubt(k));'),
  'karten-schreiben-ohne-pruefung': ziel(KARTEN, ' && !this.ignoriert.has(k.id) && erlaubt(k));', ' && !this.ignoriert.has(k.id));'),
  'ki-karte-ohne-grund': ziel(HUB_SYNC, "    if (input.p_entscheidung === 'abgelehnt' && !(ABLEHN_GRUENDE as readonly string[]).includes(input.p_grund ?? '')) return { queued: false, sent: false, why: 'no reason' };\n"),
  'ki-karte-ignorieren-mit-urteil': ziel(HUB_SYNC, "? { ...input, p_grund: null, p_text: null, p_kennung: this.uuid() }", '? { ...input, p_kennung: this.uuid() }'),
  // GTM terms on the cards (Daniel 15.12.2026): each counter-check puts an internal name or a wrong term back.
  'feld-anzeige-ereignisname': anzeige(FELD_ANZEIGE, "    if (gruppe === 'customEventFilter') {", "    if (gruppe === 'nie') {"),
  'feld-anzeige-tabelle': anzeige(FELD_ANZEIGE, "  eventSettingsTable: 'parameter',", "  eventSettingsTable: 'konfiguration',"),
  'feld-anzeige-zeile-intern': anzeige(FELD_ANZEIGE, "  if (z) return tf(TABELLEN[z[1]] ?? 'parameter', { name: z[2] });", "  if (z) return tf('feld', { name: feld });"),
  'feld-anzeige-variable': anzeige(FELD_ANZEIGE, "  if (art === 'variable' && (VARIABLE", "  if (art === 'variable' && false && (VARIABLE"),
  'feld-anzeige-bestaetigen-schritt': anzeige(KARTEN_BLOCK, '${feldAnzeige(s.element_art, s.feld)}: ${wertText(s.alt, d)}', '${s.feld}: ${wertText(s.alt, d)}'),
  'feld-anzeige-bestaetigen-regel': anzeige(KARTEN_BLOCK, " · ${feldAnzeige('tag', r.vorschlag.feld)}: ${regelAltText(r)}", ' · ${r.vorschlag.feld}: ${regelAltText(r)}'),
  'feld-anzeige-intern-doppelt': anzeige(KARTEN_BLOCK, "return [...new Set(k.aktion.v.schritte.flatMap((s) => (s.art === 'aendern' ? [s.feld] : [])))];", "return k.aktion.v.schritte.flatMap((s) => (s.art === 'aendern' ? [s.feld] : []));"),
  // 0.9.3: moving a trigger of a tag is checked and written (Hub contract 2026-12-15c). One counter-check per bolt.
  'ausloeser-eigene-pruefung': ziel(PRUEFUNG, '  if (umstellen !== null) return gruendeAusloeser(v, k);\n', ''),
  'ausloeser-alt-andere-nummer': ziel(PRUEFUNG, "  if (v.alt.art !== 'trigger' || v.alt.wert !== m[2]) gruende.push(", "  if (v.alt.art !== 'trigger') gruende.push("),
  'ausloeser-alt-nicht-am-tag': ziel(PRUEFUNG, "  else if (tag && !liste.includes(m[2])) gruende.push('alt_passt_nicht');\n", ''),
  'ausloeser-neuer-trigger-geraten': ziel(PRUEFUNG, ' || !k.aufbau.trigger.some((t) => t.id === neu)', ''),
  'ausloeser-schon-am-tag': ziel(PRUEFUNG, " || liste.includes(neu)) gruende.push('trigger_fehlt')", ") gruende.push('trigger_fehlt')"),
  'ausloeser-ohne-betroffene-tags': ziel(PRUEFUNG, "  if (!amAlten || (neu && !amNeuen)) gruende.push('betroffene_tags_fehlen');\n  else if (amAlten.length", "  if (false) gruende.push('betroffene_tags_fehlen');\n  else if (amAlten && amAlten.length"),
  'ausloeser-nur-alter-trigger': ziel(PRUEFUNG, '  if (!amAlten || (neu && !amNeuen)) gruende.push(', '  if (!amAlten) gruende.push('),
  'ausloeser-zu-viele-am-neuen': ziel(PRUEFUNG, ' || (amNeuen?.length ?? 0) > KI_BETROFFEN_MAX)', ')'),
  'ausloeser-arbeitsbereich': ziel(PRUEFUNG, "  if (k.arbeitsbereich !== true) gruende.push('kein_arbeitsbereich');\n", ''),
  'ausloeser-schalter': ziel(PRUEFUNG, "  if (k.schreibenAn !== true) gruende.push('schalter_aus');\n", ''),
  'ausloeser-schreibweg': ziel(PRUEFUNG, '    if (weg) gruende.push(weg);\n', ''),
  'ausloeser-schreibweg-fehlt-offen': ziel(PRUEFUNG, "k.schreibweg(v, k.neueVariablen ?? []) : 'feld_nicht_schreibbar';\n    if (weg)", 'k.schreibweg(v, k.neueVariablen ?? []) : null;\n    if (weg)'),
  'ausloeser-tags-nicht-bestaetigt': ziel(KARTEN_BLOCK, "    const tags = am ? ` (${umstellenZeilen(s, am, d).join('; ')})` : '';", "    const tags = '';"),
  'ki-schreiben-umstellen-ohne-zaehlung': kiS('  if (umstellen && tagsAlt && tagsNeu) {\n', '  if (false) {\n'),
  'ki-schreiben-umstellen-nur-alter': kiS("[[umstellen[2], tagsAlt], [v.neu.wert ?? '', tagsNeu]]", '[[umstellen[2], tagsAlt]]'),
  'ki-schreiben-umstellen-alter-noch-da': kiS("  if (umstellen && kiOrt(v.element_art, nachher.body, v.feld, v.neu)) return ende('fehler', 'kontrolle_fehlgeschlagen', 'alter Trigger noch da');\n"),
  'ki-schreiben-umstellen-anderer-tag': kiS('tag.length !== 1 || tag[0].id !== v.element_id || ', ''),
  'ki-schreiben-umstellen-roh': kiS("  if (a.altRoh !== v.alt.wert || a.neuRoh !== v.neu.wert) return 'wert_nicht_schreibbar';\n"),
  'ki-schreiben-umstellen-ohne-listen': kiS('    umstellen && tagsAlt && tagsNeu\n      ? kiElementUmstellen(', '    false\n      ? kiElementUmstellen('),
  'ki-ausloeser-andere-liste': kiF('      for (const k of new Set([...Object.keys(el), ...Object.keys(n)])) if (k !== key && JSON.stringify(el[k]) !== JSON.stringify(n[k])) return false;\n'),
  'ki-ausloeser-doppelt': kiF(' && b.filter((x) => x === b[i]).length === 1', ''),
  'ki-ausloeser-zweimal-alt': kiF('  if (stellen.length !== 1) return null;', '  if (stellen.length < 1) return null;'),
  'ki-ausloeser-nicht-nur-tag': kiF("return art === 'tag' && neu.art === 'trigger' ? kiAusloeserOrt(el, feld) : null;", 'return kiAusloeserOrt(el, feld);'),
  // 0.9.3: an unknown step locks only its own card; the answer stays (Hub contract option unbekanntSperren).
  'unbekannt-nicht-gesperrt': ziel(PRUEFUNG, "  if (unbekannt !== undefined) return nein(['schritt_unbekannt'", "  if (false) return nein(['schritt_unbekannt'"),
  'unbekannt-leer-zuerst': ziel(PRUEFUNG, '  // A suggestion with a step this version does not know', "  if (!v.schritte.length) return nein(['feld_fehlt'], 1);\n  // A suggestion with a step this version does not know"),
  'unbekannt-verwirft-alles': ziel('src/content/kiEinschaetzung.ts', 'unbekanntSperren: true', 'unbekanntSperren: false'),
  'unbekannt-gespeichert-gefiltert': ziel('src/content/kiEinschaetzung.ts', 'gekuerzt: bau.gekuerzt, antwort: g.roh }', 'gekuerzt: bau.gekuerzt, antwort: g.antwort }'),
  'ausloeser-anzeige-fehlt': ziel(FELD_ANZEIGE, '  if (a) return tf(a[1] === \'sperren\' ? \'sperren\' : \'ausloeser\');', ''),
  'ausloeser-wert-als-nummer': ziel(KARTEN_BLOCK, "w.art === 'trigger' && typeof w.wert === 'string' ? (d.name('trigger', w.wert) ?? `Trigger ${w.wert}`) : ", ''),
  'feld-anzeige-intern-regel': anzeige(KARTEN_BLOCK, '  if (k.quelle === \'regel\') return [k.regel.vorschlag.feld];', '  if (k.quelle === \'regel\') return [];'),
  // 0.9.3: the version goes with every Hub request (tests/hub-version.test.mjs), one counter-check per request path.
  'version-kopf-rpc': { file: HUB_SYNC, from: 'Bearer ${c.apikey}`, ...versionKopf() }', to: 'Bearer ${c.apikey}` }', test: 'tests/hub-version.test.mjs' },
  'version-kopf-einschaetzung': { file: KI, from: 'Bearer ${kennwort}`, ...versionKopf() }', to: 'Bearer ${kennwort}` }', test: 'tests/hub-version.test.mjs' },
  'version-kopf-ki': { file: KI, from: 'Bearer ${hub.password}`, ...versionKopf() }', to: 'Bearer ${hub.password}` }', test: 'tests/hub-version.test.mjs' },
  'version-kopf-form': { file: 'src/shared/erweiterungVersion.ts', from: "typeof v === 'string' && FORM.test(v) ? v : null", to: "typeof v === 'string' && v ? v : null", test: 'tests/hub-version.test.mjs' },
  // 0.9.3, Tag Assistant: the preview check must not get in the way (decision Daniel 15.12.2026).
  'preview-standard-auto': { file: PLAN, from: "LIVE_AUDIT_STANDARD: LiveAuditStufe = 'knopf'", to: "LIVE_AUDIT_STANDARD: LiveAuditStufe = 'auto'", test: PLAN_TEST },
  'preview-standard-einstellung': { file: 'src/shared/storage.ts', from: '  previewAudit: LIVE_AUDIT_STANDARD,', to: "  previewAudit: 'auto',", test: PLAN_TEST },
  'preview-migration': { file: 'src/shared/storage.ts', from: '    previewAudit: liveAuditStufe(stored.previewAudit),', to: '', test: PLAN_TEST },
  'preview-unbekannt-auto': { file: PLAN, from: '?? LIVE_AUDIT_STANDARD;', to: "?? 'auto';", test: PLAN_TEST },
  'preview-aus-klickt': { file: PLAN, from: "if (stufe === 'aus') return [];", to: '', test: PLAN_TEST },
  'preview-aus-ki': { file: PLAN, from: "return autoKi && stufe !== 'aus';", to: 'return autoKi;', test: PLAN_TEST },
  'preview-knopf-ohne-druck': { file: PLAN, from: 'return runde ? neu.filter((k) => runde.has(k)) : [];', to: 'return runde ? neu.filter((k) => runde.has(k)) : neu;', test: PLAN_TEST },
  'preview-knopf-nachzuegler': { file: PLAN, from: 'return runde ? neu.filter((k) => runde.has(k)) : [];', to: 'return runde ? neu : [];', test: PLAN_TEST },
  'preview-nur-neue': { file: PLAN, from: 'alle.filter((k) => !geprueft.has(k))', to: 'alle.filter(() => true)', test: PLAN_TEST },
  'preview-kennung-ohne-seite': { file: PLAN, from: 'return `${gruppe} | ${z.text}`;', to: 'return z.text;', test: PLAN_TEST },
  'preview-kennung-von-oben': { file: PLAN, from: 'for (let i = roh.length - 1; i >= 0; i--) {', to: 'for (let i = 0; i < roh.length; i++) {', test: PLAN_TEST },
  'preview-kennung-ohne-zaehler': { file: PLAN, from: 'kennung[i] = `${r} #${n}`;', to: 'kennung[i] = r;', test: PLAN_TEST },
  'preview-zeile-zahl': { file: PLAN, from: "n.severity !== 'info' || n.source === 'ai'", to: "n.severity !== 'info'", test: PLAN_TEST },
  'preview-start-offen': { file: PLAN, from: "return gespeichert === '1';", to: "return gespeichert !== '0';", test: PLAN_TEST },
};
