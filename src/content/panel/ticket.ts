import type { Einschaetzung, KiBefund, KiVonHand } from '../../hub/ki-einschaetzung.mjs';
import type { Quellen } from '../kiEinschaetzung';

export interface TicketQuelle {
  id: string;
  quellen: Quellen;
  sprache: string;
  antwort: Einschaetzung;
}

const wer = { wir: 'wir', agentur: 'Agentur', kunde: 'Kunde' };
const ort = { website: 'Website', cookie_tool: 'Cookie-Tool', stape: 'Stape', server_container: 'Server-Container', sonstiges: 'Tracking-Setup' };
const thema = {
  consent_mode_advanced: 'Einwilligung', enhanced_conversions: 'Erweiterte Conversions',
  dynamisches_remarketing: 'Dynamisches Remarketing', haupt_conversion: 'Haupt-Conversion',
  ads_funnel: 'Google Ads im Checkout', ga4_ereignisse: 'GA4-Ereignisse', fast: 'FAST',
  sst: 'Serverseitiges Tracking', microsoft_openai_ads: 'Microsoft Ads und OpenAI Ads',
};

// Never expand local placeholders. Only copy complete German instructions composed of
// known technical words. Unknown text, identifiers, examples and literals stay on the card.
const woerter = new Set(`
  der die das den dem des ein eine einen einer einem eines für im in am an auf mit von zu bei zum zur als
  und oder dann auch danach vorab erneut nur ohne nicht kein keine keinen ist sind wird werden wurde hat
  fehlt fehlen falsch falsche falscher gesetzt leer doppelt direkt aktiv deaktiviert vorhanden blockiert
  öffne öffnen prüfen prüfe kontrollieren kontrolliere vergleichen vergleiche einrichten anlegen lege erstelle
  erstellen ergänzen ergänze setzen setze ändern korrigieren korrigiere ersetzen aktivieren deaktivieren
  konfigurieren hinterlegen trage eintragen speichern speichere laden testen teste auslösen feuert lädt
  senden sendet erteilen erteilt verweigert wartet benötigt sicherstellen auswahl verbindung verknüpfen
  tag tags google google-tag google-tags ads google-ads konto ads-konto microsoft uet basis basis-tag
  conversion conversion-id conversion-linker conversion-tag conversion-tracking ziel id label kampagne
  web container web-container server server-container server-url server-adresse url server_container_url
  tagging domain subdomain pfad same origin stape loader custom javascript gtm ga4 fast tracking consent
  einwilligung zustimmung auslöser trigger trigger-gruppe gruppe blockierung einstellungen konfiguration
  statistik marketing cookie-tool banner cmp standard default update ad_storage analytics_storage denied
  ereignis ereignisse event kauf purchase add_to_cart checkout begin_checkout seite seiten allen website
  shop warenkorb warenkorbseite bestellseite bestellnummer währung wert parameter variable feld dataLayer
  datenschicht nutzerdaten e-mail telefon vorschau tag-assistant netzwerk arbeitsbereich version aufruf
  gtm-vorschau tag-manager manager tag-manager-konto datalayer variable variablen datenebene shop-system
  füge hinzu aktiviere deaktiviere weise verbinde richte hinterlege wähle aus kopiere
  ersetze entferne entfernung blockieren korrekt richtige richtigen passenden passende fehlenden fehlende
  vorhandene bestehenden vorhandenen aktive zusätzlichen zusätzliche neue neuen neues alle alle-seiten
  zweite zweiten genau einmal doppelte doppelten ausgelöst feuern nach vor unter über
  einstellungen bereich richtlinie consent-mode consent-initialisierung standardwert standardwerte
  tracking-server serverseitig kundenkonto google-tag-manager konfigurations-tag
  klicks seitenaufruf nachricht auslöst bestätige bestätigung schritt browser
  consent-banner cookie-banner update-signal cookies zustimmen ablehnen cookie-keeper custom-loader
  aktivierung tag-auslösung tag-einstellungen website-code code snippet pfad-parameter weiterleitung
  server-container-url pfad-domain healthy post abruf funktionsprüfung zieladresse aufrufen
  wertübergabe betrag bestellsumme bestell-id transaktions-id transaktionswert kaufwert kaufereignis
  ecommerce transaktion transaction_id value currency revenue consent_update page_view view_item
  page-load uet-tag remarketing remarketing-tag conversion-label conversion-wert conversion-währung
  property kennung zuordnen ordne jeweiligen zugehörigen zugehörige löst auslösergruppe geänderten
  initialization initialisierung all pages standardmäßig erforderlich denselben dieselbe einwilligungsstatus
  geht durch alle-seiten-trigger überprüfen sicher stelle messziel
`.toLowerCase().trim().split(/\s+/));
function sicher(s: string): string | null {
  if (!s || s.length > 200 || !/^[\p{L}0-9_ -]+[.!?]?$/u.test(s)) return null;
  const normal = s.replace(/\b(Ads-Konto|Property|Kennung) [A-Z]\b/g, '$1');
  return normal.toLowerCase().replace(/[.!?]$/, '').split(/ +/).every(w => woerter.has(w)) ? s : null;
}

function hinweis(b: KiBefund, h: KiVonHand): [string, string[]] {
  const kontext = [b.was, h.was, ...h.schritte].join(' ');
  if (b.bereich === 'google_ads' && /google[ -]?tag/i.test(kontext) && /fehl|missing|brak|without|ohne/i.test(kontext))
    return ['Zuordnung zum Google-Tag prüfen', ['Vergleiche die Conversion-ID mit den Zielen der Google-Tags.', 'Prüfe für das betroffene Ziel die Server-URL und den Auslöser.']];
  if (b.bereich === 'fast' && /consent|einwilligung|zgod/i.test(kontext))
    return ['FAST und Einwilligung prüfen', ['Öffne die Trigger-Gruppe des FAST-Tags.', 'Vergleiche die Mitglieder mit dem Ereignis und prüfe die Einwilligungsbedingung.']];
  if (b.bereich === 'ga4' && /consent|einwilligung|zgod/i.test(kontext))
    return ['GA4 und Einwilligung prüfen', ['Vergleiche die Auslöser des Ereignisses und der Konfiguration.', 'Prüfe beide mit und ohne Einwilligung.']];
  if (b.punkt) {
    const pruefen = {
      consent_mode_advanced: 'Vergleiche den Standardwert vor dem ersten Tag mit dem Update nach der Auswahl im Banner.',
      enhanced_conversions: 'Prüfe die Variablen für E-Mail und Telefon sowie ihre Freigabe durch die Einwilligung.',
      dynamisches_remarketing: 'Vergleiche Produktkennung und Ereignis mit dem Auslöser des Remarketing-Tags.',
      haupt_conversion: 'Prüfe am Kauf oder Lead die Zuordnung von Wert, Währung und Transaktions-ID.',
      ads_funnel: 'Vergleiche Warenkorb, Checkout und Kauf mit den Auslösern der Ads-Tags.',
      ga4_ereignisse: 'Vergleiche Ereignisnamen, Parameter und Messziel mit der GA4-Konfiguration.',
      fast: 'Prüfe die Zuordnung von Kaufereignis und Auslöser des FAST-Tags.',
      sst: 'Vergleiche die Adresse des Loaders und das Serverziel mit dem eingerichteten Messpfad.',
      microsoft_openai_ads: 'Prüfe, ob das Basistag vor dem Ereignis lädt und der Wert aus der richtigen Variable kommt.',
    };
    return [thema[b.punkt] + ' prüfen', [pruefen[b.punkt], 'Prüfe die Abweichung in ' + ort[h.wo] + ' anhand der Handaufgabe.']];
  }
  const titel = 'Tracking';
  return [titel + ' prüfen', ['Öffne die Handaufgabe im Checker unter „Container prüfen“.', 'Gleiche die dort genannten Schritte mit dem Stand in ' + ort[h.wo] + ' ab und prüfe das Ergebnis.']];
}

function aufgabe(b: KiBefund, h: KiVonHand, de: boolean): string {
  const [titel, standard] = hinweis(b, h);
  const position = b.wo.element_id && /^\d{1,10}$/.test(b.wo.element_id)
    ? ' · ' + ({ tag: 'Tag', variable: 'Variable', trigger: 'Auslöser', container: 'Container' }[b.wo.element_art]) + ' ' + b.wo.element_id : '';
  const schritte = h.schritte.length ? h.schritte : [h.was];
  const ziel = [b.was, h.was, ...schritte].join(' ').match(/\b(?:Ads-Konto|Property|Kennung) [A-Z]\b/)?.[0];
  const feld = b.wo.feld && /^(?:server_container_url|conversionId|orderId|email|conversionValue|currencyCode|tagId|measurementIdOverride|eventName|ausloeser:\d{1,10})$/.test(b.wo.feld) ? b.wo.feld : null;
  const text = de ? schritte.map(sicher) : [];
  const voll = text.length && text.every(Boolean);
  const ausgabe = text.some(Boolean) ? text.map(s => s ?? 'Geschützten Schritt auf der Karte prüfen.') : standard;
  return [
    'Befund · ' + ((de && sicher(b.was)) || titel) + position,
    ...(ziel || feld ? ['Im Checker · ' + [ziel, feld].filter(Boolean).join(' · ')] : []),
    'Wer · ' + wer[h.zustaendig] + ' · ' + ort[h.wo],
    'Was zu tun ist',
    ...ausgabe.map((s, i) => (i + 1) + '. ' + s),
    ...(!voll ? ['Details geschützt oder fremdsprachig. Bitte die Originalschritte auf der Karte prüfen.'] : []),
  ].join('\n');
}

export function ticketText(q: TicketQuelle, einzeln?: string): string {
  if (!/^GTM-[A-Z0-9]{4,12}$/.test(q.id)) return '';
  const { website, container } = q.quellen;
  const host = website && /^(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i.test(website.host) ? website.host : 'nicht belegt';
  const version = container.version && /^\d{1,10}$/.test(container.version) ? container.version : 'nicht belegt';
  const datum = website && /^\d{4}-\d\d-\d\dT/.test(website.lauf) && Number.isFinite(Date.parse(website.lauf))
    ? website.lauf.slice(0, 10).split('-').reverse().join('.') : 'nicht belegt';
  const abschnitte = [];
  for (const h of q.antwort.von_hand) {
    if (einzeln !== undefined && einzeln !== h.kennung) continue;
    const b = q.antwort.befunde.find(x => x.kennung === h.befund);
    if (!b) return '';
    abschnitte.push(aufgabe(b, h, q.sprache === 'de'));
  }
  if (!abschnitte.length) return '';
  return ['Kunde · ' + host + '\nContainer · ' + q.id, ...abschnitte,
    'Beleg · Container-Version ' + version + ' · Website-Lauf ' + datum].join('\n\n');
}
