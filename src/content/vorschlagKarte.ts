// One card per suggestion of the Hub, after Daniel's mockup of 2026-12-11 (mockup-1-vorschlag-am-feld.png):
//   small header "WARNUNG · VORSCHLAG AUS DEM HUB · FALL #n", a one-sentence title, the Hub's two sentences (problem,
//   consequence), old struck through in red -> new in green, a small evidence line (only what is true, else no line),
//   "Ja, im Arbeitsbereich anlegen" (filled) and "Nein, falscher Ansatz" (outline).
// Text only, without Yes: rule not released, kind not on the list, suggestion incomplete, value in the workspace not
// the Hub's old value (and every other reason in vorschlagAnzeige.ts).
// After a decision: Yes = "Im Arbeitsbereich angelegt" with the time; No = a short reason, then "abgelehnt"; a write
// error keeps the card open with one sentence and shows nothing as accepted.
// Variant "kompakt" is the open row in the panel: element and label, title, old -> new, Ja / Nein, "am Feld zeigen".
// Strings from the Hub and the container are always text nodes.
import { defineMessages, getLang, LOCALE } from '../i18n';
import { SCHREIBTEIL } from '../shared/fassung';
import { grundText, NEIN_GRUENDE, type NeinGrund } from '../shared/hubSync';
import { belegTeile, etikett, type Etikett, type LokalerStand, type VorschlagKarte } from './vorschlagAnzeige';
import { h } from './panel/dom';

export const tk = defineMessages({
  en: {
    critical: 'Critical',
    warning: 'Warning',
    info: 'Info',
    kopf: '{stufe} · Suggestion from the Hub · case #{n}',
    T1: 'Remove the test id',
    T2: 'FAST: remove the extra consent',
    T3: 'Order id on the Ads purchase tag',
    andere: 'Suggestion',
    leer: '(empty)',
    zeileWeg: '(row removed)',
    laenge: '{n} characters, value only in the workspace',
    unbekannt: '[?]',
    ja: 'Yes, create in the workspace',
    nein: 'No, wrong approach',
    jaKurz: 'Yes',
    neinKurz: 'No',
    amFeld: 'show at the field',
    neinSenden: 'Send',
    grund: 'Reason',
    freitext: 'Short note (optional)',
    kein_fehler: 'Not an error',
    vorschlag_falsch: 'Wrong approach',
    kunde_entscheidet: 'The client decides',
    spaeter: 'Later',
    anderer_grund: 'Other reason',
    skeptiker: 'Cross-checked by the Skeptic',
    onsite: 'confirmed onsite',
    nurHub: 'Already changed in the workspace, waits for publication.',
    wertGeaendert: 'The value has changed. Text only.',
    ohneWorkspace: 'Check the workspace to compare. Text only.',
    nicht_frisch: 'Hub not reachable: last known state, no Yes.',
    schalter_aus: 'Writing is switched off in the Hub. Text only.',
    regel_nicht_freigegeben: 'The rule is not released yet. Text only.',
    art_nicht_in_liste: 'This kind of change is not on the list. Text only.',
    unvollstaendig: 'The suggestion is incomplete. Text only.',
    hub_sagt_nein: 'The Hub allows no Yes. Text only.',
    riegel: 'Blocked by a safety rule of the extension. Text only.',
    oauth: 'Writing is not set up yet: the OAuth client is missing.',
    nurLesen: 'View only. Writing comes with the next version.',
    angelegt: 'Created in the workspace · {zeit}',
    angelegtOhneZeit: 'Created in the workspace',
    abgelehnt: 'Declined',
    laeuft: 'Creating in the workspace...',
    fehler: 'Not created: {why}.',
    wartet: 'Saved here, waits for the Hub.',
    e_vorschlag: 'Suggestion',
    e_hinweis: 'hint only',
    e_angenommen: 'accepted',
    e_abgelehnt: 'declined',
    e_wartet: 'waits for publication',
  },
  de: {
    critical: 'Kritisch',
    warning: 'Warnung',
    info: 'Info',
    kopf: '{stufe} · Vorschlag aus dem Hub · Fall #{n}',
    T1: 'Test-Kennung entfernen',
    T2: 'FAST: zusätzliche Einwilligung entfernen',
    T3: 'Bestellnummer am Ads-Kauf-Tag',
    andere: 'Vorschlag',
    leer: '(leer)',
    zeileWeg: '(Zeile entfernt)',
    laenge: '{n} Zeichen, Wert nur im Arbeitsbereich',
    unbekannt: '[?]',
    ja: 'Ja, im Arbeitsbereich anlegen',
    nein: 'Nein, falscher Ansatz',
    jaKurz: 'Ja',
    neinKurz: 'Nein',
    amFeld: 'am Feld zeigen',
    neinSenden: 'Senden',
    grund: 'Grund',
    freitext: 'Kurze Notiz (optional)',
    kein_fehler: 'Kein Fehler',
    vorschlag_falsch: 'Falscher Ansatz',
    kunde_entscheidet: 'Entscheidet der Kunde',
    spaeter: 'Später',
    anderer_grund: 'Anderer Grund',
    skeptiker: 'Gegengeprüft vom Skeptiker',
    onsite: 'onsite belegt',
    nurHub: 'Im Arbeitsbereich schon geändert, wartet auf Veröffentlichung.',
    wertGeaendert: 'Wert hat sich geändert. Nur Text.',
    ohneWorkspace: 'Arbeitsbereich prüfen, um zu vergleichen. Nur Text.',
    nicht_frisch: 'Hub nicht erreichbar: letzter Stand, kein Ja.',
    schalter_aus: 'Schreiben ist im Hub aus. Nur Text.',
    regel_nicht_freigegeben: 'Die Regel ist noch nicht freigegeben. Nur Text.',
    art_nicht_in_liste: 'Diese Änderungsart steht nicht auf der Liste. Nur Text.',
    unvollstaendig: 'Der Vorschlag ist unvollständig. Nur Text.',
    hub_sagt_nein: 'Der Hub erlaubt kein Ja. Nur Text.',
    riegel: 'Gesperrt durch eine Sicherung der Extension. Nur Text.',
    oauth: 'Schreiben ist noch nicht eingerichtet: der OAuth-Client fehlt.',
    nurLesen: 'Nur Ansicht. Schreiben kommt mit der nächsten Fassung.',
    angelegt: 'Im Arbeitsbereich angelegt · {zeit}',
    angelegtOhneZeit: 'Im Arbeitsbereich angelegt',
    abgelehnt: 'Abgelehnt',
    laeuft: 'Lege im Arbeitsbereich an...',
    fehler: 'Nicht angelegt: {why}.',
    wartet: 'Hier gespeichert, wartet auf den Hub.',
    e_vorschlag: 'Vorschlag',
    e_hinweis: 'nur Hinweis',
    e_angenommen: 'angenommen',
    e_abgelehnt: 'abgelehnt',
    e_wartet: 'wartet auf Veröffentlichung',
  },
  pl: {
    critical: 'Krytyczne',
    warning: 'Ostrzeżenie',
    info: 'Info',
    kopf: '{stufe} · Propozycja z Huba · przypadek #{n}',
    T1: 'Usuń identyfikator testowy',
    T2: 'FAST: usuń dodatkową zgodę',
    T3: 'Numer zamówienia w tagu zakupu Ads',
    andere: 'Propozycja',
    leer: '(puste)',
    zeileWeg: '(wiersz usunięty)',
    laenge: '{n} znaków, wartość tylko w obszarze roboczym',
    unbekannt: '[?]',
    ja: 'Tak, utwórz w obszarze roboczym',
    nein: 'Nie, błędne podejście',
    jaKurz: 'Tak',
    neinKurz: 'Nie',
    amFeld: 'pokaż przy polu',
    neinSenden: 'Wyślij',
    grund: 'Powód',
    freitext: 'Krótka notatka (opcjonalnie)',
    kein_fehler: 'To nie błąd',
    vorschlag_falsch: 'Błędne podejście',
    kunde_entscheidet: 'Decyduje klient',
    spaeter: 'Później',
    anderer_grund: 'Inny powód',
    skeptiker: 'Sprawdzone przez Sceptyka',
    onsite: 'potwierdzone na stronie',
    nurHub: 'Już zmienione w obszarze roboczym, czeka na publikację.',
    wertGeaendert: 'Wartość się zmieniła. Tylko tekst.',
    ohneWorkspace: 'Sprawdź obszar roboczy, aby porównać. Tylko tekst.',
    nicht_frisch: 'Hub niedostępny: ostatni znany stan, bez Tak.',
    schalter_aus: 'Zapis jest wyłączony w Hubie. Tylko tekst.',
    regel_nicht_freigegeben: 'Reguła nie jest jeszcze zatwierdzona. Tylko tekst.',
    art_nicht_in_liste: 'Tego rodzaju zmiany nie ma na liście. Tylko tekst.',
    unvollstaendig: 'Propozycja jest niekompletna. Tylko tekst.',
    hub_sagt_nein: 'Hub nie pozwala na Tak. Tylko tekst.',
    riegel: 'Zablokowane przez zabezpieczenie rozszerzenia. Tylko tekst.',
    oauth: 'Zapis nie jest jeszcze skonfigurowany: brak klienta OAuth.',
    nurLesen: 'Tylko podgląd. Zapis pojawi się w następnej wersji.',
    angelegt: 'Utworzono w obszarze roboczym · {zeit}',
    angelegtOhneZeit: 'Utworzono w obszarze roboczym',
    abgelehnt: 'Odrzucono',
    laeuft: 'Tworzę w obszarze roboczym...',
    fehler: 'Nie utworzono: {why}.',
    wartet: 'Zapisano tutaj, czeka na Hub.',
    e_vorschlag: 'Propozycja',
    e_hinweis: 'tylko wskazówka',
    e_angenommen: 'przyjęte',
    e_abgelehnt: 'odrzucone',
    e_wartet: 'czeka na publikację',
  },
});

export interface KartenAktionen {
  /** Whether the write path is set up (OAuth client id is not the placeholder). */
  schreibenEingerichtet: boolean;
  /** Decision made in this tab, if any. */
  stand(id: number): LokalerStand | null;
  /** ohneReload: the caller writes several changes and reloads the GTM view once at the end (neuLaden). */
  ja(k: VorschlagKarte, o?: { ohneReload?: boolean }): Promise<{ ok: boolean; text: string }>;
  /** Reloads the GTM view after the last write of a list. */
  neuLaden?(): void;
  nein(k: VorschlagKarte, grund: string): Promise<{ ok: boolean; text: string }>;
  /** Panel only: open the tag and the card at its field. */
  amFeldZeigen?(k: VorschlagKarte): void;
}

export const KARTE_CSS = /* css */ `
.vk { box-sizing: border-box; width: 470px; max-width: 100%; padding: 14px 16px 14px; background: #fff;
  border: 1px solid #e4dcef; border-radius: 12px; box-shadow: 0 10px 28px rgba(52, 2, 84, .14);
  font: 400 13px/1.5 'GtmQaInter', Inter, 'Segoe UI', system-ui, Arial, sans-serif; color: #111827; text-align: left; }
.vk * { box-sizing: border-box; }
.vk.flach { box-shadow: none; }
.vk.grau { background: #f7f7f8; border-color: #e5e7eb; color: #4b5563; }
.vk .vk-kopf { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #b45309; }
.vk .vk-kopf.critical { color: #b91c1c; }
.vk .vk-kopf.info { color: #1d4ed8; }
.vk.grau .vk-kopf { color: #6b7280; }
.vk .vk-titel { margin-top: 2px; font-size: 15px; font-weight: 700; color: #111827; }
.vk.grau .vk-titel { color: #374151; }
.vk .vk-text { margin-top: 4px; color: #374151; }
.vk .vk-wechsel { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-top: 10px; padding: 8px 12px;
  background: #f3f4f6; border-radius: 6px; font-size: 13.5px; }
.vk .vk-alt { color: #b91c1c; text-decoration: line-through; overflow-wrap: anywhere; }
.vk .vk-pfeil { color: #374151; }
.vk .vk-neu { color: #047857; font-weight: 500; overflow-wrap: anywhere; }
.vk.grau .vk-alt, .vk.grau .vk-neu { color: #4b5563; }
.vk.grau .vk-wechsel { background: #ebedf0; }
/* a description instead of a value ((empty), "18 characters ..."): not struck through, not a value colour */
.vk .vk-alt.beschreibung, .vk .vk-neu.beschreibung { color: #4b5563; font-style: italic; font-weight: 400; text-decoration: none; }
.vk .vk-beleg { margin-top: 8px; font-size: 12px; color: #6b7280; }
.vk .vk-hinweis { margin-top: 8px; font-size: 12px; color: #4b5563; }
.vk .vk-hinweis.warn { color: #92400e; }
.vk .vk-knoepfe { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
.vk button { font-family: inherit; font-size: 13px; font-weight: 600; line-height: 1.2; padding: 9px 18px; border-radius: 999px; cursor: pointer;
  border: 1px solid #d1d5db; background: #fff; color: #111827; }
.vk button.vk-ja { background: #340254; border-color: #340254; color: #fff; }
.vk button.vk-ja:hover { background: #4a0d75; }
.vk button.vk-nein:hover { border-color: #ae93d6; background: #faf7fd; }
.vk button:disabled { opacity: .5; cursor: default; }
.vk button.vk-link { border: 0; background: none; padding: 6px 4px; color: #1d4ed8; font-weight: 500; }
.vk button.vk-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.vk:focus { outline: none; }
.vk .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.vk button:focus-visible, .vk select:focus-visible, .vk input:focus-visible { outline: 2px solid #340254; outline-offset: 2px; }
.vk .vk-form { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; align-items: center; }
.vk .vk-form[hidden] { display: none; }
.vk select, .vk input { font: inherit; font-size: 12.5px; padding: 6px 8px; border: 1px solid #d1d5db; border-radius: 6px; background: #fff; color: #111827; }
.vk input { flex: 1 1 150px; min-width: 0; }
.vk .vk-status { margin-top: 8px; font-weight: 600; font-size: 12.5px; }
.vk .vk-status:empty { display: none; }
.vk .vk-status.ok { color: #047857; }
.vk .vk-status.err { color: #b91c1c; }
/* Open row of the panel's short list: same edge, radius, padding and name type as the closed rows next to it. */
.vk.kompakt { width: auto; padding: 9px 10px 10px; box-shadow: none; border: 1px solid #e4dcef; border-radius: 6px; background: #faf7fd; font-size: 12.5px; }
.vk.kompakt .vk-zeile { display: flex; align-items: center; gap: 7px; min-width: 0; }
.vk.kompakt .vk-el { font-size: 12.5px; font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
.vk.kompakt .vk-titel { margin-top: 3px; font-size: 12.5px; font-weight: 400; color: #374151; }
.vk.kompakt .vk-wechsel { background: none; padding: 0; margin-top: 3px; font-size: 12px; }
@container gtmqa-panel (min-width: 520px) {
  .vk.kompakt .vk-wechsel { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; }
}
.vk.kompakt .vk-knoepfe { margin-top: 10px; gap: 6px; }
.vk.kompakt button { padding: 6px 14px; font-size: 12.5px; }
.vk .sev { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #f59e0b; }
.vk .sev.critical { background: #ef4444; }
.vk .sev.info { background: #46b5fc; }
.etikett { display: inline-block; padding: 1px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; white-space: nowrap;
  background: #f3eefa; color: #340254; }
.etikett.hinweis { background: #f3f4f6; color: #374151; }
.etikett.angenommen { background: #ecfdf5; color: #047857; }
.etikett.abgelehnt { background: #fef2f2; color: #b91c1c; }
.etikett.wartet { background: #f3f4f6; color: #4b5563; }
`;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

/** The new value as text. */
export function neuText(k: Pick<VorschlagKarte, 'vorschlag'>): string {
  const v = k.vorschlag;
  const neu = obj(v.neu);
  if (v.art === 'T1') return v.feld.includes(':') ? tk('zeileWeg') : tk('leer');
  if (v.art === 'T2') return typeof neu.consentStatus === 'string' ? neu.consentStatus : tk('unbekannt');
  if (v.art === 'T3') return typeof neu.wert === 'string' ? neu.wert : tk('unbekannt');
  return tk('unbekannt');
}

/** The old value as text: the workspace value when known (T1 only locally), else what the Hub says. */
export function altText(k: Pick<VorschlagKarte, 'vorschlag' | 'altLokal'>): string {
  const v = k.vorschlag;
  if (k.altLokal !== null) return k.altLokal === '' ? tk('leer') : k.altLokal;
  const alt = obj(v.alt);
  if (v.art === 'T1') return typeof alt.laenge === 'number' ? tk('laenge', { n: alt.laenge }) : tk('unbekannt');
  if (v.art === 'T2') {
    const typen = Array.isArray(alt.consentType) ? alt.consentType.map(String) : [];
    return `${typeof alt.consentStatus === 'string' ? alt.consentStatus : tk('unbekannt')}${typen.length ? ` (${typen.join(', ')})` : ''}`;
  }
  if (v.art === 'T3') return alt.wert === '' ? tk('leer') : tk('unbekannt');
  return tk('unbekannt');
}

/**
 * Whether altText() is a description and not a value: (empty), the length of a test id that only the workspace knows,
 * or [?]. Descriptions are not struck through (only a real old value is). Follows the branches of altText().
 */
export function altIstBeschreibung(k: Pick<VorschlagKarte, 'vorschlag' | 'altLokal'>): boolean {
  if (k.altLokal !== null) return k.altLokal === '';
  return k.vorschlag.art !== 'T2';
}

/** Whether neuText() is a description ((empty), (row removed), [?]) and not a value. Follows the branches of neuText(). */
export function neuIstBeschreibung(k: Pick<VorschlagKarte, 'vorschlag'>, text: string): boolean {
  return k.vorschlag.art === 'T1' || text === tk('unbekannt');
}

/**
 * Store build without the write part (Daniel 14.12.2026): the tick box is visible but can never be ticked; the reason
 * is its tooltip and the line next to it. Own class, so the bundle check (tests/store-fassung.test.mjs) still finds no
 * tickable box.
 */
export function hakenAus(grund: string): HTMLInputElement {
  return h('input', { type: 'checkbox', class: 'vl-haken vl-haken-aus', disabled: true, title: grund, 'aria-label': grund }) as HTMLInputElement;
}

/** The line that says why there is no Yes (or nothing). */
export function keinJaText(k: VorschlagKarte, schreibenEingerichtet: boolean): string | null {
  if (k.lage === 'nur_hub') return tk('nurHub');
  if (k.lage === 'wert_geaendert') return tk('wertGeaendert');
  if (k.lage === 'ohne_workspace') return tk('ohneWorkspace');
  // Store build without the write part: no Yes in any state, one line says why.
  if (!SCHREIBTEIL) return tk('nurLesen');
  switch (k.keinJa) {
    case null:
      return schreibenEingerichtet ? null : tk('oauth');
    case 'hub_sagt_nein': {
      const g = k.vorschlag.grund_kein_ja;
      return g === 'regel_nicht_freigegeben' || g === 'art_nicht_in_liste' || g === 'unvollstaendig' || g === 'schalter_aus' ? tk(g) : tk('hub_sagt_nein');
    }
    case 'entschieden':
    case 'lage':
      return null;
    default:
      return tk(k.keinJa);
  }
}

/** The evidence line: only what is true; null when nothing is. */
export function belegText(k: Pick<VorschlagKarte, 'vorschlag'>): string | null {
  const teile = belegTeile(k.vorschlag.beleg);
  if (!teile.length) return null;
  return teile
    .map((t) => (t === 'datum' ? datumKurz(k.vorschlag.beleg.datum!) : tk(t)))
    .join(' · ');
}

/** 2026-12-11 -> 11.12. (de, pl) or 11/12 (en). */
function datumKurz(iso: string): string {
  const [, m, d] = iso.split('-');
  return getLang() === 'en' ? `${Number(d)}/${Number(m)}` : `${d}.${m}.`;
}

const zeitText = (ts: number): string => new Date(ts).toLocaleTimeString(LOCALE[getLang()], { hour: '2-digit', minute: '2-digit' });

export const etikettText = (e: Etikett): string => tk(`e_${e}` as const);

export function etikettElement(e: Etikett): HTMLElement {
  return h('span', { class: `etikett ${e}` }, etikettText(e));
}

export const artLabel = (art: string): string => (art === 'T1' || art === 'T2' || art === 'T3' ? tk(art) : tk('andere'));

/** One card. Clicks and keys inside never reach GTM. */
export function vorschlagKarte(k: VorschlagKarte, a: KartenAktionen, variante: 'voll' | 'kompakt' = 'voll'): HTMLElement {
  // tabindex -1: after a redraw (Yes, No, Send) the focus goes back to the card instead of the page body.
  const card = h('div', { class: `vk ${variante === 'kompakt' ? `kompakt ${k.stufe}` : ''}${k.lage === 'nur_hub' ? ' grau' : ''}`, 'data-vorschlag': String(k.vorschlag.vorschlag_id), tabindex: '-1' });
  const zeichne = (meldung?: { ok: boolean; text: string }, busy = false) => {
    const root = card.getRootNode() as Document | ShadowRoot;
    const hatteFokus = !!root.activeElement && card.contains(root.activeElement);
    card.replaceChildren(...inhalt(k, a, variante, zeichne, meldung, busy));
    if (hatteFokus) card.focus();
  };
  zeichne();
  // Our own card inside GTM's page: GTM must not see its clicks and keys (shortcuts, its own handlers).
  for (const ev of ['click', 'mousedown', 'pointerdown', 'keydown', 'keyup', 'keypress', 'input']) card.addEventListener(ev, (e) => e.stopPropagation());
  return card;
}

function inhalt(
  k: VorschlagKarte,
  a: KartenAktionen,
  variante: 'voll' | 'kompakt',
  neuZeichnen: (meldung?: { ok: boolean; text: string }, busy?: boolean) => void,
  meldung: { ok: boolean; text: string } | undefined,
  busy: boolean,
): Node[] {
  const v = k.vorschlag;
  const stand = a.stand(v.vorschlag_id);
  const e = etikett(k, stand);
  const entschieden = e === 'angenommen' || e === 'abgelehnt';
  const kompakt = variante === 'kompakt';
  const titel = v.titel || artLabel(v.art);
  const nodes: Node[] = [];

  if (kompakt) {
    // The colour of the dot and the edge says the severity; the hidden word says it to a screen reader.
    nodes.push(h('div', { class: 'vk-zeile' }, h('span', { class: `sev ${k.stufe}`, 'aria-hidden': 'true' }), h('span', { class: 'sr-only' }, `${tk(k.stufe)}: `), h('span', { class: 'vk-el' }, v.element.name || v.element.id), etikettElement(e)));
    nodes.push(h('div', { class: 'vk-titel' }, titel));
  } else {
    nodes.push(h('div', { class: `vk-kopf ${k.stufe}` }, tk('kopf', { stufe: tk(k.stufe), n: k.fall.fall_id })));
    nodes.push(h('div', { class: 'vk-titel' }, titel));
    if (v.text) nodes.push(h('div', { class: 'vk-text' }, v.text));
  }
  const alt = altText(k);
  const neu = neuText(k);
  nodes.push(
    h(
      'div',
      { class: 'vk-wechsel' },
      h('span', { class: `vk-alt${altIstBeschreibung(k) ? ' beschreibung' : ''}` }, alt),
      h('span', { class: 'vk-pfeil', 'aria-hidden': 'true' }, '→'),
      h('span', { class: `vk-neu${neuIstBeschreibung(k, neu) ? ' beschreibung' : ''}` }, neu),
    ),
  );
  if (!kompakt) {
    const beleg = belegText(k);
    if (beleg) nodes.push(h('div', { class: 'vk-beleg' }, beleg));
  }

  // State after a decision.
  if (e === 'angenommen') {
    nodes.push(h('div', { class: 'vk-status ok' }, stand ? tk('angelegt', { zeit: zeitText(stand.zeit) }) : tk('angelegtOhneZeit')));
    return nodes;
  }
  if (e === 'abgelehnt') {
    nodes.push(h('div', { class: 'vk-status' }, tk('abgelehnt')));
    return nodes;
  }

  const hinweis = keinJaText(k, a.schreibenEingerichtet);
  if (hinweis) nodes.push(h('div', { class: `vk-hinweis${k.lage === 'wert_geaendert' ? ' warn' : ''}` }, hinweis));

  // Store build without the write part (SCHREIBTEIL false at build time): neither Yes nor No, whatever the Hub says.
  const jaKnopf = SCHREIBTEIL && k.ja && a.schreibenEingerichtet && !entschieden;
  const neinMoeglich = SCHREIBTEIL && v.zustand === 'offen' && k.lage !== 'nur_hub' && !entschieden;
  const knoepfe: HTMLElement[] = [];

  // The No form (reason and free text) exists only where No is possible.
  const nf = neinMoeglich ? neinForm() : null;
  function neinForm() {
    const grundWahl = h('select', { 'aria-label': tk('grund') }, ...NEIN_GRUENDE.map((g) => h('option', { value: g }, tk(g)))) as HTMLSelectElement;
    grundWahl.value = 'vorschlag_falsch';
    const frei = h('input', { type: 'text', maxlength: '500', placeholder: tk('freitext'), 'aria-label': tk('freitext') }) as HTMLInputElement;
    const senden = h('button', { class: 'vk-nein', type: 'button', disabled: busy }, tk('neinSenden')) as HTMLButtonElement;
    const form = h('div', { class: 'vk-form', hidden: true }, grundWahl, frei, senden);
    senden.addEventListener('click', async () => {
      neuZeichnen(undefined, true);
      const r = await a.nein(k, grundText(grundWahl.value as NeinGrund, frei.value));
      neuZeichnen(r.ok && r.text ? { ok: true, text: r.text } : r.ok ? undefined : r);
    });
    return { form, grundWahl };
  }

  if (jaKnopf) {
    knoepfe.push(
      h('button', {
        class: 'vk-ja',
        type: 'button',
        disabled: busy,
        // The short "Yes" of the panel row writes the same change: its full meaning on hover and for screen readers.
        title: kompakt ? tk('ja') : null,
        'aria-label': kompakt ? tk('ja') : null,
        onClick: async () => {
          neuZeichnen({ ok: true, text: tk('laeuft') }, true);
          const r = await a.ja(k);
          // Success: the state store says "angenommen" now. Error: one sentence, Yes stays available.
          neuZeichnen(r.ok ? undefined : r);
        },
      }, kompakt ? tk('jaKurz') : tk('ja')),
    );
  }
  if (nf) {
    const { form, grundWahl } = nf;
    knoepfe.push(h('button', { class: 'vk-nein', type: 'button', disabled: busy, 'aria-expanded': 'false', title: kompakt ? tk('nein') : null, 'aria-label': kompakt ? tk('nein') : null, onClick: (ev: Event) => {
      form.hidden = !form.hidden;
      (ev.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) grundWahl.focus();
    } }, kompakt ? tk('neinKurz') : tk('nein')));
  }
  if (kompakt && a.amFeldZeigen) knoepfe.push(h('button', { class: 'vk-link', type: 'button', onClick: () => a.amFeldZeigen!(k) }, tk('amFeld')));
  if (knoepfe.length) nodes.push(h('div', { class: 'vk-knoepfe' }, ...knoepfe));
  if (nf) nodes.push(nf.form);
  nodes.push(h('div', { class: `vk-status${meldung ? (meldung.ok ? '' : ' err') : ''}`, role: 'status' }, meldung?.text ?? ''));
  return nodes;
}
