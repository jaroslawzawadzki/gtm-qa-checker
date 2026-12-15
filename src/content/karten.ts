// Cards of the QA tab (Daniel 15.12.2026, order "Zielzustand", part D): every finding is its own card, short, details
// only when opened. Pure logic, no DOM: which cards there are, in which order, which are open, accepted, declined or
// ignored, and how many points of the target state are met. Drawn by panel/kartenBlock.ts.
//
//   card of Claude  = a finding of the assessment with exactly one action: a suggestion (one or several steps) or a
//                     task by hand (contract: every finding has exactly one action)
//   card of a rule  = a rule suggestion T1 to T3 of the Hub (the former list with tick boxes goes up in the cards)
//
// Order: core first (findings with a point of the target state, and the rule suggestions), sorted by effect (hoch,
// mittel, gering), then by severity; inside the same rank the order of the answer stays. Optional and cleanup at the
// end, folded. Ignoring hides a card for this container state, without a verdict.
import type { Einschaetzung, KiBefund, KiVonHand, KiVorschlag, Punkt, PunktStand, Rolle, Stufe, Wirkung } from '../hub/ki-einschaetzung.mjs';
import type { VorschlagKarte } from './vorschlagAnzeige';

export type KarteClaude = {
  quelle: 'claude';
  id: string;
  befund: KiBefund;
  aktion: { art: 'vorschlag'; v: KiVorschlag } | { art: 'von_hand'; h: KiVonHand };
  rolle: Rolle;
  wirkung: Wirkung;
  stufe: Stufe;
};
export type KarteRegel = {
  quelle: 'regel';
  id: string;
  regel: VorschlagKarte;
  rolle: 'kern';
  wirkung: Wirkung;
  stufe: Stufe;
};
export type Karte = KarteClaude | KarteRegel;

const RANG_WIRKUNG: Record<Wirkung, number> = { hoch: 0, mittel: 1, gering: 2 };
const RANG_STUFE: Record<Stufe, number> = { kritisch: 0, warnung: 1, hinweis: 2 };
const STUFE_AUS_SCHWERE = { critical: 'kritisch', warning: 'warnung', info: 'hinweis' } as const;
const WIRKUNG_AUS_STUFE: Record<Stufe, Wirkung> = { kritisch: 'hoch', warnung: 'mittel', hinweis: 'gering' };

export const karteIdClaude = (befund: string): string => `c:${befund}`;
export const karteIdRegel = (vorschlagId: number): string => `r:${vorschlagId}`;

/**
 * All cards: one per finding of Claude (with its action), one per rule suggestion. A finding of Claude without an
 * action does not occur (the contract discards such an answer); should it come, it is left out rather than shown
 * without what to do.
 */
export function kartenAus(e: Einschaetzung | null, regeln: readonly VorschlagKarte[]): Karte[] {
  const karten: Karte[] = [];
  if (e) {
    const vorschlag = new Map(e.vorschlaege.map((v) => [v.befund, v]));
    const vonHand = new Map(e.von_hand.map((x) => [x.befund, x]));
    for (const b of e.befunde) {
      const v = vorschlag.get(b.kennung);
      const x = vonHand.get(b.kennung);
      const aktion = v ? ({ art: 'vorschlag', v } as const) : x ? ({ art: 'von_hand', h: x } as const) : null;
      if (!aktion) continue;
      karten.push({ quelle: 'claude', id: karteIdClaude(b.kennung), befund: b, aktion, rolle: b.rolle, wirkung: b.wirkung, stufe: b.stufe });
    }
  }
  for (const k of regeln) {
    const stufe = STUFE_AUS_SCHWERE[k.stufe];
    karten.push({ quelle: 'regel', id: karteIdRegel(k.vorschlag.vorschlag_id), regel: k, rolle: 'kern', wirkung: WIRKUNG_AUS_STUFE[stufe], stufe });
  }
  return karten;
}

/** Core first, by effect and severity (stable); optional and cleanup apart, in the same order. */
export function ordne(karten: readonly Karte[]): { kern: Karte[]; rest: Karte[] } {
  const rang = (k: Karte) => RANG_WIRKUNG[k.wirkung] * 3 + RANG_STUFE[k.stufe];
  const sortiert = karten.map((k, i) => ({ k, i })).sort((a, b) => rang(a.k) - rang(b.k) || a.i - b.i).map((x) => x.k);
  return { kern: sortiert.filter((k) => k.rolle === 'kern'), rest: sortiert.filter((k) => k.rolle !== 'kern') };
}

/**
 * "x of y points of the target state met": x = points met, y = all points minus those that do not apply. Unclear
 * counts in y and never in x (unknown is never met).
 */
export function zielzustandZahl(z: readonly { stand: PunktStand }[]): { erfuellt: number; von: number } {
  return { erfuellt: z.filter((p) => p.stand === 'erfuellt').length, von: z.filter((p) => p.stand !== 'trifft_nicht_zu').length };
}

/** The points not met (for the line under the count), in the order of the target state. */
export const offenePunkte = (z: readonly { punkt: Punkt; stand: PunktStand }[]): Punkt[] => z.filter((p) => p.stand === 'nicht_erfuellt' || p.stand === 'unklar').map((p) => p.punkt);

/** State of a card in this panel. */
export type KartenStand =
  | { art: 'offen' }
  | { art: 'vorgemerkt' }
  | { art: 'laeuft' }
  | { art: 'geschrieben' }
  | { art: 'teilweise'; text: string }
  | { art: 'fehler'; text: string }
  | { art: 'abgelehnt'; grund: string };

/**
 * Per container state (fingerprint): accepted (marked for "Umsetzen"), ignored, declined, written. A new container
 * state starts empty; ignoring holds for exactly the state it was set on.
 */
export class KartenWahl {
  private abdruck: string | null = null;
  private readonly vorgemerkt = new Set<string>();
  private readonly ignoriert = new Set<string>();
  private readonly ergebnis = new Map<string, KartenStand>();

  /** A new container state forgets everything of the old one. Returns true when it was a new state. */
  stand(abdruck: string | null, ignoriert: readonly string[] = []): boolean {
    if (abdruck === this.abdruck) return false;
    this.abdruck = abdruck;
    this.vorgemerkt.clear();
    this.ignoriert.clear();
    this.ergebnis.clear();
    for (const id of ignoriert) this.ignoriert.add(id);
    return true;
  }
  get aktuellerAbdruck(): string | null {
    return this.abdruck;
  }
  zustand(id: string): KartenStand {
    return this.ergebnis.get(id) ?? (this.vorgemerkt.has(id) ? { art: 'vorgemerkt' } : { art: 'offen' });
  }
  /** Accept marks the card for "Umsetzen"; only an open card, and only while the check program allows it. */
  vormerken(id: string, erlaubt: boolean): boolean {
    if (!erlaubt || this.ergebnis.has(id)) return false;
    this.vorgemerkt.add(id);
    return true;
  }
  zuruecknehmen(id: string): void {
    this.vorgemerkt.delete(id);
  }
  ignorieren(id: string): void {
    this.vorgemerkt.delete(id);
    this.ignoriert.add(id);
  }
  einblenden(): void {
    this.ignoriert.clear();
  }
  istIgnoriert(id: string): boolean {
    return this.ignoriert.has(id);
  }
  ignorierte(): string[] {
    return [...this.ignoriert];
  }
  setze(id: string, s: KartenStand): void {
    if (s.art !== 'vorgemerkt' && s.art !== 'offen') this.vorgemerkt.delete(id);
    if (s.art === 'offen') this.ergebnis.delete(id);
    else this.ergebnis.set(id, s);
  }
  /**
   * The cards "Umsetzen" writes now: marked, not ignored, still allowed by the check program (it runs again on every
   * draw; a card that no longer passes drops out instead of being written), in the order shown.
   */
  zuSchreiben(karten: readonly Karte[], erlaubt: (k: Karte) => boolean): Karte[] {
    return karten.filter((k) => this.vorgemerkt.has(k.id) && !this.ignoriert.has(k.id) && erlaubt(k));
  }
}
