// Team settings and team AI rules from the Hub (step 6, 2026-12-01). Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as qa from './.build/qa.mjs';

qa.setLang('en');
const local = (patch = {}) => ({ ...qa.DEFAULT_SETTINGS, ...patch, financialKeywords: { ...qa.DEFAULT_SETTINGS.financialKeywords, ...(patch.financialKeywords ?? {}) } });
const TEAM = {
  an: true,
  version: 3,
  einstellungen: { namingTaxonomy: false, namingPattern: '^team - ', expectedServerContainerUrl: '', consentExempt: ['FAST'], financialKeywords: { gross: ['brutto'], net: ['netto'], neutral: ['value'] } },
  ki_regeln: [{ id: 'team-1', text: 'Team rule one.', herkunft: 'festlegung' }, { id: 'extension.ki.abc', text: 'Released proposal.', herkunft: 'regel', vorgeschlagen_von: 'anna@example.invalid' }],
};

/** Stand-in for the Hub's two device functions of step 6. */
function hub() {
  const state = { online: true, an: true, linked: true, team: structuredClone(TEAM), proposals: [], calls: [] };
  const transport = {
    async rpc(name, args) {
      state.calls.push(name);
      if (!state.online) throw new qa.HubError('no connection', 0);
      if (!state.linked) throw new qa.HubError('nicht verbunden', 400, '28000');
      if (name === 'agenten_team') return state.an ? state.team : { an: false };
      if (name === 'agenten_ki_regel_vorschlagen') {
        if (!state.an) throw new qa.HubError('Team-Regeln der Extension sind ausgeschaltet', 400, '55000');
        if (args.p_text.length < 10) throw new qa.HubError('Regel-Text: 10 bis 1000 Zeichen', 400, '22023');
        const key = args.p_text.toLowerCase();
        const neu = !state.proposals.some((x) => x.key === key);
        if (neu) state.proposals.push({ key, text: args.p_text, details: args.p_details });
        return { neu, status: 'testentwurf' };
      }
      throw new Error(`unexpected call ${name}`);
    },
  };
  return { state, transport };
}
function store(h, { enabled = true } = {}) {
  const mem = new Map();
  const sw = { on: enabled };
  return { sw, mem, team: new qa.HubTeamStore({ enabled: () => sw.on, transport: h.transport, store: { get: async (k) => mem.get(k), set: async (k, v) => void mem.set(k, v) } }) };
}

test('team settings: the team value where the Hub has one, own additions stay and are named', () => {
  const mine = local({ namingTaxonomy: true, namingPattern: '^mine - ', expectedServerContainerUrl: 'https://sgtm.example.invalid', consentExempt: ['FAST', 'Hausinternes Tool'], financialKeywords: { gross: ['brutto', 'gesamt'] } });
  const m = qa.mergeSettings(mine, TEAM);
  // Text fields: the team's text when it is not empty; an empty team text leaves the own value.
  assert.deepEqual([m.settings.namingPattern, m.origin.namingPattern], ['^team - ', 'team']);
  assert.deepEqual([m.settings.expectedServerContainerUrl, m.origin.expectedServerContainerUrl], ['https://sgtm.example.invalid', 'mine']);
  // Switch: the team's value.
  assert.deepEqual([m.settings.namingTaxonomy, m.origin.namingTaxonomy], [false, 'team']);
  // Lists: team entries plus own additions; the additions are "only mine".
  assert.deepEqual([m.settings.consentExempt, m.onlyMine.consentExempt, m.origin.consentExempt], [['FAST', 'Hausinternes Tool'], ['Hausinternes Tool'], 'team+mine']);
  assert.deepEqual([m.settings.financialKeywords.gross, m.onlyMine.financialKeywords.gross], [['brutto', 'gesamt'], ['gesamt']]);
  // Nothing else is touched: language, the Preview AI switch, the Hub switch itself stay local.
  assert.deepEqual([m.settings.language, m.settings.previewAutoAi, m.settings.hubSync], [mine.language, mine.previewAutoAi, mine.hubSync]);
  // The local settings object is not changed.
  assert.equal(mine.namingPattern, '^mine - ');
});

test('team settings: without a team answer, or with the Hub switch off there, the local settings are used unchanged', () => {
  const mine = local({ namingPattern: '^mine - ', consentExempt: ['X'] });
  for (const team of [null, undefined, { an: false }, { an: false, einstellungen: { namingPattern: '^team - ' } }]) {
    const m = qa.mergeSettings(mine, team);
    assert.equal(m.settings, mine);
    assert.deepEqual(m.origin, {});
  }
});

test('team settings reach the checks: a consent exemption of the team is applied by the linter', () => {
  const beispiele = JSON.parse(readFileSync('src/hub/container-beispiele.json', 'utf8')).beispiele;
  const web = structuredClone(beispiele.find((b) => b.id === 'fast-consent-falsch-needed').eingabe.web);
  const s = new qa.GtmStore();
  s.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', ...web } }), null, 'test');
  const lint = (settings) => qa.runLint(s.snapshots.get('import:test'), { ...settings, namingTaxonomy: false }, { templates: s.templates }).findings.some((f) => f.rule === 'consent-exempt-blocked');
  const mine = local({ consentExempt: [] });
  assert.equal(lint(mine), false, 'without any exemption the own rule has nothing to say');
  assert.equal(lint(qa.mergeSettings(mine, TEAM).settings), true, 'with the team exemption from the Hub the rule reports FAST behind consent');
});

test('team AI rules: team rules first, own rules after them as "only mine", the same text counts once', () => {
  const mine = [{ id: 'a', text: 'My own rule.' }, { id: 'b', text: '  team RULE one. ' }];
  const r = qa.mergeAiRules(mine, TEAM);
  assert.deepEqual(r.map((x) => [x.origin, x.text]), [['team', 'Team rule one.'], ['team', 'Released proposal.'], ['mine', 'My own rule.']]);
  // Without the team: the own rules as before.
  assert.deepEqual(qa.mergeAiRules(mine, { an: false }).map((x) => [x.origin, x.id]), [['mine', 'a'], ['mine', 'b']]);
});

test('reading: the last answer is remembered for a time without connection, and ignored with the switch off', async () => {
  const h = hub();
  const u = store(h);
  assert.equal(await u.team.team(), null, 'nothing known before the first read');
  assert.equal((await u.team.refresh()).version, 3);
  h.state.online = false;
  assert.equal((await u.team.refresh()).version, 3, 'no connection: the last known answer stays');
  u.sw.on = false;
  const before = h.state.calls.length;
  assert.equal(await u.team.refresh(), null);
  assert.equal(await u.team.team(), null, 'switch off: not even the remembered answer applies');
  assert.equal(h.state.calls.length, before, 'switch off: the Hub is not asked');
});

test('"also teach the AI": a rule proposal to the Hub, handed in later without connection, the same text once', async () => {
  const h = hub();
  const u = store(h);
  const TEXT = 'A tag with the word test in its name is not test code.';
  assert.deepEqual(await u.team.propose(TEXT, { container: 'GTM-TESTAA', regel: 'hub:container.testcode_live' }), { queued: true, sent: true });
  assert.deepEqual(h.state.proposals.map((p) => [p.text, p.details.container]), [[TEXT, 'GTM-TESTAA']]);
  // Without connection it waits, and goes out with the next read.
  h.state.online = false;
  assert.deepEqual(await u.team.propose('A second rule that has to wait for the Hub.'), { queued: true, sent: false });
  assert.equal((await u.team.pending()).length, 1);
  await u.team.propose('a SECOND rule that has to wait   for the Hub.');
  assert.equal((await u.team.pending()).length, 1, 'the same text waits once');
  h.state.online = true;
  await u.team.refresh();
  assert.deepEqual([(await u.team.pending()).length, h.state.proposals.length], [0, 2]);
  // Not linked yet: it waits. Refused for good by the Hub (too short): dropped, not retried forever.
  h.state.linked = false;
  await u.team.propose('A third rule from an extension that is not linked.');
  assert.equal((await u.team.pending()).length, 1);
  h.state.linked = true;
  await u.team.propose('too short');
  assert.deepEqual([(await u.team.pending()).length, h.state.proposals.length], [0, 3]);
});

test('"also teach the AI": with the switch off nothing is queued and the Hub is not called', async () => {
  const h = hub();
  const u = store(h, { enabled: false });
  assert.deepEqual(await u.team.propose('A rule while the Hub switch is off.'), { queued: false, sent: false });
  assert.deepEqual([(await u.team.pending()).length, h.state.calls.length], [0, 0]);
});

test('setup text: one pasted text instead of two typed fields, and anything else is refused', () => {
  // The same construction the Hub page uses: "TH1." + base64url (no padding) of {"u": address, "k": key}.
  const text = (o) => 'TH1.' + Buffer.from(JSON.stringify(o), 'utf8').toString('base64url');
  const ok = text({ u: 'https://hub.example.invalid', k: 'public-client-key-0123' });
  assert.deepEqual(qa.parseSetupText(`  ${ok}\n`), { url: 'https://hub.example.invalid', apikey: 'public-client-key-0123' });
  // A path or a trailing slash in the address does not end up in the stored address.
  assert.equal(qa.parseSetupText(text({ u: 'https://hub.example.invalid/rest/v1/', k: 'k-1234' })).url, 'https://hub.example.invalid');
  for (const bad of ['', 'https://hub.example.invalid', 'public-client-key-0123', 'TH1.', 'TH1.###', 'TH2.' + ok.slice(4), ok.slice(0, -6),
    text({ u: 'http://hub.example.invalid', k: 'k-1234' }), text({ u: 'https://hub.example.invalid' }), text({ u: 'not an address', k: 'k-1234' }), text({ u: 'https://hub.example.invalid', k: '  ' })]) {
    assert.equal(qa.parseSetupText(bad), null, `accepted: ${bad.slice(0, 30)}`);
  }
  // The settings form has one field for it and no hand-typed address or key any more; the key is never shown.
  const panel = readFileSync('src/content/panel/panel.ts', 'utf8');
  assert.match(panel, /parseSetupText\(pasted\)/);
  assert.doesNotMatch(panel, /t\('hubUrl'\)|t\('hubKey'\)|value: s\.hubKey/);
  assert.match(panel, /\.\.\.\(setup \? \{ hubUrl: setup\.url, hubKey: setup\.apikey \} : \{\}\)/);
});

test('step 7: a container the Hub does not know is proposed as the linked person, with nothing but its id and kind', async () => {
  const calls = [];
  const known = new Set(['GTM-KNOWN1']);
  const raw = { rpc: async (name, args) => { calls.push([name, args]); const neu = !known.has(args.p_container); known.add(args.p_container); return { neu, bekannt: !neu }; } };
  const device = qa.deviceTransport(raw, async () => 'device-password');
  assert.deepEqual(await qa.proposeContainer(device, 'GTM-NEWAA1', 'server'), { neu: true, bekannt: false });
  // Through the device function, with the device password, and only id, kind and an empty name.
  assert.deepEqual(calls[0], ['agenten_geraet_container_vorschlagen', { p_kennwort: 'device-password', p_container: 'GTM-NEWAA1', p_art: 'server', p_name: null }]);
  assert.deepEqual(await qa.proposeContainer(device, 'GTM-NEWAA1', 'server'), { neu: false, bekannt: true }, 'the same container counts once');
  assert.deepEqual(await qa.proposeContainer(device, 'GTM-KNOWN1', 'web'), { neu: false, bekannt: true });
  // No container id, or not linked: nothing goes out.
  await assert.rejects(() => qa.proposeContainer(device, undefined, 'web'), /no container id/);
  await assert.rejects(() => qa.proposeContainer(qa.deviceTransport(raw, async () => null), 'GTM-NEWAA2', 'web'), /not linked/);
  assert.equal(calls.length, 3);
  // It is a button the person presses, not something that happens on its own when a container is opened.
  const tab = readFileSync('src/content/panel/qaTab.ts', 'utf8');
  assert.match(tab, /button\.addEventListener\('click', async \(\) => \{\s+button\.disabled = true;\s+try \{\s+const res = await proposeToHub\(/);
  assert.equal(tab.split('proposeToHub(').length - 1, 1, 'exactly one call site, inside the click handler');
});

test('wiring: the checks, the AI call and "also teach the AI" go through the team-aware functions', () => {
  const quelle = (p) => readFileSync(p, 'utf8');
  assert.match(quelle('src/qa/qaService.ts'), /await refreshHub\(\);\s+const \[\{ settings \}, exceptions\] = await Promise\.all\(\[effectiveSettings\(\)/);
  assert.match(quelle('src/background/serviceWorker.ts'), /effectiveAiRules\(\)/);
  for (const p of ['src/content/panel/qaTab.ts', 'src/content/panel/reportTab.ts', 'src/preview/preview.ts']) {
    assert.match(quelle(p), /teachAi\(/, `${p} does not hand the rule to the Hub`);
    assert.doesNotMatch(quelle(p), /addAiRule\(/, `${p} still stores the rule only locally`);
  }
});
