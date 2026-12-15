// Types for src/hub/ki-einschaetzung.mjs (verbatim copy from the Tracking Hub, see scripts/hub-sync.mjs).

export function vorlagenSignal(inhalt: unknown): 'unbekannt' | 'openai_ads' | 'fast_conversion' | 'fast_script';
export const ELEMENT_ARTEN: readonly ['tag', 'trigger', 'variable'];
export const BEREICHE: readonly ['fast', 'sst', 'google_ads', 'microsoft_ads', 'openai_ads', 'ga4', 'sonstiges'];
export const STUFEN: readonly ['kritisch', 'warnung', 'hinweis'];
export const NEU_ARTEN: readonly ['auswahl', 'variable', 'text', 'leer', 'trigger'];
export const QUELLEN: readonly ['container', 'website', 'beide'];
export const VON_HAND_ORTE: readonly ['website', 'cookie_tool', 'stape', 'server_container', 'sonstiges'];
export const ZUSTAENDIGE: readonly ['kunde', 'agentur', 'wir'];

export type ElementArt = (typeof ELEMENT_ARTEN)[number];
export type Bereich = (typeof BEREICHE)[number];
export type Stufe = (typeof STUFEN)[number];
export type NeuArt = (typeof NEU_ARTEN)[number];
export type Quelle = (typeof QUELLEN)[number];
export type VonHandOrt = (typeof VON_HAND_ORTE)[number];
export type Zustaendig = (typeof ZUSTAENDIGE)[number];
export type WertArt = NeuArt | 'code' | 'kennung' | 'host' | 'zahl' | 'tabelle';

/** A classified value: the value itself only as choice, variable reference, placeholder, host or small number. */
export interface Klasse {
  art: WertArt;
  wert?: string;
  variablen?: string[];
}

export interface AufbauZeile extends Klasse {
  name: string;
}

export interface AufbauFeld {
  feld: string;
  art: WertArt;
  wert?: string;
  variablen?: string[];
  zeilen?: AufbauZeile[];
}

interface Kopf {
  id: string;
  name: string;
  typ: string;
  vorlage?: string;
}

export interface AufbauTag extends Kopf {
  pausiert: boolean;
  einwilligung: { status: string; arten: string[] };
  ausloeser: string[];
  sperren: string[];
  felder: AufbauFeld[];
}

export interface AufbauTrigger extends Kopf {
  /** feld: <gruppe>:<n>, the group of the Tag Manager API v2 and the place in it, from 1 (customEventFilter:1). */
  bedingungen: { feld?: string; operator: string; links: Klasse; rechts: Klasse }[];
  felder: AufbauFeld[];
}

/** Condition groups of a trigger in the Tag Manager API v2. */
export const TRIGGER_GRUPPEN: readonly ['filter', 'customEventFilter', 'autoEventFilter'];
/** <gruppe>:<n> */
export const MUSTER_BEDINGUNG: RegExp;
/** <gruppe>:<n>:<links|operator|rechts> */
export const MUSTER_BEDINGUNG_TEIL: RegExp;
/** Firing trigger or exception of a tag: ausloeser:<trigger number> or sperren:<trigger number>, values of art trigger. */
export const MUSTER_AUSLOESER: RegExp;
/** Operators of a condition in the API v2; negated with not_ in front. */
export const TRIGGER_OPERATOREN: readonly string[];
/** Is this field name allowed in a suggestion for a trigger? The reason, or null. */
export function triggerFeldFehler(feld: string, neu: { art: string; wert: string | null } | null | undefined): string | null;

export interface AufbauVariable extends Kopf {
  felder: AufbauFeld[];
  merkmale: string[];
}

export interface Aufbau {
  container: string;
  art: 'web' | 'server';
  sprache: 'de' | 'en' | 'pl';
  stand: { version: string | null; arbeitsbereich: string | null; geaendert: string | null; gelesen: string | null };
  tags: AufbauTag[];
  trigger: AufbauTrigger[];
  variablen: AufbauVariable[];
  eingebaut: string[];
  regelbefunde: { regel: string; stufe: string; element_art: ElementArt | null; element_id: string | null; feld: string | null }[];
}

/** An ISO time or null. */
export function zeit(x: unknown): string | null;

/** An element or template name: pattern cleaning, ids to their shape, at most 80 characters. Placeholders stay. */
export function aufbauName(s: unknown): string;

/** A value under a field name as { art, wert?, variablen? }. */
export function klassifiziere(feld: unknown, wert: unknown): Klasse;

/** The structure of a container after the allowlist. Takes an object or its JSON text; null = no object, no container. */
export function bereinigeAufbau(roh: unknown): Aufbau | null;

export interface PlatzhalterKarte {
  /** Replaces every measurement and ads id in a text by its placeholder. */
  setze<T>(text: T): T;
  /** A placeholder back to its id (only in the extension). */
  zurueck<T>(text: T): T | string;
  kennt(platzhalter: string): boolean;
  groesse(): number;
}

/** Placeholders for measurement and ads ids, fixed per id in the order of first appearance. */
export function platzhalterKarte(): PlatzhalterKarte;

export const EINSCHAETZUNG_SCHEMA: Readonly<Record<string, unknown>>;

export interface KiWert<A extends string = WertArt> {
  art: A;
  wert: string | null;
}

// --- Target state (Daniel 15.12.2026, contract "Zielzustand") ------------------------------------------------------
export const ZIELZUSTAND_VERSION: string;
export const ZIELZUSTAND_PUNKTE: readonly ['consent_mode_advanced', 'enhanced_conversions', 'dynamisches_remarketing', 'haupt_conversion', 'ads_funnel', 'ga4_ereignisse', 'fast', 'sst', 'microsoft_openai_ads'];
export const STAENDE: readonly ['erfuellt', 'nicht_erfuellt', 'trifft_nicht_zu', 'unklar'];
export const ROLLEN: readonly ['kern', 'optional', 'aufraeumen'];
export const WIRKUNGEN: readonly ['hoch', 'mittel', 'gering'];
export const ANLAGE_TYPEN: readonly ['v', 'c', 'awec'];
export const ABLEHN_GRUENDE: readonly ['fachlich_falsch', 'bereits_bekannt', 'wird_behoben', 'nicht_wichtig'];
export type Punkt = (typeof ZIELZUSTAND_PUNKTE)[number];
export type PunktStand = (typeof STAENDE)[number];
export type Rolle = (typeof ROLLEN)[number];
export type Wirkung = (typeof WIRKUNGEN)[number];
export type AnlageTyp = (typeof ANLAGE_TYPEN)[number];
export type AblehnGrund = (typeof ABLEHN_GRUENDE)[number];

/** Is this variable to create allowed (type, prefix, fields, value forms, never code)? The reason, or null. */
export function anlageFehler(variable: unknown): string | null;

export interface KiBefund {
  kennung: string;
  /** The point of the target state, or null (optional providers, cleanup). */
  punkt: Punkt | null;
  rolle: Rolle;
  wirkung: Wirkung;
  quelle: Quelle;
  bereich: Bereich;
  stufe: Stufe;
  was: string;
  wo: { element_art: ElementArt | 'container'; element_id: string | null; feld: string | null };
  warum: string;
  was_tun: string;
}

/** One change of a field at an existing element (the suggestion of 14.12., now one step). */
export interface KiAenderung {
  element_art: ElementArt;
  element_id: string;
  feld: string;
  alt: KiWert;
  neu: KiWert<NeuArt>;
}
export interface KiSchrittAendern extends KiAenderung {
  art: 'aendern';
}
export interface KiSchrittAnlegen {
  art: 'variable_anlegen';
  typ: AnlageTyp;
  name: string;
  felder: { feld: string; art: 'auswahl' | 'text' | 'variable'; wert: string }[];
}
export interface NeuerTrigger {
  art: 'trigger_anlegen'; schluessel: string; typ: 'customEvent'; name: string; ereignis: string;
}
export interface NeuerTag {
  art: 'tag_anlegen'; typ: 'gaawe' | 'awct' | 'sp' | 'gclidw'; name: string; ereignis: string | null;
  ausloeser: { art: 'neu' | 'trigger'; wert: string }; felder: KiSchrittAnlegen['felder']; pausiert: true; beleg: string | null;
}
export type NeuesElement = NeuerTrigger | NeuerTag;
export type KiSchritt = KiSchrittAendern | KiSchrittAnlegen | NeuesElement;
export function triggerAnlageFehler(s: unknown): string | null;
export function tagAnlageFormFehler(s: unknown): string | null;
export function tagAnlageFehler(s: unknown, opt: {aufbau: Aufbau; ereignisseInDatenschicht?: string[]; neueTrigger: Map<string,string>}): string | null;

export interface KiVorschlag {
  kennung: string;
  befund: string;
  kurz: string;
  begruendung: string;
  schritte: KiSchritt[];
}

export interface KiVonHand {
  kennung: string;
  befund: string;
  was: string;
  schritte: string[];
  wo: VonHandOrt;
  zustaendig: Zustaendig;
}

export interface Einschaetzung {
  zusammenfassung: string;
  zielzustand: { punkt: Punkt; stand: PunktStand; grund: string }[];
  widersprueche: { was: string; container: string; website: string }[];
  befunde: KiBefund[];
  vorschlaege: KiVorschlag[];
  von_hand: KiVonHand[];
}

/** Reason of a suggestion locked by unbekanntSperren: a step this version does not know. */
export const GESPERRT_UNBEKANNT: 'schritt_unbekannt';

/** A suggestion locked by unbekanntSperren: its kennung, the first unknown step (from 1), its art when readable. */
export interface KiGesperrt {
  kennung: string;
  grund: typeof GESPERRT_UNBEKANNT;
  schritt: number;
  art: string | null;
  detail: string;
}

/**
 * Checks an answer against the fixed form: a copy with the known fields only, or the reason it is discarded.
 * unbekanntSperren (extension from 0.9.3): an unknown step locks only its suggestion (listed in gesperrt, the suggestion
 * keeps its known steps), an unknown area of a finding becomes sonstiges; the hard limits still discard the answer.
 */
export function pruefeEinschaetzung(
  x: unknown,
  opt?: { mitWebsite?: boolean; nutzerdatenInDatenschicht?: boolean | null; bereich?: string | null; unbekanntSperren?: boolean; aufbau?: Aufbau; ereignisseInDatenschicht?: string[] },
): { ok: true; wert: Einschaetzung; gesperrt?: KiGesperrt[] } | { ok: false; grund: string };

export function einschaetzungAnweisung(sprache?: string): string;
export function einschaetzungMaterial(aufbau: unknown, website?: unknown, wissen?: unknown): string;
