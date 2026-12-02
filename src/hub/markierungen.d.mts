// Types for src/hub/markierungen.mjs (verbatim copy from the Tracking Hub, see scripts/hub-sync.mjs).

/** A marking the Hub returns for a container: a human verdict ("urteil") or a released exception ("ausnahme"). */
export interface HubMarkierung {
  art: 'urteil' | 'ausnahme';
  regel: string;
  abdruck: string;
  wer: string;
  wann: string | null;
  warum: string;
  bis?: string | null;
  von_freigeber?: boolean;
}

/** Arguments of public.agenten_markierung_melden. */
export interface HubMeldung {
  p_container: string;
  p_regel: string;
  p_abdruecke: string[];
  p_ergebnis: 'widerlegt' | 'bestaetigt';
  p_begruendung: string;
  p_markierung_id: string;
  p_details: { herkunft: string; regel_version: number | null; tag_ids: string[] };
}

export interface HubVerdeckt {
  abdruck: string;
  art: string;
  wer: string;
  wann: string | null;
  warum: string;
  bis: string | null;
}

export function abdruckAus(teile: unknown): string;
/** Hub key of a rule: Hub rules keep theirs (container.…), extension rules get the prefix "extension.". */
export function regelSchluessel(regel: string): string;
export function abdrueckeAus(input: {
  regel: string;
  treffer?: { tag_id: string | null; abdruck: string }[] | null;
  schluessel?: string;
  /** werte: the values the rule relies on for this element; part of the fingerprint. */
  elemente?: { kind: string; id: string; werte?: unknown }[];
  nurTags?: string[] | null;
  werte?: unknown;
}): string[];
export function markierungsKennung(zeit: number, zufall: string): string;
export function meldung(input: {
  container: string;
  regel: string;
  abdruecke: string[];
  ergebnis: 'widerlegt' | 'bestaetigt';
  begruendung?: string;
  kennung: string;
  tagIds?: string[];
  regelVersion?: number | null;
  herkunft?: string;
}): HubMeldung;
export function verdecktVon(markierungen: HubMarkierung[], regel: string, abdruck: string, opt?: { kritisch?: boolean }): HubMarkierung | null;
export function teile(markierungen: HubMarkierung[], regel: string, abdruecke: string[], opt?: { kritisch?: boolean }): { sichtbar: string[]; verdeckt: HubVerdeckt[] };
export const REGELVORSCHLAG_SCHWELLE: { shops: number; personen: number; tage: number };
