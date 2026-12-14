// Invented container for the tests of the AI assessment (tests/ki-einschaetzung.test.mjs, tests/ki-pruefung.test.mjs).
// No client data: test ids, example.invalid, planted marker strings that must never leave the browser.
export const MARKER = {
  html: 'MARKER_HTML_9431',
  js: 'MARKER_JS_7712',
  bestellung: 'ORD-4711-MARKER',
  bestellung2: 'ORD-9999-MARKER',
  mail: 'person@example.invalid',
  property: 'G-TEST00001',
  ads: 'AW-123456789',
};

const basis = (kind, id, name, type, parameters) => ({ kind, id, name, type, parameters, paramsComplete: true, raw: null });
const p = (key, value, type = 'template') => ({ type, key, value });
const zeile = (name, wert) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', wert)] });

/** A fresh snapshot (a workspace). opt.mehr: extra parameters for the GA4 tag. */
export function schnappschuss(opt = {}) {
  return {
    key: opt.key ?? 'workspace:7',
    label: 'Workspace 7',
    complete: true,
    updatedAt: opt.updatedAt ?? Date.UTC(2026, 11, 14, 9, 0, 0),
    builtIns: opt.builtIns === null ? undefined : { 'Page URL': 'u', Event: 'e' },
    tags: {
      10: {
        ...basis('tag', '10', `GA4 - purchase ${MARKER.property}`, 'gaawe', [
          p('measurementIdOverride', MARKER.property),
          p('eventName', opt.eventName ?? 'purchase'),
          { type: 'list', key: 'eventSettingsTable', list: [zeile('transaction_id', MARKER.bestellung), zeile('currency', '{{DLV - currency}}'), zeile('user_email', MARKER.mail)] },
          ...(opt.mehr ?? []),
        ]),
        firingTriggerIds: ['30'],
        blockingTriggerIds: [],
        paused: false,
        consent: { status: 'needed', types: ['ad_storage'] },
      },
      11: {
        ...basis('tag', '11', `cHTML - Pixel von ${MARKER.mail}`, 'html', [p('html', `<script>var ${MARKER.html} = 1;</script>`), p('supportDocumentWrite', 'false', 'boolean')]),
        firingTriggerIds: ['30'],
        blockingTriggerIds: [],
        paused: false,
      },
      12: {
        ...basis('tag', '12', 'Ads - Kauf', 'awct', [
          p('conversionId', MARKER.ads),
          p('orderId', MARKER.bestellung2),
          p('customScript', 'abc'),
          p('note', 'window.foo'),
        ]),
        firingTriggerIds: ['30'],
        blockingTriggerIds: [],
        paused: true,
        consent: { status: 'notSet', types: [] },
      },
    },
    triggers: {
      30: {
        ...basis('trigger', '30', 'ce - purchase', 'customEvent', []),
        filters: {
          filter: [{ op: 'contains', negate: true, left: '{{Page URL}}', right: MARKER.mail }],
          customEventFilter: [{ op: 'equals', negate: false, left: '{{_event}}', right: 'purchase' }],
          autoEventFilter: [],
        },
      },
    },
    variables: {
      20: basis('variable', '20', 'CJS - price', 'jsm', [
        p('javascript', `function(){ var ${MARKER.js} = document.querySelector(".price").innerText; return document.cookie + location.href; }`),
        p('cacheMode', 'none'),
      ]),
      21: basis('variable', '21', 'DLV - currency', 'v', [p('name', 'ecommerce.currency'), p('dataLayerVersion', '2', 'integer')]),
      22: basis('variable', '22', 'CONST - GA4 id', 'c', [p('value', MARKER.property)]),
    },
  };
}

export const eingabe = (opt = {}) => ({
  container: 'GTM-TEST000',
  sprache: 'de',
  snap: schnappschuss(opt),
  templates: new Map(),
  stand: { version: null, arbeitsbereich: '7', geaendert: null },
  findings: opt.findings ?? [
    { rule: 'hub:container.fast_hinter_consent', key: 'k', severity: 'critical', title: `Titel mit ${MARKER.mail}`, message: 'm', entities: [{ kind: 'tag', id: '10', name: 'x' }], details: [],
      stellen: [{ entity: { kind: 'tag', id: '10', name: 'x' }, abschnitt: '', feld: 'eventSettingsTable[currency]', ursache: [] }] },
  ],
});

/** A valid answer of the Hub for the fixture (no website data). */
export const antwort = () => ({
  einschaetzung: {
    zusammenfassung: 'Ohne Website-Daten: der Container misst den Kauf.',
    widersprueche: [],
    befunde: [
      { kennung: 'b1', quelle: 'container', bereich: 'ga4', stufe: 'warnung', was: 'Der Ereignisname ist ein fester Text.', wo: { element_art: 'tag', element_id: '10', feld: 'eventName' }, warum: 'Weil.', was_tun: 'Anpassen.' },
    ],
    vorschlaege: [
      { kennung: 'v1', befund: 'b1', element_art: 'tag', element_id: '10', feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' }, begruendung: 'Darum.' },
    ],
    von_hand: [{ was: 'Im Cookie-Tool pruefen.', wo: 'cookie_tool', zustaendig: 'kunde', befund: 'b1' }],
  },
  quellen: { container: { version: null, arbeitsbereich: '7', geaendert: null, gelesen: '2026-12-14T09:00:00.000Z' }, website: null, ohne_website: true },
});
