// Types for src/hub/ki-einschaetzung.mjs (verbatim copy from the Tracking Hub, see scripts/hub-sync.mjs).

export const ELEMENT_ARTEN: readonly ['tag', 'trigger', 'variable'];
export const BEREICHE: readonly ['fast', 'sst', 'google_ads', 'microsoft_ads', 'ga4', 'sonstiges'];
export const STUFEN: readonly ['kritisch', 'warnung', 'hinweis'];
export const NEU_ARTEN: readonly ['auswahl', 'variable', 'text', 'leer'];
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

export interface KiBefund {
  kennung: string;
  quelle: Quelle;
  bereich: Bereich;
  stufe: Stufe;
  was: string;
  wo: { element_art: ElementArt | 'container'; element_id: string | null; feld: string | null };
  warum: string;
  was_tun: string;
}

export interface KiVorschlag {
  kennung: string;
  befund: string | null;
  element_art: ElementArt;
  element_id: string;
  feld: string;
  alt: KiWert;
  neu: KiWert<NeuArt>;
  begruendung: string;
}

export interface Einschaetzung {
  zusammenfassung: string;
  widersprueche: { was: string; container: string; website: string }[];
  befunde: KiBefund[];
  vorschlaege: KiVorschlag[];
  von_hand: { was: string; wo: VonHandOrt; zustaendig: Zustaendig; befund: string | null }[];
}

/** Checks an answer against the fixed form: a copy with the known fields only, or the reason it is discarded. */
export function pruefeEinschaetzung(x: unknown, opt?: { mitWebsite?: boolean }): { ok: true; wert: Einschaetzung } | { ok: false; grund: string };

export function einschaetzungAnweisung(sprache?: string): string;
export function einschaetzungMaterial(aufbau: unknown, website?: unknown, wissen?: unknown): string;
