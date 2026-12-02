// Markings to the Hub's knowledge base and back (2026-12-01). The Hub side (database functions, nightly check) is
// tested in the Hub repository (scripts/agenten/container-probe.mjs, section 9b) with the SAME module
// src/hub/markierungen.mjs. Here: what the extension sends, what it does without a connection, and what a second
// user sees. The "Hub" in these tests is a small stand-in that keeps verdicts the way the Hub's view does
// (the latest verdict per container, rule and fact fingerprint counts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as qa from './.build/qa.mjs';

qa.setLang('en');
const beispiele = JSON.parse(readFileSync('src/hub/container-beispiele.json', 'utf8')).beispiele;
/** A Hub example as an export: a real export carries a variableId on every variable (the Hub examples leave it out). */
const web = (id) => {
  const v = structuredClone(beispiele.find((b) => b.id === id).eingabe.web);
  return { ...v, variable: (v.variable ?? []).map((x, i) => ({ variableId: String(100 + i), ...x })), builtInVariable: [] };
};
const p = (key, value) => ({ type: 'template', key, value });

/** Lint result of a container, loaded through the extension's real adapter and store. */
function lintOf(version) {
  const store = new qa.GtmStore();
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', ...version } }), null, 'test');
  return qa.runLint(store.snapshots.get('import:test'), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: store.templates });
}
/** Stand-in for the Hub: keeps verdicts, answers like agenten_markierung_melden / agenten_markierungen_lesen. */
function hub() {
  const state = { online: true, an: true, urteile: [], seen: new Set(), calls: [] };
  const transport = {
    async rpc(name, args) {
      state.calls.push(name);
      if (!state.online) throw new qa.HubError('no connection', 0);
      if (name === 'agenten_markierung_melden') {
        if (!state.an) throw new qa.HubError('Markierungen sind ausgeschaltet', 400, '55000');
        if (args.p_begruendung === 'REFUSE') throw new qa.HubError('einen kritischen Befund beurteilt nur ein Freigeber', 403, '42501');
        if (state.seen.has(args.p_markierung_id)) return { neu: false };
        state.seen.add(args.p_markierung_id);
        state.urteile.push({ ...args, wer: state.user, wann: new Date(1764590000000 + state.urteile.length * 1000).toISOString() });
        return { neu: true };
      }
      if (name === 'agenten_markierungen_lesen') {
        if (!state.an) return { an: false, markierungen: [] };
        const latest = new Map();
        for (const u of state.urteile.filter((x) => x.p_container === args.p_container)) for (const a of u.p_abdruecke) latest.set(`${u.p_regel}|${a}`, { u, a });
        return { an: true, markierungen: [...latest.values()].filter(({ u }) => u.p_ergebnis === 'widerlegt').map(({ u, a }) => ({ art: 'urteil', regel: u.p_regel, abdruck: a, wer: u.wer, wann: u.wann, warum: u.p_begruendung, von_freigeber: false })) };
      }
      throw new Error(`unexpected call ${name}`);
    },
  };
  return { state, transport };
}
/** One user's extension: own local storage, own switch, the shared Hub. */
function user(h, name, { enabled = true } = {}) {
  const mem = new Map();
  let n = 0;
  const sync = new qa.HubSync({ enabled: () => enabled, transport: { rpc: (a, b) => ((h.state.user = name), h.transport.rpc(a, b)) }, store: { get: async (k) => mem.get(k), set: async (k, v) => void mem.set(k, v) }, now: () => 1764590000000 + n, random: () => `${name}${n++}abcdef` });
  const view = async (container, version) => qa.applyHubMarkings(lintOf(version), (await sync.fetch(container)).markings);
  return { sync, mem, view };
}
const HUB_RULE = 'hub:container.conversion_id_text';
const find = (r, rule) => r.findings.find((f) => f.rule === rule);
const hiddenOf = (r, rule) => r.hidden.find((x) => x.finding.rule === rule);

test('walk-through: user A marks a Hub finding, user B at the same container no longer sees it, with who, when and why', async () => {
  const h = hub();
  const a = user(h, 'anna@example.invalid');
  const b = user(h, 'ben@example.invalid');
  const container = web('conversion-id-falsch-text');
  // Before: both see the finding.
  assert.equal(find(await b.view('GTM-TESTAA', container), HUB_RULE).entities.length, 2);
  // 1. A marks it "not an error".
  const f = find(await a.view('GTM-TESTAA', container), HUB_RULE);
  const sent = await a.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'test account, intended' });
  assert.deepEqual([sent.queued, sent.sent, (await a.sync.outbox()).length], [true, true, 0]);
  const u = h.state.urteile[0];
  assert.deepEqual([u.p_container, u.p_regel, u.p_ergebnis, u.p_begruendung, u.p_abdruecke.length, u.p_details.tag_ids], ['GTM-TESTAA', 'container.conversion_id_text', 'widerlegt', 'test account, intended', 2, ['1', '2']]);
  assert.deepEqual(u.p_abdruecke, f.hubTreffer.map((x) => x.abdruck).sort(), 'the fingerprints are the ones the Hub rule code computed');
  // 2. B opens the same container: the finding is hidden, with the note.
  const beiB = await b.view('GTM-TESTAA', container);
  assert.equal(find(beiB, HUB_RULE), undefined);
  assert.deepEqual(hiddenOf(beiB, HUB_RULE).remote, [{ art: 'urteil', wer: 'anna@example.invalid', wann: u.wann, warum: 'test account, intended', bis: null }]);
  // and A herself after a reload.
  assert.equal(find(await a.view('GTM-TESTAA', container), HUB_RULE), undefined);
  // Counter-examples: another container, and the same container after the fact changed, show the finding.
  assert.equal(find(await b.view('GTM-TESTBB', container), HUB_RULE).entities.length, 2);
  const changed = structuredClone(container);
  changed.tag[0].consentSettings = { consentStatus: 'needed', consentType: { type: 'list', list: [{ type: 'template', value: 'ad_storage' }] } };
  assert.deepEqual(find(await b.view('GTM-TESTAA', changed), HUB_RULE).entities.map((e) => e.id), ['1'], 'the changed tag is a new fact; the unchanged one stays hidden');
  // B takes it back ("it is an error"): visible again for everybody, nothing overwritten.
  await b.sync.mark({ container: 'GTM-TESTAA', finding: hiddenOf(beiB, HUB_RULE).finding, verdict: 'correct' });
  assert.equal(find(await a.view('GTM-TESTAA', container), HUB_RULE).entities.length, 2);
  assert.equal(h.state.urteile.length, 2);
});

test('own rules of the extension go to the Hub under the extension\'s rule key, per element', async () => {
  const h = hub();
  const a = user(h, 'anna@example.invalid');
  const b = user(h, 'ben@example.invalid');
  const container = { tag: [{ tagId: '1', name: 'Old tag', type: 'html', paused: true, firingTriggerId: ['2147479553'], parameter: [p('html', '<script></script>')] }, { tagId: '2', name: 'Other', type: 'html', paused: true, firingTriggerId: ['2147479553'], parameter: [p('html', '<script></script>')] }], trigger: [], variable: [], builtInVariable: [] };
  const f = find(await a.view('GTM-TESTAA', container), 'tag-paused');
  await a.sync.mark({ container: 'GTM-TESTAA', finding: f, entities: [f.entities[0]], verdict: 'wrong', reason: 'kept on purpose' });
  assert.equal(h.state.urteile[0].p_regel, 'extension.tag-paused');
  assert.equal(qa.regelSchluessel('tag-paused'), 'extension.tag-paused');
  assert.deepEqual(find(await b.view('GTM-TESTAA', container), 'tag-paused').entities.map((e) => e.id), ['2'], 'only the marked element is hidden for the second user');
});

test('fingerprint of an own rule carries the values the rule relies on: same tag id, changed value, the finding is back', async () => {
  const h = hub();
  const a = user(h, 'anna@example.invalid');
  const b = user(h, 'ben@example.invalid');
  const container = (value, other = 'x') => ({ tag: [{ tagId: '1', name: 'Ads purchase', type: 'awct', firingTriggerId: ['10'], parameter: [p('conversionId', '123456789'), p('conversionValue', value), p('orderId', '{{DLV - id}}')] },
    { tagId: '2', name: 'Unrelated', type: 'html', firingTriggerId: ['2147479553'], parameter: [p('html', `<script>/* ${other} */</script>`)] }],
    trigger: [{ triggerId: '10', name: 'ce - purchase', type: 'customEvent', customEventFilter: [{ type: 'equals', parameter: [p('arg0', '{{_event}}'), p('arg1', 'purchase')] }] }],
    variable: [{ variableId: '3', name: 'DLV - id', type: 'v', parameter: [p('name', 'ecommerce.transaction_id')] }], builtInVariable: [] });
  const f = find(await a.view('GTM-TESTAA', container('abc')), 'data-type');
  await a.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'placeholder on purpose' });
  assert.equal(find(await b.view('GTM-TESTAA', container('abc')), 'data-type'), undefined, 'unchanged: hidden for the second user');
  assert.equal(find(await b.view('GTM-TESTAA', container('abc', 'y')), 'data-type'), undefined, 'a change in another tag does not bring it back');
  assert.ok(find(await b.view('GTM-TESTAA', container('abd')), 'data-type'), 'the value the rule relies on changed: the finding is back');
  // The trigger the tag hangs on is part of the facts too.
  const anders = container('abc');
  anders.trigger[0].customEventFilter[0].parameter[1].value = 'order';
  assert.ok(find(await b.view('GTM-TESTAA', anders), 'data-type'), 'a changed trigger condition is a new fact');
});

test('without a connection: the marking waits in the outbox, stays hidden for its author, and is handed in once later', async () => {
  const h = hub();
  const a = user(h, 'anna@example.invalid');
  const b = user(h, 'ben@example.invalid');
  const container = web('conversion-id-falsch-text');
  h.state.online = false;
  const f = find(await a.view('GTM-TESTAA', container), HUB_RULE);
  const r = await a.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'intended' });
  assert.deepEqual([r.queued, r.sent, (await a.sync.outbox()).length, h.state.urteile.length], [true, false, 1, 0]);
  // For the author the finding is already hidden (marked "not sent yet"); the colleague cannot know yet.
  assert.equal(hiddenOf(await a.view('GTM-TESTAA', container), HUB_RULE).remote[0].wer, qa.PENDING);
  h.state.online = true;
  assert.equal(find(await b.view('GTM-TESTAA', container), HUB_RULE).entities.length, 2);
  // Later: handed in, exactly once, also when flush runs twice or the Hub got it but the answer was lost.
  assert.deepEqual(await a.sync.flush(), { sent: 1, left: 0, refused: 0, lastError: undefined });
  assert.deepEqual(await a.sync.flush(), { sent: 0, left: 0, refused: 0, lastError: undefined });
  assert.equal(h.state.urteile.length, 1);
  assert.equal(find(await b.view('GTM-TESTAA', container), HUB_RULE), undefined);
  // The colleague, offline later, still has the last known state.
  h.state.online = false;
  assert.equal(find(await b.view('GTM-TESTAA', container), HUB_RULE), undefined);
});

test('a marking the Hub refuses (critical finding, not a releaser) leaves the outbox and is kept as refused', async () => {
  const h = hub();
  const a = user(h, 'anna@example.invalid');
  const f = find(await a.view('GTM-TESTAA', web('conversion-id-falsch-text')), HUB_RULE);
  const r = await a.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'REFUSE' });
  assert.deepEqual([r.sent, (await a.sync.outbox()).length, (await a.sync.rejected()).length], [false, 0, 1]);
  assert.match((await a.sync.rejected())[0].lastError, /Freigeber/);
});

test('switch off (default): nothing is sent, fetched or queued, and the result is unchanged', async () => {
  assert.equal(qa.DEFAULT_SETTINGS.hubSync, false);
  const h = hub();
  const on = user(h, 'anna@example.invalid');
  const off = user(h, 'ben@example.invalid', { enabled: false });
  const container = web('conversion-id-falsch-text');
  const f = find(await on.view('GTM-TESTAA', container), HUB_RULE);
  await on.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'intended' });
  const calls = h.state.calls.length;
  const r = await off.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'x' });
  assert.deepEqual([r.queued, r.sent, off.mem.size, h.state.calls.length], [false, false, 0, calls]);
  assert.equal(find(await off.view('GTM-TESTAA', container), HUB_RULE).entities.length, 2, 'with the switch off the team\'s marking is not applied');
  assert.equal(h.state.calls.length, calls);
  // Hub switch off on the Hub side: the marking waits, nothing is lost.
  h.state.an = false;
  const waits = await on.sync.mark({ container: 'GTM-TESTBB', finding: f, verdict: 'wrong', reason: 'intended' });
  assert.deepEqual([waits.sent, (await on.sync.outbox()).length], [false, 1]);
});

test('a marking without a reason or without a container id is not queued', async () => {
  const h = hub();
  const a = user(h, 'anna@example.invalid');
  const f = find(await a.view('GTM-TESTAA', web('conversion-id-falsch-text')), HUB_RULE);
  assert.deepEqual([(await a.sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: '' })).queued, (await a.sync.mark({ container: undefined, finding: f, verdict: 'wrong', reason: 'x' })).queued, (await a.sync.outbox()).length], [false, false, 0]);
});

test('transport: Hub address and public key come from the settings at call time, errors keep their code', async () => {
  const seen = [];
  const fake = async (url, init) => { seen.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: false, status: 403, json: async () => ({ code: '42501', message: 'einen kritischen Befund beurteilt nur ein Freigeber' }) }; };
  await assert.rejects(qa.rawTransport(async () => null, fake).rpc('agenten_kopplung_beginnen', {}), (e) => e instanceof qa.HubError && e.status === 0);
  assert.equal(seen.length, 0, 'without a Hub address nothing leaves the browser');
  await assert.rejects(qa.rawTransport(async () => ({ url: 'https://hub.example.invalid/', apikey: 'public-key' }), fake).rpc('agenten_geraet_status', { p_kennwort: 'x' }), (e) => e.code === '42501' && e.status === 403);
  assert.deepEqual([seen[0].url, seen[0].headers.apikey, seen[0].body], ['https://hub.example.invalid/rest/v1/rpc/agenten_geraet_status', 'public-key', { p_kennwort: 'x' }]);
  await assert.rejects(qa.rawTransport(async () => ({ url: 'https://hub.example.invalid', apikey: 'k' }), async () => { throw new TypeError('failed to fetch'); }).rpc('x', {}), (e) => e.status === 0);
});

/** Stand-in for the Hub's linking functions (database/2026-12-01c in the Hub repository; tested there for real). */
function linkHub() {
  const state = { pending: new Map(), devices: new Map(), released: [], regelstand: qa.HUB_REGELSTAND, calls: [] };
  const raw = {
    async rpc(name, args) {
      state.calls.push([name, Object.keys(args).sort().join(',')]);
      if (name === 'agenten_kopplung_beginnen') { const code = `CODE${String(state.pending.size + 1).padStart(4, '0')}`; state.pending.set(args.p_geheimnis_hash, { code, person: null }); return { code }; }
      if (name === 'agenten_kopplung_abholen') {
        const p = state.pending.get(`hash:${args.p_geheimnis}`);
        if (!p) return { verbunden: false, grund: 'unbekannt' };
        if (!p.person) return { verbunden: false, grund: 'wartet' };
        const kennwort = `pw-${p.code}`;
        state.devices.set(kennwort, p.person);
        state.pending.delete(`hash:${args.p_geheimnis}`);
        return { verbunden: true, verbunden_als: p.person, kennwort };
      }
      const person = state.devices.get(args.p_kennwort);
      if (!person) throw new qa.HubError('nicht verbunden: Extension im Hub neu koppeln', 400, '28000');
      if (name === 'agenten_geraet_status') return { verbunden_als: person, zugriff: true, regelstand: state.regelstand, freigegebene_regeln: state.released };
      throw new Error(`unexpected call ${name}`);
    },
  };
  /** What the person does in the Hub, in their own Chrome profile: confirm the code the extension shows. */
  const confirm = (code, person) => { for (const p of state.pending.values()) if (p.code === code) p.person = person; };
  return { state, raw, confirm };
}
function linkOf(h, n = 1) {
  const mem = new Map();
  return { mem, link: new qa.HubLink({ raw: h.raw, store: { get: async (k) => mem.get(k), set: async (k, v) => void mem.set(k, v) }, now: () => 1764600000000, secret: () => `secret${n}`, sha256: async (s) => `hash:${s}` }) };
}

test('linking: the extension shows a code, the person confirms it in the Hub, then it is "linked as" that person', async () => {
  const h = linkHub();
  const { link, mem } = linkOf(h);
  assert.equal(await link.linkedAs(), null);
  const begun = await link.begin();
  assert.match(begun.code, /^CODE\d{4}$/);
  assert.deepEqual(h.state.calls[0], ['agenten_kopplung_beginnen', 'p_geheimnis_hash'], 'only the hash of the secret goes to the Hub when linking starts');
  assert.deepEqual(await link.poll(), { waiting: true, code: begun.code });
  // The person confirms in the Hub with their own account (not the shared Google account of this Chrome profile).
  h.confirm(begun.code, 'anna@example.invalid');
  assert.deepEqual(await link.poll(), { linkedAs: 'anna@example.invalid' });
  assert.equal(await link.linkedAs(), 'anna@example.invalid');
  assert.equal(JSON.stringify([...mem.values()]).includes('secret1'), false, 'the linking secret is dropped once the device password is there');
  // One profile, one person: a second linking does not start, there is no switching.
  const calls = h.state.calls.length;
  assert.deepEqual(await link.begin(), { alreadyLinkedAs: 'anna@example.invalid' });
  assert.equal(h.state.calls.length, calls);
});

test('counter-examples: no confirmation, no link; an expired code ends the attempt; a password the Hub no longer knows ends the link', async () => {
  const h = linkHub();
  const { link } = linkOf(h);
  await link.begin();
  assert.equal((await link.poll()).waiting, true);
  assert.equal(await link.password(), null, 'no password before the person confirmed');
  h.state.pending.clear(); // the Hub forgot the attempt (expired)
  assert.deepEqual(await link.poll(), { failed: 'unbekannt' });
  assert.deepEqual(await link.poll(), { failed: 'not started' });
  // Linked, then disconnected in the Hub: the next status call clears the link here.
  const b = linkOf(h, 2);
  const c = await b.link.begin();
  h.confirm(c.code, 'ben@example.invalid');
  await b.link.poll();
  const device = qa.deviceTransport(h.raw, () => b.link.password());
  assert.equal((await b.link.refreshStatus(device)).verbunden_als, 'ben@example.invalid');
  h.state.devices.clear();
  await b.link.refreshStatus(device);
  assert.equal(await b.link.linkedAs(), null);
});

test('not linked: a marking waits in the outbox and is handed in after linking', async () => {
  const h = hub();
  const lh = linkHub();
  const { link } = linkOf(lh);
  const mem = new Map();
  // The device transport: marking functions go to the marking stand-in, with the device password added.
  const seen = [];
  const raw = { rpc: async (name, args) => { seen.push([name, args.p_kennwort]); h.state.user = lh.state.devices.get(args.p_kennwort); return h.transport.rpc(name.replace('geraet_', ''), args); } };
  const sync = new qa.HubSync({ enabled: () => true, transport: qa.deviceTransport(raw, () => link.password()), store: { get: async (k) => mem.get(k), set: async (k, v) => void mem.set(k, v) }, now: () => 1764600000000, random: () => 'abcdef123456' });
  const f = find(lintOf(web('conversion-id-falsch-text')), HUB_RULE);
  const r = await sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'intended' });
  assert.deepEqual([r.queued, r.sent, (await sync.outbox()).length, seen.length], [true, false, 1, 0], 'without a link nothing is sent');
  const c = await link.begin();
  lh.confirm(c.code, 'anna@example.invalid');
  await link.poll();
  assert.deepEqual(await sync.flush(), { sent: 1, left: 0, refused: 0, lastError: undefined });
  assert.deepEqual([seen[0], h.state.urteile[0].wer], [['agenten_geraet_markierung_melden', 'pw-CODE0001'], 'anna@example.invalid'], 'the verdict carries the linked person');
});

test('rule state and releases come from the Hub: nothing critical without a release, "rule state outdated" when the Hub is ahead', async () => {
  const h = linkHub();
  const { link } = linkOf(h);
  const c = await link.begin();
  h.confirm(c.code, 'anna@example.invalid');
  await link.poll();
  const device = qa.deviceTransport(h.raw, () => link.password());
  const snapOf = (version) => { const store = new qa.GtmStore(); store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', ...version } }), null, 'test'); return store.snapshots.get('import:test'); };
  const lint = async () => { const st = await link.refreshStatus(device); return qa.runLint(snapOf(web('conversion-id-falsch-text')), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { approved: qa.approvedRules(st), hubRegelstand: st?.regelstand }); };
  // No release in the Hub: the Hub rule hit is a warning, no note.
  let r = await lint();
  assert.deepEqual([find(r, HUB_RULE).severity, r.warnings.some((w) => /Rule state outdated/.test(w))], ['warning', false]);
  // A human released the rule in the Hub with urgency "kritisch": now it may show critical. A release as "warnung" may not.
  h.state.released = [{ regel: 'container.conversion_id_text', version: 1, dringlichkeit: 'kritisch' }, { regel: 'container.fast_hinter_consent', version: 1, dringlichkeit: 'warnung' }];
  r = await lint();
  assert.equal(find(r, HUB_RULE).severity, 'critical');
  assert.deepEqual([...qa.approvedRules(await link.lastStatus())], ['hub:container.conversion_id_text']);
  assert.deepEqual(r.allFindings.filter((f) => f.severity === 'critical').map((f) => f.rule), [HUB_RULE], 'and only that rule');
  // The Hub checks with another rule state: the note appears.
  h.state.regelstand = `${qa.HUB_REGELSTAND};container.neue_regel@1`;
  r = await lint();
  assert.equal(r.warnings.some((w) => /Rule state outdated/.test(w)), true);
});
