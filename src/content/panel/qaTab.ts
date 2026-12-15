// "QA" tab: pick a scope, run the linter, browse findings by severity.
import { hubSync, hubSyncState } from '../../qa/hubMarksService';
import { hubResult, proposeToHub, teachAi } from '../../shared/hubSyncInstance';
import { isHubRule, isServerContainer } from '../../qa/hubRules';
import { countSeverities, type LintResult } from '../../qa/linter';
import type { EntityRef, Finding, Fix, Severity } from '../../qa/rules';
import { abschnittLabel, EINGEBAUT_AB, feldName, type Stelle } from '../../qa/stellen';
import type { Bridge, SstInventory } from '../../qa/sst';
import { entityIdKey, entityKey } from '../../qa/suppress';
import { addFeedback, addSuppression, feldteilungBestaetigen, feldteilungGesehen, removeException } from '../../shared/exceptions';
import type { EntityKind, ScopeKey } from '../../shared/types';
import type { Controller } from '../content';
import { elementLine, fixLine, TOP_N, topFindings } from './compact';
import { h } from './dom';
import { t } from './i18n';
import { etikett, fundDesFalls, kartenReihenfolge, type VorschlagKarte } from '../vorschlagAnzeige';
import { altIstBeschreibung, altText as vorschlagAltText, artLabel, etikettElement, hakenAus, neuIstBeschreibung, neuText, tk, vorschlagKarte, type KartenAktionen } from '../vorschlagKarte';
import { gewaehlte, gruppen, setzeUm, waehlbar, type UmsetzErgebnis } from '../vorschlagListe';
import { lokalerStand } from '../vorschlagStand';
import { SCHREIBTEIL } from '../../shared/fassung';
import { defineMessages, getLang } from '../../i18n';
import { baueAufbau, type AufbauEingabe, type AufbauErgebnis } from '../../llm/aufbau';
import type { EinschaetzungAntwort } from '../../llm/providers';
import type { RuntimeMsg } from '../../shared/messages';
import { DAUER_SCHLUESSEL, holeEinschaetzung, ueblicheDauer, type KiZustand } from '../kiEinschaetzung';
import { kiGewaehlte, kiSchreibenAn, pruefeVorschlag, regelWiderspruch, type PruefKontext, type Pruefung } from '../kiPruefung';
import { betroffeneTags, kiAufloesen, kiAuftrag, type BetroffenerTag } from '../kiUmsetzen';
import { kiSchreibenSenden, schreibenEingerichtetJetzt } from '../vorschlagAktionen';
import type { KiVorschlag } from '../../hub/ki-einschaetzung.mjs';
import { kiBilanzText, kiBlock, regelWiderspruchText, stelleUhr } from './kiBlock';

/**
 * Lets the browser paint the state just set before synchronous work starts. A hidden tab does not paint (no
 * animation frame): the timeout lets the work go on there instead of waiting for the tab to come back.
 */
const naechstesBild = (): Promise<void> =>
  new Promise((fertig) => {
    let erledigt = false;
    const weiter = () => {
      if (erledigt) return;
      erledigt = true;
      fertig();
    };
    requestAnimationFrame(() => setTimeout(weiter, 0));
    setTimeout(weiter, 100);
  });

const tq = defineMessages({
  en: {
    alle: 'All {n} findings',
    fuss: 'You publish in GTM yourself.',
    vorschlaege: 'Suggestions ({n})',
    waehlen: 'Select: {name}',
    umsetzen: 'Apply selected ({n})',
    alle_waehlen: 'select all',
    keine: 'select none',
    bestaetigenFrage: 'Create {n} changes in the workspace?',
    bestaetigenHinweis: 'Only the workspace changes. Nothing is published.',
    bestaetigenJa: 'Yes, create {n}',
    abbrechen: 'Cancel',
    laeuft: 'Creating in the workspace, one after the other...',
    bilanz: '{ok} of {n} created in the workspace.',
    nichtsWaehlbar: 'No change can be selected right now. Open a row to see why.',
  },
  de: {
    alle: 'Alle {n} Befunde',
    fuss: 'Veröffentlichen machst du selbst im GTM.',
    vorschlaege: 'Vorschläge ({n})',
    waehlen: 'Auswählen: {name}',
    umsetzen: 'Ausgewählte umsetzen ({n})',
    alle_waehlen: 'alle auswählen',
    keine: 'keine auswählen',
    bestaetigenFrage: '{n} Änderungen im Arbeitsbereich anlegen?',
    bestaetigenHinweis: 'Es ändert sich nur der Arbeitsbereich. Nichts wird veröffentlicht.',
    bestaetigenJa: 'Ja, {n} anlegen',
    abbrechen: 'Abbrechen',
    laeuft: 'Lege im Arbeitsbereich an, eine nach der anderen...',
    bilanz: '{ok} von {n} im Arbeitsbereich angelegt.',
    nichtsWaehlbar: 'Gerade ist keine Änderung wählbar. Öffne eine Zeile, dort steht der Grund.',
  },
  pl: {
    alle: 'Wszystkie wyniki: {n}',
    fuss: 'Publikujesz sam w GTM.',
    vorschlaege: 'Propozycje ({n})',
    waehlen: 'Zaznacz: {name}',
    umsetzen: 'Zastosuj zaznaczone ({n})',
    alle_waehlen: 'zaznacz wszystkie',
    keine: 'odznacz wszystkie',
    bestaetigenFrage: 'Utworzyć {n} zmian w obszarze roboczym?',
    bestaetigenHinweis: 'Zmienia się tylko obszar roboczy. Nic nie jest publikowane.',
    bestaetigenJa: 'Tak, utwórz {n}',
    abbrechen: 'Anuluj',
    laeuft: 'Tworzę w obszarze roboczym, jedna po drugiej...',
    bilanz: '{ok} z {n} utworzono w obszarze roboczym.',
    nichtsWaehlbar: 'Teraz nie można zaznaczyć żadnej zmiany. Otwórz wiersz, tam jest powód.',
  },
});
/** Footer under "Create report" while suggestions are shown (mockup 2026-12-11). */
export const fussText = (): string => tq('fuss');

// Labels are resolved at render time (the language can change at runtime).
const severityLabel = (sev: Severity) => t(({ critical: 'sevCritical', warning: 'sevWarning', info: 'sevInfo' } as const)[sev]);
const severityBadge = (sev: Severity) => t(({ critical: 'badgeCritical', warning: 'badgeWarning', info: 'badgeInfo' } as const)[sev]);
const SEVERITY_CLASS: Record<Severity, string> = { critical: 'crit', warning: 'warn', info: '' };
const kindLabel = (kind: Finding['entities'][number]['kind']) =>
  t(({ tag: 'kindTagLower', trigger: 'kindTriggerLower', variable: 'kindVariableLower' } as const)[kind]);
const MAX_DETAILS = 60;

/**
 * Tab "Checker": Check container, the three numbers, the five most important findings with one fix line each, and behind
 * "Show more" the full QA list with all its interactions (scope, filters, exceptions, element links, hidden findings).
 */
export class QaTab {
  readonly element = h('div', { class: 'checker' });
  private readonly runBox = h('section', { class: 'run-bar' });
  private readonly summaryBox = h('div', { class: 'summary' });
  private readonly formBox = h('div', { class: 'qa-form' });
  private readonly status = h('div', { class: 'status' });
  private readonly results = h('div');
  private readonly moreLabel = h('span');
  private readonly more = h('details', { class: 'more' }, h('summary', {}, this.moreLabel), this.formBox, this.results) as HTMLDetailsElement;
  private scope: ScopeKey | '' = '';
  private onlyDiff = false;
  private visible: Record<Severity, boolean> = { critical: true, warning: true, info: false };
  /** Set when the user clicks a marker in GTM's list: show only that entity's findings. */
  private entityFilter: { kind: EntityKind; name: string; related: string[] } | null = null;
  private running = false;
  /** The result the Checker shows (ctl.lastLint can be replaced by the one-click report). */
  private shownLint: LintResult | null = null;
  /** Element of each finding in the full list, so a click in the short list can open it. */
  private findingEls = new WeakMap<Finding, HTMLDetailsElement>();
  /** Called after every completed Check container (the panel prepares the report then). */
  onChecked: () => void = () => undefined;

  /** Suggestions of the Hub for this result (cards) and what Yes / No do. */
  private karten: VorschlagKarte[] = [];
  private aktionen: KartenAktionen | null = null;
  /** The suggestion whose row is open in the short list (default: the first). */
  private offeneKarte: number | null = null;
  /** Ticked suggestions of the block "Vorschläge" (nothing ticked by default). */
  private auswahl = new Set<number>();
  /** State of "Ausgewählte umsetzen": the question is open, the run, the result per suggestion (null = running). */
  private umsetzen: { bestaetigen: boolean; laeuft: boolean; bilanz: string | null; ergebnisse: Map<number, UmsetzErgebnis | null> } = {
    bestaetigen: false,
    laeuft: false,
    bilanz: null,
    ergebnisse: new Map(),
  };
  /** "Website: host · source" under Check container (filled by the panel). */
  private readonly websiteBox = h('div', { class: 'website-zeile' });

  /** Block "Einschätzung von Claude" (2026-12-14), between the short list and the full list. */
  private readonly kiBox = h('div', { class: 'ki-box' });
  /**
   * The assessment of the last Check container: its state, what the payload was built from, and the placeholder map of
   * the run (inside bau, memory only). null = no check yet, or a scope that is not sent (imported file).
   */
  private ki: { zustand: KiZustand; eingabe: AufbauEingabe; bau: AufbauErgebnis } | null = null;
  /** Counts the runs, so an answer that arrives after a newer check is dropped. */
  private kiLauf = 0;
  /** The check result the last assessment was for ("try again", "assess again"). */
  private kiLetzter: LintResult | null = null;
  /** Interval of the running time while a request is out, else null. */
  private kiUhr: number | null = null;
  /** Ticked suggestions of Claude (kennung). Nothing is ticked by default. */
  private kiAuswahl = new Set<string>();
  /** Trigger suggestions (kennung): the tags their row shows, real names (only locally). Missing = not known. */
  private kiBetroffen = new Map<string, BetroffenerTag[]>();
  /** State of "Ausgewählte umsetzen" for the suggestions of Claude (same form as the rule list). */
  private kiUmsetzen: { bestaetigen: boolean; laeuft: boolean; bilanz: string | null; ergebnisse: Map<string, UmsetzErgebnis | null> } = {
    bestaetigen: false,
    laeuft: false,
    bilanz: null,
    ergebnisse: new Map(),
  };

  constructor(private readonly ctl: Controller) {
    this.element.append(this.runBox, this.summaryBox, this.kiBox, this.more);
  }

  /**
   * After every Check container: asks Claude for an assessment through the Tracking Hub, or shows the stored one when
   * the container did not change. Read only: nothing here writes to GTM.
   */
  private async einschaetzung(r: LintResult, neu = false): Promise<void> {
    const lauf = ++this.kiLauf;
    this.kiLetzter = r;
    this.kiAuswahl.clear();
    this.kiUmsetzenNeu();
    const { store } = this.ctl;
    const snap = store.snapshots.get(r.scope);
    const [art, id] = r.scope.split(':', 2);
    // An imported file is not the container of this page: nothing is sent for it.
    if (!snap || (art !== 'workspace' && art !== 'version')) {
      this.ki = null;
      this.renderKi();
      return;
    }
    const eingabe: AufbauEingabe = {
      container: store.context.publicId,
      sprache: getLang(),
      snap,
      templates: store.templates,
      // Only what is known: the published version of a workspace is not known here, so it stays null.
      stand: {
        version: art === 'version' ? id : null,
        arbeitsbereich: art === 'workspace' ? id : null,
        geaendert: (art === 'workspace' ? store.workspaces.get(id)?.modifiedAt : store.versionHeaders.get(id)?.createdAt) ?? null,
      },
      findings: r.findings,
    };
    const bau = baueAufbau(eingabe);
    // The structure is built and cleaned (station "Container"); while the store is looked at nothing is shown, so a
    // stored answer comes at once, without a loading state (Daniel 15.12.2026).
    this.ki = { zustand: { art: 'still' }, eingabe, bau };
    this.renderKi();
    const lies = async (k: string): Promise<unknown> => (await chrome.storage.local.get(k))[k];
    // The usual duration from the last real runs; read before the request, unknown (null) when it cannot be read.
    const ueblich = ueblicheDauer(await lies(DAUER_SCHLUESSEL).catch(() => null));
    const zustand = await holeEinschaetzung(
      bau,
      {
        // Same condition as the other AI calls: Hub switch on and the profile linked (refreshed by the check itself).
        gekoppelt: () => hubSyncState.on && !!hubSyncState.linkedAs,
        lies,
        schreibe: (k, wert) => chrome.storage.local.set({ [k]: wert }),
        sende: (inhalt) => chrome.runtime.sendMessage({ type: 'ki:einschaetzung', inhalt } satisfies RuntimeMsg) as Promise<EinschaetzungAntwort>,
        jetzt: () => Date.now(),
      },
      {
        neu,
        beiAnfrage: (seit) => {
          if (lauf !== this.kiLauf || !this.ki) return;
          this.ki.zustand = { art: 'laedt', schritt: 'anfrage', seit, ueblich };
          this.renderKi();
        },
      },
    );
    if (lauf !== this.kiLauf || !this.ki) return; // a newer check came in meanwhile
    if (zustand.art === 'ergebnis' && !zustand.gespeichert && this.ki.zustand.art === 'laedt') {
      // Station "Claude": the answer is there, the fixed check program runs over its suggestions. The state is shown
      // first, then the program runs once over every suggestion; the rows run it again on every redraw.
      this.ki.zustand = { art: 'laedt', schritt: 'pruefen', seit: this.ki.zustand.seit, ueblich, website: !zustand.antwort.quellen.ohne_website };
      this.renderKi();
      await naechstesBild();
      if (lauf !== this.kiLauf || !this.ki) return;
      const kontext = this.kiKontext();
      if (kontext) for (const v of zustand.antwort.einschaetzung.vorschlaege) pruefeVorschlag(v, kontext);
    }
    this.ki.zustand = zustand;
    this.renderKi();
    // The rows of the rule suggestions show where a rule and Claude disagree.
    if (this.shownLint && this.karten.length) this.renderSummary(this.shownLint);
  }

  /**
   * What the check program compares against: the structure of the data the extension holds NOW (the store follows
   * every response of GTM), built with the placeholder map of the run. Without it nothing can be ticked.
   */
  private kiKontext(): PruefKontext | null {
    const ki = this.ki;
    if (!ki || ki.bau.status !== 'ok') return null;
    const karte = ki.bau.karte;
    const snap = this.ctl.store.snapshots.get(ki.eingabe.snap.key) ?? ki.eingabe.snap;
    const jetzt = baueAufbau({ ...ki.eingabe, snap }, undefined, karte);
    if (jetzt.status !== 'ok') return null;
    return {
      aufbau: jetzt.aufbau,
      arbeitsbereich: snap.key.startsWith('workspace:'),
      eingebautBekannt: snap.builtIns !== undefined,
      kennt: (x) => karte.kennt(x),
      // The answer that loaded the rule suggestions carries ki_schreiben (Hub contract 14.12.2026).
      schreibenAn: kiSchreibenAn(this.shownLint?.vorschlaege, schreibenEingerichtetJetzt()),
      // Resolved against the same data, with the same map: only what the write path can write gets a tick.
      schreibweg: (v) => {
        const r = kiAufloesen(v, snap, karte);
        return r.ok ? null : r.grund;
      },
      // A trigger: the tags that use it, from the same data; unknown (null) means no tick.
      betroffen: (id) => betroffeneTags(snap, id),
    };
  }

  /** A new assessment: no result rows, no open question (a running write keeps its state). */
  private kiUmsetzenNeu(): void {
    if (this.kiUmsetzen.laeuft) return;
    this.kiUmsetzen = { bestaetigen: false, laeuft: false, bilanz: null, ergebnisse: new Map() };
  }

  /**
   * After the confirmation: the ticked suggestions of Claude one after the other, each its own write through the
   * service worker (every bolt there, own Hub protocol). A failure does not stop the rest; the result stands on its
   * row; the GTM view reloads once at the end.
   */
  private async kiAuswahlUmsetzen(wahl: KiVorschlag[]): Promise<void> {
    if (!SCHREIBTEIL) return;
    const ki = this.ki;
    const u = this.kiUmsetzen;
    if (!ki || ki.bau.status !== 'ok' || u.laeuft || !wahl.length) return;
    const karte = ki.bau.karte;
    const ctx = this.ctl.store.context;
    const scope = ki.eingabe.snap.key;
    const ws = scope.startsWith('workspace:') ? scope.slice('workspace:'.length) : null;
    u.laeuft = true;
    u.bestaetigen = false;
    u.bilanz = null;
    u.ergebnisse = new Map();
    this.renderKi();
    const { angelegt } = await setzeUm(
      wahl,
      (v) => {
        // Resolved again right before the write, against the data the extension holds at this moment.
        const snap = this.ctl.store.snapshots.get(scope) ?? ki.eingabe.snap;
        // A trigger carries the tags its row showed; the service worker counts them anew before it writes.
        return kiSchreibenSenden(kiAuftrag(v, ctx, ws, snap, karte, this.kiBetroffen.get(v.kennung) ?? null));
      },
      (v, e) => {
        u.ergebnisse.set(v.kennung, e);
        if (e?.ok) this.kiAuswahl.delete(v.kennung);
        this.renderKi();
      },
    );
    u.laeuft = false;
    u.bilanz = kiBilanzText(angelegt, wahl.length);
    this.renderKi();
    // GTM shows the new state only after a reload; one reload for the whole list.
    if (angelegt > 0) setTimeout(() => location.reload(), 2500);
  }

  /** Rule suggestions and suggestions of Claude for the same field with a different new value. */
  private kiWiderspruch(): { ki: Set<string>; regel: Set<number> } {
    const ki = this.ki;
    if (!ki || ki.zustand.art !== 'ergebnis' || ki.bau.status !== 'ok') return { ki: new Set(), regel: new Set() };
    const karte = ki.bau.karte;
    return regelWiderspruch(ki.zustand.antwort.einschaetzung.vorschlaege, this.karten, (s) => karte.setze(s));
  }

  /** The running time of a loading state: one tick a second updates only the seconds and the hint, nothing else. */
  private kiUhrStellen(): void {
    const laedt = this.ki?.zustand.art === 'laedt';
    if (laedt && this.kiUhr === null) {
      this.kiUhr = window.setInterval(() => {
        const z = this.ki?.zustand;
        if (!z || z.art !== 'laedt') return this.kiUhrStellen();
        stelleUhr(this.kiBox, z, Date.now());
      }, 1000);
    } else if (!laedt && this.kiUhr !== null) {
      window.clearInterval(this.kiUhr);
      this.kiUhr = null;
    }
  }

  private renderKi(): void {
    const ki = this.ki;
    this.kiUhrStellen();
    if (!ki) {
      this.kiBox.replaceChildren();
      return;
    }
    const kontext = ki.zustand.art === 'ergebnis' ? this.kiKontext() : null;
    const snap = this.ctl.store.snapshots.get(ki.eingabe.snap.key) ?? ki.eingabe.snap;
    const element = (art: string, id: string) => (art === 'tag' ? snap.tags[id] : art === 'trigger' ? snap.triggers[id] : art === 'variable' ? snap.variables[id] : undefined);
    const karte = ki.bau.status === 'ok' ? ki.bau.karte : null;
    // No structure to compare against: nothing can be ticked, and the row says the element is not there.
    const pruefung = (v: KiVorschlag): Pruefung => (kontext ? pruefeVorschlag(v, kontext) : { haken: false, grund: 'element_fehlt', gruende: ['element_fehlt'] });
    const vorschlaege = ki.zustand.art === 'ergebnis' ? ki.zustand.antwort.einschaetzung.vorschlaege : [];
    const u = this.kiUmsetzen;
    // The tags each trigger row shows now; the write order carries exactly this list (kiAuswahlUmsetzen).
    this.kiBetroffen = new Map();
    for (const v of vorschlaege) {
      if (v.element_art !== 'trigger') continue;
      const liste = betroffeneTags(snap, v.element_id);
      if (liste) this.kiBetroffen.set(v.kennung, liste);
    }
    const gewaehlt = kiGewaehlte(vorschlaege, this.kiAuswahl, (v) => (u.ergebnisse.get(v.kennung)?.ok === true ? { haken: false, grund: 'alt_passt_nicht', gruende: ['alt_passt_nicht'] } : pruefung(v)));
    this.kiBox.replaceChildren(
      kiBlock({
        zustand: ki.zustand,
        pruefung,
        widerspruch: this.kiWiderspruch().ki,
        name: (art, id) => element(art, id)?.name ?? null,
        zeige: (wert) => (karte ? String(karte.zurueck(wert)) : wert),
        oeffne: (art, id) => {
          const e = element(art, id);
          if (!e || !this.shownLint) return;
          this.entityFilter = { kind: e.kind, name: e.name, related: [] };
          this.more.open = true;
          this.renderResult(this.shownLint);
          this.revealMore();
        },
        betroffen: (v) => this.kiBetroffen.get(v.kennung) ?? null,
        auswahl: this.kiAuswahl,
        neuZeichnen: () => this.renderKi(),
        jetzt: Date.now(),
        erneut: (neu) => {
          if (this.kiLetzter && !this.kiUmsetzen.laeuft) void this.einschaetzung(this.kiLetzter, neu);
        },
        erneutGesperrt: u.laeuft,
        umsetzen: {
          an: kontext?.schreibenAn === true,
          eingerichtet: schreibenEingerichtetJetzt(),
          gewaehlt,
          bestaetigen: u.bestaetigen,
          laeuft: u.laeuft,
          bilanz: u.bilanz,
          ergebnisse: u.ergebnisse,
          fragen: () => {
            u.bestaetigen = true;
            this.renderKi();
          },
          abbrechen: () => {
            u.bestaetigen = false;
            this.renderKi();
          },
          ausfuehren: () => void this.kiAuswahlUmsetzen(gewaehlt),
        },
      }),
    );
  }

  /** New suggestion cards (or none). The short list shows them first, after the mockup of 2026-12-11. */
  setVorschlaege(karten: VorschlagKarte[], aktionen: KartenAktionen | null): void {
    this.karten = karten;
    this.aktionen = aktionen;
    if (!karten.some((k) => k.vorschlag.vorschlag_id === this.offeneKarte)) this.offeneKarte = null;
    // A tick never outlives its suggestion (other container, other workspace, new answer of the Hub).
    const da = new Set(karten.map((k) => k.vorschlag.vorschlag_id));
    for (const id of [...this.auswahl]) if (!da.has(id)) this.auswahl.delete(id);
    if (this.shownLint) this.renderSummary(this.shownLint);
  }

  setWebsite(node: Node | null): void {
    this.websiteBox.replaceChildren(...(node ? [node] : []));
  }

  /**
   * Short list with suggestions: one row per card (element and state label), the open one as a compact card with
   * old -> new, Ja / Nein and "am Feld zeigen"; then findings without a card, at most TOP_N rows together.
   */
  private kartenZeilen(r: LintResult): { zeilen: Node[]; ohneKarte: Finding[] } {
    // Block "Vorschläge" (Daniel 2026-12-14): every suggestion, grouped by change kind, a tick box per change.
    const sortiert = kartenReihenfolge(this.karten, lokalerStand);
    const offen = this.offeneKarte ?? sortiert[0]?.vorschlag.vorschlag_id ?? null;
    const eingerichtet = this.aktionen?.schreibenEingerichtet === true;
    const haken = (k: VorschlagKarte): HTMLElement | null => {
      // Store build without the write part (src/shared/fassung.ts): the box is shown, never tickable, with the reason.
      if (!SCHREIBTEIL) return hakenAus(tk('nurLesen'));
      const id = k.vorschlag.vorschlag_id;
      const frei = waehlbar(k, lokalerStand(id), eingerichtet) && !this.umsetzen.laeuft;
      const box = h('input', {
        type: 'checkbox',
        class: 'vl-haken',
        disabled: !frei,
        'aria-label': tq('waehlen', { name: k.vorschlag.element.name || k.vorschlag.element.id }),
        onChange: () => {
          if (box.checked) this.auswahl.add(id);
          else this.auswahl.delete(id);
          this.umsetzen.bestaetigen = false;
          this.renderSummary(r);
        },
      }) as HTMLInputElement;
      box.checked = frei && this.auswahl.has(id);
      return box;
    };
    const ergebnisZeile = (k: VorschlagKarte): HTMLElement | null => {
      const e = this.umsetzen.ergebnisse.get(k.vorschlag.vorschlag_id);
      if (e === undefined) return null;
      if (e === null) return h('div', { class: 'vl-ergebnis' }, tk('laeuft'));
      return e.ok ? null : h('div', { class: 'vl-ergebnis err' }, e.text || tk('fehler', { why: tk('unbekannt') }));
    };
    // Where a suggestion of Claude names another new value for the same field, both rows say so (display only).
    const widerspruch = this.kiWiderspruch().regel;
    const widerspruchZeile = (k: VorschlagKarte): HTMLElement | null =>
      widerspruch.has(k.vorschlag.vorschlag_id) ? h('div', { class: 'ki-braucht' }, regelWiderspruchText()) : null;
    const zeile = (k: VorschlagKarte): HTMLElement => {
      if (k.vorschlag.vorschlag_id === offen && this.aktionen)
        return h('li', { class: 'vl-zeile' }, haken(k), h('div', { class: 'vl-inhalt' }, vorschlagKarte(k, this.aktionen, 'kompakt'), ergebnisZeile(k), widerspruchZeile(k)));
      const alt = vorschlagAltText(k);
      const neu = neuText(k);
      return h(
        'li',
        { class: 'vl-zeile' },
        haken(k),
        h(
          'div',
          { class: 'vl-inhalt' },
          this.kartenReihe(k, r),
          h(
            'div',
            { class: 'vl-wechsel' },
            h('span', { class: `vl-alt${altIstBeschreibung(k) ? ' beschreibung' : ''}` }, alt),
            h('span', { class: 'vl-pfeil', 'aria-hidden': 'true' }, '→'),
            h('span', { class: `vl-neu${neuIstBeschreibung(k, neu) ? ' beschreibung' : ''}` }, neu),
          ),
          ergebnisZeile(k),
          widerspruchZeile(k),
        ),
      );
    };
    const gr = gruppen(sortiert);
    const zeilen: Node[] = [
      h('li', { class: 'vl-kopf' }, h('span', { class: 'vl-titel' }, tq('vorschlaege', { n: sortiert.length }))),
      ...gr.flatMap((g) => [h('li', { class: 'vl-gruppe' }, `${artLabel(g.art)} (${g.karten.length})`), ...g.karten.map(zeile)]),
      h('li', { class: 'vl-fuss' }, ...this.umsetzFuss(r, sortiert, eingerichtet)),
    ];
    const mitKarte = new Set(this.karten.map((k) => fundDesFalls(k.fall, r.findings)).filter((f): f is Finding => !!f));
    const ohneKarte = topFindings(r.findings.filter((f) => !mitKarte.has(f))).top.slice(0, Math.max(0, TOP_N - sortiert.length));
    return { zeilen, ohneKarte };
  }

  /** Button "Ausgewählte umsetzen (n)", the confirmation in the panel, and the result of the last run. */
  private umsetzFuss(r: LintResult, sortiert: VorschlagKarte[], eingerichtet: boolean): Node[] {
    // Store build without the write part: no button, one line that says so.
    if (!SCHREIBTEIL) return [h('div', { class: 'vl-hinweis small muted' }, tk('nurLesen'))];
    const u = this.umsetzen;
    const wahl = gewaehlte(sortiert, this.auswahl, lokalerStand, eingerichtet);
    const n = wahl.length;
    const moeglich = sortiert.filter((k) => waehlbar(k, lokalerStand(k.vorschlag.vorschlag_id), eingerichtet));
    const nodes: Node[] = [];
    if (u.bestaetigen && n > 0 && !u.laeuft) {
      const ja = h('button', { class: 'btn primary small', type: 'button', onClick: () => void this.setzeAuswahlUm(r, wahl) }, tq('bestaetigenJa', { n }));
      nodes.push(
        h(
          'div',
          { class: 'vl-bestaetigen', role: 'group', 'aria-label': tq('bestaetigenFrage', { n }) },
          h('div', { class: 'vl-frage' }, tq('bestaetigenFrage', { n })),
          h('ul', { class: 'vl-liste' }, ...wahl.map((k) => h('li', {}, `${k.vorschlag.element.name || k.vorschlag.element.id}: ${vorschlagAltText(k)} → ${neuText(k)}`))),
          h('div', { class: 'small muted' }, tq('bestaetigenHinweis')),
          h(
            'div',
            { class: 'vl-knoepfe' },
            ja,
            h('button', { class: 'btn small', type: 'button', onClick: () => ((u.bestaetigen = false), this.renderSummary(r)) }, tq('abbrechen')),
          ),
        ),
      );
      // The question replaces the button: the focus goes to its Yes, not to the page body.
      setTimeout(() => ja.isConnected && ja.focus(), 0);
      return nodes;
    }
    const knopf = h(
      'button',
      {
        class: 'btn primary small vl-umsetzen',
        type: 'button',
        disabled: n === 0 || u.laeuft,
        onClick: () => ((u.bestaetigen = true), this.renderSummary(r)),
      },
      tq('umsetzen', { n }),
    );
    const alle = moeglich.length > 1 && !u.laeuft
      ? h(
          'button',
          {
            class: 'link-btn',
            type: 'button',
            onClick: () => {
              if (n === moeglich.length) this.auswahl.clear();
              else for (const k of moeglich) this.auswahl.add(k.vorschlag.vorschlag_id);
              this.renderSummary(r);
            },
          },
          n === moeglich.length ? tq('keine') : tq('alle_waehlen'),
        )
      : null;
    nodes.push(h('div', { class: 'vl-knoepfe' }, knopf, alle));
    const hinweis = u.laeuft ? tq('laeuft') : u.bilanz ?? (!this.aktionen ? null : !eingerichtet ? tk('oauth') : moeglich.length === 0 ? tq('nichtsWaehlbar') : null);
    nodes.push(h('div', { class: 'vl-hinweis small muted', role: 'status' }, hinweis ?? ''));
    return nodes;
  }

  /** After the confirmation: one write after the other through the Yes action of the single card. */
  private async setzeAuswahlUm(r: LintResult, wahl: VorschlagKarte[]): Promise<void> {
    // Not in the store build without the write part (constant at build time, the code below leaves the bundle).
    if (!SCHREIBTEIL) return;
    const a = this.aktionen;
    const u = this.umsetzen;
    if (!a || u.laeuft || !wahl.length) return;
    u.laeuft = true;
    u.bestaetigen = false;
    u.bilanz = null;
    u.ergebnisse = new Map();
    this.renderSummary(r);
    const { angelegt } = await setzeUm(
      wahl,
      (k) => a.ja(k, { ohneReload: true }),
      (k, e) => {
        u.ergebnisse.set(k.vorschlag.vorschlag_id, e);
        if (e?.ok) this.auswahl.delete(k.vorschlag.vorschlag_id);
        if (this.shownLint) this.renderSummary(this.shownLint);
      },
    );
    u.laeuft = false;
    u.bilanz = tq('bilanz', { ok: angelegt, n: wahl.length });
    if (this.shownLint) this.renderSummary(this.shownLint);
    // GTM shows the new state only after a reload; one reload for the whole list.
    if (angelegt > 0) a.neuLaden?.();
  }

  /** The closed row of one suggestion: element and state label; a click opens its compact card. */
  private kartenReihe(k: VorschlagKarte, r: LintResult): HTMLElement {
    return (
        h(
          'button',
          {
            class: `top-item ${k.stufe} vk-reihe`,
            title: [k.vorschlag.element.name, k.vorschlag.titel || k.vorschlag.text].filter(Boolean).join('\n'),
            onClick: () => {
              this.offeneKarte = k.vorschlag.vorschlag_id;
              this.renderSummary(r);
              // The row was replaced by its open card: the focus moves to that card, not to the page body.
              this.summaryBox.querySelector<HTMLElement>(`.vk.kompakt[data-vorschlag="${k.vorschlag.vorschlag_id}"]`)?.focus();
            },
          },
          // Stage: the coloured dot before the name (no side stripe, Daniel 2026-12-11) and the word for screen readers.
          h(
            'span',
            { class: 'top-what' },
            h('span', { class: `sev-dot ${k.stufe}`, 'aria-hidden': 'true' }),
            h('span', { class: 'sr-only' }, `${severityBadge(k.stufe)}: `),
            h('span', { class: 'top-el' }, k.vorschlag.element.name || k.vorschlag.element.id),
          ),
          etikettElement(etikett(k, lokalerStand(k.vorschlag.vorschlag_id))),
        )
    );
  }

  /** Opened from a marker in GTM's Tags/Triggers/Variables list: full list open, filtered to the element. */
  focusEntity(kind: EntityKind, name: string, related: string[] = []): void {
    this.entityFilter = { kind, name, related };
    this.more.open = true;
    this.shownLint = null;
    this.results.replaceChildren();
  }

  /** Scrolls the full list into view (after a marker click). */
  revealMore(): void {
    if (this.more.open) setTimeout(() => this.more.scrollIntoView({ block: 'start' }), 0);
  }

  show(): void {
    this.renderForm();
    const lint = this.ctl.lastLint;
    if (lint && lint !== this.shownLint) this.renderResult(lint);
    else if (!lint && this.shownLint) this.clearResult();
    else if (!lint) this.renderSummary(null);
  }

  /** Container switched: forget the selected scope and entity filter of the previous container. */
  resetForContainer(): void {
    this.scope = '';
    this.entityFilter = null;
    this.kiVergessen();
    this.refresh();
  }

  /** The assessment belongs to one check of one container: dropped with it (the placeholder map too). */
  private kiVergessen(): void {
    this.kiLauf++;
    this.ki = null;
    this.kiAuswahl.clear();
    this.kiUmsetzenNeu();
    this.renderKi();
  }

  /** After a language change: rebuilds the form and the result from ctl.lastLint. */
  refresh(): void {
    this.setStatus('');
    this.renderForm();
    this.renderKi();
    if (this.ctl.lastLint) this.renderResult(this.ctl.lastLint);
    else this.clearResult();
  }

  private clearResult(): void {
    this.shownLint = null;
    this.results.replaceChildren();
    this.renderSummary(null);
  }

  /** The three numbers and the short list (top five). */
  private renderSummary(r: LintResult | null): void {
    if (!r) {
      this.moreLabel.textContent = t('showMore');
      this.summaryBox.replaceChildren(h('p', { class: 'small muted empty-line' }, t('notCheckedYet')));
      return;
    }
    const { top: topAlle, rest } = topFindings(r.findings);
    const mitKarten = this.karten.length ? this.kartenZeilen(r) : null;
    const top = mitKarten ? mitKarten.ohneKarte : topAlle;
    // With suggestions the mockup of 2026-12-11 names the full list "All n findings".
    this.moreLabel.textContent = mitKarten ? tq('alle', { n: r.findings.length }) : rest > 0 ? `${t('showMore')} (+${rest})` : t('showMore');
    const number = (sev: Severity) =>
      h('div', { class: `num-tile ${sev}`, title: severityLabel(sev) }, h('span', { class: 'count' }, r.counts[sev]), h('span', { class: 'label' }, severityLabel(sev)));
    this.summaryBox.replaceChildren(
      h('div', { class: 'numbers', title: t('qaResult', { scope: r.scopeLabel }) }, number('critical'), number('warning'), number('info')),
      r.findings.length || mitKarten?.zeilen.length
        ? h(
            'ol',
            { class: 'top' },
            ...(mitKarten?.zeilen ?? []),
            ...top.map((f) => {
              const fix = fixLine(f);
              const el = elementLine(f);
              return h(
                'li',
                {},
                h(
                  'button',
                  { class: `top-item ${f.severity}`, title: `${f.title}\n${f.message}`, onClick: () => this.openFinding(f) },
                  // The element first and whole, the rule title below it cut with an ellipsis (Daniel 2026-12-11).
                  el
                    ? h(
                        'span',
                        { class: 'top-what' },
                        h('span', { class: `sev-dot ${f.severity}`, 'aria-hidden': 'true' }),
                        h('span', { class: 'sr-only' }, `${severityBadge(f.severity)}: `),
                        h('span', { class: 'top-el' }, el.name, el.more ? h('span', { class: 'muted' }, ` +${el.more}`) : null),
                      )
                    : null,
                  el
                    ? h('span', { class: 'top-title sub' }, f.title)
                    : h(
                        'span',
                        { class: 'top-what' },
                        h('span', { class: `sev-dot ${f.severity}`, 'aria-hidden': 'true' }),
                        h('span', { class: 'sr-only' }, `${severityBadge(f.severity)}: `),
                        h('span', { class: 'top-title' }, f.title),
                      ),
                  fix
                    ? h('span', { class: 'top-fix', title: fix.text }, h('span', { class: 'top-fix-label' }, `${t('fixTitle')}: `), fix.text, fix.more ? h('span', { class: 'muted' }, ` (+${fix.more})`) : null)
                    : null,
                ),
              );
            }),
          )
        : h('p', { class: 'small muted empty-line' }, t('qaNoFindings')),
    );
  }

  /** Short list click: opens the full list and that finding in it. */
  private openFinding(f: Finding): void {
    this.more.open = true;
    if (!this.entityFilter && !this.visible[f.severity] && this.shownLint) {
      this.visible[f.severity] = true;
      this.renderResult(this.shownLint);
    }
    const el = this.findingEls.get(f);
    if (!el) return;
    el.open = true;
    setTimeout(() => {
      el.scrollIntoView({ block: 'start' });
      el.querySelector('summary')?.focus();
    }, 0);
  }

  private scopes(): { key: ScopeKey; label: string }[] {
    const { store } = this.ctl;
    const out = new Map<ScopeKey, string>();
    const ws = store.context.workspaceId;
    if (ws) out.set(`workspace:${ws}`, t('qaWsCurrent', { id: ws }));
    if (store.context.versionId) out.set(`version:${store.context.versionId}`, t('qaVersionViewed', { id: store.context.versionId }));
    for (const s of store.snapshots.values()) if (!out.has(s.key)) out.set(s.key, s.label);
    const diffTarget = this.ctl.lastDiff?.plan.target.scope;
    if (diffTarget && !out.has(diffTarget)) out.set(diffTarget, this.ctl.lastDiff!.plan.target.label);
    return [...out].map(([key, label]) => ({ key, label }));
  }

  private renderForm(): void {
    const scopes = this.scopes();
    if (!scopes.some((s) => s.key === this.scope)) this.scope = scopes[0]?.key ?? '';
    const diff = this.ctl.lastDiff;
    const diffMatches = !!diff && diff.plan.target.scope === this.scope;

    const select = h('select', {}, ...scopes.map((s) => h('option', { value: s.key, selected: s.key === this.scope }, s.label))) as HTMLSelectElement;
    select.addEventListener('change', () => ((this.scope = select.value as ScopeKey), this.renderForm()));

    const onlyDiff = h('input', { type: 'checkbox', checked: this.onlyDiff && diffMatches, disabled: !diffMatches }) as HTMLInputElement;
    onlyDiff.addEventListener('change', () => (this.onlyDiff = onlyDiff.checked));

    this.runBox.replaceChildren(
      // Primary until there is a result; then "Create report" is the next step and carries the emphasis.
      h('button', { class: `btn wide${this.ctl.lastLint ? '' : ' primary'}`, disabled: this.running || !scopes.length, title: scopes.length ? this.scopeLabel(scopes) : t('qaNoScope'), onClick: () => void this.run() }, t('qaRun')),
      ...(scopes.length ? [] : [h('p', { class: 'small muted', style: 'margin:6px 0 0' }, t('qaNoScope'))]),
      this.status,
      // Website of the container (Hub), under Check container like the mockup.
      this.websiteBox,
    );
    this.formBox.replaceChildren(
      h('label', {}, t('qaScope')),
      scopes.length ? select : h('p', { class: 'small muted' }, t('qaNoScope')),
      h(
        'label',
        { class: 'inline', title: diffMatches ? '' : t('qaOnlyDiffTitle') },
        onlyDiff,
        diffMatches ? t('qaOnlyDiff', { n: diff!.entities.filter((e) => e.status !== 'removed').length }) : t('qaOnlyDiffDisabled'),
      ),
    );
  }

  private scopeLabel(scopes: { key: ScopeKey; label: string }[]): string {
    return `${t('qaScope')}: ${scopes.find((s) => s.key === this.scope)?.label ?? ''}`;
  }

  /** Runs QA on the current scope (used by the launcher reminder). */
  start(): void {
    void this.run();
  }

  private async run(): Promise<void> {
    if (this.running || !this.scope) return;
    this.running = true;
    this.renderForm();
    this.setStatus(t('loadingData'));
    try {
      const diff = this.ctl.lastDiff;
      const result = await this.ctl.runQa(
        { scope: this.scope, onlyChangedIn: this.onlyDiff && diff?.plan.target.scope === this.scope ? diff : undefined },
        (p) => this.setStatus(`${p.label}${p.total ? ` – ${p.done}/${p.total}` : '…'}`),
      );
      this.setStatus(t('qaChecked', { tags: result.checked.tag, triggers: result.checked.trigger, variables: result.checked.variable }), true);
      this.renderResult(result);
      this.onChecked();
      // In the background: the assessment by Claude for this result (its own block, its own states).
      void this.einschaetzung(result);
    } catch (err) {
      this.setStatus((err as Error).message, false);
      this.ctl.lastLint = null;
      this.kiVergessen();
      this.clearResult();
    } finally {
      this.running = false;
      this.renderForm();
    }
  }

  private setStatus(text: string, ok?: boolean): void {
    this.status.textContent = text;
    this.status.className = `status${ok === undefined ? '' : ok ? ' ok' : ' err'}`;
  }

  private renderResult(r: LintResult): void {
    this.shownLint = r;
    this.findingEls = new WeakMap();
    this.renderSummary(r);
    // With an element filter (marker clicked in GTM) the tiles count only that element's findings
    // and show every severity; otherwise they count the whole result and double as visibility toggles.
    const filter = this.entityFilter;
    const matching = filter
      ? r.findings.filter((f) => f.entities.some((e) => (e.kind === filter.kind && e.name === filter.name) || filter.related.includes(`${e.kind}:${e.name}`)))
      : r.findings;
    const counts = filter ? countSeverities(matching) : r.counts;
    const toggle = (sev: Severity) => {
      const box = h('input', { type: 'checkbox', checked: this.visible[sev], disabled: !!filter }) as HTMLInputElement;
      box.addEventListener('change', () => ((this.visible[sev] = box.checked), this.renderResult(r)));
      return h(
        'label',
        { class: `tile ${sev}${filter || this.visible[sev] ? '' : ' off'}` },
        box,
        h('span', { class: 'count' }, counts[sev]),
        h('span', { class: 'label' }, severityLabel(sev)),
      );
    };

    const nodes: Node[] = [
      h(
        'section',
        {},
        h('h3', {}, t('qaResult', { scope: r.scopeLabel })),
        r.limitedTo !== undefined ? h('p', { class: 'small muted' }, t('qaLimited', { n: r.limitedTo })) : null,
        ...r.warnings.map((w) => h('p', { class: 'small' }, h('span', { class: 'badge warn' }, t('warningBadge')), ' ', w)),
        this.renderFeldteilung(r),
        h('div', { class: 'tiles' }, toggle('critical'), toggle('warning'), toggle('info')),
      ),
    ];
    if (r.sst) nodes.push(this.renderSst(r.sst));
    const shown = filter ? matching : r.findings.filter((f) => this.visible[f.severity]);
    if (filter) {
      nodes.push(
        h(
          'div',
          { class: 'filter-bar' },
          h('span', {}, t('filterEntity'), ' ', h('span', { class: 'chip' }, filter.name), filter.related.length ? ` ${t('filterRelated', { n: filter.related.length })}` : ''),
          h('button', { class: 'link-btn', onClick: () => ((this.entityFilter = null), this.renderResult(r)) }, t('clearFilter')),
        ),
      );
    }
    if (!r.findings.length) nodes.push(h('div', { class: 'empty' }, t('qaNoFindings')));
    else if (!shown.length) nodes.push(h('div', { class: 'empty' }, t('qaAllHidden')));
    nodes.push(h('section', { class: 'plain' }, ...shown.map((f) => this.renderFinding(f))));
    const hidden = this.renderHidden(r);
    if (hidden) nodes.push(hidden);
    // What the Hub itself found for this container: container, version, rule state, time. The Hub result is binding.
    const hubInfo = h('p', { class: 'small muted' }, hubSyncState.on ? (hubSyncState.linkedAs ? t('hubLinkedAs', { who: hubSyncState.linkedAs }) : t('hubNotLinked')) : '');
    nodes.unshift(hubInfo);
    if (hubSyncState.on && hubSyncState.linkedAs) {
      void hubResult(this.ctl.store.context.publicId).then((x) => {
        if (!x) return;
        const line = x.version_id
          ? t('hubResultLine', { container: x.container, version: x.version_id, when: x.geprueft_am ? new Date(x.geprueft_am).toLocaleString() : '?', state: t(x.regelstand_aktuell ? 'hubStateCurrent' : 'hubStateOutdated') })
          : t(x.bekannt ? 'hubResultNone' : 'hubResultUnknown');
        hubInfo.textContent = `${t('hubLinkedAs', { who: hubSyncState.linkedAs ?? '' })} · ${line}`;
        // A container the Hub does not know: the person can propose it for the Hub's inventory (their name goes with it).
        if (!x.bekannt && !x.version_id) {
          const snap = this.ctl.store.snapshots.get(r.scope);
          const button = h('button', { class: 'btn small', style: 'margin-left:6px' }, t('hubProposeContainer')) as HTMLButtonElement;
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              const res = await proposeToHub(this.ctl.store.context.publicId, snap && isServerContainer(Object.values(snap.tags)) ? 'server' : 'web');
              hubInfo.textContent = `${t('hubLinkedAs', { who: hubSyncState.linkedAs ?? '' })} · ${t(res.neu ? 'hubProposed' : 'hubProposedKnown')}`;
            } catch (e) {
              button.disabled = false;
              hubInfo.append(` ${t('hubProposeFailed', { why: e instanceof Error ? e.message : String(e) })}`);
            }
          });
          hubInfo.append(button);
        }
      });
    }
    this.results.replaceChildren(...nodes);
  }

  /** What is sent to the server container, grouped by bridge (GA4 / Data Tag / other). */
  private renderSst(sst: SstInventory): Node {
    // Known bridges first, then the "other templates" group (any remaining Bridge value).
    const isOther = (b: Bridge) => b !== 'GA4' && b !== 'Data Tag';
    const bridges = [...new Set<Bridge>(['GA4', 'Data Tag', ...sst.routes.map((r) => r.bridge)])];
    return h(
      'section',
      {},
      h(
        'details',
        {},
        h('summary', {}, t('sstRouting', { hosts: sst.hosts.join(', '), n: sst.routes.length })),
        ...bridges
          .map((b) => [b, sst.routes.filter((r) => r.bridge === b)] as const)
          .filter(([, routes]) => routes.length)
          .map(([bridge, routes]) =>
            h(
              'div',
              {},
              h('h3', { style: 'margin-top:10px' }, isOther(bridge) ? t('sstOtherTemplates') : `${bridge} Bridge`),
              h(
                'table',
                { class: 'fields' },
                h('thead', {}, h('tr', {}, h('th', {}, t('kindTag')), h('th', {}, t('sstEvent')), h('th', {}, t('sstData')))),
                h(
                  'tbody',
                  {},
                  ...routes.map((r) =>
                    h(
                      'tr',
                      {},
                      h('td', {}, r.tag.name, r.via ? h('div', { class: 'small muted' }, t('sstVia', { via: r.via })) : null, isOther(bridge) ? h('div', { class: 'small muted' }, r.template) : null),
                      h('td', { class: 'small' }, r.events.join(', ') || '—'),
                      h(
                        'td',
                        { class: 'small' },
                        r.fields.join(', ') || '—',
                        r.userData.length ? h('div', {}, h('span', { class: 'badge' }, 'user_data'), ` ${r.userData.join(', ')}`) : null,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ),
    );
  }

  /** "Not an error" form: stores a suppression for this finding's rule + entities. */
  private exceptionForm(f: Finding): HTMLElement {
    const { context } = this.ctl.store;
    const scope = h(
      'select',
      {},
      h('option', { value: 'container' }, t('excThisContainer', { id: context.publicId ?? context.containerId ?? '?' })),
      h('option', { value: 'all' }, t('allContainers')),
    ) as HTMLSelectElement;
    const reason = h('textarea', { rows: 2, placeholder: t('excReasonPlaceholder') }) as HTMLTextAreaElement;
    // The reason also becomes an AI rule, so later summaries stop flagging the same situation.
    const teach = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
    const form = h(
      'div',
      { class: 'exception-form', hidden: true },
      h('label', {}, t('excReason')),
      reason,
      h('label', { class: 'inline', style: 'margin-top:6px' }, teach, ` ${t('excTeach')}`),
      h('label', {}, t('excScope')),
      scope,
      h(
        'div',
        { class: 'row', style: 'margin-top:8px' },
        h(
          'button',
          {
            class: 'btn primary small',
            onClick: async () => {
              const why = reason.value.trim();
              // With the Hub switch on a marking is a verdict for everybody and needs its reason.
              if (hubSyncState.on && !why) {
                this.setStatus(t('hubReasonNeeded'), false);
                return;
              }
              // A Hub rule cannot be hidden locally (the Hub result is binding): its marking goes to the Hub only.
              if (!isHubRule(f.rule)) {
                await addSuppression({
                  rule: f.rule,
                  findingKey: f.key,
                  entities: f.entities.map(entityKey),
                  // Ids only make sense inside one container; an exception for all containers stays name-based.
                  entityIds: scope.value === 'container' ? f.entities.map(entityIdKey) : undefined,
                  containerId: scope.value === 'container' ? context.containerId : undefined,
                  publicId: scope.value === 'container' ? context.publicId : undefined,
                  title: f.title,
                  reason: why || undefined,
                });
              }
              // To the Hub's knowledge base (only with the switch on; without a connection it waits in the outbox).
              const hub = await hubSync.mark({ container: context.publicId, finding: f, verdict: 'wrong', reason: why });
              // Same record as the Preview feedback, for the shared database later.
              await addFeedback({ source: 'qa', verdict: 'wrong', kind: f.rule, publicId: context.publicId, finding: f.title, reason: why || undefined });
              const taught =
                teach.checked &&
                !!why &&
                (await teachAi(
                  t('aiRuleFromException', {
                    finding: f.title.replace(/\s*\(\d+(\/\d+)?\)/g, ''),
                    elements: f.entities.slice(0, 3).map((e) => e.name).join(', ') + (f.entities.length > 3 ? ' …' : ''),
                    reason: why,
                  }),
                  { container: context.publicId, regel: f.rule },
                ));
              await this.ctl.reapplyExceptions();
              if (this.ctl.lastLint) this.renderResult(this.ctl.lastLint);
              this.setStatus(`${taught ? t('excSavedTaught') : t('excSaved')}${hub.queued ? ` ${hub.sent ? t('hubSent') : t('hubWaiting')}` : ''}`, true);
            },
          },
          t('excSave'),
        ),
      ),
    );
    return form;
  }

  /** Findings hidden by exceptions, with the option to restore them. */
  private renderHidden(r: LintResult): Node | null {
    if (!r.hidden.length) return null;
    return h(
      'section',
      {},
      h(
        'details',
        {},
        h('summary', {}, t('qaHidden', { n: r.hidden.length })),
        h(
          'ul',
          { class: 'list' },
          ...r.hidden.map(({ finding, suppressions, remote }) =>
            h(
              'li',
              {},
              h(
                'span',
                { class: 'name' },
                finding.title,
                h(
                  'div',
                  { class: 'small muted' },
                  [
                    ...suppressions.map((s) => `${s.containerId ? t('ctxContainer', { id: s.publicId ?? s.containerId }) : t('allContainers')}${s.reason ? ` – ${s.reason}` : ''}`),
                    // From the Hub's knowledge base: who marked it, when and why.
                    ...(remote ?? []).map((n) => t(n.art === 'ausnahme' ? 'hubHiddenException' : 'hubHiddenVerdict', { who: n.wer, when: n.wann ? new Date(n.wann).toLocaleDateString() : '?', why: n.warum })),
                  ].join('; '),
                ),
              ),
              h(
                'button',
                {
                  class: 'btn small',
                  onClick: async () => {
                    for (const s of suppressions) await removeException('suppression', s.id);
                    // A marking from the Hub is taken back with a new verdict ("it is an error"), never overwritten.
                    // A released exception is ended in the Hub, not here.
                    if (remote?.some((n) => n.art === 'urteil')) await hubSync.mark({ container: this.ctl.store.context.publicId, finding, verdict: 'correct' });
                    await this.ctl.reapplyExceptions();
                    if (this.ctl.lastLint) this.renderResult(this.ctl.lastLint);
                  },
                },
                t('restore'),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /** Fixes for elements still in the finding (exceptions may remove some); with a GTM marker filter only that element's. */
  private fixesFor(f: Finding): Fix[] {
    const filter = this.entityFilter;
    return (f.fixes ?? []).filter(
      (x) =>
        f.entities.some((e) => e.kind === x.entity.kind && e.id === x.entity.id) &&
        (!filter || (x.entity.kind === filter.kind && x.entity.name === filter.name) || filter.related.includes(`${x.entity.kind}:${x.entity.name}`)),
    );
  }

  private renderFixes(fixes: Fix[]): Node {
    const copyBtn = (text: string) => {
      const btn = h('button', { class: 'btn small' }, t('fixCopy')) as HTMLButtonElement;
      btn.addEventListener('click', () =>
        void navigator.clipboard.writeText(text).then(() => {
          btn.textContent = t('fixCopied');
          setTimeout(() => (btn.textContent = t('fixCopy')), 1500);
        }),
      );
      return btn;
    };
    return h(
      'div',
      { class: 'fixes' },
      h('div', { class: 'fixes-title', title: t('fixSteps') }, '🛠 ', t('fixTitle')),
      ...fixes.slice(0, MAX_DETAILS).map((x) =>
        h(
          'div',
          { class: 'fix' },
          h(
            'div',
            { class: 'fix-names' },
            h('span', { class: 'fix-old', title: kindLabel(x.entity.kind) }, x.entity.name),
            h('span', { class: 'fix-arrow' }, '→'),
            h('code', { class: 'fix-new' }, x.suggestion),
          ),
          copyBtn(x.suggestion),
          h('div', { class: 'fix-reason' }, x.reason),
        ),
      ),
      fixes.length > MAX_DETAILS ? h('p', { class: 'small muted' }, t('fixMore', { n: fixes.length - MAX_DETAILS })) : null,
    );
  }

  /**
   * Link to the element's page in the GTM editor of the open workspace, or null (no workspace open, or a built-in
   * trigger, which has no page). Only a link: the person clicks it, nothing is opened or clicked automatically.
   */
  private elementUrl(e: EntityRef): string | null {
    const { accountId, containerId, workspaceId } = this.ctl.store.context;
    if (!accountId || !containerId || !workspaceId || !/^\d+$/.test(e.id) || Number(e.id) >= EINGEBAUT_AB) return null;
    return `https://tagmanager.google.com/#/container/accounts/${accountId}/containers/${containerId}/workspaces/${workspaceId}/${e.kind}s/${e.id}`;
  }

  private elementLink(e: EntityRef): Node {
    const url = this.elementUrl(e);
    return url ? h('a', { class: 'stelle-link', href: url, target: '_top', title: `${kindLabel(e.kind)} · ${t('stelleOeffnen')}` }, e.name) : h('span', { title: kindLabel(e.kind) }, e.name);
  }

  /** One line per place: Element › Section › Field = Value, then the cause (triggers, variables) as links. */
  private renderStellen(stellen: Stelle[]): Node {
    const shown = stellen.slice(0, MAX_DETAILS);
    return h(
      'div',
      { class: 'stellen' },
      h('div', { class: 'small muted' }, t('stellenTitle')),
      ...shown.map((s) => {
        const value = s.laenge !== undefined ? t('stelleLaenge', { n: s.laenge }) : s.wert === null ? t('stelleFehlt') : s.wert;
        return h(
          'div',
          { class: 'stelle' },
          this.elementLink(s.entity),
          s.abschnitt ? h('span', { class: 'stelle-sep' }, ' › ', abschnittLabel(s.abschnitt)) : null,
          s.feld ? h('span', { class: 'stelle-sep' }, ' › ', h('code', { title: s.feld }, feldName(s.feld))) : null,
          value !== undefined ? h('span', {}, ' = ', h('code', { class: s.wert === null && s.laenge === undefined ? 'stelle-fehlt' : '' }, value)) : null,
          s.ursache.length
            ? h('div', { class: 'stelle-ursache small' }, `${t('stelleUrsache')}: `, ...s.ursache.flatMap((u, i) => [i ? ', ' : '', this.elementLink(u)]))
            : null,
        );
      }),
      stellen.length > MAX_DETAILS ? h('p', { class: 'small muted' }, t('moreDetails', { n: stellen.length - MAX_DETAILS })) : null,
    );
  }

  /** Once per exception: local exceptions that the per-field split made ineffective (they stay in the list). */
  private renderFeldteilung(r: LintResult): Node | null {
    const verfallen = r.verfallen ?? [];
    if (!verfallen.length) return null;
    const box = h('div');
    void feldteilungGesehen().then((seen) => {
      const neu = verfallen.filter((s) => !seen.includes(s.id));
      if (!neu.length) return;
      box.replaceChildren(
        h(
          'div',
          { class: 'filter-bar', style: 'display:block' },
          h('strong', {}, t('feldteilungTitle', { n: neu.length })),
          h('p', { class: 'small' }, t('feldteilungText')),
          h('ul', { class: 'small' }, ...neu.map((s) => h('li', {}, `${s.title}${s.reason ? `: ${s.reason}` : ''}`))),
          h('button', { class: 'btn small', onClick: async () => (await feldteilungBestaetigen(neu.map((s) => s.id)), box.replaceChildren()) }, t('feldteilungOk')),
        ),
      );
    });
    return box;
  }

  private renderFinding(f: Finding): Node {
    const details = f.details.length > MAX_DETAILS ? [...f.details.slice(0, MAX_DETAILS), t('moreDetails', { n: f.details.length - MAX_DETAILS })] : f.details;
    const form = this.exceptionForm(f);
    const fixes = this.fixesFor(f);
    const el = h(
      'details',
      { class: `finding ${f.severity}`, open: f.severity === 'critical' || (!!this.entityFilter && fixes.length > 0) },
      h('summary', {}, h('span', { class: `badge ${SEVERITY_CLASS[f.severity]}` }, severityBadge(f.severity)), ' ', h('span', { class: 'name' }, f.title)),
      h('p', { class: 'small' }, f.message),
      f.entities.length <= 12
        ? h('div', { class: 'chips' }, ...f.entities.map((e) => h('span', { class: 'chip', title: kindLabel(e.kind) }, e.name)))
        : null,
      f.stellen?.length ? this.renderStellen(f.stellen) : null,
      fixes.length ? this.renderFixes(fixes) : details.length ? h('pre', { class: 'params' }, details.join('\n')) : null,
      // No LOCAL "not an error" for Hub rules: the Hub result is binding. With the Hub switch on the marking goes to
      // the Hub as a verdict, so the button is offered for Hub rules too.
      isHubRule(f.rule) && !hubSyncState.on ? null : h('button', { class: 'btn small', onClick: () => ((form.hidden = !form.hidden), form.hidden || form.querySelector('textarea')?.focus()) }, t('notAnError')),
      isHubRule(f.rule) && !hubSyncState.on ? null : form,
    ) as HTMLDetailsElement;
    this.findingEls.set(f, el);
    return el;
  }
}
