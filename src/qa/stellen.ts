// The exact place of a finding: element, section, field and value, plus the triggers and variables the value or the
// finding depends on (Daniel, 2026-12-03, "genaue Stelle").
//
// Values: only what the container itself holds, i.e. variable names ({{…}}) and fixed text. Never a value from the
// preview or from a visitor's dataLayer. Fixed text is masked (e-mail, phone number, hash), test codes show only their
// length, code (Custom HTML / JavaScript) is never shown.
import type { GtmEntity, Snapshot } from '../shared/types';
import { defineMessages } from '../i18n';
import type { EntityRef } from './rules';

/** Fixed section ids. The GTM editor labels are translated, so the ids are ours and get a label in EN, DE and PL. */
export type Abschnitt =
  | 'event'
  | 'eventParameters'
  | 'userProperties'
  | 'tagId'
  | 'configSettings'
  | 'sharedEventSettings'
  | 'conversion'
  | 'eventData'
  | 'userData'
  | 'consent'
  | 'triggering';

export interface Stelle {
  /** The element that holds the field. */
  entity: EntityRef;
  /** Section in the element's editor; '' when the table below does not know it (never guessed). */
  abschnitt: Abschnitt | '';
  /** Path of the field in the element's parameters (e.g. eventSettingsTable[email]); '' = the element as a whole. */
  feld: string;
  /** Value as configured, masked. null = the field is missing or empty. undefined = no value to show. */
  wert?: string | null;
  /** Test codes: only the length of the value, never the value. */
  laenge?: number;
  /** Triggers and variables the value or the finding depends on (clickable in the panel). */
  ursache: EntityRef[];
}

const l = defineMessages({
  en: {
    event: 'Event name', eventParameters: 'Event parameters', userProperties: 'User properties', tagId: 'Tag ID',
    configSettings: 'Configuration settings', sharedEventSettings: 'Shared event settings', conversion: 'Conversion',
    eventData: 'Event data', userData: 'User data', consent: 'Consent settings', triggering: 'Triggering',
  },
  de: {
    event: 'Ereignisname', eventParameters: 'Ereignisparameter', userProperties: 'Nutzereigenschaften', tagId: 'Tag-ID',
    configSettings: 'Konfigurationseinstellungen', sharedEventSettings: 'Gemeinsame Ereigniseinstellungen', conversion: 'Conversion',
    eventData: 'Ereignisdaten', userData: 'Nutzerdaten', consent: 'Einwilligungseinstellungen', triggering: 'Trigger',
  },
  pl: {
    event: 'Nazwa zdarzenia', eventParameters: 'Parametry zdarzenia', userProperties: 'Właściwości użytkownika', tagId: 'Identyfikator tagu',
    configSettings: 'Ustawienia konfiguracji', sharedEventSettings: 'Wspólne ustawienia zdarzeń', conversion: 'Konwersja',
    eventData: 'Dane zdarzenia', userData: 'Dane użytkownika', consent: 'Ustawienia zgody', triggering: 'Reguły',
  },
});

/** Label of a section in the active language. */
export const abschnittLabel = (a: Abschnitt): string => l(a);

/**
 * Tag type + parameter path -> section. Only combinations read from real tags; everything else stays '' (unknown).
 * consentSettings and the trigger lists are not parameters, but every tag has them in the same place.
 */
const TABELLE: [RegExp, RegExp, Abschnitt][] = [
  [/^gaawe$/, /^eventName$/, 'event'],
  [/^gaawe$/, /^(eventSettingsTable|eventSettingsVariable|eventParameters)\b/, 'eventParameters'],
  [/^gaawe$/, /^userProperties\b/, 'userProperties'],
  [/^gaawe$/, /^measurementIdOverride$/, 'tagId'],
  [/^googtag$/, /^tagId$/, 'tagId'],
  [/^googtag$/, /^(configSettingsTable|configSettingsVariable)\b/, 'configSettings'],
  [/^googtag$/, /^(eventSettingsTable|eventSettingsVariable)\b/, 'sharedEventSettings'],
  [/^(awct|sp|awud)$/, /^(conversionId|conversionLabel|conversionValue|orderId|currencyCode)$/, 'conversion'],
  // Stape Data Tag and similar templates: custom_data / user_data lists.
  [/^cvt_/, /^custom_data\b/, 'eventData'],
  [/^cvt_/, /^user_data\b/, 'userData'],
  [/./, /^consentSettings$/, 'consent'],
  [/./, /^(firingTriggerId|blockingTriggerId)$/, 'triggering'],
];

export function abschnittVon(type: string, feld: string): Abschnitt | '' {
  return TABELLE.find(([typ, pfad]) => typ.test(type) && pfad.test(feld))?.[2] ?? '';
}

/** Short field name for display: the row name of a table (eventSettingsTable[email] -> email), else the last key. */
export function feldName(feld: string): string {
  return /\[([^\]]+)\]$/.exec(feld)?.[1] ?? feld.split('.').pop() ?? feld;
}

const TEST_FELD = /^(testid|testeventcode|testcode)$/;
const CODE_FELD = /^(html|javascript|code|script)$/;
const REF = /(\{\{[^{}]+\}\})/;
const MAX_WERT = 120;

/**
 * A configured value as it may be shown. Variable references stay; in fixed text e-mail addresses, phone numbers and
 * hashes are replaced. Test codes become their length, code is not shown at all.
 */
export function zeigeWert(feld: string, wert: string | null | undefined): Pick<Stelle, 'wert' | 'laenge'> {
  if (wert === null || wert === undefined || wert.trim() === '') return { wert: null };
  const name = feldName(feld).toLowerCase().replace(/[_\s-]/g, '');
  if (TEST_FELD.test(name)) return { laenge: wert.length };
  if (CODE_FELD.test(name)) return {};
  const masked = wert
    .split(REF)
    .map((part) =>
      REF.test(part)
        ? part
        : part
            .replace(/[^\s@<>"'(),;]+@[^\s@<>"'(),;]+\.[a-z]{2,}/gi, '[e-mail]')
            .replace(/\b[a-f0-9]{32,}\b/gi, '[hash]')
            // A phone number starts with + or 0; a conversion id (first digit 1 to 9) stays readable.
            .replace(/(^|[^\w])((\+|0)\d[\d\s\-/().]{6,}\d)/g, '$1[number]'),
    )
    .join('');
  return { wert: masked.length > MAX_WERT ? `${masked.slice(0, MAX_WERT)}…` : masked };
}

const ref = (e: GtmEntity): EntityRef => ({ kind: e.kind, id: e.id, name: e.name });

/** User variables named in a value ({{name}}), and the variables they lead to (via chain). Built-ins have no page. */
export function variablenIn(snap: Snapshot, wert: string | null | undefined, via: string[] = []): EntityRef[] {
  const names = [...(wert ?? '').matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1]);
  const all = Object.values(snap.variables);
  const out: EntityRef[] = [];
  for (const name of [...names, ...via]) {
    const v = all.find((x) => x.name === name);
    if (v && !out.some((x) => x.id === v.id)) out.push(ref(v));
  }
  return out;
}

/** GTM's built-in triggers (All Pages, Consent Initialization, …) have ids from here up and no page of their own. */
export const EINGEBAUT_AB = 2147479553;
const EINGEBAUT_NAME: Record<string, string> = { 2147479553: 'All Pages', 2147479572: 'Consent Initialization', 2147479573: 'Initialization' };

/** The firing triggers of a tag (blocking ones too when asked). */
export function ausloeserVon(snap: Snapshot, tagId: string, mitSperren = false): EntityRef[] {
  const tag = snap.tags[tagId];
  if (!tag) return [];
  return [...tag.firingTriggerIds, ...(mitSperren ? tag.blockingTriggerIds : [])].map((id) => {
    const tr = snap.triggers[id];
    return tr ? ref(tr) : { kind: 'trigger' as const, id, name: EINGEBAUT_NAME[id] ?? `#${id}` };
  });
}

/** One place: element + field (+ value as configured). Variables in the value become the cause. */
export function stelle(snap: Snapshot, entity: EntityRef, feld: string, wert?: string | null, ursache: EntityRef[] = []): Stelle {
  const type = entity.kind === 'tag' ? snap.tags[entity.id]?.type ?? '' : entity.kind === 'variable' ? snap.variables[entity.id]?.type ?? '' : '';
  const shown = wert === undefined ? {} : zeigeWert(feld, wert);
  const causes = [...ursache];
  for (const v of variablenIn(snap, wert)) if (!causes.some((x) => x.kind === v.kind && x.id === v.id)) causes.push(v);
  return { entity, abschnitt: entity.kind === 'tag' ? abschnittVon(type, feld) : '', feld, ...shown, ursache: causes };
}

type Felder = Record<string, unknown>;
const str = (x: unknown): string | null => (typeof x === 'string' ? x : null);
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : []);

/**
 * Places of one Hub rule hit, from the fields the Hub rule records (treffer.felder). The Hub rule file is not changed:
 * what it does not record is not shown. The conversion id is shown by its form only, as the Hub stores it.
 */
export function hubStellen(snap: Snapshot, entity: EntityRef, felder: Felder): Stelle[] {
  const out: Stelle[] = [];
  const ueber = str(felder.ueber);
  const via = ueber ? variablenIn(snap, `{{${ueber}}}`) : [];
  const trigger = () => (entity.id ? ausloeserVon(snap, entity.id, true) : []);
  // Test code: field and length only.
  if (typeof felder.zeichen === 'number' && str(felder.feld)) out.push({ ...stelle(snap, entity, str(felder.feld)!, undefined, via), laenge: felder.zeichen });
  // debug_mode in a settings table.
  else if (str(felder.feld) && str(felder.tabelle)) out.push(stelle(snap, entity, `${felder.tabelle}[${felder.feld}]`, 'true'));
  // Conversion id that is not a number: its form, never the value.
  if (str(felder.form)) out.push({ ...stelle(snap, entity, 'conversionId', undefined, via), wert: felder.form === 'leer' ? null : str(felder.form) });
  // Customer data fields (names from the Hub rule; the switch entries name the parameter).
  for (const f of strs(felder.felder)) out.push(stelle(snap, entity, f.startsWith('schalter:') ? f.slice('schalter:'.length) : f));
  // Consent signals set to granted.
  for (const s of strs(felder.signale)) out.push(stelle(snap, entity, s, 'granted'));
  // Purchase in browser and server: the id that is missing in the browser tag.
  if (felder.web_event_id === false) out.push(stelle(snap, entity, 'eventId', null, trigger()));
  if (felder.web_order_id === false) out.push(stelle(snap, entity, 'orderId', null, trigger()));
  // Several purchase tags in the server: the client the tag hangs on, through its trigger.
  if (Array.isArray(felder.clients)) out.push({ ...stelle(snap, entity, 'firingTriggerId', undefined, trigger()), feld: 'Client Name', abschnitt: 'triggering', wert: strs(felder.clients).join(', ') });
  // Consent setting of the tag: missing, or what it requires.
  if (felder.consent !== undefined) {
    const c = felder.consent;
    const wert = c === 'nicht gesetzt' ? null : Array.isArray(c) ? strs(c).join(', ') : str(c);
    out.push({ ...stelle(snap, entity, 'consentSettings', undefined, trigger()), wert });
  }
  return out;
}
