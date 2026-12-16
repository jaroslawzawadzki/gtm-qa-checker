// Cards of the QA tab (Daniel 15.12.2026, part D): one card per finding, clearly apart from the next. Line 1 the
// finding (what, at which element, one line), line 2 the suggestion of the checker (old -> new, or the steps, or "By
// hand:" with who), line 3 the buttons Accept, Decline, Ignore. Details only when opened. Draws only: the order and the
// states come from src/content/karten.ts, the check program and the writes from the QA tab.
import { defineMessages } from '../../i18n';
import type { AblehnGrund, KiSchritt, KiVorschlag, Punkt, PunktStand } from '../../hub/ki-einschaetzung.mjs';
import { ABLEHN_GRUENDE } from '../../hub/ki-einschaetzung.mjs';
import type { Karte, KarteClaude, KartenStand, KartenWahl } from '../karten';
import { offenePunkte, zielzustandZahl } from '../karten';
import type { BetroffenerTag } from '../kiUmsetzen';
import { altText as regelAltText, neuText as regelNeuText } from '../vorschlagKarte';
import { feldAnzeige } from '../feldAnzeige';
import { betroffenText, kiWertAnzeige, tagNamen } from './kiBlock';
import { h } from './dom';
import { ticketText, type TicketQuelle } from './ticket';
import { copyNow } from './compact';

const tc = defineMessages({
  en: {
    akzeptieren: 'Accept',
    ablehnen: 'Decline',
    ignorieren: 'Ignore',
    vorgemerkt: 'Accepted',
    zuruecknehmen: 'Undo',
    gesperrt: 'Cannot be accepted: {why}.',
    vonHand: 'By hand:',
    ticket: 'Copy as ticket (German)', tickets: 'Copy all manual tasks (German)', kopiert: 'Ticket copied', kopierfehler: 'Copy failed',
    zustaendig_kunde: 'client',
    zustaendig_agentur: 'agency',
    zustaendig_wir: 'us',
    wer: 'Who: {wer}',
    details: 'Details',
    intern: 'Internal names',
    warum: 'Why',
    wasTun: 'What to do',
    begruendung: 'Reason',
    punkt: 'Target state',
    schritte: 'Steps',
    regel: 'Rule',
    claude: 'Claude',
    anlegen: 'Create variable {name}',
    neuTag: 'New, paused',
    neuTrigger: 'New trigger for a paused tag',
    einsetzen: '{element}: {feld}',
    tagsAm: 'Tags at {trigger}: {namen}',
    tagsAm0: 'No tag at {trigger}',
    geschrieben: 'Changed, waiting for publication.',
    laeuft: 'Writing to the workspace...',
    abgelehnt: 'Declined: {grund}.',
    teilweise: 'Partly changed: {text}',
    fehler: 'Not changed: {text}',
    g_fachlich_falsch: 'technically wrong',
    g_bereits_bekannt: 'already known',
    g_wird_behoben: 'client or agency fixes it',
    g_nicht_wichtig: 'not important enough',
    grundFrage: 'Why decline?',
    anmerkung: 'Note (optional)',
    senden: 'Send',
    abbrechen: 'Cancel',
    feedCheck: 'Feed comparison: not checked',
    zielzustand: '{x} of {y} points of the target state met',
    zielzustandAlle: 'All {y} points of the target state met',
    offen: 'Open: {punkte}',
    restTitel: 'Optional and clean-up ({n})',
    keineKarten: 'No findings with a suggestion.',
    ignoriertN: '{n} ignored',
    einblenden: 'Show again',
    umsetzen: 'Apply ({n})',
    frage: 'Write {n} accepted changes to the workspace, one after the other?',
    hinweis: 'Only the workspace changes. Nothing is published.',
    ja: 'Yes, write {n}',
    bilanz: '{ok} of {n} changed in the workspace.',
    laeuftAlle: 'Writing, one after the other...',
    neuLaden: 'Reload GTM view',
    p_consent_mode_advanced: 'Consent Mode Advanced',
    p_enhanced_conversions: 'Enhanced Conversions',
    p_dynamisches_remarketing: 'Dynamic remarketing',
    p_haupt_conversion: 'Main conversion',
    p_ads_funnel: 'Ads funnel and soft conversions',
    p_ga4_ereignisse: 'GA4 events',
    p_fast: 'FAST',
    p_sst: 'Server-side tracking',
    p_microsoft_openai_ads: 'Microsoft and OpenAI Ads',
    s_kritisch: 'Critical',
    s_warnung: 'Warning',
    s_hinweis: 'Hint',
    st_erfuellt: 'met',
    st_nicht_erfuellt: 'not met',
    st_trifft_nicht_zu: 'does not apply',
    st_unklar: 'unclear',
  },
  de: {
    akzeptieren: 'Akzeptieren',
    ablehnen: 'Ablehnen',
    ignorieren: 'Ignorieren',
    vorgemerkt: 'Vorgemerkt',
    zuruecknehmen: 'Zurücknehmen',
    gesperrt: 'Nicht annehmbar: {why}.',
    vonHand: 'Von Hand:',
    ticket: 'Als Ticket kopieren', tickets: 'Alle Handaufgaben als Ticket kopieren', kopiert: 'Ticket kopiert', kopierfehler: 'Kopieren fehlgeschlagen',
    zustaendig_kunde: 'Kunde',
    zustaendig_agentur: 'Agentur',
    zustaendig_wir: 'wir',
    wer: 'Zuständig: {wer}',
    details: 'Details',
    intern: 'Interne Namen',
    warum: 'Warum',
    wasTun: 'Was tun',
    begruendung: 'Begründung',
    punkt: 'Zielzustand',
    schritte: 'Schritte',
    regel: 'Regel',
    claude: 'Claude',
    anlegen: 'Variable {name} anlegen',
    neuTag: 'Neu, pausiert',
    neuTrigger: 'Neuer Trigger für pausierten Tag',
    einsetzen: '{element}: {feld}',
    tagsAm: 'Tags an {trigger}: {namen}',
    tagsAm0: 'Kein Tag an {trigger}',
    geschrieben: 'Geändert, wartet auf Veröffentlichung.',
    laeuft: 'Schreibe in den Arbeitsbereich...',
    abgelehnt: 'Abgelehnt: {grund}.',
    teilweise: 'Teilweise geändert: {text}',
    fehler: 'Nicht geändert: {text}',
    g_fachlich_falsch: 'fachlich falsch',
    g_bereits_bekannt: 'bereits bekannt',
    g_wird_behoben: 'Kunde oder Agentur behebt es',
    g_nicht_wichtig: 'nicht wichtig genug',
    grundFrage: 'Warum ablehnen?',
    anmerkung: 'Anmerkung (freiwillig)',
    senden: 'Senden',
    abbrechen: 'Abbrechen',
    feedCheck: 'Feed-Abgleich: nicht geprüft',
    zielzustand: '{x} von {y} Punkten des Zielzustands erfüllt',
    zielzustandAlle: 'Alle {y} Punkte des Zielzustands erfüllt',
    offen: 'Offen: {punkte}',
    restTitel: 'Optional und Aufräumen ({n})',
    keineKarten: 'Keine Befunde mit Vorschlag.',
    ignoriertN: '{n} ignoriert',
    einblenden: 'Wieder einblenden',
    umsetzen: 'Umsetzen ({n})',
    frage: '{n} vorgemerkte Änderungen nacheinander in den Arbeitsbereich schreiben?',
    hinweis: 'Es ändert sich nur der Arbeitsbereich. Nichts wird veröffentlicht.',
    ja: 'Ja, {n} schreiben',
    bilanz: '{ok} von {n} im Arbeitsbereich geändert.',
    laeuftAlle: 'Schreibe, eine nach der anderen...',
    neuLaden: 'GTM-Ansicht neu laden',
    p_consent_mode_advanced: 'Consent Mode Advanced',
    p_enhanced_conversions: 'Enhanced Conversions',
    p_dynamisches_remarketing: 'Dynamisches Remarketing',
    p_haupt_conversion: 'Haupt-Conversion',
    p_ads_funnel: 'Ads-Funnel und Soft Conversions',
    p_ga4_ereignisse: 'GA4-Ereignisse',
    p_fast: 'FAST',
    p_sst: 'Server Side Tracking',
    p_microsoft_openai_ads: 'Microsoft und OpenAI Ads',
    s_kritisch: 'Kritisch',
    s_warnung: 'Warnung',
    s_hinweis: 'Hinweis',
    st_erfuellt: 'erfüllt',
    st_nicht_erfuellt: 'nicht erfüllt',
    st_trifft_nicht_zu: 'trifft nicht zu',
    st_unklar: 'unklar',
  },
  pl: {
    akzeptieren: 'Akceptuj',
    ablehnen: 'Odrzuć',
    ignorieren: 'Ignoruj',
    vorgemerkt: 'Zaakceptowano',
    zuruecknehmen: 'Cofnij',
    gesperrt: 'Nie można zaakceptować: {why}.',
    vonHand: 'Ręcznie:',
    ticket: 'Kopiuj jako zgłoszenie po niemiecku', tickets: 'Kopiuj wszystkie zadania ręczne po niemiecku', kopiert: 'Skopiowano', kopierfehler: 'Nie udało się skopiować',
    zustaendig_kunde: 'klient',
    zustaendig_agentur: 'agencja',
    zustaendig_wir: 'my',
    wer: 'Odpowiada: {wer}',
    details: 'Szczegóły',
    intern: 'Nazwy wewnętrzne',
    warum: 'Dlaczego',
    wasTun: 'Co zrobić',
    begruendung: 'Uzasadnienie',
    punkt: 'Stan docelowy',
    schritte: 'Kroki',
    regel: 'Reguła',
    claude: 'Claude',
    anlegen: 'Utwórz zmienną {name}',
    neuTag: 'Nowy, wstrzymany',
    neuTrigger: 'Nowa reguła dla wstrzymanego tagu',
    einsetzen: '{element}: {feld}',
    tagsAm: 'Tagi przy {trigger}: {namen}',
    tagsAm0: 'Brak tagów przy {trigger}',
    geschrieben: 'Zmieniono, czeka na publikację.',
    laeuft: 'Zapisuję w obszarze roboczym...',
    abgelehnt: 'Odrzucono: {grund}.',
    teilweise: 'Zmieniono częściowo: {text}',
    fehler: 'Nie zmieniono: {text}',
    g_fachlich_falsch: 'merytorycznie błędne',
    g_bereits_bekannt: 'już znane',
    g_wird_behoben: 'klient lub agencja to naprawi',
    g_nicht_wichtig: 'za mało ważne',
    grundFrage: 'Dlaczego odrzucić?',
    anmerkung: 'Uwaga (opcjonalnie)',
    senden: 'Wyślij',
    abbrechen: 'Anuluj',
    feedCheck: 'Porównanie z plikiem produktowym: nie sprawdzono',
    zielzustand: 'Spełniono {x} z {y} punktów stanu docelowego',
    zielzustandAlle: 'Spełniono wszystkie {y} punkty stanu docelowego',
    offen: 'Otwarte: {punkte}',
    restTitel: 'Opcjonalne i porządki ({n})',
    keineKarten: 'Brak wyników z propozycją.',
    ignoriertN: 'Zignorowano: {n}',
    einblenden: 'Pokaż ponownie',
    umsetzen: 'Zastosuj ({n})',
    frage: 'Zapisać {n} zaakceptowanych zmian w obszarze roboczym, jedna po drugiej?',
    hinweis: 'Zmienia się tylko obszar roboczy. Nic nie jest publikowane.',
    ja: 'Tak, zapisz {n}',
    bilanz: 'Zmieniono {ok} z {n} w obszarze roboczym.',
    laeuftAlle: 'Zapisuję, jedna po drugiej...',
    neuLaden: 'Przeładuj widok GTM',
    p_consent_mode_advanced: 'Consent Mode Advanced',
    p_enhanced_conversions: 'Enhanced Conversions',
    p_dynamisches_remarketing: 'Remarketing dynamiczny',
    p_haupt_conversion: 'Główna konwersja',
    p_ads_funnel: 'Lejek Ads i mikrokonwersje',
    p_ga4_ereignisse: 'Zdarzenia GA4',
    p_fast: 'FAST',
    p_sst: 'Śledzenie po stronie serwera',
    p_microsoft_openai_ads: 'Microsoft i OpenAI Ads',
    s_kritisch: 'Krytyczne',
    s_warnung: 'Ostrzeżenie',
    s_hinweis: 'Wskazówka',
    st_erfuellt: 'spełniony',
    st_nicht_erfuellt: 'niespełniony',
    st_trifft_nicht_zu: 'nie dotyczy',
    st_unklar: 'niejasny',
  },
});

export const punktText = (p: Punkt): string => tc(`p_${p}` as const);
export const ablehnGrundText = (g: AblehnGrund): string => tc(`g_${g}` as const);
export const kartenBilanzText = (ok: number, n: number): string => tc('bilanz', { ok, n });

/** What the QA tab hands the cards. */
export interface KartenDaten {
  ticket?: TicketQuelle;
  kern: Karte[];
  rest: Karte[];
  wahl: KartenWahl;
  /** Check program: null = may be accepted, else the reason in a few words. Runs on every draw. */
  sperre: (k: Karte) => string | null;
  /** A write path exists in this build and is set up (switch, OAuth client): otherwise no Accept at all. */
  schreiben: { an: boolean; ohneText: string | null };
  name: (art: string, id: string) => string | null;
  zeige: (wert: string) => string;
  oeffne: ((art: string, id: string) => void) | null;
  /** Trigger step: the tags that use the trigger (real names, only locally), or null when not known. */
  betroffen: (k: KarteClaude, schritt: number) => readonly BetroffenerTag[] | null;
  /**
   * Step that moves a trigger of a tag: the tags at the old and at the new trigger (real names, only locally), or null
   * when not known. Shown before the tick (Daniel 15.12.2026, "betroffene Tags sichtbar").
   */
  umstellen: (k: KarteClaude, schritt: number) => { amAlten: readonly BetroffenerTag[]; amNeuen: readonly BetroffenerTag[] } | null;
  /** Rule and Claude contradict each other on this card. */
  widerspruch: (k: Karte) => string | null;
  akzeptieren: (k: Karte) => void;
  zuruecknehmen: (k: Karte) => void;
  ablehnen: (k: Karte, grund: AblehnGrund, text: string) => Promise<{ ok: boolean; text: string }>;
  ignorieren: (k: Karte) => void;
  /** Which card has its decline form open (one at a time). */
  ablehnenOffen: string | null;
  setzeAblehnenOffen: (id: string | null) => void;
  neuZeichnen: () => void;
}

// --- marks: a drawn shape per severity (octagon, triangle, circle), so colour never carries the meaning alone ------
const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string>, ...kinder: SVGElement[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kinder);
  return el;
}
function stufenMarke(stufe: 'kritisch' | 'warnung' | 'hinweis'): Node {
  const form =
    stufe === 'kritisch'
      ? svg('path', { d: 'M5.1 1.5h5.8l3.6 3.6v5.8l-3.6 3.6H5.1l-3.6-3.6V5.1z', class: 'km-form' })
      : stufe === 'warnung'
        ? svg('path', { d: 'M8 1.6l6.6 12.2H1.4z', class: 'km-form' })
        : svg('circle', { cx: '8', cy: '8', r: '6.4', class: 'km-form' });
  const zeichen =
    stufe === 'hinweis'
      ? [svg('path', { d: 'M8 7.2v4', class: 'km-zeichen' }), svg('circle', { cx: '8', cy: '4.9', r: '0.9', class: 'km-punkt' })]
      : [svg('path', { d: stufe === 'warnung' ? 'M8 6v3.6' : 'M8 4.8v4', class: 'km-zeichen' }), svg('circle', { cx: '8', cy: stufe === 'warnung' ? '11.6' : '11.1', r: '0.9', class: 'km-punkt' })];
  return h(
    'span',
    { class: `km km--${stufe}` },
    svg('svg', { viewBox: '0 0 16 16', width: '14', height: '14', 'aria-hidden': 'true', focusable: 'false' }, form, ...zeichen),
    h('span', { class: 'sr-only' }, `${tc(`s_${stufe}` as const)}: `),
  );
}
function hakenMarke(): SVGElement {
  return svg('svg', { viewBox: '0 0 16 16', width: '12', height: '12', 'aria-hidden': 'true', focusable: 'false', class: 'kk-haken' }, svg('path', { d: 'M3.5 8.4l2.9 2.9 6-6.3' }));
}

// --- line 2 ------------------------------------------------------------------------------------------------------
// A value of art trigger (field ausloeser:<n> / sperren:<n> of a tag, Hub contract since #325) is a trigger number:
// shown with the trigger's name, as GTM shows it.
const wertText = (w: { art: string; wert: string | null }, d: Pick<KartenDaten, 'name' | 'zeige'>): string =>
  w.art === 'trigger' && typeof w.wert === 'string' ? (d.name('trigger', w.wert) ?? `Trigger ${w.wert}`) : kiWertAnzeige(w, d.zeige);

function wechsel(alt: string, neu: string): HTMLElement {
  return h('div', { class: 'vl-wechsel kk-wechsel' }, h('span', { class: 'vl-alt' }, alt), h('span', { class: 'vl-pfeil', 'aria-hidden': 'true' }, '→'), h('span', { class: 'vl-neu' }, neu));
}

/**
 * A step that moves a trigger of a tag: the tags at the old and at the new trigger, one sentence each, with the
 * trigger names as GTM shows them ("Tags an ce - purchase: GA4 - Kauf, Ads - Kauf (Ausnahme)").
 */
export function umstellenZeilen(s: KiSchritt, am: { amAlten: readonly BetroffenerTag[]; amNeuen: readonly BetroffenerTag[] }, d: Pick<KartenDaten, 'name' | 'zeige'>): string[] {
  if (s.art !== 'aendern') return [];
  const satz = (w: { art: string; wert: string | null }, l: readonly BetroffenerTag[]) =>
    l.length ? tc('tagsAm', { trigger: wertText(w, d), namen: tagNamen(l) }) : tc('tagsAm0', { trigger: wertText(w, d) });
  return [satz(s.alt, am.amAlten), satz(s.neu, am.amNeuen)];
}

function definition(s: import('../../hub/ki-einschaetzung.mjs').NeuesElement): string {
  if (s.art === 'trigger_anlegen') return [tc('neuTrigger'),s.name,s.typ,s.schluessel,'{{_event}} = '+s.ereignis].join(' · ');
  return [tc('neuTag'),s.name,s.typ,s.ereignis,s.ausloeser.art+' '+s.ausloeser.wert,...s.felder.map(f => f.feld+' = '+f.wert),s.beleg].filter(Boolean).join(' · ');
}

function schrittZeile(s: KiSchritt, i: number, k: KarteClaude, d: KartenDaten, mitWechsel: boolean): HTMLElement {
  if (s.art === 'tag_anlegen' || s.art === 'trigger_anlegen') return h('li', {class:'kk-schritt'}, definition(s));
  if (s.art === 'variable_anlegen') return h('li', { class: 'kk-schritt' }, tc('anlegen', { name: s.name }));
  const element = d.name(s.element_art, s.element_id) ?? `${s.element_art} ${s.element_id}`;
  const betroffen = s.element_art === 'trigger' ? d.betroffen(k, i) : null;
  const am = s.alt.art === 'trigger' ? d.umstellen(k, i) : null;
  return h(
    'li',
    { class: 'kk-schritt' },
    h('span', { class: 'kk-el' }, tc('einsetzen', { element, feld: feldAnzeige(s.element_art, s.feld) })),
    mitWechsel ? wechsel(wertText(s.alt, d), wertText(s.neu, d)) : h('span', { class: 'kk-neu-kurz' }, ` → ${wertText(s.neu, d)}`),
    betroffen ? h('div', { class: 'ki-betroffen kk-betroffen' }, betroffenText(betroffen)) : null,
    ...(am ? umstellenZeilen(s, am, d).map((z) => h('div', { class: 'ki-betroffen kk-betroffen' }, z)) : []),
  );
}

function vorschlagZeile(v: KiVorschlag, k: KarteClaude, d: KartenDaten): HTMLElement {
  // One step: the element, the field and old -> new. Several: the short head of Claude and one line per step.
  if (v.schritte.length === 1) {
    const s = v.schritte[0];
    return h('div', { class: 'kk-vorschlag' }, h('ul', { class: 'kk-schritte kk-schritte--eins' }, schrittZeile(s, 0, k, d, true)));
  }
  return h('div', { class: 'kk-vorschlag' }, h('div', { class: 'kk-kurz' }, d.zeige(v.kurz)), h('ol', { class: 'kk-schritte' }, ...v.schritte.map((s, i) => schrittZeile(s, i, k, d, false))));
}

export function ticketKnopf(q?: TicketQuelle, einzeln?: string): HTMLElement | null {
  if (!q?.antwort.von_hand.length) return null;
  const status = h('span', { role: 'status', class: 'small' });
  const button = h('button', { type: 'button', class: 'btn small', onClick: () => {
    const text = ticketText(q, einzeln);
    if (!text) { status.textContent = tc('kopierfehler'); return; }
    void copyNow(text, navigator.clipboard, () => false).then(ok => { status.textContent = tc(ok ? 'kopiert' : 'kopierfehler'); });
  } }, tc(einzeln ? 'ticket' : 'tickets'));
  return h('div', { class: 'kk-knoepfe' }, button, status);
}

function zeile2(k: Karte, d: KartenDaten): HTMLElement {
  if (k.quelle === 'regel') {
    const r = k.regel;
    const name = r.vorschlag.element.name || r.vorschlag.element.id;
    return h('div', { class: 'kk-vorschlag' }, h('ul', { class: 'kk-schritte kk-schritte--eins' }, h('li', { class: 'kk-schritt' }, h('span', { class: 'kk-el' }, `${name}: ${feldAnzeige('tag', r.vorschlag.feld)}`), wechsel(regelAltText(r), regelNeuText(r)))));
  }
  if (k.aktion.art === 'vorschlag') return vorschlagZeile(k.aktion.v, k, d);
  const x = k.aktion.h;
  return h(
    'div',
    { class: 'kk-vorschlag kk-hand' },
    h('span', { class: 'kk-hand-label' }, tc('vonHand')),
    ' ',
    d.zeige(x.was),
    ticketKnopf(d.ticket, x.kennung),
    h('span', { class: 'kk-wer' }, ` ${tc('wer', { wer: tc(`zustaendig_${x.zustaendig}` as const) })}`),
  );
}

// --- line 1 and details -----------------------------------------------------------------------------------------
function zeile1(k: Karte, d: KartenDaten): { text: string; node: HTMLElement } {
  const text = k.quelle === 'claude' ? d.zeige(k.befund.was) : `${k.regel.vorschlag.titel || k.regel.vorschlag.text} (${k.regel.vorschlag.element.name || k.regel.vorschlag.element.id})`;
  return { text, node: h('span', { class: 'kk-was', title: text }, text) };
}

function details(k: Karte, d: KartenDaten): HTMLElement | null {
  const zeilen: Node[] = [];
  const paar = (dt: string, dd: Node | string) => zeilen.push(h('dt', {}, dt), h('dd', {}, dd));
  if (k.quelle === 'claude') {
    const b = k.befund;
    if (b.punkt) paar(tc('punkt'), punktText(b.punkt));
    paar(tc('warum'), d.zeige(b.warum));
    paar(tc('wasTun'), d.zeige(b.was_tun));
    if (k.aktion.art === 'vorschlag') {
      paar(tc('begruendung'), d.zeige(k.aktion.v.begruendung));
      if (k.aktion.v.schritte.length > 1)
        paar(tc('schritte'), h('ol', { class: 'kk-schritte kk-schritte--voll' }, ...k.aktion.v.schritte.map((s, i) => schrittZeile(s, i, k as KarteClaude, d, true))));
    } else if (k.aktion.h.schritte.length) paar(tc('schritte'), h('ol', { class: 'kk-schritte kk-schritte--voll' }, ...k.aktion.h.schritte.map((s) => h('li', { class: 'kk-schritt' }, d.zeige(s)))));
  } else {
    const v = k.regel.vorschlag;
    if (v.text && v.text !== v.titel) paar(tc('warum'), v.text);
  }
  // The card shows GTM terms; the internal field names stay here, for whoever checks against the API (Daniel 15.12.2026).
  const intern = interneNamen(k);
  if (intern.length) paar(tc('intern'), h('span', { class: 'kk-intern' }, intern.join(', ')));
  if (!zeilen.length) return null;
  return h('details', { class: 'kk-mehr' }, h('summary', {}, tc('details')), h('dl', { class: 'ki-zeilen' }, ...zeilen));
}

// --- line 3: the buttons, or the state ----------------------------------------------------------------------------
function standZeile(s: KartenStand): HTMLElement | null {
  switch (s.art) {
    case 'geschrieben':
      return h('div', { class: 'kk-stand kk-stand--ok', role: 'status' }, hakenMarke(), tc('geschrieben'));
    case 'laeuft':
      return h('div', { class: 'kk-stand', role: 'status' }, tc('laeuft'));
    case 'teilweise':
      return h('div', { class: 'kk-stand kk-stand--fehler', role: 'status' }, tc('teilweise', { text: s.text }));
    case 'fehler':
      return h('div', { class: 'kk-stand kk-stand--fehler', role: 'status' }, tc('fehler', { text: s.text }));
    case 'abgelehnt':
      return h('div', { class: 'kk-stand', role: 'status' }, tc('abgelehnt', { grund: s.grund }));
    default:
      return null;
  }
}

function ablehnenForm(k: Karte, d: KartenDaten): HTMLElement {
  const name = `kk-grund-${k.id}`;
  const fehler = h('div', { class: 'kk-form-fehler', role: 'status' });
  const wahl = ABLEHN_GRUENDE.map((g, i) => {
    const r = h('input', { type: 'radio', name, value: g, checked: i === 0 }) as HTMLInputElement;
    return { g, r, label: h('label', { class: 'kk-grund' }, r, ' ', ablehnGrundText(g)) };
  });
  const text = h('input', { type: 'text', class: 'kk-text', maxlength: '500', placeholder: tc('anmerkung'), 'aria-label': tc('anmerkung') }) as HTMLInputElement;
  const senden = h('button', { class: 'btn small', type: 'button' }, tc('senden')) as HTMLButtonElement;
  senden.addEventListener('click', async () => {
    const g = wahl.find((x) => x.r.checked)?.g ?? ABLEHN_GRUENDE[0];
    senden.disabled = true;
    const r = await d.ablehnen(k, g, text.value);
    if (r.ok) {
      d.setzeAblehnenOffen(null);
      d.neuZeichnen();
    } else {
      senden.disabled = false;
      fehler.textContent = r.text;
    }
  });
  setTimeout(() => wahl[0].r.isConnected && wahl[0].r.focus(), 0);
  return h(
    'fieldset',
    { class: 'kk-form' },
    h('legend', {}, tc('grundFrage')),
    ...wahl.map((x) => x.label),
    text,
    h('div', { class: 'kk-knoepfe' }, senden, h('button', { class: 'btn small kk-leise', type: 'button', onClick: () => (d.setzeAblehnenOffen(null), d.neuZeichnen()) }, tc('abbrechen'))),
    fehler,
  );
}

function knoepfe(k: Karte, d: KartenDaten, sperre: string | null): Node[] {
  const s = d.wahl.zustand(k.id);
  const handaufgabe = k.quelle === 'claude' && k.aktion.art === 'von_hand';
  const nodes: Node[] = [];
  if (s.art === 'vorgemerkt') {
    nodes.push(
      h('span', { class: 'kk-vorgemerkt' }, hakenMarke(), tc('vorgemerkt')),
      h('button', { class: 'link-btn', type: 'button', onClick: () => (d.zuruecknehmen(k), d.neuZeichnen()) }, tc('zuruecknehmen')),
    );
    return [h('div', { class: 'kk-knoepfe' }, ...nodes)];
  }
  // A task by hand has no Accept (nothing to write); a suggestion that fails the check program shows a locked Accept.
  if (!handaufgabe) {
    const gesperrt = sperre !== null || !d.schreiben.an;
    nodes.push(
      h(
        'button',
        { class: 'btn small primary kk-ja', type: 'button', disabled: gesperrt, 'aria-describedby': gesperrt ? `kk-sperre-${k.id}` : null, onClick: () => (d.akzeptieren(k), d.neuZeichnen()) },
        tc('akzeptieren'),
      ),
    );
  }
  nodes.push(
    h('button', { class: 'btn small kk-nein', type: 'button', 'aria-expanded': d.ablehnenOffen === k.id ? 'true' : 'false', onClick: () => (d.setzeAblehnenOffen(d.ablehnenOffen === k.id ? null : k.id), d.neuZeichnen()) }, tc('ablehnen')),
    h('button', { class: 'btn small kk-leise', type: 'button', onClick: () => (d.ignorieren(k), d.neuZeichnen()) }, tc('ignorieren')),
  );
  const out: Node[] = [h('div', { class: 'kk-knoepfe' }, ...nodes)];
  const warum = handaufgabe ? null : sperre ?? (d.schreiben.an ? null : d.schreiben.ohneText);
  if (warum) out.push(h('div', { class: 'kk-sperre', id: `kk-sperre-${k.id}` }, sperre ? tc('gesperrt', { why: sperre }) : warum));
  if (d.ablehnenOffen === k.id) out.push(ablehnenForm(k, d));
  return out;
}

function karte(k: Karte, d: KartenDaten): HTMLElement {
  const s = d.wahl.zustand(k.id);
  const sperre = k.quelle === 'claude' && k.aktion.art === 'von_hand' ? null : d.sperre(k);
  const erledigt = s.art === 'geschrieben' || s.art === 'abgelehnt';
  const z1 = zeile1(k, d);
  const widerspruch = d.widerspruch(k);
  return h(
    'li',
    { class: `kk kk--${k.stufe}${s.art === 'vorgemerkt' ? ' kk--vorgemerkt' : ''}${erledigt ? ' kk--erledigt' : ''}`, 'data-karte': k.id },
    h('div', { class: 'kk-kopf' }, stufenMarke(k.stufe), z1.node, h('span', { class: 'kk-quelle' }, k.quelle === 'claude' ? tc('claude') : tc('regel'))),
    zeile2(k, d),
    widerspruch ? h('div', { class: 'ki-braucht kk-widerspruch' }, widerspruch) : null,
    ...(standZeile(s) ? [standZeile(s)!] : s.art === 'laeuft' || erledigt ? [] : knoepfe(k, d, sperre)),
    details(k, d),
  );
}

/** "x of y points of the target state met" and the open points (by name, never colour alone). */
export function zielzustandKopf(z: readonly { punkt: Punkt; stand: PunktStand; grund: string }[]): HTMLElement {
  const { erfuellt, von } = zielzustandZahl(z);
  const offen = offenePunkte(z);
  const liste = h(
    'ul',
    { class: 'kz-liste' },
    ...z.map((p) => h('li', { class: `kz-punkt kz-punkt--${p.stand}`, title: p.grund }, h('span', { class: 'kz-name' }, punktText(p.punkt)), h('span', { class: 'kz-stand' }, tc(`st_${p.stand}` as const)))),
  );
  return h(
    'div',
    { class: 'kz' },
    h('details', { class: 'kz-mehr' }, h('summary', { class: 'kz-zeile' }, h('span', { class: 'kz-zahl' }, erfuellt === von ? tc('zielzustandAlle', { y: von }) : tc('zielzustand', { x: erfuellt, y: von }))), liste),
    h('div', { class: 'small muted' }, tc('feedCheck')),
    offen.length ? h('div', { class: 'kz-offen small muted' }, tc('offen', { punkte: offen.map(punktText).join(', ') })) : null,
  );
}

/** The cards: core in order, then optional and clean-up folded. Ignored cards are left out (the footer counts them). */
export function kartenListe(d: KartenDaten): HTMLElement {
  const sichtbar = (l: Karte[]) => l.filter((k) => !d.wahl.istIgnoriert(k.id));
  const kern = sichtbar(d.kern);
  const rest = sichtbar(d.rest);
  return h(
    'div',
    { class: 'kk-block' },
    ticketKnopf(d.ticket),
    kern.length ? h('ol', { class: 'kk-liste' }, ...kern.map((k) => karte(k, d))) : h('p', { class: 'small muted kk-leer' }, tc('keineKarten')),
    rest.length ? h('details', { class: 'kk-rest' }, h('summary', {}, tc('restTitel', { n: rest.length })), h('ol', { class: 'kk-liste' }, ...rest.map((k) => karte(k, d)))) : null,
  );
}

/** The internal field names of a card (step order, each once): only in the details, never on the card itself. */
export function interneNamen(k: Karte): string[] {
  if (k.quelle === 'regel') return [k.regel.vorschlag.feld];
  if (k.aktion.art !== 'vorschlag') return [];
  return [...new Set(k.aktion.v.schritte.flatMap((s) => (s.art === 'aendern' ? [s.feld] : [])))];
}

/** One line per change of a card, for the confirmation before "Umsetzen" (real names only locally). */
export function bestaetigenZeilen(k: Karte, d: Pick<KartenDaten, 'name' | 'zeige' | 'betroffen'> & Partial<Pick<KartenDaten, 'umstellen'>>): string[] {
  if (k.quelle === 'regel') {
    const r = k.regel;
    return [`${r.vorschlag.element.name || r.vorschlag.element.id} · ${feldAnzeige('tag', r.vorschlag.feld)}: ${regelAltText(r)} → ${regelNeuText(r)}`];
  }
  if (k.aktion.art !== 'vorschlag') return [];
  return k.aktion.v.schritte.map((s, i) => {
    if (s.art === 'variable_anlegen') return tc('anlegen', { name: s.name });
    if (s.art === 'tag_anlegen' || s.art === 'trigger_anlegen') return definition(s);
    const element = d.name(s.element_art, s.element_id) ?? `${s.element_art} ${s.element_id}`;
    const betroffen = s.element_art === 'trigger' ? d.betroffen(k, i) : null;
    const am = s.alt.art === 'trigger' && d.umstellen ? d.umstellen(k, i) : null;
    const tags = am ? ` (${umstellenZeilen(s, am, d).join('; ')})` : '';
    return `${element} · ${feldAnzeige(s.element_art, s.feld)}: ${wertText(s.alt, d)} → ${wertText(s.neu, d)}${betroffen ? ` (${betroffenText(betroffen)})` : ''}${tags}`;
  });
}

export interface FussDaten {
  /** Cards that would be written now (accepted and still allowed), in the order shown. */
  wahl: Karte[];
  ignoriert: number;
  bestaetigen: boolean;
  laeuft: boolean;
  bilanz: string | null;
  /** One line per change of a card for the confirmation. */
  liste: (k: Karte) => string[];
  fragen: () => void;
  abbrechen: () => void;
  ausfuehren: () => void;
  einblenden: () => void;
  /** After a write: GTM shows the new state only after a reload; null = nothing written yet. */
  neuLaden: (() => void) | null;
}

/** The fixed footer of the panel: "Umsetzen (n)", the confirmation with the list, "n ignored" to show them again. */
export function kartenFuss(f: FussDaten): HTMLElement {
  const n = f.wahl.length;
  const ignoriert = f.ignoriert
    ? h('span', { class: 'kf-ignoriert' }, tc('ignoriertN', { n: f.ignoriert }), ' ', h('button', { class: 'link-btn', type: 'button', onClick: () => f.einblenden() }, tc('einblenden')))
    : null;
  if (f.bestaetigen && n > 0 && !f.laeuft) {
    const ja = h('button', { class: 'btn primary small', type: 'button', onClick: () => f.ausfuehren() }, tc('ja', { n }));
    setTimeout(() => ja.isConnected && ja.focus(), 0);
    return h(
      'div',
      { class: 'kf kf--frage', role: 'group', 'aria-label': tc('frage', { n }) },
      h('div', { class: 'kf-frage' }, tc('frage', { n })),
      h('ol', { class: 'kf-liste' }, ...f.wahl.flatMap((k) => f.liste(k).map((z) => h('li', {}, z)))),
      h('div', { class: 'small muted' }, tc('hinweis')),
      h('div', { class: 'kk-knoepfe' }, ja, h('button', { class: 'btn small', type: 'button', onClick: () => f.abbrechen() }, tc('abbrechen'))),
    );
  }
  return h(
    'div',
    { class: 'kf' },
    h('button', { class: 'btn primary small kf-umsetzen', type: 'button', disabled: n === 0 || f.laeuft, onClick: () => f.fragen() }, tc('umsetzen', { n })),
    h('span', { class: 'kf-status small muted', role: 'status' }, f.laeuft ? tc('laeuftAlle') : f.bilanz ?? ''),
    f.neuLaden && !f.laeuft ? h('button', { class: 'link-btn', type: 'button', onClick: () => f.neuLaden!() }, tc('neuLaden')) : null,
    ignoriert,
  );
}
