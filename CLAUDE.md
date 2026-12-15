# GTM QA Checker – project context for Claude Code

Read this first. It replaces the chat history that stayed on the old laptop.

## Who / how we work
- Owner: Jarosław Zawadzki (GitHub `jaroslawzawadzki`), tracking/analytics agency **smarketer.group**.
  Writes in **Polish** (often quickly, with typos) – answer in Polish. The extension UI defaults to English (EN/DE/PL switch).
- Team: agency specialists, many on shared Google accounts (e.g. reports@). Distribution = **ZIP + "Load unpacked"**
  (see `INSTALL.txt`), GitHub Releases in the private repo. Not in the Chrome Web Store.
- Ask before `git commit` / `push` / releases unless the user asked for it ("wrzuć do gita" = commit + push + release).
  Bump `version` in `public/manifest.json` **and** `package.json`, `npm run package`, then
  `gh release create v<ver> release/gtm-qa-checker-<ver>.zip`.
- Never commit client data: no container dumps, captures, reports, API keys. Scan staged diffs for `GTM-XXXX`,
  `accounts/<digits>`, `AIza…`, `sk-…` before committing.
- GTM access is read-only **except the write module below** (since 0.8.0, decision Daniel 2026-12-11): the GTM page
  session is only ever used for GET requests; never save, submit or publish through it. The user's account has full
  access to many client containers, so be careful.

## 11.12.2026, Entscheidung Daniel: "GTM access is read-only" no longer holds for the extension

Since 0.8.0 (branch `claude/vorschlaege-schreiben`) the extension can change a client container, under these
conditions only (contract `vertrag-vorschlaege.md` in the store folder, Hub functions `agenten_geraet_vorschlaege_*`):
- Writes go **only into the workspace**, through the official Tag Manager API v2 (`tagmanager.googleapis.com`, OAuth
  scope `tagmanager.edit.containers`, token of the Chrome profile via `chrome.identity`). Never a version, never a
  submit, never a publish: publishing stays with the human in GTM.
- **Only the change kinds T1, T2, T3** (remove a test id, remove the extra consent on FAST, order id on the Ads purchase
  tag). Everything else is text only. T4 (consent setting) is not built.
- **Only after a human Yes** on one suggestion card: one click, one change, no "accept all".
- **Behind the Hub switch** `extension_schreiben` (default off; on only with Daniel's Go). Switch off: no Yes button
  and no write call at all.

**2026-12-14, decision Daniel: a list with tick boxes replaces "one click, one change".** The panel block "Vorschläge"
(`src/content/vorschlagListe.ts`, `panel/qaTab.ts`) has a tick box per change, old and new, grouped by kind, and one
button "Ausgewählte umsetzen (n)" with a confirmation in the panel. Still true: nothing is ticked by default, a tick is
only possible where the single card has a Yes button, nothing is written before the confirmation, every change is its
own write through the same Yes action (one field, one tag, own Hub protocol line), one after the other, and the GTM
view reloads once at the end. Tests `tests/vorschlag-liste.test.mjs`, counter-checks `liste-*`.

Hard bolts in `src/background/gtmSchreiben.ts` and `src/shared/vorschlaege.ts`, each with a test
(`tests/schreiben.test.mjs`, `tests/schreiben-bundle.test.mjs`) and a counter-check (`schreiben-*`, `riegel-*` in
`tests/mutationen.mjs`):
- the service worker bundle contains no `versions`, `create_version`, `publish`, `quick_preview`, `submit`;
- exactly one field at exactly one tag; only T1 to T3; never a Custom HTML tag, never a parameter `html` or
  `javascript`, never a variable (so never Custom JavaScript);
- flow: Hub protocol `beabsichtigt` first (if it fails, nothing is written), GET the tag in the workspace, old value
  against the workspace (T1 by sha256; the value of a test id never goes to the Hub), PUT with the tag fingerprint, GET
  to check, protocol `geschrieben` / `abgelehnt_alt_passt_nicht` / `fehler`, then the GTM view reloads;
- OAuth client id still the placeholder `OAUTH_CLIENT_ID_FEHLT_BITTE_EINTRAGEN`: the write path refuses visibly.
- Never read or print the user's LLM API key (only check presence).

## 2026-12-14, decision Daniel: assessment by Claude on every Check container (read part)

On every Check container the extension asks Claude, through the Tracking Hub, for an assessment of the container and
shows it in the QA tab in its own block "Einschätzung von Claude": sources, summary, contradictions, findings by area,
suggestions ("Vorschlag von Claude", separate from the rule suggestions T1 to T3, never pre-ticked) and steps by hand.
- Contract: `src/hub/ki-einschaetzung.mjs` (the Hub's file via hub:sync). Request `POST <hubUrl>/ki/v1/einschaetzung`
  with `{container, inhalt}`, no instruction (it is fixed on the server), same access as the other AI kinds.
- Payload "Aufbau ohne Code" (`src/llm/aufbau.ts`): types, field names, consent, trigger conditions, which variable
  is in which field. Measurement and ads ids go as placeholders (one map per run, memory of the content script only).
  Custom HTML and Custom JS never leave; a Custom JavaScript variable sends only labels of what its code reads.
  Over 200 KB: paused tags are left out and the panel says so; still too large: nothing is sent.
- Only when the container changed (`src/content/kiEinschaetzung.ts`): fingerprint = sha256 of the cleaned JSON
  without the read time; the last valid answer per container is in `chrome.storage.local` under
  `kiEinschaetzung:GTM-XXXX`. A failed or discarded answer is not stored. The answer is checked again with
  `pruefeEinschaetzung`; anything that deviates is discarded whole ("Antwort verworfen").
- Check program before any tick (`src/content/kiPruefung.ts`, tests `tests/ki-pruefung.test.mjs`, counter-checks
  `ki-haken-*`): element exists, field belongs to it (a table row is `<field>:<row name>`), old value still matches
  the workspace, new value has an allowed form, nothing touches HTML or JS, AI write switch on. Otherwise the row says
  "braucht Entscheidung" with the reason.
- "Rule and Claude contradict each other" is shown only where it can be decided without the model: same element and
  field as a rule suggestion (T1, T3), different new value.

## 14.12.2026, Entscheidung Daniel: suggestions of Claude are written (Go for `extension_ki_schreiben`)

"Mein Haken im Panel ist die Freigabe." A suggestion of Claude reaches a tick box only through the fixed check program
and is never pre-ticked; the block "Einschätzung von Claude" has its own footer "Ausgewählte umsetzen (n)" with a
confirmation in the panel (separate from the rule list: other write path, other Hub protocol). One write after the
other, a failure does not stop the rest, result per row, the GTM view reloads once at the end.
- Switch: `kiSchreibenAn(lese, eingerichtet)` in `src/content/kiPruefung.ts` is on only when the Hub answer that loaded
  the rule suggestions (`agenten_geraet_vorschlaege_lesen`) is fresh and carries `ki_schreiben: true` (Hub: on only
  when `extension_schreiben` AND `extension_ki_schreiben` are on; missing field = off), and the OAuth client id is set.
- What can be written (`src/shared/kiFeld.ts`, the same code for the tick and for the write): element kinds **tag,
  trigger and variable** (triggers since the correction below); at a tag or variable a simple parameter `<key>` of
  type template (any allowed new value) or boolean (only `true` / `false`); a table row `<key>:<row name>` of a list
  parameter whose map has a label entry (name, parameter, key, fieldName, tagName) equal to the row name and exactly
  one other entry, of type template, and exactly one such row. New value forms: auswahl (token or true/false),
  variable (exactly one variable with that cleaned name, user-defined or built-in), text (up to 200 characters, no
  angle brackets, no braces, not code; a whole placeholder goes back to its id), leer. **Not written** (check program
  reason `feld_nicht_schreibbar` / `wert_nicht_schreibbar`, "Dieses Feld schreibt die Erweiterung noch nicht"):
  integer and reference parameters, rows with more than one value entry, plain lists, maps, nested tables, a
  placeholder inside a longer text, a variable name that is not unique after cleaning. Never Custom HTML (html), never
  Custom JavaScript (jsm), never a field html, javascript or any other code field, never a value of the form code.
- Placeholders are resolved only in the content script (`src/content/kiUmsetzen.ts`, map of the run): the real old and
  new value go to the service worker for the comparison with the workspace, never to the Hub.
- Write module `src/background/kiSchreiben.ts` (message `ki:schreiben`, only with SCHREIBTEIL), the same bolts as the
  rule suggestions: client id placeholder refused; fresh Hub read, `ki_schreiben` exactly true; Hub protocol
  `agenten_geraet_ki_aenderung_protokollieren` step `beabsichtigt` first (fails or 55000: nothing written); GET the
  element in the workspace; old value exactly as resolved, else `abgelehnt_alt_passt_nicht`; exactly one parameter
  changed; PUT with fingerprint; GET to check; protocol `geschrieben` / `fehler`; then
  `agenten_geraet_ki_vorschlag_entscheiden` "ja" with `p_aenderung` = the kennung of that change. To the Hub only the
  suggestion's values (placeholders) plus sha256 of the real values (`abdruck`); an id in clear text refuses the write.
- Tests `tests/ki-schreiben.test.mjs`, `tests/ki-pruefung.test.mjs`; counter-checks `ki-schreiben-*`, `ki-haken-*`,
  `ki-wert-*`. The service worker bundle probe (`tests/schreiben-bundle.test.mjs`) covers this module too.

**14.12.2026, correction Daniel: suggestions of Claude change fields at tags, triggers AND variables (in 0.9.0).**
"Ein Trigger wirkt auf alle Tags, die an ihm haengen." Only fields of existing triggers (conditions, event name, type
settings); nothing created, nothing deleted; otherwise the same rules as tags and variables (fixed check program
before the tick, old value must still match, every change in the Hub protocol, never pre-ticked).
- Field schema, shared with the Hub (`src/hub/ki-einschaetzung.mjs`: `TRIGGER_GRUPPEN`, `MUSTER_BEDINGUNG`,
  `MUSTER_BEDINGUNG_TEIL`, `TRIGGER_OPERATOREN`, `triggerFeldFehler`; the Hub contract 14s checks exactly this). In the
  structure (`src/llm/aufbau.ts`) every condition carries `feld: "<gruppe>:<n>"`, gruppe filter, customEventFilter or
  autoEventFilter as in the Tag Manager API v2, n from 1 within the group. A suggestion names `<gruppe>:<n>:<teil>`:
  links (new value only art variable), operator (only art auswahl, a value of `TRIGGER_OPERATOREN`, `not_` in front
  means negate true) or rechts (auswahl, variable, text, leer). In the API: `trigger[gruppe][n-1] = {type: operator,
  parameter: [arg0 = links, arg1 = rechts, optional negate]}`; a condition with any other parameter (ignore_case) or
  an operator outside the list is not touched. A type setting is a plain key, writable only when it is in the real
  trigger exactly once as a parameter of type template or boolean: an entry of `parameter`, or a top-level field of
  `TRIGGER_OBERSTE` (waitForTags, checkValidation, waitForTagsTimeout, eventName, interval, limit, selector,
  intervalSeconds, maxTimerLengthSeconds, visibilitySelector, visiblePercentageMin, visiblePercentageMax,
  continuousTimeMinMilliseconds, totalTimeMinMilliseconds). Never name, type, a group alone, uniqueTriggerId
  (`kiTriggerFeldFehler`), never a new or a deleted condition.
- The list of the affected tags (`betroffeneTags` in `src/content/kiUmsetzen.ts`): the tags whose firingTriggerIds or
  blockingTriggerIds hold the trigger id. Known only when the tag list of the data is read whole (snapshot complete)
  and carries the trigger references (at least one tag names a trigger); otherwise unknown (null), never empty.
  Unknown: check program reason `betroffene_tags_fehlen`, no tick. A known empty list is allowed ("betrifft keinen
  Tag"). The row shows before the tick "betrifft n Tags: Name1, Name2, ..." with the real names (only locally),
  exceptions (blocking) marked, from 5 names the first 4 and "und k weitere"; EN/DE/PL.
- Write path: `kiOrt` finds the place (condition part or setting); "exactly one thing changed" for a trigger means
  only that top-level setting, or in that one condition of that group only arg0, arg1 or type plus negate. Path
  `.../workspaces/{w}/triggers/{id}`, PUT with fingerprint, GET after. Before the write the service worker lists the
  tags of the workspace through the API (every page) and counts the tags of the trigger anew; another set than shown
  at the tick: no write, protocol `fehler` with `betroffene_tags_geaendert` (list unreadable:
  `tags_lesen_fehlgeschlagen`). `p_element` of a trigger in both Hub RPCs carries `betroffene_tags: [{id, name}]`,
  names as in the structure (placeholders, never an id in clear text; an empty array is allowed, missing is not).
- Proof for Daniel: test "PFLICHT: a trigger suggestion without the list of the tags it affects gets no tick"
  (`tests/ki-pruefung.test.mjs`), counter-check `ki-trigger-ohne-betroffene-liste` removes exactly that bolt and turns
  it red. Further counter-checks `ki-trigger-*`, `ki-schreiben-trigger-*`, `ki-schreiben-tagliste-versions`.

## 14.12.2026, Entscheidung Daniel: one store version 0.9.0 with the write part

`npm run package:store` builds the store package WITH the write part: identity, oauth2 block, host
`https://tagmanager.googleapis.com/*`, storage and the three hosts of 0.8.2, no `key`, no INSTALL.txt, no stamp file,
no self reload code, manifest.json in the root of the ZIP (`build.config.mjs` `storeManifest` / `storeMaengel`, test
`tests/store-fassung.test.mjs`, counter-checks `store-*`). It refuses while `oauth2.client_id` in `public/manifest.json`
is the placeholder: that is the one place to fill in, then run `npm run package:store` again. The earlier variant
without the write part stays as a switch: `npm run package:store -- --ohne-schreibteil`. Store texts are Daniel's.

## 15.12.2026, Entscheidung Daniel: loading state of "Einschätzung von Claude" (store 0.9.1)

Three stations instead of one text line (`src/content/panel/kiBlock.ts`, logic `stationen` in
`src/content/kiEinschaetzung.ts`). A station moves on only when its step really happened; what the extension does not
know, it does not show (no percentages, no fake bar):
- Container: the structure is built and cleaned locally before the request goes out, so it is done from the first frame.
- Website: waits while the request is out; the Hub's answer (`quellen.ohne_website`) makes it done or "ohne
  Website-Daten", never a tick without a website result.
- Claude: runs while the request is out, then "prüft Vorschläge" while the fixed check program runs once over the
  suggestions (`qaTab.einschaetzung`), then done.
- Running time in seconds (one tick a second updates only that text, `stelleUhr`), and from the usual duration on the
  calm hint "dauert länger als üblich (sonst etwa n s)". Usual duration = median of the last 10 real runs (fresh request
  with a valid answer, `kiEinschaetzungDauern` in `chrome.storage.local`), shown only from 3 runs on (`ueblicheDauer`).
- Placeholder rows in the shape of the result (sources, summary, findings), static.
- A stored answer (container unchanged): no loading state at all (state `still` while the store is read), "Stand: date,
  time" and "Neu bewerten" (asks past the store, `holeEinschaetzung(..., { neu: true })`).
- Failure: one line what happened plus "Erneut versuchen" (not for "too large"). Time limit `KI_ZEITLIMIT_MS` = 145 s in
  `src/llm/aufbau.ts`, derived from the Hub (model 120 s, nginx and service 150 s): grund "Zeit ueberschritten". nginx's
  "Dienst nicht erreichbar" is "Tracking Hub nicht erreichbar".
- Motion: only the arc of the running station turns; `prefers-reduced-motion` stops it. Every station has its word.
- Tests in `tests/ki-einschaetzung.test.mjs`, counter-checks `ki-lade-*`.

## 15.12.2026, Entscheidung Daniel: target state (Zielzustand) and cards (store 0.9.1)

"Wir gehen immer vom besten Tracking aus." No tiers. The target state has 9 fixed points (`ZIELZUSTAND_PUNKTE` in
`src/hub/ki-einschaetzung.mjs`, version `ZIELZUSTAND_VERSION`): Consent Mode Advanced, Enhanced Conversions, dynamic
remarketing, main conversion with value/currency/order id, Ads funnel, GA4 events, FAST, SST, Microsoft and OpenAI Ads.
What a client does not have is "trifft nicht zu" (not counted), never an error. Every point is erfuellt,
nicht_erfuellt, trifft_nicht_zu or unklar; "x von y" counts only erfuellt, y leaves out trifft_nicht_zu.
- The answer: every finding (`befunde`) has a `punkt` (or null), a `rolle` (kern / optional / aufraeumen), a
  `wirkung`, and exactly ONE action: a suggestion (`vorschlaege`, one or several `schritte`) or a task by hand
  (`von_hand` with `zustaendig` wir / agentur / kunde).
- **Steps** (`src/content/kiPruefung.ts` `pruefeKiVorschlag`): `aendern` (a field of an existing tag, trigger or
  variable, the check of 14.12. per step, kennung `v<n>/<step>`) or `variable_anlegen`, only as step 1, only code-free
  types v (data layer), c (constant), awec (user-provided data) with the fixed name prefix `ANLAGE_PRAEFIX` (DLV -,
  CONST -, UPD -), name free in the container. Two steps on the same field: `schritt_doppelt`. The first failing step
  decides, with its number. Enhanced Conversions (point or awec) only when the website result shows user data in the
  data layer (`nutzerdaten === true`); today the website check does not measure it, so it is always a task by hand.
  Never a new tag or trigger, never a deletion, never Custom HTML or JS.
- **Creating a variable** (`src/background/kiAnlegen.ts`, message `ki:anlegen`, only with SCHREIBTEIL): client id,
  bolt `kiAnlageRiegel` (type, prefix, fields one to one in order with their API type, no code, kennung form, no id in
  clear text to the Hub), fresh Hub read `ki_schreiben`, protocol `agenten_geraet_ki_anlage_protokollieren`
  `beabsichtigt` first, read all variable names of the workspace (unreadable: `fehler`; taken:
  `abgelehnt_name_vergeben`), POST, GET to check, protocol `geschrieben` with the new id. Before the first write of a
  card every change step is read once (`ki:vorpruefen`, GET only, no protocol), so a card does not stop half way for
  a known old value.
- **Panel** (`src/content/karten.ts`, `src/content/panel/kartenBlock.ts`, wired in `panel/qaTab.ts`): the list with
  tick boxes and the suggestion part of the Claude block are gone into the cards. One card per finding (Claude) and
  per rule suggestion T1 to T3. Line 1 the finding, line 2 old -> new or the steps (a trigger step shows the tags it
  affects), line 3 Akzeptieren / Ablehnen / Ignorieren; a task by hand shows "Von Hand:" and the owner, only Ablehnen
  and Ignorieren. Check program fails: Accept locked, the reason in one sentence. Core cards first by effect, then
  severity; optional and clean-up folded at the end. Footer fixed: "Umsetzen (n)", confirmation with one line per
  change, then one card after the other; written cards say "geändert, wartet auf Veröffentlichung".
  **The GTM view no longer reloads by itself** (a reload would wipe that state): the footer offers "GTM-Ansicht neu
  laden". This replaces "the GTM view reloads once at the end" of 14.12.
- **Decline** asks for one of `ABLEHN_GRUENDE` (fachlich falsch, bereits bekannt, Kunde oder Agentur behebt es, nicht
  wichtig genug) plus free text. Claude cards: `HubSync.karteEntscheiden` -> `agenten_geraet_ki_karte_entscheiden`
  (outbox, own id, learning signal in the Hub); rule cards: the existing No of the rule suggestion with the code in
  front of the text. **Ignore** hides a card for this container state (fingerprint), without a verdict; stored in
  `chrome.storage.local` `kartenIgnoriert:GTM-XXXX`; Claude cards also send `ignoriert` (no reason, no text) to the
  Hub, rule cards only locally. "n ignoriert / Wieder einblenden" brings them back.
- Tests `tests/ki-zielzustand.test.mjs`; counter-checks `ki-schritt-*`, `ki-anlegen-*`, `karten-*`, `ki-karte-*`.
- **GTM terms on the card** (Daniel 15.12.2026, next package): the card line, the steps and the confirmation show the
  field as GTM names it ("Parameter currency", "Trigger-Bedingung: Ereignisname"), never the internal name
  (`eventSettingsTable:currency`, `customEventFilter:1:rechts`). The internal names stay in the details only ("Interne
  Namen"). Display only (`src/content/feldAnzeige.ts`, EN/DE/PL); check program and write path keep the internal name.
  A field whose GTM label is not known here shows "Feld <key>", never a guess. Tests `tests/feld-anzeige.test.mjs`,
  counter-checks `feld-anzeige-*`. The DOM lines (`schrittZeile`, line 2 of a rule card) have no node test; they are
  checked by the card images.

## Working together with the Tracking Hub: four fixed sentences

*Proposal. Approved by Daniel on 2026-12-01 for the task "Verzahnung umsetzen". They hold for every tool that shows a
finding or takes a verdict: Hub, this extension, the agents.*

A. **A verdict has one store: `agenten.urteil` in the Hub.** No tool keeps a verdict only for itself. "Not an error" and
   thumbs are stored locally as before AND sent to the Hub (behind the `hubSync` switch). A shared account is not a
   person: a verdict always carries the person, never the shared Google account of the Chrome profile.
B. **A rule has a key and a state.** Every tool shows with which state it checked (`src/hub/STAND.json`, Hub function
   `agenten.container_regelstand()`).
C. **Read first, then report.** Verdicts, exceptions and releases are fetched from the Hub before findings are shown.
D. **All authorised tools show the same decision for the same documented fact.** A new or contradicting piece of
   evidence stays visible and reopens the case. The fact is the fingerprint of the values the rule relies on
   (`src/qa/facts.ts`, `src/hub/markierungen.mjs`), never just an id.

## What the extension does (Chrome MV3, TypeScript + Vite, `npm run build` / `npm run dev` / `npm run package`)
On **tagmanager.google.com** (`src/content/`):
- Panel (Shadow DOM, launcher pill "QA" bottom right; smarketer branding: #340254, gradient #3C0A6D→#6E6EAA, Inter font in `public/fonts`).
  Tabs: Data, Diff, QA, Report, Settings, Debug.
- Data capture: `src/injected/injected.ts` (MAIN world, document_start) intercepts fetch/XHR of GTM's internal API and
  does active GETs from the user's session; everything is parsed only in `src/adapters/gtmApiAdapter.ts`.
- Diff engine (`src/diff/`): workspace vs version, version range, last N hours.
- QA linter (`src/qa/`): resolver `{{var}}` → real source (dataLayer path, constant, JS, cookie, URL…); source consistency
  per event field (value, currency, transaction_id, items, event_id), duplicates, data types, conversions, GA4 PII,
  consent (**info only** – consent is the client's decision), SST (`sst.ts`: server_container_url, GA4 Bridge / Data Tag (Stape) / other),
  naming taxonomy (`taxonomy.ts`, Task 12: `[SST] Platform - Event`, triggers `ce - / pv - / window_loaded -`,
  variables `DLV - / CJS - / COOKIE - / CONST - / URL -`) with "How to fix" suggestions (`Finding.fixes`).
  FAST (internal fingerprint tool) needs no consent; FAST Script may live in page code – not an error.
- Markers in GTM lists (`overlay.ts`): red/yellow/blue dots on tag/trigger/variable rows + left menu; hollow ring on tags that
  use elements with findings; naming findings always blue. Click opens QA filtered to the element.
- Report (`src/report/`): one-click "Create report from my changes" (workspace diff, else last publication), compact by default,
  purchase-tag comparison table, optional AI summary. Reminder bubble on Submit/Publish.
- Agency exceptions (`src/shared/exceptions.ts`): "Not an error" + reason, AI rules, **feedback records**; JSON export,
  import only appends. Planned: shared team database (record format is ready).
- Google tag settings best practices (`settingsGuide.ts`, content in `src/guide/googleTagGuide.ts` from the user's Word doc
  `docs/Google Tag Best Practices - Dokument Konfiguracyjny.docx`): badges on Container → Settings rows, card when a setting opens
  (route `/activities/<id>`), overview + "Combine Google tags?".
- AI calls only in the service worker (`src/background/serviceWorker.ts`, `src/llm/`), and only through the Tracking Hub
  (`POST <hubUrl>/ki/v1/zusammenfassung|vorschau` with the device password of the link; provider, model, key and daily
  limit live in the Hub, switch `hub_ki`). No API key in the extension; an old stored key is deleted on update.
  Payload cleaned with the Hub's `src/hub/ki-bereinigung.mjs` (hub:sync). Prompts in English, answer in UI language;
  agency AI rules appended.

On **tagassistant.google.com** (GTM Preview, `src/preview/preview.ts`):
- **Setting "Live-Audit in Tag Assistant"** (`previewAudit`, since 0.9.3, decision Daniel 15.12.2026), rules in
  `src/preview/auditPlan.ts`, tests `tests/preview-audit.test.mjs`, counter-checks `preview-*`:
  - `aus`: no event is clicked, no AI request.
  - `knopf` (default): the open card has "Ereignisse prüfen" (EN/DE/PL). One press checks the events unchecked at that
    moment exactly once, then restores the user's view; events arriving later wait for the next press.
  - `auto`: the behaviour before 0.9.3 (below).
  - Older stored settings have no `previewAudit` and become `knopf`; an unknown value becomes `knopf`, never `auto`.
    `previewAutoAi` keeps its meaning as the AI switch and is ignored while the stage is `aus`.
- **Event identity** (`ereignisKennungen`): page group text (nearest group row above the event) + row text
  (number and name) + the occurrence of that pair counted from the oldest end. A page change adds new identities and
  starts no new full run; checked events stay checked (audits in sessionStorage by identity; entries from before
  0.9.3 count as unchecked). The same number on another page, or on the same page loaded again, is another event.
  Assumptions not yet measured in a live TA session: the list is in DOM order newest first, and a group row sits above
  its events. Risk: if TA drops older groups of the same address, occurrences shift and a newer visit could inherit an
  older identity. The content of an event is not visible without clicking, so it is not part of the identity.
- **Panel starts collapsed:** one line (button, keyboard reachable, `aria-expanded`) with the number of findings to
  check (`zuPruefen`, the same count as "To check" in the card). "Open" survives a reload in the same tab only.
- Ongoing audit (stage `auto`, and stage `knopf` during a run): while the user is idle (~1.8 s without input in TA)
  new events are briefly selected, Tags / Variables / Data Layer read, then the user's view is restored. Live checks: failed tag, fired N× in one event, blocked by consent (info), conversion event
  without tags. Dots / ✓ between event number and name (right edge is used by TA hover controls).
- Container QA findings come from the GTM tab via `chrome.storage` (`src/shared/previewQa.ts`, saved on every Run QA, keyed `previewQa:GTM-XXXX`).
- AI review in batches for events with fired tags (`llm:preview`, JSON answer), cached per container by event fingerprint
  (`previewAi:GTM-XXXX`, 150 entries), audit state in sessionStorage (survives F5), max 15 automatic requests per session, toggle in Settings
  (never while the live audit stage is `aus`).
- Feedback 👍 / 👎 with "why" on every finding → feedback record, optional AI rule; 👎 hides the finding for that tag/container permanently.

## GTM / Tag Assistant internals we learned (keep – they are not documented)
- GTM UI API `/api/accounts/{a}/containers/{c}/...`, XSSI prefix `)]}'`, `{"default":…}` envelope; entities `{key:{tagId|triggerId|macroId,…}, data:{…}}`;
  type in `data.vendorTemplate.key.publicId`; value enums 1 string, 2 list, 3 map, 4 macro, 6 int, 8 bool; list endpoints omit params,
  detail endpoints have them. Custom templates `cvt_<galleryId>` / `cvt_<containerId>_<templateId>`.
- GTM DOM: AngularJS without debug info (no scope access). Rows `tr[gtm-table-row]` (triggers/variables, matched by name),
  tags list `tr.wd-tag-row` + `a.open-tag-button` (id in href). Left menu `a.gtm-container-menu-list-item`.
  Settings page rows `.activity-slat.activity-slat--<publicId>` (e.g. `ogt_dtc`); singleton activity ids 2147480577… (see `ACTIVITY_ROUTE_IDS`).
- Tag Assistant: events `.message-list__row--indented` (selected `--selected`), tiles `tags-tab .tags-tab__tag`, name `.gtm-debug-card__title`,
  sections `.tags-tab__fired-tags` / `.tags-tab__blocked-tags`, tabs `.header__tab[data-ng-click="ctrl.selectTab(Tab.VARIABLES|DATALAYER|TAGS)"]`,
  variables table in `variables-tab`, dataLayer in `data-data-layer-tab`. Data arrives via MessageChannel – **do not hook MessagePort**
  (it froze the tab). After F5 Tag Assistant (and GTM, same renderer) can be unresponsive for 1–2 min – that is TA itself.
- GTM and Tag Assistant share one renderer process (both google.com).

## Testing setup (on the user's machine)
- Separate Chrome profile started with `--remote-debugging-port=9222` (profile dir `chrome-claude-profile`), logged in with the agency account.
  The extension is loaded unpacked from `dist/`; reload via `chrome.developerPrivate.reload('<extension id>')` from a `chrome://extensions` tab
  (the id changes on a new machine – look it up there).
- Small CDP helper scripts (Node, `WebSocket` to `/json/list` targets): evaluate in a tab, real mouse click (`Input.dispatchMouseEvent`
  for popups like Preview), `Page.captureScreenshot`. Keep them in the session scratchpad, not in the repo.
- The user often works in the same test browser at the same time – avoid navigating their tabs; ask before reloads that could lose work.
- Bash + backticks in `node -e` breaks template literals – use the Edit tool for code with template strings.

## History
- 0.1–0.2 (2026-10-14): MVP – capture, adapter, diff, QA, LLM, report, exceptions, i18n, branding, packaging.
- 0.3.0 (2026-10-15): markers in GTM lists, naming "How to fix", Google tag best practices on Settings, INSTALL.txt, compact report.
- 0.4.0 (2026-10-15): ongoing Preview audit with AI, coloured tiles, feedback 👍/👎, AI cache.
- 0.5.0 (2026-12-02, branch `claude/hub-regeln`, PR #1, no release yet): Hub rules, markings to and from the Hub, linking
  a profile to a person, team settings and AI rules from the Hub, team install guide (`docs/INSTALL-TEAM.*.md`).
- 0.8.0 (2026-12-11, branch `claude/vorschlaege-schreiben`, draft PR, no release): suggestions from the Hub at the field
  in GTM's detail view and in the panel (mockup of Daniel), Yes / No with reason, write module (see the dated entry
  above), website line and single onsite test. New permissions: `identity`, `oauth2` block, host
  `https://tagmanager.googleapis.com/*`.
- 0.9.0 (2026-12-14, branch `claude/store-090`, draft PR on `claude/store-083`, no release): one store version with
  the write part, assessment by Claude with both sources, list with tick boxes, suggestions of Claude written into
  the workspace behind `ki_schreiben` (see the dated entries above). Waits for the OAuth client id.
- 0.9.1 (2026-12-15, same branch): loading state with three stations; target state with 9 points, cards instead of
  lists, multi-step suggestions, creating code-free variables, Decline with reason and Ignore to the Hub.
- 0.9.2 (2026-12-15, same branch): GTM terms on the cards (internal names only in the details); a failure of the Hub or
  a cut or discarded answer shows "Einschätzung gerade nicht verfügbar." with the reason below and "Erneut versuchen"
  (`keinTexte` in `panel/kiBlock.ts`, counter-checks `ki-nicht-verfuegbar-*`); the rule cards stay usable. Hub contract
  synced to the state after #325 / #328: a step "move the firing trigger or exception of a tag" (field
  `ausloeser:<n>` / `sperren:<n>`, values of art `trigger`) no longer discards the whole answer; the card shows
  "Trigger (Auslösung)" / "Ausnahme" with the trigger names and is locked with `feld_nicht_schreibbar` (not written
  yet). Counter-checks `ausloeser-*`.
- 0.9.3 (2026-12-15, same branch, store submission in January; Hub contract 2026-12-15c, Hub PR #334): the version
  goes with every Hub request (header, `src/shared/erweiterungVersion.ts`). An unknown step kind (for example a future
  "Tag anlegen") no longer discards the answer: `pruefeEinschaetzung(..., { unbekanntSperren: true })` keeps it, the
  card of that suggestion stays visible and locked with `schritt_unbekannt` ("this kind of change is not known yet"),
  every other card stays usable; the raw answer is stored, so the lock survives a reload. Outside the hard limits
  (size, depth, code) the whole answer is still discarded. "Auslöser umstellen" is written: field `ausloeser:<n>` /
  `sperren:<n>` at a tag, check `gruendeAusloeser` (reasons `alt_passt_nicht`, `trigger_fehlt`,
  `betroffene_tags_fehlen`, `zu_viele_betroffene_tags`); the card and the confirmation show the tag, old and new
  trigger by name and the tags at both triggers. **Affected tags of a move:** `betroffene_tags` = exactly the tag
  itself, `tags_am_alten` / `tags_am_neuen` = the tags at the old and the new trigger, firing or exception, both
  required and known (snapshot complete), at most 100 each, may be empty. Write path in `kiSchreiben.ts`: before the
  write both lists are counted anew from the workspace (another set: `betroffene_tags_geaendert`, unreadable:
  `tags_lesen_fehlgeschlagen`), GET the tag, exactly one id swapped in `firingTriggerId` or `blockingTriggerId`
  (`kiAusloeserOrt`), PUT with fingerprint, GET to check (old number still there: `kontrolle_fehlgeschlagen`), Hub
  protocol with both lists (`kiElementUmstellen`). Counter-checks `ausloeser-*`, `ki-schreiben-umstellen-*`,
  `ki-ausloeser-*`, `unbekannt-*`. **Tag Assistant must not get in the way** (decision Daniel 15.12.2026): setting
  "Live-Audit in Tag Assistant" aus / nur auf Knopfdruck (default) / automatisch, a page change checks only new events
  (identity rule in the Tag Assistant section), the small panel starts collapsed as one line with the number of
  findings. Reading events without clicking them was investigated, not built (no TA session measured yet).
  Counter-checks `preview-*`.

## Open ideas (not started)
- Shared team database for exceptions / feedback / AI rules (one page, AI learns from everyone).
- QA reading the actual Google tag settings values and comparing them with the best-practice document.
- Option "AI reviews all Preview events" (now only events with fired tags).
- Chrome Web Store listing.
