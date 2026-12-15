// Suggestions from the Tracking Hub (contract vertrag-vorschlaege.md, Daniel 2026-12-11): the Hub names one field at
// one tag, the old value and the new one. This file is pure logic (no chrome.*, no DOM) and is used by the content
// script (cards, dedup with the immediate workspace check) and by the service worker (the write module).
//
// Change kinds with a Yes button: T1 remove a test id, T2 remove extra consent from FAST, T3 order id on the Ads
// purchase tag. Everything else is text only. Never a Custom HTML tag, never a parameter html or javascript, never a
// variable (so never Custom JavaScript), exactly one field at exactly one tag.
//
// T1: the Hub never stores the value of a test id, only its length and the sha256 of the exact value. The value is
// read from the workspace here and shown only locally; it never goes to the Hub.

/** The change kinds that may get a Yes button (start list, Daniel 2026-12-11). T4 is not built. */
export const ARTEN_MIT_JA: ReadonlySet<string> = new Set(['T1', 'T2', 'T3']);

export interface VorschlagElement {
  art: string;
  id: string;
  name: string;
  typ: string;
}

export interface Vorschlag {
  vorschlag_id: number;
  art: string;
  element: VorschlagElement;
  feld: string;
  alt: unknown;
  neu: unknown;
  /** One sentence from the Hub template (title of the card). */
  titel: string;
  /** Short text from the Hub template, what and why. */
  text: string;
  /** Evidence: only what is true is shown; nothing true = no evidence line. */
  beleg: { skeptiker: boolean; onsite: boolean; datum: string | null };
  ja_erlaubt: boolean;
  grund_kein_ja: string | null;
  zustand: 'offen' | 'ja' | 'nein';
}

export interface Fall {
  fall_id: number;
  regel_schluessel: string;
  abdruck: string;
  version_id: string | null;
  vorschlaege: Vorschlag[];
}

export interface Website {
  host: string | null;
  quelle: string | null;
  stufe: number | null;
  datum: string | null;
}

export interface Einzeltest {
  erlaubt: boolean;
  grund: string | null;
  heute_rest: number | null;
}

/** Answer of agenten_geraet_vorschlaege_lesen. */
export interface VorschlaegeAntwort {
  schreiben_an: boolean;
  /**
   * Writing suggestions of Claude (Hub contract 14.12.2026): true only when extension_schreiben AND
   * extension_ki_schreiben are on. A Hub without the field (older one) means false.
   */
  ki_schreiben: boolean;
  ki_element_anlegen?: boolean;
  regelstand: string;
  faelle: Fall[];
  website: Website;
  einzeltest: Einzeltest;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const textOderNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const zahl = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null);

/** An empty answer: nothing to show, no Yes, no write. */
export const LEERE_ANTWORT: VorschlaegeAntwort = {
  schreiben_an: false,
  ki_schreiben: false,
  regelstand: '',
  faelle: [],
  website: { host: null, quelle: null, stufe: null, datum: null },
  einzeltest: { erlaubt: false, grund: null, heute_rest: null },
};

/**
 * Reads the Hub answer defensively. Anything that grants something (schreiben_an, ki_schreiben, ja_erlaubt, einzeltest.erlaubt) is
 * true only when the Hub sent exactly true. A suggestion without an id, kind, element or field is dropped.
 */
export function leseAntwort(raw: unknown): VorschlaegeAntwort {
  if (!isObj(raw)) return LEERE_ANTWORT;
  const faelle: Fall[] = [];
  for (const f of Array.isArray(raw.faelle) ? raw.faelle : []) {
    if (!isObj(f)) continue;
    const fallId = zahl(f.fall_id);
    if (fallId === null) continue;
    const vorschlaege: Vorschlag[] = [];
    for (const v of Array.isArray(f.vorschlaege) ? f.vorschlaege : []) {
      if (!isObj(v) || !isObj(v.element)) continue;
      const id = zahl(v.vorschlag_id);
      const el = v.element;
      if (id === null || !text(v.art) || !text(v.feld) || !text(el.id)) continue;
      const zustand = v.zustand === 'ja' || v.zustand === 'nein' ? v.zustand : 'offen';
      const b = isObj(v.beleg) ? v.beleg : {};
      const datum = typeof b.datum === 'string' && /^\d{4}-\d{2}-\d{2}/.test(b.datum) ? b.datum.slice(0, 10) : null;
      vorschlaege.push({
        vorschlag_id: id,
        art: text(v.art),
        element: { art: text(el.art), id: text(el.id), name: text(el.name), typ: text(el.typ) },
        feld: text(v.feld),
        alt: v.alt ?? null,
        neu: v.neu ?? null,
        titel: text(v.titel),
        text: text(v.text),
        beleg: { skeptiker: b.skeptiker === true, onsite: b.onsite === true, datum },
        ja_erlaubt: v.ja_erlaubt === true,
        grund_kein_ja: textOderNull(v.grund_kein_ja),
        zustand,
      });
    }
    faelle.push({ fall_id: fallId, regel_schluessel: text(f.regel_schluessel), abdruck: text(f.abdruck), version_id: textOderNull(f.version_id), vorschlaege });
  }
  const w = isObj(raw.website) ? raw.website : {};
  const e = isObj(raw.einzeltest) ? raw.einzeltest : {};
  return {
    schreiben_an: raw.schreiben_an === true,
    ki_schreiben: raw.ki_schreiben === true,
    ...(raw.ki_element_anlegen === true ? { ki_element_anlegen: true } : {}),
    regelstand: text(raw.regelstand),
    faelle,
    website: { host: textOderNull(w.host), quelle: textOderNull(w.quelle), stufe: zahl(w.stufe), datum: textOderNull(w.datum) },
    einzeltest: { erlaubt: e.erlaubt === true, grund: textOderNull(e.grund), heute_rest: zahl(e.heute_rest) },
  };
}

// --- tags in the shape of the Tag Manager API v2 ------------------------------------------------------------------

export interface ApiParam {
  type?: string;
  key?: string;
  value?: string;
  list?: ApiParam[];
  map?: ApiParam[];
}

export interface ApiTag {
  tagId?: string;
  name?: string;
  type?: string;
  fingerprint?: string;
  parameter?: ApiParam[];
  consentSettings?: { consentStatus?: string; consentType?: ApiParam };
  [key: string]: unknown;
}

/** The parts of a local snapshot tag the comparison needs (src/shared/types.ts GtmTag). */
export interface LokalerTag {
  id: string;
  name: string;
  type: string;
  parameters: ApiParam[];
  consent?: { status: string; types: string[] };
}

/** A local snapshot tag in the API shape, for the same field reader as the API answer. */
export function apiTagAusSnapshot(t: LokalerTag): ApiTag {
  return {
    tagId: t.id,
    name: t.name,
    type: t.type,
    parameter: t.parameters,
    consentSettings: t.consent
      ? { consentStatus: t.consent.status, consentType: { type: 'list', list: t.consent.types.map((value) => ({ type: 'template', value })) } }
      : undefined,
  };
}

/** Settings tables where the Hub rule finds debug_mode (container-regeln.mjs, SETTINGS_TABELLEN). */
const TABELLEN = new Set(['configSettingsTable', 'eventSettingsTable']);
const TEST_SCHLUESSEL = /^(testid|testeventcode|testcode)$/i;
const CONSENT_FELD = 'consentSettings.consentStatus';
const ORDER_FELD = 'orderId';
/** Parameter keys that hold code. Never written, whatever the kind says. */
const CODE_FELD = /^(html|javascript)$/i;
/** Tag types that are code. Never written. */
const CODE_TYP = /^(html|jsm)$/i;

/** Which field a suggestion names: a plain parameter, a row of a settings table, or the consent setting. */
export type FeldOrt = { art: 'parameter'; key: string } | { art: 'zeile'; tabelle: string; name: string } | { art: 'consent' };

export function feldOrt(feld: string): FeldOrt | null {
  if (feld === CONSENT_FELD) return { art: 'consent' };
  const z = /^(\w+):(\w+)$/.exec(feld);
  if (z) return TABELLEN.has(z[1]) ? { art: 'zeile', tabelle: z[1], name: z[2] } : null;
  return /^\w+$/.test(feld) ? { art: 'parameter', key: feld } : null;
}

const zeilenName = (row: ApiParam): string | undefined => row.map?.find((m) => m.key === 'parameter')?.value;
const zeilenWert = (row: ApiParam): string | undefined => row.map?.find((m) => m.key === 'parameterValue')?.value;

/** The value of the field in a tag. undefined = the field is not there. */
export function feldWert(tag: ApiTag, feld: string): { wert: string } | { consentStatus: string; consentType: string[] } | undefined {
  const ort = feldOrt(feld);
  if (!ort) return undefined;
  if (ort.art === 'consent') {
    const c = tag.consentSettings;
    if (!c) return { consentStatus: 'notSet', consentType: [] };
    return { consentStatus: c.consentStatus ?? 'notSet', consentType: (c.consentType?.list ?? []).map((x) => x.value ?? '').filter(Boolean) };
  }
  if (ort.art === 'parameter') {
    const p = (tag.parameter ?? []).find((x) => x.key === ort.key);
    return p && p.value !== undefined ? { wert: p.value } : undefined;
  }
  const tab = (tag.parameter ?? []).find((x) => x.key === ort.tabelle);
  const row = (tab?.list ?? []).find((r) => zeilenName(r) === ort.name);
  const w = row ? zeilenWert(row) : undefined;
  return w !== undefined ? { wert: w } : undefined;
}

/**
 * Why this suggestion may never be written, or null. Checked before anything is fetched (with the Hub's element) and
 * again on the tag the API returns. Hard bolts of the contract: only T1 to T3, only a tag, never code, only the field
 * shape that belongs to the kind.
 */
export function riegel(v: Pick<Vorschlag, 'art' | 'element' | 'feld'>, tag?: ApiTag): string | null {
  if (!ARTEN_MIT_JA.has(v.art)) return 'art_nicht_in_liste';
  if (v.element.art !== 'tag') return 'nur_tags';
  if (!/^\d+$/.test(v.element.id)) return 'element_id';
  const typ = tag ? tag.type ?? '' : v.element.typ;
  if (!typ || CODE_TYP.test(typ) || CODE_TYP.test(v.element.typ)) return 'code_tag';
  const ort = feldOrt(v.feld);
  if (!ort) return 'feld_form';
  const key = ort.art === 'parameter' ? ort.key : ort.art === 'zeile' ? ort.name : '';
  if (CODE_FELD.test(key) || CODE_FELD.test(v.feld)) return 'code_feld';
  if (v.art === 'T1' && !(ort.art === 'parameter' ? TEST_SCHLUESSEL.test(ort.key) : ort.art === 'zeile' && ort.name === 'debug_mode')) return 'feld_passt_nicht_zur_art';
  if (v.art === 'T2' && ort.art !== 'consent') return 'feld_passt_nicht_zur_art';
  if (v.art === 'T3' && !(ort.art === 'parameter' && ort.key === ORDER_FELD)) return 'feld_passt_nicht_zur_art';
  if (tag && tag.tagId !== undefined && String(tag.tagId) !== v.element.id) return 'anderes_element';
  return null;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const gleicheListe = (a: string[], b: string[]): boolean => {
  const x = [...a].sort();
  const y = [...b].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/**
 * Does the tag still hold the old value the Hub names? T1 by length and sha256 of the exact value, T2 by consent
 * status and types, T3 by an empty or missing order id. Anything else: no.
 */
export async function altPasst(v: Pick<Vorschlag, 'art' | 'feld' | 'alt'>, tag: ApiTag): Promise<boolean> {
  const alt = isObj(v.alt) ? v.alt : null;
  if (!alt) return false;
  const ist = feldWert(tag, v.feld);
  if (v.art === 'T1') {
    if (!ist || !('wert' in ist) || typeof alt.abdruck !== 'string' || typeof alt.laenge !== 'number') return false;
    return ist.wert.length === alt.laenge && (await sha256Hex(ist.wert)) === alt.abdruck.toLowerCase();
  }
  if (v.art === 'T2') {
    if (!ist || !('consentStatus' in ist) || typeof alt.consentStatus !== 'string') return false;
    const typen = Array.isArray(alt.consentType) ? alt.consentType.map(text) : [];
    return ist.consentStatus === alt.consentStatus && gleicheListe(ist.consentType, typen);
  }
  if (v.art === 'T3') {
    if (alt.wert !== '') return false;
    return ist === undefined || ('wert' in ist && ist.wert === '');
  }
  return false;
}

const VARIABLE = /^\{\{[^{}]+\}\}$/;

/**
 * The tag with exactly the one field changed (deep copy; the input stays as it is), or null when the new value is not
 * one the kind allows: T1 empty value or the table row removed, T2 notNeeded without types, T3 one variable reference.
 */
export function neuSetzen(v: Pick<Vorschlag, 'art' | 'feld' | 'neu'>, tag: ApiTag): ApiTag | null {
  const neu = isObj(v.neu) ? v.neu : null;
  const ort = feldOrt(v.feld);
  if (!neu || !ort) return null;
  const out = JSON.parse(JSON.stringify(tag)) as ApiTag;
  if (v.art === 'T1') {
    if (neu.entfernen !== true) return null;
    if (ort.art === 'parameter') {
      const p = (out.parameter ?? []).find((x) => x.key === ort.key);
      if (!p) return null;
      p.value = '';
      return out;
    }
    if (ort.art === 'zeile') {
      const tab = (out.parameter ?? []).find((x) => x.key === ort.tabelle);
      if (!tab?.list) return null;
      const rest = tab.list.filter((r) => zeilenName(r) !== ort.name);
      if (rest.length === tab.list.length) return null;
      tab.list = rest;
      return out;
    }
    return null;
  }
  if (v.art === 'T2') {
    if (ort.art !== 'consent' || neu.consentStatus !== 'notNeeded') return null;
    out.consentSettings = { consentStatus: 'notNeeded' };
    return out;
  }
  if (v.art === 'T3') {
    if (ort.art !== 'parameter' || typeof neu.wert !== 'string' || !VARIABLE.test(neu.wert)) return null;
    out.parameter = [...(out.parameter ?? [])];
    const i = out.parameter.findIndex((x) => x.key === ort.key);
    const p: ApiParam = { type: 'template', key: ort.key, value: neu.wert };
    if (i >= 0) out.parameter[i] = { ...out.parameter[i], value: neu.wert, type: out.parameter[i].type ?? 'template' };
    else out.parameter.push(p);
    return out;
  }
  return null;
}

/**
 * Exactly the one field changed between two tags, nothing else: every other top-level property and every other
 * parameter is equal, and the named field differs.
 */
export function nurEinFeld(vorher: ApiTag, nachher: ApiTag, feld: string): boolean {
  const ort = feldOrt(feld);
  if (!ort) return false;
  const schluessel = new Set([...Object.keys(vorher), ...Object.keys(nachher)]);
  for (const k of schluessel) {
    if (k === 'parameter' || k === 'consentSettings') continue;
    if (JSON.stringify(vorher[k]) !== JSON.stringify(nachher[k])) return false;
  }
  const key = ort.art === 'parameter' ? ort.key : ort.art === 'zeile' ? ort.tabelle : null;
  const params = (t: ApiTag) => new Map((t.parameter ?? []).map((p) => [p.key ?? '', JSON.stringify(p)]));
  const a = params(vorher);
  const b = params(nachher);
  let anders = 0;
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    if (a.get(k) === b.get(k)) continue;
    if (k !== key) return false;
    anders++;
  }
  const consentAnders = JSON.stringify(vorher.consentSettings ?? null) !== JSON.stringify(nachher.consentSettings ?? null);
  return ort.art === 'consent' ? anders === 0 && consentAnders : anders === 1 && !consentAnders;
}

/** After writing: does the tag now hold the new value? */
export function neuIstDa(v: Pick<Vorschlag, 'art' | 'feld' | 'neu'>, tag: ApiTag): boolean {
  const ist = feldWert(tag, v.feld);
  const neu = isObj(v.neu) ? v.neu : {};
  const ort = feldOrt(v.feld);
  if (v.art === 'T1') return ort?.art === 'zeile' ? ist === undefined : ist === undefined || ('wert' in ist && ist.wert === '');
  if (v.art === 'T2') return !!ist && 'consentStatus' in ist && ist.consentStatus === 'notNeeded';
  if (v.art === 'T3') return !!ist && 'wert' in ist && ist.wert === neu.wert;
  return false;
}

/**
 * What goes into the Hub protocol as old and new. T1: only length and fingerprint as the Hub sent them, never the
 * value. Other kinds: the Hub's own old and new.
 */
export function protokollWerte(v: Pick<Vorschlag, 'art' | 'alt' | 'neu'>): { alt: unknown; neu: unknown } {
  if (v.art === 'T1') {
    const alt = isObj(v.alt) ? v.alt : {};
    return { alt: { laenge: alt.laenge ?? null, abdruck: alt.abdruck ?? null }, neu: { entfernen: true } };
  }
  return { alt: v.alt, neu: v.neu };
}
