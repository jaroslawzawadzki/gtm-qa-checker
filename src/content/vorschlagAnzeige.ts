// Suggestions of the Hub next to the immediate workspace check, without duplicate findings (plan section 3).
// Pure logic: no chrome.*, no DOM. The cards are drawn by vorschlagKarte.ts.
//
// Key against duplicates: container + rule key + fact fingerprint (the case), for a suggestion also kind + element +
// field. Four situations:
//   beide          the case is in the workspace check too: one finding, the Hub's suggestion under it
//   nur_hub        the Hub (live version) has it, the workspace no longer: grey, "already changed in the workspace,
//                  waits for publication", no Yes
//   (only workspace: a local finding as before, without a suggestion; nothing to do here)
//   wert_geaendert the field in the workspace holds another value than the Hub's "old": text only, no Yes
// Plus ohne_workspace: the check did not run on a workspace, so nothing can be compared: text only, no Yes.
import type { Finding, Severity } from '../qa/rules';
import type { Snapshot } from '../shared/types';
import { altPasst, apiTagAusSnapshot, ARTEN_MIT_JA, feldOrt, feldWert, riegel, type ApiTag, type Fall, type Vorschlag, type VorschlaegeAntwort } from '../shared/vorschlaege';
import { feldKlasse } from './detailView';

export type Lage = 'beide' | 'nur_hub' | 'wert_geaendert' | 'ohne_workspace';

/** Why a card has no Yes button (shown as text), or null when it has one. */
export type KeinJa =
  | 'nicht_frisch'
  | 'schalter_aus'
  | 'hub_sagt_nein'
  | 'art_nicht_in_liste'
  | 'entschieden'
  | 'lage'
  | 'riegel'
  | null;

export interface VorschlagKarte {
  fall: Fall;
  vorschlag: Vorschlag;
  lage: Lage;
  ja: boolean;
  keinJa: KeinJa;
  /** Old value as it is in the workspace, for display only (T1: the value itself, never sent anywhere). null = unknown. */
  altLokal: string | null;
  /** Where the card goes in the detail view: the field class <type>--<key>, 'consent', or null (summary at the top). */
  ort: string | null;
  /** Severity shown in the card header and the dot. */
  stufe: Severity;
}

/** Marker for the consent section of a tag (gtm-tag-consent-form, measured 2026-12-11). */
export const CONSENT_ORT = 'consent';

const HUB = 'hub:';

/** Is the case (rule + fingerprint) among the findings of the workspace check (shown or hidden)? */
export function fallImWorkspace(fall: Pick<Fall, 'regel_schluessel' | 'abdruck'>, findings: readonly Finding[]): boolean {
  return !!fundDesFalls(fall, findings);
}

/** The workspace finding that carries the case, or undefined. */
export function fundDesFalls(fall: Pick<Fall, 'regel_schluessel' | 'abdruck'>, findings: readonly Finding[]): Finding | undefined {
  return findings.find((f) => f.rule === HUB + fall.regel_schluessel && (f.hubTreffer ?? []).some((x) => x.abdruck === fall.abdruck));
}

/** Display text of the old value in the workspace. */
function altText(v: Vorschlag, tag: ApiTag): string | null {
  const ist = feldWert(tag, v.feld);
  if (!ist) return v.art === 'T3' ? '' : null;
  if ('wert' in ist) return ist.wert;
  return ist.consentType.length ? `${ist.consentStatus} (${ist.consentType.join(', ')})` : ist.consentStatus;
}

/** Where the card of a suggestion goes in the tag's detail view. */
export function kartenOrt(v: Pick<Vorschlag, 'feld'>, typ: string): string | null {
  const ort = feldOrt(v.feld);
  if (!ort) return null;
  if (ort.art === 'consent') return CONSENT_ORT;
  return ort.art === 'parameter' ? feldKlasse(typ, ort.key) : null;
}

/**
 * The cards for one container. findings: the workspace check (shown and hidden findings); snapshot: the data it ran
 * on (null or not a workspace = ohne_workspace).
 */
export async function ordneVorschlaege(
  antwort: VorschlaegeAntwort,
  fresh: boolean,
  findings: readonly Finding[],
  snapshot: Pick<Snapshot, 'key' | 'tags'> | null,
): Promise<VorschlagKarte[]> {
  const out: VorschlagKarte[] = [];
  const workspace = !!snapshot && snapshot.key.startsWith('workspace:');
  for (const fall of antwort.faelle) {
    const fund = fundDesFalls(fall, findings);
    const imWorkspace = !!fund;
    for (const v of fall.vorschlaege) {
      const lokal = workspace ? snapshot!.tags[v.element.id] : undefined;
      const tag = lokal && v.element.art === 'tag' ? apiTagAusSnapshot(lokal) : null;
      let lage: Lage;
      // Without the tag's parameters nothing can be compared (the check itself says "not checkable" then).
      if (!workspace || (lokal && !lokal.paramsComplete)) lage = 'ohne_workspace';
      else if (!imWorkspace || !tag) lage = 'nur_hub';
      else lage = (await altPasst(v, tag)) ? 'beide' : 'wert_geaendert';
      const keinJa: KeinJa = !fresh
        ? 'nicht_frisch'
        : !antwort.schreiben_an
          ? 'schalter_aus'
          : !ARTEN_MIT_JA.has(v.art)
            ? 'art_nicht_in_liste'
            : !v.ja_erlaubt
              ? 'hub_sagt_nein'
              : v.zustand !== 'offen'
                ? 'entschieden'
                : lage !== 'beide'
                  ? 'lage'
                  : riegel(v, tag ?? undefined)
                    ? 'riegel'
                    : null;
      out.push({
        fall,
        vorschlag: v,
        lage,
        ja: keinJa === null,
        keinJa,
        altLokal: tag && (lage === 'beide' || lage === 'wert_geaendert') ? altText(v, tag) : null,
        // Colour of the workspace finding; without one (only in the Hub) a warning, never more.
        stufe: fund?.severity ?? 'warning',
        ort: kartenOrt(v, lokal?.type ?? v.element.typ),
      });
    }
  }
  return out;
}

/** A decision made here in this tab (kept for the session, so the card still says it after GTM reloads). */
export interface LokalerStand {
  art: 'ja' | 'nein';
  zeit: number;
}

export type Etikett = 'angenommen' | 'abgelehnt' | 'wartet' | 'vorschlag' | 'hinweis';

/**
 * State label of a card in the panel. "angenommen" only after the write went through (local) or when the Hub says
 * ja (the extension sends ja only after a successful write). A card without Yes is "nur Hinweis".
 */
export function etikett(k: Pick<VorschlagKarte, 'vorschlag' | 'lage' | 'ja'>, lokal: LokalerStand | null): Etikett {
  const art = lokal?.art ?? (k.vorschlag.zustand === 'offen' ? null : k.vorschlag.zustand);
  if (art === 'ja') return 'angenommen';
  if (art === 'nein') return 'abgelehnt';
  if (k.lage === 'nur_hub') return 'wartet';
  return k.ja ? 'vorschlag' : 'hinweis';
}

/** Panel order: Yes possible first, then text only, then waiting, then decided; the Hub's order within. */
export function kartenReihenfolge(karten: readonly VorschlagKarte[], lokal: (id: number) => LokalerStand | null): VorschlagKarte[] {
  const rang: Record<Etikett, number> = { vorschlag: 0, hinweis: 1, wartet: 2, angenommen: 3, abgelehnt: 4 };
  return karten
    .map((k, i) => ({ k, i, r: rang[etikett(k, lokal(k.vorschlag.vorschlag_id))] }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.k);
}

/** The parts of the evidence line that are true, in a fixed order. Nothing true = empty (no line at all). */
export function belegTeile(beleg: Vorschlag['beleg']): ('skeptiker' | 'onsite' | 'datum')[] {
  const out: ('skeptiker' | 'onsite' | 'datum')[] = [];
  if (beleg.skeptiker === true) out.push('skeptiker');
  if (beleg.onsite === true) out.push('onsite');
  if (out.length && beleg.datum) out.push('datum');
  return out;
}

/** Cards of one element (detail view), in the Hub's order. */
export function kartenFuer(karten: readonly VorschlagKarte[], kind: string, id: string): VorschlagKarte[] {
  return karten.filter((k) => k.vorschlag.element.art === kind && k.vorschlag.element.id === id);
}
