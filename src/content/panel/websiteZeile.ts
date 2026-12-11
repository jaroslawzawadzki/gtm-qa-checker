// "Website: <host> · <source>" under Check container (mockup 2026-12-11), and the single onsite test.
//  Stage 1: the Hub knows the website: shown with its source and date (in the tooltip).
//  Stage 3: a host from the container's triggers, confirmed with one click (agenten_geraet_website_melden, stage 3).
//  Stage 4: typed, only when the Hub has none and the container offers none.
//  Stage 2 (Tag Assistant preview) is not built: where the preview shows the domain was never measured [?].
//  "Onsite einmal prüfen" only when the Hub says einzeltest.erlaubt. Without a website: "onsite nicht messbar", never passed.
import { defineMessages } from '../../i18n';
import { einzeltestAnfordern, einzeltestLesen, websiteMelden, type EinzeltestStand } from '../../shared/hubSync';
import { hubDevice } from '../../shared/hubSyncInstance';
import type { GtmTrigger } from '../../shared/types';
import type { VorschlaegeAntwort } from '../../shared/vorschlaege';
import { websiteVorschlaege } from '../website';
import { h } from './dom';

const tw = defineMessages({
  en: {
    website: 'Website:',
    q_hub: 'from the Hub',
    q_vorschau: 'from the preview',
    q_bestaetigt: 'confirmed',
    q_eingegeben: 'entered',
    vorschlag: 'Website from the triggers:',
    bestaetigen: 'Confirm',
    eingabe: 'Website of this container',
    speichern: 'Save',
    keine: 'Website: unknown',
    nichtMessbar: 'Onsite: not measurable (no website)',
    pruefen: 'Check onsite once',
    rest: '{n} left today',
    s_offen: 'Onsite test: queued',
    s_laeuft: 'Onsite test: running',
    s_fertig: 'Onsite test: done',
    s_abgelehnt: 'Onsite test: not run',
    bestanden: 'passed',
    nichtBestanden: 'not passed',
    imHub: 'result in the Hub',
    anderer: 'the website loads another container',
    aktualisieren: 'Refresh',
    fehler: 'Not saved: {why}',
  },
  de: {
    website: 'Website:',
    q_hub: 'aus dem Hub',
    q_vorschau: 'aus der Vorschau',
    q_bestaetigt: 'bestätigt',
    q_eingegeben: 'eingegeben',
    vorschlag: 'Website aus den Triggern:',
    bestaetigen: 'Bestätigen',
    eingabe: 'Website dieses Containers',
    speichern: 'Speichern',
    keine: 'Website: unbekannt',
    nichtMessbar: 'Onsite: nicht messbar (keine Website)',
    pruefen: 'Onsite einmal prüfen',
    rest: 'heute noch {n}',
    s_offen: 'Onsite-Test: in der Warteschlange',
    s_laeuft: 'Onsite-Test: läuft',
    s_fertig: 'Onsite-Test: fertig',
    s_abgelehnt: 'Onsite-Test: nicht gelaufen',
    bestanden: 'bestanden',
    nichtBestanden: 'nicht bestanden',
    imHub: 'Ergebnis im Hub',
    anderer: 'die Website lädt einen anderen Container',
    aktualisieren: 'Aktualisieren',
    fehler: 'Nicht gespeichert: {why}',
  },
  pl: {
    website: 'Strona:',
    q_hub: 'z Huba',
    q_vorschau: 'z podglądu',
    q_bestaetigt: 'potwierdzona',
    q_eingegeben: 'wpisana',
    vorschlag: 'Strona z reguł:',
    bestaetigen: 'Potwierdź',
    eingabe: 'Strona tego kontenera',
    speichern: 'Zapisz',
    keine: 'Strona: nieznana',
    nichtMessbar: 'Onsite: nie do zmierzenia (brak strony)',
    pruefen: 'Sprawdź raz onsite',
    rest: 'dziś jeszcze {n}',
    s_offen: 'Test onsite: w kolejce',
    s_laeuft: 'Test onsite: trwa',
    s_fertig: 'Test onsite: gotowy',
    s_abgelehnt: 'Test onsite: nie wykonany',
    bestanden: 'zaliczony',
    nichtBestanden: 'niezaliczony',
    imHub: 'wynik w Hubie',
    anderer: 'strona ładuje inny kontener',
    aktualisieren: 'Odśwież',
    fehler: 'Nie zapisano: {why}',
  },
});

/** Source label of the Hub's website by its stage. */
export function quelleLabel(stufe: number | null): string {
  return stufe === 2 ? tw('q_vorschau') : stufe === 3 ? tw('q_bestaetigt') : stufe === 4 ? tw('q_eingegeben') : tw('q_hub');
}

/** One line for the single test. Without a website the result is never "passed". */
export function einzeltestText(s: EinzeltestStand, hatWebsite: boolean): string {
  if (!hatWebsite) return tw('nichtMessbar');
  if (s.status === 'keiner') return '';
  const kopf = tw(`s_${s.status}`);
  if (s.status === 'abgelehnt') return s.grund === 'website_laedt_anderen_container' ? `${kopf}: ${tw('anderer')}` : s.grund ? `${kopf}: ${s.grund}` : kopf;
  if (s.status !== 'fertig') return kopf;
  const b = s.ergebnis?.bestanden;
  return `${kopf}: ${b === true ? tw('bestanden') : b === false ? tw('nichtBestanden') : tw('imHub')}`;
}

export class WebsiteZeile {
  readonly element = h('div', { class: 'website' });
  private stand: { antwort: VorschlaegeAntwort; container: string; triggers: GtmTrigger[] } | null = null;
  private test: EinzeltestStand | null = null;
  private meldung = '';

  /** New Hub answer for the open container (null = Hub off or no answer: nothing is shown). */
  update(antwort: VorschlaegeAntwort | null, container: string | undefined, triggers: GtmTrigger[]): void {
    this.stand = antwort && container ? { antwort, container, triggers } : null;
    this.test = null;
    this.meldung = '';
    this.render();
    if (this.stand?.antwort.website.host) void this.ladeTest();
  }

  private async ladeTest(): Promise<void> {
    const s = this.stand;
    if (!s) return;
    this.test = await einzeltestLesen(hubDevice, s.container).catch(() => null);
    if (this.stand === s) this.render();
  }

  private async melde(host: string, stufe: 3 | 4, quelle: string): Promise<void> {
    const s = this.stand;
    if (!s) return;
    try {
      await websiteMelden(hubDevice, s.container, host, stufe, quelle);
      s.antwort = { ...s.antwort, website: { host: host.trim().toLowerCase(), quelle, stufe, datum: new Date().toISOString().slice(0, 10) } };
      this.meldung = '';
    } catch (e) {
      this.meldung = tw('fehler', { why: e instanceof Error ? e.message : String(e) });
    }
    this.render();
  }

  private render(): void {
    const s = this.stand;
    if (!s) return this.element.replaceChildren();
    const w = s.antwort.website;
    const zeilen: Node[] = [];
    if (w.host) {
      zeilen.push(h('div', { class: 'small website-line', title: w.datum ?? '' }, `${tw('website')} `, h('b', {}, w.host), ` · ${quelleLabel(w.stufe)}`));
    } else {
      const vorschlaege = websiteVorschlaege(s.triggers);
      if (vorschlaege.length) {
        zeilen.push(
          h(
            'div',
            { class: 'small website-line' },
            `${tw('vorschlag')} `,
            ...vorschlaege.map((v) => h('span', { class: 'website-vorschlag' }, h('b', {}, v.host), ' ', h('button', { class: 'btn small', onClick: () => void this.melde(v.host, 3, 'trigger') }, tw('bestaetigen')))),
          ),
        );
      } else {
        const input = h('input', { type: 'text', placeholder: 'shop.example', 'aria-label': tw('eingabe'), class: 'website-eingabe' }) as HTMLInputElement;
        zeilen.push(h('div', { class: 'small website-line' }, `${tw('keine')} `, input, ' ', h('button', { class: 'btn small', onClick: () => void this.melde(input.value, 4, 'eingabe') }, tw('speichern'))));
      }
      zeilen.push(h('div', { class: 'small muted' }, tw('nichtMessbar')));
    }
    if (w.host && s.antwort.einzeltest.erlaubt) {
      const rest = s.antwort.einzeltest.heute_rest;
      zeilen.push(
        h(
          'div',
          { class: 'small website-line' },
          h('button', { class: 'btn small', onClick: () => void this.fordere() }, tw('pruefen')),
          rest !== null ? h('span', { class: 'muted' }, ` ${tw('rest', { n: rest })}`) : null,
        ),
      );
    }
    const testText = this.test && w.host ? einzeltestText(this.test, true) : '';
    if (testText) zeilen.push(h('div', { class: 'small muted' }, testText, ' ', h('button', { class: 'link-btn', onClick: () => void this.ladeTest() }, tw('aktualisieren'))));
    if (this.meldung) zeilen.push(h('div', { class: 'small status err' }, this.meldung));
    this.element.replaceChildren(...zeilen);
  }

  private async fordere(): Promise<void> {
    const s = this.stand;
    if (!s) return;
    try {
      this.test = await einzeltestAnfordern(hubDevice, s.container);
      this.meldung = '';
    } catch (e) {
      this.meldung = tw('fehler', { why: e instanceof Error ? e.message : String(e) });
    }
    this.render();
  }
}
