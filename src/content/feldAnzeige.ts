// GTM terms instead of internal field names on the cards (Daniel 15.12.2026, for the next package): a card says
// "Parameter currency", not eventSettingsTable:currency, and "Trigger condition: event name", not
// customEventFilter:1:rechts. The internal name stays in the details of the card (see kartenBlock.ts). Display only:
// the check program and the write path keep working on the internal name.
import { defineMessages } from '../i18n';
import { MUSTER_BEDINGUNG_TEIL } from '../hub/ki-einschaetzung.mjs';

const tf = defineMessages({
  en: {
    ereignisname: 'Trigger condition: event name',
    ereignisnameN: 'Trigger condition {n}: event name',
    ereignisOperator: 'Trigger condition: operator for the event name',
    ereignisOperatorN: 'Trigger condition {n}: operator for the event name',
    ereignisVariable: 'Trigger condition: variable for the event name',
    ereignisVariableN: 'Trigger condition {n}: variable for the event name',
    bedingung: 'Trigger condition {n}: {teil}',
    aktivierung: 'Enable condition {n}: {teil}',
    teil_links: 'variable',
    teil_operator: 'operator',
    teil_rechts: 'value',
    parameter: 'Parameter {name}',
    konfiguration: 'Configuration parameter {name}',
    nutzereigenschaft: 'User property {name}',
    feld: 'Field {name}',
    ausloeser: 'Firing trigger',
    sperren: 'Exception',
    einwilligung: 'Consent settings',
    k_conversionId: 'Conversion ID',
    k_conversionLabel: 'Conversion label',
    k_conversionValue: 'Conversion value',
    k_currencyCode: 'Currency code',
    k_orderId: 'Transaction ID',
    k_eventName: 'Event name',
    k_measurementIdOverride: 'Measurement ID',
    k_measurementId: 'Measurement ID',
    k_tagId: 'Tag ID',
    k_waitForTags: 'Wait for tags',
    k_checkValidation: 'Check validation',
    v_name: 'Data layer variable name',
    v_value: 'Value',
    v_defaultValue: 'Default value',
  },
  de: {
    ereignisname: 'Trigger-Bedingung: Ereignisname',
    ereignisnameN: 'Trigger-Bedingung {n}: Ereignisname',
    ereignisOperator: 'Trigger-Bedingung: Vergleich beim Ereignisnamen',
    ereignisOperatorN: 'Trigger-Bedingung {n}: Vergleich beim Ereignisnamen',
    ereignisVariable: 'Trigger-Bedingung: Variable beim Ereignisnamen',
    ereignisVariableN: 'Trigger-Bedingung {n}: Variable beim Ereignisnamen',
    bedingung: 'Trigger-Bedingung {n}: {teil}',
    aktivierung: 'Aktivierungsbedingung {n}: {teil}',
    teil_links: 'Variable',
    teil_operator: 'Vergleich',
    teil_rechts: 'Wert',
    parameter: 'Parameter {name}',
    konfiguration: 'Konfigurationsparameter {name}',
    nutzereigenschaft: 'Nutzereigenschaft {name}',
    feld: 'Feld {name}',
    ausloeser: 'Trigger (Auslösung)',
    sperren: 'Ausnahme',
    einwilligung: 'Einwilligungseinstellungen',
    k_conversionId: 'Conversion-ID',
    k_conversionLabel: 'Conversion-Label',
    k_conversionValue: 'Conversion-Wert',
    k_currencyCode: 'Währungscode',
    k_orderId: 'Transaktions-ID',
    k_eventName: 'Ereignisname',
    k_measurementIdOverride: 'Mess-ID',
    k_measurementId: 'Mess-ID',
    k_tagId: 'Tag-ID',
    k_waitForTags: 'Auf Tags warten',
    k_checkValidation: 'Validierung prüfen',
    v_name: 'Name der Datenschichtvariablen',
    v_value: 'Wert',
    v_defaultValue: 'Standardwert',
  },
  pl: {
    ereignisname: 'Warunek reguły: nazwa zdarzenia',
    ereignisnameN: 'Warunek reguły {n}: nazwa zdarzenia',
    ereignisOperator: 'Warunek reguły: porównanie nazwy zdarzenia',
    ereignisOperatorN: 'Warunek reguły {n}: porównanie nazwy zdarzenia',
    ereignisVariable: 'Warunek reguły: zmienna nazwy zdarzenia',
    ereignisVariableN: 'Warunek reguły {n}: zmienna nazwy zdarzenia',
    bedingung: 'Warunek reguły {n}: {teil}',
    aktivierung: 'Warunek włączenia {n}: {teil}',
    teil_links: 'zmienna',
    teil_operator: 'porównanie',
    teil_rechts: 'wartość',
    parameter: 'Parametr {name}',
    konfiguration: 'Parametr konfiguracji {name}',
    nutzereigenschaft: 'Właściwość użytkownika {name}',
    feld: 'Pole {name}',
    ausloeser: 'Reguła uruchamiająca',
    sperren: 'Wyjątek',
    einwilligung: 'Ustawienia zgody',
    k_conversionId: 'Identyfikator konwersji',
    k_conversionLabel: 'Etykieta konwersji',
    k_conversionValue: 'Wartość konwersji',
    k_currencyCode: 'Kod waluty',
    k_orderId: 'Identyfikator transakcji',
    k_eventName: 'Nazwa zdarzenia',
    k_measurementIdOverride: 'Identyfikator pomiaru',
    k_measurementId: 'Identyfikator pomiaru',
    k_tagId: 'Identyfikator tagu',
    k_waitForTags: 'Czekaj na tagi',
    k_checkValidation: 'Sprawdzaj poprawność',
    v_name: 'Nazwa zmiennej warstwy danych',
    v_value: 'Wartość',
    v_defaultValue: 'Wartość domyślna',
  },
});

/** List parameters of GTM whose rows are named by a parameter name, and how GTM calls such a row. */
const TABELLEN: Record<string, 'parameter' | 'konfiguration' | 'nutzereigenschaft'> = {
  eventSettingsTable: 'parameter',
  eventParameters: 'parameter',
  eventData: 'parameter',
  customParams: 'parameter',
  configSettingsTable: 'konfiguration',
  fieldsToSet: 'konfiguration',
  userProperties: 'nutzereigenschaft',
  userPropertiesTable: 'nutzereigenschaft',
};
const SCHLUESSEL = ['conversionId', 'conversionLabel', 'conversionValue', 'currencyCode', 'orderId', 'eventName', 'measurementIdOverride', 'measurementId', 'tagId', 'waitForTags', 'checkValidation'] as const;
const VARIABLE = ['name', 'value', 'defaultValue'] as const;
const CONSENT_FELD = 'consentSettings.consentStatus';
const ZEILE = /^(\w+):(.+)$/;
const AUSLOESER = /^(ausloeser|sperren):[0-9]{1,12}$/;

/**
 * The GTM term for a field of a suggestion: a trigger condition part, a table row, a known setting, or "Field <key>"
 * when GTM's own label is not known here (never guessed). The internal name goes to the details, not here.
 */
export function feldAnzeige(art: 'tag' | 'trigger' | 'variable', feld: string): string {
  const b = MUSTER_BEDINGUNG_TEIL.exec(feld);
  if (b) {
    const [, gruppe, n, teil] = b;
    const eins = n === '1';
    if (gruppe === 'customEventFilter') {
      const k = teil === 'rechts' ? 'ereignisname' : teil === 'operator' ? 'ereignisOperator' : 'ereignisVariable';
      return eins ? tf(k) : tf(`${k}N` as const, { n });
    }
    return tf(gruppe === 'autoEventFilter' ? 'aktivierung' : 'bedingung', { n, teil: tf(`teil_${teil}` as 'teil_links' | 'teil_operator' | 'teil_rechts') });
  }
  if (feld === CONSENT_FELD) return tf('einwilligung');
  // Firing trigger or exception of a tag (Hub contract since #325: ausloeser:<n>, sperren:<n>); the value names the trigger.
  const a = AUSLOESER.exec(feld);
  if (a) return tf(a[1] === 'sperren' ? 'sperren' : 'ausloeser');
  const z = ZEILE.exec(feld);
  if (z) return tf(TABELLEN[z[1]] ?? 'parameter', { name: z[2] });
  if (art === 'variable' && (VARIABLE as readonly string[]).includes(feld)) return tf(`v_${feld}` as `v_${(typeof VARIABLE)[number]}`);
  if ((SCHLUESSEL as readonly string[]).includes(feld)) return tf(`k_${feld}` as `k_${(typeof SCHLUESSEL)[number]}`);
  return tf('feld', { name: feld });
}
