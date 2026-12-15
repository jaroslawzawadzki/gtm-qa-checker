// Block "Einschätzung von Claude" of the QA tab (decision Daniel 2026-12-14): sources, summary, contradictions,
// findings by area, suggestions of Claude (separate from the rule suggestions, never pre-ticked) and steps by hand.
// Draws only: the state comes from src/content/kiEinschaetzung.ts, the tick decision from src/content/kiPruefung.ts.
// Writing (Go Daniel 14.12.2026): a footer like the rule list, "Ausgewählte umsetzen (n)" with a confirmation in the
// panel; the run itself is in panel/qaTab.ts (one write after the other, result per row, one reload at the end).
import { defineMessages, formatDateTime } from '../../i18n';
import type { KiWert } from '../../hub/ki-einschaetzung.mjs';
import { SCHREIBTEIL } from '../../shared/fassung';
import { erneutSinnvoll, stationen, type KeinGrund, type KiZustand, type Quellen, type Station, type Stationen } from '../kiEinschaetzung';
import { KI_ZEITLIMIT_MS } from '../../llm/aufbau';
import type { Grund } from '../kiPruefung';
import { betroffenKurz, type BetroffenerTag } from '../kiUmsetzen';
import { h } from './dom';

const tki = defineMessages({
  en: {
    titel: 'Assessment by Claude',
    schritte: 'Steps of the assessment',
    st_container: 'Container',
    st_website: 'Website',
    st_claude: 'Claude',
    s_wartet: 'waiting',
    s_laeuft: 'running',
    s_prueft: 'checking suggestions',
    s_fertig: 'done',
    s_ohne: 'without website data',
    lauf_anfrage: 'Claude is assessing the structure.',
    lauf_pruefen: 'Suggestions are being checked.',
    sek: '{s} s',
    laenger: 'Taking longer than usual (usually about {s} s).',
    standGespeichert: 'As of {when}. Container unchanged, from storage.',
    standNeu: 'As of {when}. Assessed in {s} s.',
    standNeuOhneDauer: 'As of {when}. Newly assessed.',
    neuBewerten: 'Assess again',
    erneut: 'Try again',
    nichtVerfuegbar: 'Assessment not available right now.',
    ki_aus: 'AI is switched off in the Tracking Hub: no assessment.',
    nicht_gekoppelt: 'Not linked with the Tracking Hub: no assessment.',
    limit: 'Daily AI limit reached: no assessment today.',
    zu_gross: 'Too large: the container structure exceeds the limit of the Tracking Hub. Nothing was sent.',
    verworfen: 'Answer discarded ({why}).',
    anbieter: 'The AI provider returned an error ({why}). Try again later.',
    keine_verbindung: 'Tracking Hub not reachable: no assessment.',
    zeit: 'Time exceeded: no answer from Claude after {s} s.',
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
    b_openai_ads: 'OpenAI Ads',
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
    g_schritt_unbekannt: 'the extension does not know this kind of change yet; update the extension to use it',
    g_trigger_fehlt: 'the new trigger is not in this container, is the same as the old one or is already set at this tag',
    g_betroffene_tags_fehlen: 'it is not known which tags use this trigger',
    g_zu_viele_betroffene_tags: 'more than 100 tags use this trigger; change it in GTM by hand',
    g_schalter_aus: 'switch off',
    g_anlage_nicht_zuerst: 'a new variable may only be step 1',
    g_anlage_typ: 'only data layer, constant or user-provided data variables can be created',
    g_name_praefix: 'the name of the new variable does not follow the naming rule',
    g_anlage_feld: 'a field of the new variable is not allowed',
    g_name_vergeben: 'a variable with this name already exists',
    g_ec_ohne_nutzerdaten: 'the website result shows no user data in the data layer',
    g_schritt_doppelt: 'two steps change the same field',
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
    schritte: 'Schritte der Einschätzung',
    st_container: 'Container',
    st_website: 'Website',
    st_claude: 'Claude',
    s_wartet: 'wartet',
    s_laeuft: 'läuft',
    s_prueft: 'prüft Vorschläge',
    s_fertig: 'fertig',
    s_ohne: 'ohne Website-Daten',
    lauf_anfrage: 'Claude bewertet den Aufbau.',
    lauf_pruefen: 'Vorschläge werden geprüft.',
    sek: '{s} s',
    laenger: 'Dauert länger als üblich (sonst etwa {s} s).',
    standGespeichert: 'Stand: {when}. Container unverändert, aus dem Speicher.',
    standNeu: 'Stand: {when}. Neu bewertet in {s} s.',
    standNeuOhneDauer: 'Stand: {when}. Neu bewertet.',
    neuBewerten: 'Neu bewerten',
    erneut: 'Erneut versuchen',
    nichtVerfuegbar: 'Einschätzung gerade nicht verfügbar.',
    ki_aus: 'KI ist im Tracking Hub aus: keine Einschätzung.',
    nicht_gekoppelt: 'Nicht mit dem Tracking Hub gekoppelt: keine Einschätzung.',
    limit: 'KI-Tageslimit erreicht: heute keine Einschätzung.',
    zu_gross: 'Zu groß: der Aufbau des Containers liegt über der Grenze des Tracking Hubs. Es wurde nichts gesendet.',
    verworfen: 'Antwort verworfen ({why}).',
    anbieter: 'Der KI-Anbieter meldet einen Fehler ({why}). Später noch einmal versuchen.',
    keine_verbindung: 'Tracking Hub nicht erreichbar: keine Einschätzung.',
    zeit: 'Zeit überschritten: keine Antwort von Claude nach {s} s.',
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
    b_openai_ads: 'OpenAI Ads',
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
    g_schritt_unbekannt: 'diese Art von Änderung kennt die Erweiterung noch nicht; nach einem Update der Erweiterung geht sie',
    g_trigger_fehlt: 'der neue Trigger fehlt in diesem Container, ist derselbe wie der alte oder hängt schon an diesem Tag',
    g_betroffene_tags_fehlen: 'welche Tags diesen Trigger nutzen, ist nicht bekannt',
    g_zu_viele_betroffene_tags: 'mehr als 100 Tags nutzen diesen Trigger; bitte in GTM von Hand ändern',
    g_schalter_aus: 'Schalter aus',
    g_anlage_nicht_zuerst: 'eine neue Variable darf nur Schritt 1 sein',
    g_anlage_typ: 'angelegt werden nur Datenschicht-, Konstanten- und Nutzerdaten-Variablen',
    g_name_praefix: 'der Name der neuen Variable folgt nicht der Namensregel',
    g_anlage_feld: 'ein Feld der neuen Variable ist nicht erlaubt',
    g_name_vergeben: 'eine Variable mit diesem Namen gibt es schon',
    g_ec_ohne_nutzerdaten: 'das Website-Ergebnis zeigt keine Nutzerdaten in der Datenschicht',
    g_schritt_doppelt: 'zwei Schritte ändern dasselbe Feld',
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
    schritte: 'Etapy oceny',
    st_container: 'Kontener',
    st_website: 'Strona',
    st_claude: 'Claude',
    s_wartet: 'czeka',
    s_laeuft: 'trwa',
    s_prueft: 'sprawdza propozycje',
    s_fertig: 'gotowe',
    s_ohne: 'bez danych ze strony',
    lauf_anfrage: 'Claude ocenia strukturę.',
    lauf_pruefen: 'Propozycje są sprawdzane.',
    sek: '{s} s',
    laenger: 'Trwa dłużej niż zwykle (zwykle około {s} s).',
    standGespeichert: 'Stan: {when}. Kontener bez zmian, z pamięci.',
    standNeu: 'Stan: {when}. Oceniono w {s} s.',
    standNeuOhneDauer: 'Stan: {when}. Nowa ocena.',
    neuBewerten: 'Oceń ponownie',
    erneut: 'Spróbuj ponownie',
    nichtVerfuegbar: 'Ocena jest teraz niedostępna.',
    ki_aus: 'AI jest wyłączone w Tracking Hub: brak oceny.',
    nicht_gekoppelt: 'Brak połączenia z Tracking Hub: brak oceny.',
    limit: 'Dzienny limit AI wyczerpany: dziś brak oceny.',
    zu_gross: 'Za duże: struktura kontenera przekracza limit Tracking Hub. Nic nie wysłano.',
    verworfen: 'Odpowiedź odrzucona ({why}).',
    anbieter: 'Dostawca AI zgłasza błąd ({why}). Spróbuj później.',
    keine_verbindung: 'Tracking Hub nieosiągalny: brak oceny.',
    zeit: 'Przekroczono czas: brak odpowiedzi Claude po {s} s.',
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
    b_openai_ads: 'OpenAI Ads',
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
    g_schritt_unbekannt: 'rozszerzenie jeszcze nie zna tego rodzaju zmiany; zadziała po aktualizacji rozszerzenia',
    g_trigger_fehlt: 'nowego wyzwalacza nie ma w tym kontenerze, jest taki sam jak stary albo jest już ustawiony przy tym tagu',
    g_betroffene_tags_fehlen: 'nie wiadomo, które tagi używają tego wyzwalacza',
    g_zu_viele_betroffene_tags: 'ponad 100 tagów używa tego wyzwalacza; zmień go ręcznie w GTM',
    g_schalter_aus: 'przełącznik wyłączony',
    g_anlage_nicht_zuerst: 'nowa zmienna może być tylko krokiem 1',
    g_anlage_typ: 'można tworzyć tylko zmienne warstwy danych, stałe i dane użytkownika',
    g_name_praefix: 'nazwa nowej zmiennej nie jest zgodna z zasadą nazewnictwa',
    g_anlage_feld: 'pole nowej zmiennej jest niedozwolone',
    g_name_vergeben: 'zmienna o tej nazwie już istnieje',
    g_ec_ohne_nutzerdaten: 'wynik strony nie pokazuje danych użytkownika w warstwie danych',
    g_schritt_doppelt: 'dwa kroki zmieniają to samo pole',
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
/** The names of a list of tags as betroffenText writes them (exceptions marked, from 5 names on "and k more"). */
export function tagNamen(liste: readonly BetroffenerTag[]): string {
  const { zeigen, weitere } = betroffenKurz(liste);
  return zeigen.map((t) => (t.sperrt ? `${t.name} (${tki('ausnahme')})` : t.name)).join(', ') + (weitere ? ` ${tki('weitere', { k: weitere })}` : '');
}
/** "Rule and Claude contradict each other" (also shown on the row of the rule suggestion). */
export const regelWiderspruchText = (): string => tki('regelWiderspruch');

export interface KiBlockDaten {
  zustand: KiZustand;
  /** Now (ms), for the running time of a loading state. */
  jetzt: number;
  /** "Try again" (neu false) or "assess again" (neu true: past the stored answer). */
  erneut: (neu: boolean) => void;
  /** While suggestions are being written, no new assessment. */
  erneutGesperrt: boolean;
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

/** A value of a suggestion as text in the language of the panel ("(empty)", "(code)", placeholders back to ids). */
export const kiWertAnzeige = (w: KiWert<string>, zeige: (s: string) => string): string => wertText(w, zeige).text;

/** The reason a card of Claude cannot be accepted, in one sentence part (check program, src/content/kiPruefung.ts). */
export const sperrText = (g: Grund): string => (!SCHREIBTEIL && g === 'schalter_aus' ? tki('nurLesen') : grundText(g));
/** Why there is no Accept at all: build without the write part, OAuth client missing, or the Hub switch off. */
export const ohneSchreibenText = (eingerichtet: boolean): string => (!SCHREIBTEIL ? tki('nurLesen') : tki(eingerichtet ? 'umsetzenAus' : 'oauth'));

/** "{ok} of {n} created in the workspace." in the language of the panel. */
export const kiBilanzText = (ok: number, n: number): string => tki('bilanz', { ok, n });

const zustandText = (grund: KeinGrund, detail: string | undefined): string => tki(grund, { why: detail ?? '?', s: Math.round(KI_ZEITLIMIT_MS / 1000) });

/** A failure of the Hub or of the answer (error, discarded or cut answer, time, no connection), not a setting. */
const STOERUNG_HUB: readonly KeinGrund[] = ['verworfen', 'anbieter', 'keine_verbindung', 'zeit', 'anfrage', 'sonst'];

/**
 * The lines of "no assessment" (Daniel 15.12.2026): a failure of the Hub or of the answer says "Assessment not
 * available right now." with the reason below it; a setting (off, not linked, limit, too large, no id) says its own line.
 * The rule cards do not depend on this block and stay usable in every case.
 */
export function keinTexte(grund: KeinGrund, detail?: string): { haupt: string; grund: string | null } {
  return STOERUNG_HUB.includes(grund) ? { haupt: tki('nichtVerfuegbar'), grund: zustandText(grund, detail) } : { haupt: zustandText(grund, detail), grund: null };
}

// --- loading state (Daniel 15.12.2026) -------------------------------------------------------------------------
// Three stations, each with a drawn mark AND its word (colour never alone). Only the running station moves; with
// "reduce motion" its arc stands still (styles.ts). The skeleton has the shape of the result and does not move.

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string>, ...kinder: SVGElement[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kinder);
  return el;
}

/** The mark of a station (16 px, drawn, aria-hidden: the word next to it carries the meaning). */
function marke(art: Station | 'fehler' | 'info'): SVGElement {
  const kreis = (cls: string) => svg('circle', { cx: '8', cy: '8', r: '6.25', class: cls });
  const teile: SVGElement[] =
    art === 'fertig'
      ? [svg('circle', { cx: '8', cy: '8', r: '7', class: 'mk-voll' }), svg('path', { d: 'M4.9 8.15l2.05 2.05 4.2-4.35', class: 'mk-haken' })]
      : art === 'laeuft' || art === 'prueft'
        ? [kreis('mk-spur'), svg('circle', { cx: '8', cy: '8', r: '6.25', class: 'mk-bogen', pathLength: '100' })]
        : art === 'ohne' || art === 'info'
          ? [kreis('mk-ring'), svg('path', { d: 'M5.25 8h5.5', class: 'mk-strich' })]
          : art === 'fehler'
            ? [kreis('mk-fehler'), svg('path', { d: 'M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2', class: 'mk-kreuz' })]
            : [kreis('mk-ring')];
  return svg('svg', { viewBox: '0 0 16 16', width: '16', height: '16', class: `ki-marke mk-${art}`, 'aria-hidden': 'true', focusable: 'false' }, ...teile);
}

function stationenListe(s: Stationen): HTMLElement {
  const eine = (name: 'st_container' | 'st_website' | 'st_claude', st: Station) =>
    h(
      'li',
      { class: `ki-st ki-st--${st}` },
      marke(st),
      h('span', { class: 'ki-st-name' }, tki(name)),
      h('span', { class: 'ki-st-zustand' }, tki(`s_${st}` as const)),
    );
  return h('ol', { class: 'ki-stationen', 'aria-label': tki('schritte') }, eine('st_container', s.container), eine('st_website', s.website), eine('st_claude', s.claude));
}

const sekunden = (ms: number): number => Math.max(0, Math.floor(ms / 1000));

/**
 * Keeps the running time of a loading state current without drawing the block again (focus, ticks and scroll stay):
 * the seconds, and from the usual duration on the calm hint. Called once a second by the QA tab.
 */
export function stelleUhr(wurzel: ParentNode, z: KiZustand, jetzt: number): void {
  if (z.art !== 'laedt') return;
  const sek = wurzel.querySelector('.ki-sek');
  if (sek) sek.textContent = tki('sek', { s: sekunden(jetzt - z.seit) });
  const lang = wurzel.querySelector<HTMLElement>('.ki-laenger');
  if (lang) lang.hidden = z.ueblich === null || jetzt - z.seit <= z.ueblich;
}

/**
 * Placeholder rows in the shape of the result, top to bottom: the two source lines and the "as of" line, the summary,
 * the heading of the findings with one area, three findings. Static: only the running station moves.
 */
function skelett(): HTMLElement {
  const balken = (breite: number) => h('span', { class: 'sk-balken', style: `width:${breite}%` });
  const befundZeile = (breite: number) => h('div', { class: 'sk-befund' }, h('span', { class: 'sk-punkt' }), balken(breite), h('span', { class: 'sk-pille' }));
  return h(
    'div',
    { class: 'ki-skelett', 'aria-hidden': 'true' },
    h('div', { class: 'sk-quellen' }, balken(82), balken(64), balken(48)),
    h('div', { class: 'sk-text' }, balken(100), balken(94), balken(58)),
    h('div', { class: 'sk-kopf' }, balken(24), balken(16)),
    befundZeile(70),
    befundZeile(52),
    befundZeile(78),
  );
}

function ladeAnsicht(z: Extract<KiZustand, { art: 'laedt' }>, d: KiBlockDaten, titel: HTMLElement): HTMLElement {
  const s = stationen(z)!;
  const ueblich = z.ueblich;
  const lang = h('p', { class: 'ki-laenger' }, ueblich !== null ? tki('laenger', { s: Math.max(1, Math.round(ueblich / 1000)) }) : '');
  lang.hidden = ueblich === null || d.jetzt - z.seit <= ueblich;
  return h(
    'section',
    { class: 'ki ki--laedt', 'aria-busy': 'true' },
    titel,
    stationenListe(s),
    h(
      'p',
      { class: 'ki-lauf' },
      // Only the sentence is a live region: the seconds next to it change every second and would be read out each time.
      h('span', { role: 'status' }, tki(z.schritt === 'anfrage' ? 'lauf_anfrage' : 'lauf_pruefen')),
      h('span', { class: 'ki-sek' }, tki('sek', { s: sekunden(d.jetzt - z.seit) })),
    ),
    lang,
    skelett(),
  );
}

/** No assessment: what happened, in one line, and "try again" where that can help. */
function keinAnsicht(z: Extract<KiZustand, { art: 'kein' }>, d: KiBlockDaten, titel: HTMLElement): HTMLElement {
  const stoerung = z.grund !== 'ki_aus' && z.grund !== 'zu_gross' && z.grund !== 'kein_container';
  const texte = keinTexte(z.grund, z.detail);
  return h(
    'section',
    { class: 'ki' },
    titel,
    h(
      'div',
      { class: `ki-fehler${stoerung ? ' ki-fehler--stoerung' : ''}` },
      marke(stoerung ? 'fehler' : 'info'),
      h('div', { class: 'ki-fehler-text', role: 'status' }, h('p', { class: 'ki-fehler-haupt' }, texte.haupt), texte.grund ? h('p', { class: 'ki-fehler-grund' }, texte.grund) : null),
      erneutSinnvoll(z.grund) ? h('button', { class: 'btn small ki-erneut', type: 'button', disabled: d.erneutGesperrt, onClick: () => d.erneut(false) }, tki('erneut')) : null,
    ),
  );
}

/** "As of" line of a result: stored (with "assess again") or fresh (with its duration). */
function standZeile(z: Extract<KiZustand, { art: 'ergebnis' }>, d: KiBlockDaten): HTMLElement {
  const when = formatDateTime(z.zeit);
  const text = z.gespeichert
    ? tki('standGespeichert', { when })
    : z.dauer !== null
      ? tki('standNeu', { when, s: Math.max(1, Math.round(z.dauer / 1000)) })
      : tki('standNeuOhneDauer', { when });
  return h(
    'div',
    { class: 'ki-stand' },
    h('p', { class: 'ki-zustand small muted' }, text, z.gekuerzt > 0 ? ` ${tki('gekuerzt', { n: z.gekuerzt })}` : ''),
    z.gespeichert ? h('button', { class: 'btn small ki-neu', type: 'button', disabled: d.erneutGesperrt, onClick: () => d.erneut(true) }, tki('neuBewerten')) : null,
  );
}

/** The block. Every state has its line: loading, off, not linked, limit, too large, discarded, provider error. */
export function kiBlock(d: KiBlockDaten): HTMLElement {
  const z = d.zustand;
  const titel = h('h3', { class: 'ki-titel' }, tki('titel'));
  // Looking at the store (milliseconds): nothing yet, so a stored answer comes without a loading state.
  if (z.art === 'still') return h('section', { class: 'ki', hidden: true });
  if (z.art === 'laedt') return ladeAnsicht(z, d, titel);
  if (z.art === 'kein') return keinAnsicht(z, d, titel);
  const e = z.antwort.einschaetzung;
  const s = stationen(z);
  return h(
    'section',
    { class: 'ki' },
    titel,
    s ? stationenListe(s) : null,
    quellenZeilen(z.antwort.quellen),
    standZeile(z, d),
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
    // Findings, suggestions and tasks by hand are the cards below the block (kartenBlock.ts): one list, not two.
  );
}
