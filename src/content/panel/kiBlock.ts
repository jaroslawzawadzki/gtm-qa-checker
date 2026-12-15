// Block "Einschätzung von Claude" of the QA tab (decision Daniel 2026-12-14): sources, summary, contradictions,
// findings by area, suggestions of Claude (separate from the rule suggestions, never pre-ticked) and steps by hand.
// Draws only: the state comes from src/content/kiEinschaetzung.ts, the tick decision from src/content/kiPruefung.ts.
// Writing (Go Daniel 14.12.2026): a footer like the rule list, "Ausgewählte umsetzen (n)" with a confirmation in the
// panel; the run itself is in panel/qaTab.ts (one write after the other, result per row, one reload at the end).
import { defineMessages, formatDateTime } from '../../i18n';
import { BEREICHE, type Bereich, type KiBefund, type KiVorschlag, type KiWert } from '../../hub/ki-einschaetzung.mjs';
import { SCHREIBTEIL } from '../../shared/fassung';
import type { KeinGrund, KiZustand, Quellen } from '../kiEinschaetzung';
import type { Grund, Pruefung } from '../kiPruefung';
import { betroffenKurz, type BetroffenerTag } from '../kiUmsetzen';
import { h } from './dom';
import { hakenAus } from '../vorschlagKarte';

const tki = defineMessages({
  en: {
    titel: 'Assessment by Claude',
    laedt: 'Claude is reading the container structure...',
    ki_aus: 'AI is switched off in the Tracking Hub: no assessment.',
    nicht_gekoppelt: 'Not linked with the Tracking Hub: no assessment.',
    limit: 'Daily AI limit reached: no assessment today.',
    zu_gross: 'Too large: the container structure exceeds the limit of the Tracking Hub. Nothing was sent.',
    verworfen: 'Answer discarded ({why}).',
    anbieter: 'The AI provider returned an error ({why}). Try again later.',
    keine_verbindung: 'No connection to the Tracking Hub: no assessment.',
    kein_container: 'No assessment: the public id of the container is not known yet.',
    anfrage: 'The Tracking Hub did not accept the request: no assessment.',
    sonst: 'No assessment ({why}).',
    qContainer: 'Container',
    qWebsite: 'Website',
    version: 'version {id}',
    arbeitsbereich: 'workspace {id}',
    standUnbekannt: 'state unknown',
    gelesen: 'read {when}',
    geaendert: 'changed {when}',
    lauf: 'run of {when}',
    ohneWebsite: 'without website data',
    aelter: 'The website data is older than the last change of the container: it counts only as a hint.',
    gespeichert: 'Stored, from {when} (container unchanged, no new request).',
    neu: 'New, from {when}.',
    gekuerzt: 'Shortened: {n} paused tags were not sent.',
    widersprueche: 'Contradictions ({n})',
    sagtContainer: 'Container',
    zeigtWebsite: 'Website',
    befunde: 'Findings ({n})',
    keineBefunde: 'Claude reports no finding.',
    wo: 'Where',
    warum: 'Why',
    wasTun: 'What to do',
    ganzerContainer: 'whole container',
    feld: 'field {feld}',
    q_container: 'Container',
    q_website: 'Website',
    q_beide: 'both',
    s_kritisch: 'Critical',
    s_warnung: 'Warning',
    s_hinweis: 'Hint',
    b_fast: 'FAST',
    b_sst: 'Server-side tracking',
    b_google_ads: 'Google Ads',
    b_microsoft_ads: 'Microsoft Ads',
    b_ga4: 'GA4',
    b_sonstiges: 'Other',
    vorschlaege: 'Suggestion by Claude ({n})',
    keineVorschlaege: 'Claude suggests no change.',
    waehlen: 'Select: {name}',
    braucht: 'Needs a decision: {why}',
    regelWiderspruch: 'Rule and Claude contradict each other.',
    umsetzenAus: 'Applying suggestions by Claude is switched off. Change the field yourself in GTM.',
    nurLesen: 'View only. Writing comes with the next version.',
    leer: '(empty)',
    code: '(code)',
    tabelle: '(table)',
    vonHand: 'By hand ({n})',
    o_website: 'Website',
    o_cookie_tool: 'Cookie tool',
    o_stape: 'Stape',
    o_server_container: 'Server container',
    o_sonstiges: 'Other',
    z_kunde: 'Client',
    z_agentur: 'Agency',
    z_wir: 'We',
    g_kein_arbeitsbereich: 'the check did not run on a workspace',
    g_element_fehlt: 'the element is not in the workspace',
    g_html_tag: 'Custom HTML tags are never changed',
    g_js_variable: 'Custom JavaScript variables are never changed',
    g_code_feld: 'code fields are never changed',
    g_feld_fehlt: 'the field does not belong to this element',
    g_code_wert: 'the value is code',
    g_alt_passt_nicht: 'the old value no longer matches the workspace',
    g_neu_art: 'the new value has no allowed form',
    g_variable_fehlt: 'the variable does not exist in the container (or not exactly once)',
    g_auswahl_form: 'the new value is not a simple choice',
    g_text_zeichen: 'the new text contains angle brackets or variable braces',
    g_text_code: 'the new text looks like code',
    g_text_laenge: 'the new text is longer than 200 characters',
    g_platzhalter_unbekannt: 'the placeholder is unknown',
    g_leer_form: 'empty must not carry a value',
    g_feld_nicht_schreibbar: 'the extension does not write this field yet',
    g_wert_nicht_schreibbar: 'the extension does not write this value yet',
    g_betroffene_tags_fehlen: 'it is not known which tags use this trigger',
    g_zu_viele_betroffene_tags: 'more than 100 tags use this trigger; change it in GTM by hand',
    g_schalter_aus: 'switch off',
    betrifft0: 'affects no tag',
    betrifft1: 'affects 1 tag: {namen}',
    betrifft: 'affects {n} tags: {namen}',
    weitere: 'and {k} more',
    ausnahme: 'exception',
    umsetzen: 'Apply selected ({n})',
    bestaetigenFrage: 'Create {n} changes by Claude in the workspace?',
    bestaetigenHinweis: 'Only the workspace changes. Nothing is published.',
    bestaetigenJa: 'Yes, create {n}',
    abbrechen: 'Cancel',
    laeuft: 'Creating in the workspace, one after the other...',
    zeileLaeuft: 'Creating in the workspace...',
    bilanz: '{ok} of {n} created in the workspace.',
    angelegt: 'Created in the workspace.',
    oauth: 'Writing is not set up yet: the OAuth client is missing.',
  },
  de: {
    titel: 'Einschätzung von Claude',
    laedt: 'Claude liest den Aufbau des Containers...',
    ki_aus: 'KI ist im Tracking Hub aus: keine Einschätzung.',
    nicht_gekoppelt: 'Nicht mit dem Tracking Hub gekoppelt: keine Einschätzung.',
    limit: 'KI-Tageslimit erreicht: heute keine Einschätzung.',
    zu_gross: 'Zu groß: der Aufbau des Containers liegt über der Grenze des Tracking Hubs. Es wurde nichts gesendet.',
    verworfen: 'Antwort verworfen ({why}).',
    anbieter: 'Der KI-Anbieter meldet einen Fehler ({why}). Später noch einmal versuchen.',
    keine_verbindung: 'Keine Verbindung zum Tracking Hub: keine Einschätzung.',
    kein_container: 'Keine Einschätzung: die öffentliche Kennung des Containers ist noch nicht bekannt.',
    anfrage: 'Der Tracking Hub hat die Anfrage nicht angenommen: keine Einschätzung.',
    sonst: 'Keine Einschätzung ({why}).',
    qContainer: 'Container',
    qWebsite: 'Website',
    version: 'Version {id}',
    arbeitsbereich: 'Arbeitsbereich {id}',
    standUnbekannt: 'Stand unbekannt',
    gelesen: 'gelesen {when}',
    geaendert: 'geändert {when}',
    lauf: 'Lauf vom {when}',
    ohneWebsite: 'ohne Website-Daten',
    aelter: 'Die Website-Daten sind älter als die letzte Änderung am Container: sie zählen nur als Hinweis.',
    gespeichert: 'Gespeichert, vom {when} (Container unverändert, keine neue Anfrage).',
    neu: 'Neu, vom {when}.',
    gekuerzt: 'Gekürzt: {n} pausierte Tags nicht mitgeschickt.',
    widersprueche: 'Widersprüche ({n})',
    sagtContainer: 'Container',
    zeigtWebsite: 'Website',
    befunde: 'Befunde ({n})',
    keineBefunde: 'Claude meldet keinen Befund.',
    wo: 'Wo',
    warum: 'Warum',
    wasTun: 'Was tun',
    ganzerContainer: 'ganzer Container',
    feld: 'Feld {feld}',
    q_container: 'Container',
    q_website: 'Website',
    q_beide: 'beide',
    s_kritisch: 'Kritisch',
    s_warnung: 'Warnung',
    s_hinweis: 'Hinweis',
    b_fast: 'FAST',
    b_sst: 'Serverseitiges Tracking',
    b_google_ads: 'Google Ads',
    b_microsoft_ads: 'Microsoft Ads',
    b_ga4: 'GA4',
    b_sonstiges: 'Sonstiges',
    vorschlaege: 'Vorschlag von Claude ({n})',
    keineVorschlaege: 'Claude schlägt keine Änderung vor.',
    waehlen: 'Auswählen: {name}',
    braucht: 'Braucht Entscheidung: {why}',
    regelWiderspruch: 'Regel und Claude widersprechen sich.',
    umsetzenAus: 'Das Umsetzen von Vorschlägen von Claude ist ausgeschaltet. Ändere das Feld selbst im GTM.',
    nurLesen: 'Nur Ansicht. Schreiben kommt mit der nächsten Fassung.',
    leer: '(leer)',
    code: '(Code)',
    tabelle: '(Tabelle)',
    vonHand: 'Von Hand ({n})',
    o_website: 'Website',
    o_cookie_tool: 'Cookie-Tool',
    o_stape: 'Stape',
    o_server_container: 'Server-Container',
    o_sonstiges: 'Sonstiges',
    z_kunde: 'Kunde',
    z_agentur: 'Agentur',
    z_wir: 'Wir',
    g_kein_arbeitsbereich: 'die Prüfung lief nicht auf einem Arbeitsbereich',
    g_element_fehlt: 'das Element gibt es im Arbeitsbereich nicht',
    g_html_tag: 'Custom-HTML-Tags werden nie geändert',
    g_js_variable: 'Custom-JavaScript-Variablen werden nie geändert',
    g_code_feld: 'Code-Felder werden nie geändert',
    g_feld_fehlt: 'das Feld gehört nicht zu diesem Element',
    g_code_wert: 'der Wert ist Code',
    g_alt_passt_nicht: 'der alte Wert passt nicht mehr zum Arbeitsbereich',
    g_neu_art: 'der neue Wert hat keine erlaubte Form',
    g_variable_fehlt: 'die Variable gibt es im Container nicht (oder nicht genau einmal)',
    g_auswahl_form: 'der neue Wert ist kein einfacher Auswahlwert',
    g_text_zeichen: 'der neue Text enthält spitze oder geschweifte Klammern',
    g_text_code: 'der neue Text sieht nach Code aus',
    g_text_laenge: 'der neue Text ist länger als 200 Zeichen',
    g_platzhalter_unbekannt: 'der Platzhalter ist unbekannt',
    g_leer_form: 'leer darf keinen Wert tragen',
    g_feld_nicht_schreibbar: 'dieses Feld schreibt die Erweiterung noch nicht',
    g_wert_nicht_schreibbar: 'diesen Wert schreibt die Erweiterung noch nicht',
    g_betroffene_tags_fehlen: 'welche Tags diesen Trigger nutzen, ist nicht bekannt',
    g_zu_viele_betroffene_tags: 'mehr als 100 Tags nutzen diesen Trigger; bitte in GTM von Hand ändern',
    g_schalter_aus: 'Schalter aus',
    betrifft0: 'betrifft keinen Tag',
    betrifft1: 'betrifft 1 Tag: {namen}',
    betrifft: 'betrifft {n} Tags: {namen}',
    weitere: 'und {k} weitere',
    ausnahme: 'Ausnahme',
    umsetzen: 'Ausgewählte umsetzen ({n})',
    bestaetigenFrage: '{n} Änderungen von Claude im Arbeitsbereich anlegen?',
    bestaetigenHinweis: 'Es ändert sich nur der Arbeitsbereich. Nichts wird veröffentlicht.',
    bestaetigenJa: 'Ja, {n} anlegen',
    abbrechen: 'Abbrechen',
    laeuft: 'Lege im Arbeitsbereich an, eine nach der anderen...',
    zeileLaeuft: 'Lege im Arbeitsbereich an...',
    bilanz: '{ok} von {n} im Arbeitsbereich angelegt.',
    angelegt: 'Im Arbeitsbereich angelegt.',
    oauth: 'Schreiben ist noch nicht eingerichtet: der OAuth-Client fehlt.',
  },
  pl: {
    titel: 'Ocena Claude',
    laedt: 'Claude czyta strukturę kontenera...',
    ki_aus: 'AI jest wyłączone w Tracking Hub: brak oceny.',
    nicht_gekoppelt: 'Brak połączenia z Tracking Hub: brak oceny.',
    limit: 'Dzienny limit AI wyczerpany: dziś brak oceny.',
    zu_gross: 'Za duże: struktura kontenera przekracza limit Tracking Hub. Nic nie wysłano.',
    verworfen: 'Odpowiedź odrzucona ({why}).',
    anbieter: 'Dostawca AI zgłasza błąd ({why}). Spróbuj później.',
    keine_verbindung: 'Brak połączenia z Tracking Hub: brak oceny.',
    kein_container: 'Brak oceny: publiczny identyfikator kontenera nie jest jeszcze znany.',
    anfrage: 'Tracking Hub nie przyjął zapytania: brak oceny.',
    sonst: 'Brak oceny ({why}).',
    qContainer: 'Kontener',
    qWebsite: 'Strona',
    version: 'wersja {id}',
    arbeitsbereich: 'obszar roboczy {id}',
    standUnbekannt: 'stan nieznany',
    gelesen: 'odczytano {when}',
    geaendert: 'zmieniono {when}',
    lauf: 'przebieg z {when}',
    ohneWebsite: 'bez danych ze strony',
    aelter: 'Dane ze strony są starsze niż ostatnia zmiana w kontenerze: liczą się tylko jako wskazówka.',
    gespeichert: 'Zapisane, z {when} (kontener bez zmian, bez nowego zapytania).',
    neu: 'Nowe, z {when}.',
    gekuerzt: 'Skrócono: nie wysłano {n} wstrzymanych tagów.',
    widersprueche: 'Sprzeczności ({n})',
    sagtContainer: 'Kontener',
    zeigtWebsite: 'Strona',
    befunde: 'Wyniki ({n})',
    keineBefunde: 'Claude nie zgłasza żadnego wyniku.',
    wo: 'Gdzie',
    warum: 'Dlaczego',
    wasTun: 'Co zrobić',
    ganzerContainer: 'cały kontener',
    feld: 'pole {feld}',
    q_container: 'Kontener',
    q_website: 'Strona',
    q_beide: 'oba',
    s_kritisch: 'Krytyczne',
    s_warnung: 'Ostrzeżenie',
    s_hinweis: 'Wskazówka',
    b_fast: 'FAST',
    b_sst: 'Śledzenie po stronie serwera',
    b_google_ads: 'Google Ads',
    b_microsoft_ads: 'Microsoft Ads',
    b_ga4: 'GA4',
    b_sonstiges: 'Inne',
    vorschlaege: 'Propozycja Claude ({n})',
    keineVorschlaege: 'Claude nie proponuje żadnej zmiany.',
    waehlen: 'Zaznacz: {name}',
    braucht: 'Wymaga decyzji: {why}',
    regelWiderspruch: 'Reguła i Claude są sprzeczne.',
    umsetzenAus: 'Stosowanie propozycji Claude jest wyłączone. Zmień pole samodzielnie w GTM.',
    nurLesen: 'Tylko podgląd. Zapis pojawi się w następnej wersji.',
    leer: '(puste)',
    code: '(kod)',
    tabelle: '(tabela)',
    vonHand: 'Ręcznie ({n})',
    o_website: 'Strona',
    o_cookie_tool: 'Narzędzie cookie',
    o_stape: 'Stape',
    o_server_container: 'Kontener serwerowy',
    o_sonstiges: 'Inne',
    z_kunde: 'Klient',
    z_agentur: 'Agencja',
    z_wir: 'My',
    g_kein_arbeitsbereich: 'sprawdzenie nie działało na obszarze roboczym',
    g_element_fehlt: 'elementu nie ma w obszarze roboczym',
    g_html_tag: 'tagi Custom HTML nigdy nie są zmieniane',
    g_js_variable: 'zmienne Custom JavaScript nigdy nie są zmieniane',
    g_code_feld: 'pola z kodem nigdy nie są zmieniane',
    g_feld_fehlt: 'pole nie należy do tego elementu',
    g_code_wert: 'wartość jest kodem',
    g_alt_passt_nicht: 'stara wartość nie zgadza się już z obszarem roboczym',
    g_neu_art: 'nowa wartość nie ma dozwolonej formy',
    g_variable_fehlt: 'zmiennej nie ma w kontenerze (albo nie dokładnie raz)',
    g_auswahl_form: 'nowa wartość nie jest prostą wartością wyboru',
    g_text_zeichen: 'nowy tekst zawiera nawiasy ostre lub klamrowe',
    g_text_code: 'nowy tekst wygląda jak kod',
    g_text_laenge: 'nowy tekst ma więcej niż 200 znaków',
    g_platzhalter_unbekannt: 'symbol zastępczy jest nieznany',
    g_leer_form: 'puste nie może mieć wartości',
    g_feld_nicht_schreibbar: 'rozszerzenie jeszcze nie zapisuje tego pola',
    g_wert_nicht_schreibbar: 'rozszerzenie jeszcze nie zapisuje tej wartości',
    g_betroffene_tags_fehlen: 'nie wiadomo, które tagi używają tego wyzwalacza',
    g_zu_viele_betroffene_tags: 'ponad 100 tagów używa tego wyzwalacza; zmień go ręcznie w GTM',
    g_schalter_aus: 'przełącznik wyłączony',
    betrifft0: 'nie dotyczy żadnego tagu',
    betrifft1: 'dotyczy 1 tagu: {namen}',
    betrifft: 'dotyczy tagów ({n}): {namen}',
    weitere: 'i {k} innych',
    ausnahme: 'wyjątek',
    umsetzen: 'Zastosuj zaznaczone ({n})',
    bestaetigenFrage: 'Utworzyć {n} zmian Claude w obszarze roboczym?',
    bestaetigenHinweis: 'Zmienia się tylko obszar roboczy. Nic nie jest publikowane.',
    bestaetigenJa: 'Tak, utwórz {n}',
    abbrechen: 'Anuluj',
    laeuft: 'Tworzę w obszarze roboczym, jedna po drugiej...',
    zeileLaeuft: 'Tworzę w obszarze roboczym...',
    bilanz: '{ok} z {n} utworzono w obszarze roboczym.',
    angelegt: 'Utworzono w obszarze roboczym.',
    oauth: 'Zapis nie jest jeszcze skonfigurowany: brak klienta OAuth.',
  },
});

/** The reason a suggestion cannot be ticked, in the language of the panel. */
export const grundText = (g: Grund): string => tki(`g_${g}` as const);

/**
 * "affects n tags: Name1, Name2 (exception), ... and k more" for a trigger suggestion, with the real names (only in the
 * panel, never sent). A tag that has the trigger as an exception (blocking trigger) is marked.
 */
export function betroffenText(liste: readonly BetroffenerTag[]): string {
  if (!liste.length) return tki('betrifft0');
  const { zeigen, weitere } = betroffenKurz(liste);
  const namen = zeigen.map((t) => (t.sperrt ? `${t.name} (${tki('ausnahme')})` : t.name)).join(', ') + (weitere ? ` ${tki('weitere', { k: weitere })}` : '');
  return liste.length === 1 ? tki('betrifft1', { namen }) : tki('betrifft', { n: liste.length, namen });
}
/** "Rule and Claude contradict each other" (also shown on the row of the rule suggestion). */
export const regelWiderspruchText = (): string => tki('regelWiderspruch');

const STUFE_KLASSE = { kritisch: 'critical', warnung: 'warning', hinweis: 'info' } as const;

export interface KiBlockDaten {
  zustand: KiZustand;
  /** The tick decision of the check program for one suggestion. */
  pruefung: (v: KiVorschlag) => Pruefung;
  /** Suggestions of Claude (kennung) that a rule suggestion contradicts. */
  widerspruch: ReadonlySet<string>;
  /** Name of an element as the extension holds it (never sent anywhere), or null. */
  name: (art: string, id: string) => string | null;
  /** A value for display: placeholders of the run back to their ids. */
  zeige: (wert: string) => string;
  /** Opens the full list filtered to the element, or null when that is not possible. */
  oeffne: ((art: string, id: string) => void) | null;
  /** A trigger suggestion: the tags that use the trigger (real names, only locally), or null when not known. */
  betroffen: (v: KiVorschlag) => readonly BetroffenerTag[] | null;
  /** Ticked suggestions (kennung). Nothing is ticked by default. */
  auswahl: Set<string>;
  neuZeichnen: () => void;
  /** "Ausgewählte umsetzen" for the suggestions of Claude. */
  umsetzen: KiUmsetzenDaten;
}

export interface KiUmsetzenDaten {
  /** Writing suggestions of Claude is on (kiSchreibenAn: Hub switch, fresh answer, OAuth client). */
  an: boolean;
  /** Writing is set up in this build (OAuth client id present). */
  eingerichtet: boolean;
  /** Ticked rows the check program still allows (kiGewaehlte), in the order shown. */
  gewaehlt: KiVorschlag[];
  bestaetigen: boolean;
  laeuft: boolean;
  bilanz: string | null;
  /** Result per suggestion of the last run (null = running). */
  ergebnisse: ReadonlyMap<string, { ok: boolean; text: string } | null>;
  fragen: () => void;
  abbrechen: () => void;
  ausfuehren: () => void;
}

const wann = (iso: string | null): string | null => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(ms) ? null : formatDateTime(ms);
};

function quellenZeilen(q: Quellen): HTMLElement {
  const c = q.container;
  const teile = [c.version ? tki('version', { id: c.version }) : null, c.arbeitsbereich ? tki('arbeitsbereich', { id: c.arbeitsbereich }) : null].filter(Boolean);
  const zeiten = [wann(c.gelesen) ? tki('gelesen', { when: wann(c.gelesen)! }) : null, wann(c.geaendert) ? tki('geaendert', { when: wann(c.geaendert)! }) : null].filter(Boolean);
  const containerText = [teile.length ? teile.join(' / ') : tki('standUnbekannt'), ...zeiten].join(', ');
  const w = q.website;
  const websiteText = w ? [w.host, wann(w.lauf) ? tki('lauf', { when: wann(w.lauf)! }) : null].filter(Boolean).join(', ') : tki('ohneWebsite');
  return h(
    'div',
    { class: 'ki-quellen' },
    h('div', {}, h('span', { class: 'ki-q' }, `${tki('qContainer')}: `), containerText),
    h('div', {}, h('span', { class: 'ki-q' }, `${tki('qWebsite')}: `), websiteText),
    w?.aelter_als_container === true ? h('div', { class: 'ki-aelter' }, tki('aelter')) : null,
  );
}

function wertText(w: KiWert<string>, zeige: (s: string) => string): { text: string; beschreibung: boolean } {
  if (w.art === 'leer') return { text: tki('leer'), beschreibung: true };
  if (w.art === 'code') return { text: tki('code'), beschreibung: true };
  if (w.art === 'tabelle') return { text: tki('tabelle'), beschreibung: true };
  const text = w.wert ?? tki('leer');
  // A shape like [Text, 12 Zeichen] describes the value, it is not the value.
  return { text: zeige(text), beschreibung: w.wert === null || /^\[.*\]$/.test(text) };
}

function ort(b: KiBefund, d: KiBlockDaten): Node {
  const w = b.wo;
  if (w.element_art === 'container' || !w.element_id) return document.createTextNode(tki('ganzerContainer'));
  const name = d.name(w.element_art, w.element_id);
  const text = name ?? `${w.element_art} ${w.element_id}`;
  const id = w.element_id;
  const el =
    name !== null && d.oeffne
      ? h('button', { class: 'link-btn ki-ort', type: 'button', onClick: () => d.oeffne!(w.element_art, id) }, text)
      : h('span', {}, text);
  return w.feld ? h('span', {}, el, `, ${tki('feld', { feld: w.feld })}`) : el;
}

function befund(b: KiBefund, d: KiBlockDaten): HTMLElement {
  return h(
    'details',
    { class: 'ki-befund' },
    h(
      'summary',
      {},
      h('span', { class: `sev-dot ${STUFE_KLASSE[b.stufe]}`, 'aria-hidden': 'true' }),
      h('span', { class: 'sr-only' }, `${tki(`s_${b.stufe}` as const)}: `),
      h('span', { class: 'ki-was' }, b.was),
      h('span', { class: 'ki-quelle' }, tki(`q_${b.quelle}` as const)),
    ),
    h(
      'dl',
      { class: 'ki-zeilen' },
      h('dt', {}, tki('wo')),
      h('dd', {}, ort(b, d)),
      h('dt', {}, tki('warum')),
      h('dd', {}, b.warum),
      h('dt', {}, tki('wasTun')),
      h('dd', {}, b.was_tun),
    ),
  );
}

function vorschlag(v: KiVorschlag, d: KiBlockDaten): HTMLElement {
  const p = d.pruefung(v);
  const name = d.name(v.element_art, v.element_id) ?? `${v.element_art} ${v.element_id}`;
  const alt = wertText(v.alt, d.zeige);
  const neu = wertText(v.neu, d.zeige);
  let box: HTMLInputElement | null = null;
  // Store build without the write part (src/shared/fassung.ts): the tick box is shown, never tickable, with the reason
  // (Daniel 14.12.2026: "Schreiben kommt mit der nächsten Fassung").
  if (!SCHREIBTEIL) box = hakenAus(tki('nurLesen'));
  const ergebnis = d.umsetzen.ergebnisse.get(v.kennung);
  // A row that was just written, or a run in progress: no new tick.
  const frei = p.haken && ergebnis?.ok !== true && !d.umsetzen.laeuft;
  if (SCHREIBTEIL) {
    box = h('input', {
      type: 'checkbox',
      class: 'vl-haken ki-haken',
      disabled: !frei,
      'aria-label': tki('waehlen', { name }),
      onChange: () => {
        if (box!.checked && frei) d.auswahl.add(v.kennung);
        else d.auswahl.delete(v.kennung);
        d.umsetzen.abbrechen();
      },
    }) as HTMLInputElement;
    // Never pre-ticked: only a tick the person set, and only while the check program still allows it.
    box.checked = frei && d.auswahl.has(v.kennung);
  }
  const ergebnisZeile =
    ergebnis === undefined
      ? null
      : ergebnis === null
        ? h('div', { class: 'vl-ergebnis' }, tki('zeileLaeuft'))
        : ergebnis.ok
          ? h('div', { class: 'vl-ergebnis' }, [tki('angelegt'), ergebnis.text].filter(Boolean).join(' '))
          : h('div', { class: 'vl-ergebnis err' }, ergebnis.text);
  // A trigger acts on every tag that uses it: which ones stands in the row, before the tick (Daniel 14.12.2026).
  // Unknown has no line here; the row says why it cannot be ticked (betroffene_tags_fehlen).
  const betroffen = v.element_art === 'trigger' ? d.betroffen(v) : null;
  return h(
    'li',
    { class: 'vl-zeile' },
    box,
    h(
      'div',
      { class: 'vl-inhalt' },
      h('div', { class: 'ki-kopf' }, name, h('span', { class: 'ki-feld' }, ` · ${v.feld}`)),
      betroffen ? h('div', { class: 'ki-betroffen' }, betroffenText(betroffen)) : null,
      h(
        'div',
        { class: 'vl-wechsel' },
        h('span', { class: `vl-alt${alt.beschreibung ? ' beschreibung' : ''}` }, alt.text),
        h('span', { class: 'vl-pfeil', 'aria-hidden': 'true' }, '→'),
        h('span', { class: `vl-neu${neu.beschreibung ? ' beschreibung' : ''}` }, neu.text),
      ),
      h('div', { class: 'ki-grund' }, v.begruendung),
      p.haken
        ? null
        : !SCHREIBTEIL && p.grund === 'schalter_aus'
          ? h('div', { class: 'ki-braucht' }, tki('nurLesen'))
          : h('div', { class: 'ki-braucht' }, tki('braucht', { why: grundText(p.grund) })),
      d.widerspruch.has(v.kennung) ? h('div', { class: 'ki-braucht' }, tki('regelWiderspruch')) : null,
      ergebnisZeile,
    ),
  );
}

/** Footer of the suggestions of Claude: the button, the confirmation in the panel, or the line why not. */
function umsetzFuss(e: { vorschlaege: KiVorschlag[] }, d: KiBlockDaten): Node[] {
  if (!e.vorschlaege.length) return [h('div', { class: 'vl-hinweis small muted' }, tki('keineVorschlaege'))];
  // Build without the write part: one line that says so, no button.
  if (!SCHREIBTEIL) return [h('div', { class: 'vl-hinweis small muted' }, tki('nurLesen'))];
  const u = d.umsetzen;
  if (!u.an) return [h('div', { class: 'vl-hinweis small muted' }, tki(u.eingerichtet ? 'umsetzenAus' : 'oauth'))];
  const n = u.gewaehlt.length;
  if (u.bestaetigen && n > 0 && !u.laeuft) {
    const ja = h('button', { class: 'btn primary small', type: 'button', onClick: () => u.ausfuehren() }, tki('bestaetigenJa', { n }));
    // The question replaces the button: the focus goes to its Yes, not to the page body.
    setTimeout(() => ja.isConnected && ja.focus(), 0);
    const zeile = (v: KiVorschlag): string => {
      const name = d.name(v.element_art, v.element_id) ?? `${v.element_art} ${v.element_id}`;
      const betroffen = v.element_art === 'trigger' ? d.betroffen(v) : null;
      return `${name} · ${v.feld}: ${wertText(v.alt, d.zeige).text} → ${wertText(v.neu, d.zeige).text}${betroffen ? ` (${betroffenText(betroffen)})` : ''}`;
    };
    return [
      h(
        'div',
        { class: 'vl-bestaetigen', role: 'group', 'aria-label': tki('bestaetigenFrage', { n }) },
        h('div', { class: 'vl-frage' }, tki('bestaetigenFrage', { n })),
        h('ul', { class: 'vl-liste' }, ...u.gewaehlt.map((v) => h('li', {}, zeile(v)))),
        h('div', { class: 'small muted' }, tki('bestaetigenHinweis')),
        h('div', { class: 'vl-knoepfe' }, ja, h('button', { class: 'btn small', type: 'button', onClick: () => u.abbrechen() }, tki('abbrechen'))),
      ),
    ];
  }
  return [
    h(
      'div',
      { class: 'vl-knoepfe' },
      h('button', { class: 'btn primary small vl-umsetzen ki-umsetzen', type: 'button', disabled: n === 0 || u.laeuft, onClick: () => u.fragen() }, tki('umsetzen', { n })),
    ),
    h('div', { class: 'vl-hinweis small muted', role: 'status' }, u.laeuft ? tki('laeuft') : u.bilanz ?? ''),
  ];
}

/** "{ok} of {n} created in the workspace." in the language of the panel. */
export const kiBilanzText = (ok: number, n: number): string => tki('bilanz', { ok, n });

const zustandText = (grund: KeinGrund, detail: string | undefined): string => tki(grund, { why: detail ?? '?' });

/** The block. Every state has its line: loading, off, not linked, limit, too large, discarded, provider error. */
export function kiBlock(d: KiBlockDaten): HTMLElement {
  const z = d.zustand;
  const titel = h('h3', { class: 'ki-titel' }, tki('titel'));
  if (z.art === 'laedt') return h('section', { class: 'ki' }, titel, h('p', { class: 'ki-zustand small muted', role: 'status' }, tki('laedt')));
  if (z.art === 'kein') return h('section', { class: 'ki' }, titel, h('p', { class: 'ki-zustand small muted', role: 'status' }, zustandText(z.grund, z.detail)));
  const e = z.antwort.einschaetzung;
  const zeit = formatDateTime(z.zeit);
  const nachBereich = BEREICHE.map((b) => [b, e.befunde.filter((x) => x.bereich === b)] as [Bereich, KiBefund[]]).filter(([, liste]) => liste.length);
  return h(
    'section',
    { class: 'ki' },
    titel,
    quellenZeilen(z.antwort.quellen),
    h('p', { class: 'ki-zustand small muted' }, z.gespeichert ? tki('gespeichert', { when: zeit }) : tki('neu', { when: zeit }), z.gekuerzt > 0 ? ` ${tki('gekuerzt', { n: z.gekuerzt })}` : ''),
    h('p', { class: 'ki-text' }, e.zusammenfassung),
    e.widersprueche.length
      ? h(
          'div',
          { class: 'ki-teil' },
          h('div', { class: 'ki-gruppe' }, tki('widersprueche', { n: e.widersprueche.length })),
          h(
            'ul',
            { class: 'ki-liste' },
            ...e.widersprueche.map((w) =>
              h(
                'li',
                { class: 'ki-karte' },
                h('div', { class: 'ki-was' }, w.was),
                h('dl', { class: 'ki-zeilen' }, h('dt', {}, tki('sagtContainer')), h('dd', {}, w.container), h('dt', {}, tki('zeigtWebsite')), h('dd', {}, w.website)),
              ),
            ),
          ),
        )
      : null,
    h('div', { class: 'ki-gruppe' }, tki('befunde', { n: e.befunde.length })),
    e.befunde.length
      ? h('div', { class: 'ki-teil' }, ...nachBereich.flatMap(([b, liste]) => [h('div', { class: 'ki-bereich' }, `${tki(`b_${b}` as const)} (${liste.length})`), ...liste.map((x) => befund(x, d))]))
      : h('p', { class: 'small muted ki-zustand' }, tki('keineBefunde')),
    h(
      'ol',
      { class: 'top ki-vorschlaege' },
      h('li', { class: 'vl-kopf' }, h('span', { class: 'vl-titel' }, tki('vorschlaege', { n: e.vorschlaege.length }))),
      ...e.vorschlaege.map((v) => vorschlag(v, d)),
      h('li', { class: 'vl-fuss' }, ...umsetzFuss(e, d)),
    ),
    e.von_hand.length
      ? h(
          'div',
          { class: 'ki-teil' },
          h('div', { class: 'ki-gruppe' }, tki('vonHand', { n: e.von_hand.length })),
          h(
            'ul',
            { class: 'ki-liste' },
            ...e.von_hand.map((x) => h('li', { class: 'ki-karte' }, h('div', {}, x.was), h('div', { class: 'ki-wer' }, `${tki(`o_${x.wo}` as const)} · ${tki(`z_${x.zustaendig}` as const)}`))),
          ),
        )
      : null,
  );
}
