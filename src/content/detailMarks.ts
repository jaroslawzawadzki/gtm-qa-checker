// Findings and Hub suggestions in GTM's detail view of one tag, trigger or variable, DOM part. Logic: detailView.ts,
// vorschlagAnzeige.ts. Layout after Daniel's mockup of 2026-12-11 (mockup-1-vorschlag-am-feld.png):
//  - Next to the element's name: one small label per severity with its number ("1 Warnung", "1 Info"); hover (or
//    focus) lists the findings, a click opens the panel. Without a measured name element: the same labels at the top.
//  - Left of a field: one number dot (worst colour). The field is found by its class <type>--<key> inside the open
//    sheet (.gtm-sheet), only for measured template types (detailView.ts); consent by gtm-tag-consent-form. Exactly one
//    visible match = dot; none, several or hidden = no dot.
//  - A field with a Hub suggestion: its value is lightly highlighted, and the dot opens the suggestion card (hover or
//    click, about 470 px) with old -> new and Yes / No. Without a suggestion the dot shows the findings as before.
//  - A suggestion whose field has no dot: its card sits at the top of the tag editor.
// GTM itself is never clicked or typed into. Our dots, labels and cards keep their clicks and keys to themselves. Only
// Yes on a card changes the container, through the write module (one field, workspace only, see gtmSchreiben.ts).
import type { Finding, Severity } from '../qa/rules';
import type { EntityKind, Snapshot } from '../shared/types';
import {
  detailBefunde,
  eintragText,
  offenesElement,
  feldZiel,
  schlimmste,
  SEVERITIES,
  vorlagenTyp,
  type DetailBefunde,
  type DetailEintrag,
} from './detailView';
import { COLORS, markerDot } from './markerDot';
import { h } from './panel/dom';
import { defineMessages, getLang } from '../i18n';
import { CONSENT_ORT, kartenFuer, type VorschlagKarte } from './vorschlagAnzeige';
import { KARTE_CSS, vorschlagKarte, type KartenAktionen } from './vorschlagKarte';

export interface DetailTexts {
  summary(critical: number, warning: number, info: number): string;
  fixTitle(): string;
}

const tl = defineMessages({
  en: { critical1: '1 critical', criticalN: '{n} critical', warning1: '1 warning', warningN: '{n} warnings', info1: '1 info', infoN: '{n} infos', criticalF: '{n} critical' },
  de: { critical1: '1 kritisch', criticalN: '{n} kritisch', warning1: '1 Warnung', warningN: '{n} Warnungen', info1: '1 Info', infoN: '{n} Infos', criticalF: '{n} kritisch' },
  pl: { critical1: '1 krytyczny', criticalN: '{n} krytyczne', warning1: '1 ostrzeżenie', warningN: '{n} ostrzeżenia', info1: '1 info', infoN: '{n} info', criticalF: '{n} krytycznych' },
});
const tlPl = defineMessages({
  en: { warningF: '{n} warnings' },
  de: { warningF: '{n} Warnungen' },
  pl: { warningF: '{n} ostrzeżeń' },
});

/** "1 Warnung", "3 Warnungen" (Polish: 2 to 4 and 5+ have different forms). */
export function etikettZahl(sev: Severity, n: number): string {
  if (n === 1) return tl(`${sev}1`);
  const many = getLang() === 'pl' && !(n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14));
  if (many && sev === 'warning') return tlPl('warningF', { n });
  if (many && sev === 'critical') return tl('criticalF', { n });
  return tl(`${sev}N`, { n });
}

const HOST_ID = 'gtm-qa-checker-detail';
/** Our own dots in GTM's DOM carry this attribute (value = signature, so an unchanged dot is not replaced). */
const DOT_ATTR = 'data-gtmqa-detail';
/** Our suggestion card hosts in GTM's DOM carry this attribute (value = signature). */
const CARD_ATTR = 'data-gtmqa-vorschlag';
/** A value we highlight carries this attribute, so the highlight can be taken back. */
const MARK_ATTR = 'data-gtmqa-markiert';
const MAX_EINTRAEGE = 8;

const STYLE = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; }
.chip {
  position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 2147483646;
  display: flex; align-items: center; gap: 6px; max-width: 46vw; padding: 4px 8px;
  background: #fff; border: 1px solid #e5e7eb; border-radius: 999px; box-shadow: 0 4px 14px rgba(52, 2, 84, .10);
  font: 600 12px/1.2 'GtmQaInter', Inter, 'Segoe UI', system-ui, Arial, sans-serif; color: #111827; cursor: pointer;
}
.chip.am-namen { transform: none; padding: 0; background: none; border: 0; box-shadow: none; }
.chip[hidden] { display: none; }
.chip:focus-visible { outline: 2px solid #340254; outline-offset: 2px; }
.chip .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip.am-namen .name { display: none; }
.lbl { display: inline-block; padding: 3px 10px; border-radius: 999px; font: 600 12.5px/1.25 'GtmQaInter', Inter, 'Segoe UI', system-ui, Arial, sans-serif; white-space: nowrap; }
.lbl.critical { background: #fde2e2; color: #b91c1c; }
.lbl.warning { background: #fdf0c8; color: #92400e; }
.lbl.info { background: #dbeafe; color: #1d4ed8; }
.pop {
  position: fixed; z-index: 2147483647; width: max-content; max-width: 380px; padding: 10px 12px;
  background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; box-shadow: 0 4px 14px rgba(52, 2, 84, .16);
  font: 400 12px/1.45 'GtmQaInter', Inter, 'Segoe UI', system-ui, Arial, sans-serif; color: #111827; pointer-events: none;
}
.pop[hidden] { display: none; }
.pop .sum { margin: 0 0 6px; color: #374151; font-weight: 600; }
.pop .item + .item { margin-top: 8px; padding-top: 8px; border-top: 1px solid #f3f4f6; }
.pop .what { display: flex; gap: 6px; align-items: baseline; font-weight: 600; }
.pop .sev { flex: none; width: 8px; height: 8px; border-radius: 50%; transform: translateY(-1px); }
.pop .msg { margin-top: 2px; padding-left: 14px; color: #374151; }
.pop .fix { margin-top: 4px; padding-left: 14px; }
.pop .fix-label { color: #340254; font-weight: 600; }
.pop .fix-new { font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; }
.pop .more { margin-top: 6px; color: #6b7280; }
/* Padding gives the card shadow room inside the scroll box (overflow clipped it); the negative margin keeps the card
   itself where positionKarten() puts the box. */
.kpop { position: fixed; z-index: 2147483647; display: flex; flex-direction: column; gap: 8px; max-height: calc(100vh - 16px); overflow: auto;
  padding: 6px 18px 30px; margin: -6px 0 0 -18px; }
.kpop[hidden] { display: none; }
${KARTE_CSS}
`;

/** A field with our dot: the finding entries there and the suggestion cards there. */
interface Platz {
  feld: string;
  eintraege: DetailEintrag[];
  karten: VorschlagKarte[];
}

export class DetailMarks {
  private findings: readonly Finding[] = [];
  private includeNaming = true;
  private snapshot: Snapshot | null = null;
  private root: ShadowRoot | null = null;
  private chip: HTMLElement | null = null;
  private pop: HTMLElement | null = null;
  private kpop: HTMLElement | null = null;
  private chipSignature = '';
  private dots = new Set<HTMLElement>();
  private karten: readonly VorschlagKarte[] = [];
  private aktionen: KartenAktionen | null = null;
  /** In-flow host for suggestions whose field has no dot (top of the tag editor). */
  private obenHost: HTMLElement | null = null;
  private markiert = new Set<HTMLElement>();
  /** The open card popover: its dot, whether a click pinned it, and the pending close. */
  private kOffen: { dot: HTMLElement; ziel: HTMLElement; gepinnt: boolean } | null = null;
  private kSchliessen: ReturnType<typeof setTimeout> | null = null;
  /** "am Feld zeigen" from the panel: open this suggestion's card once its dot is there. */
  private oeffneVorschlag: number | null = null;
  /** Focus goes back to a dot after Escape: its focus handler must not open the card again. */
  private fokusOhneKarte = false;

  constructor(
    private readonly texts: DetailTexts,
    private readonly onOpen: (kind: EntityKind, name: string) => void,
  ) {
    window.addEventListener(
      'scroll',
      () => {
        this.hidePop();
        if (this.kOffen?.gepinnt) this.positionKarten();
        else this.schliesseKarten();
        this.positionChip();
      },
      true,
    );
    window.addEventListener('resize', () => (this.positionChip(), this.positionKarten()));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.schliesseKarten());
    // A click outside our dot and card closes a pinned card.
    document.addEventListener(
      'mousedown',
      (e) => {
        if (!this.kOffen) return;
        const path = e.composedPath();
        if (path.includes(this.kOffen.dot) || (this.root && path.includes(this.root.host))) return;
        this.schliesseKarten();
      },
      true,
    );
  }

  /** New QA result (or none), whether naming findings are shown, and the container data it ran on (template types). */
  set(findings: readonly Finding[], includeNaming: boolean, snapshot: Snapshot | null): void {
    this.findings = findings;
    this.includeNaming = includeNaming;
    this.snapshot = snapshot;
    this.chipSignature = '';
  }

  /** Suggestions of the Hub (cards) and what Yes / No do. */
  setVorschlaege(karten: readonly VorschlagKarte[], aktionen: KartenAktionen | null): void {
    this.karten = karten;
    this.aktionen = aktionen;
    for (const d of this.dots) d.removeAttribute(DOT_ATTR); // signatures include the cards: rebuild the dots
    if (this.obenHost) this.obenHost.removeAttribute(CARD_ATTR);
  }

  /** Panel "am Feld zeigen": open the card of this suggestion as soon as its field is in the view. */
  zeigeVorschlag(id: number): void {
    this.oeffneVorschlag = id;
  }

  /** Called after GTM changed its page (batched by the overlay). */
  scan(): void {
    const nameEl = feldZiel([...document.querySelectorAll<HTMLElement>('.gtm-sheet .gtm-veditor_entity-name')]);
    const route = offenesElement(location.hash, nameEl?.textContent ?? null, this.snapshot);
    const typ = route ? vorlagenTyp(this.snapshot, route.kind, route.id) : '';
    const b = route ? detailBefunde(this.findings, route.kind, route.id, this.includeNaming, typ) : null;
    const karten = route && this.aktionen ? kartenFuer(this.karten, route.kind, route.id) : [];
    if (!route || (!b && !karten.length)) return this.clear();
    if (b) this.renderChip(route.kind, b);
    else this.hideChip();
    const amFeld = this.placeDots(route.kind, b, karten);
    this.placeOben(karten.filter((k) => !amFeld.has(k.vorschlag.vorschlag_id)));
    this.positionChip();
  }

  private clear(): void {
    for (const d of this.dots) d.remove();
    this.dots.clear();
    this.hideChip();
    this.hidePop();
    this.schliesseKarten();
    this.placeOben([]);
    this.markiere(new Set());
  }

  private hideChip(): void {
    if (this.chip) this.chip.hidden = true;
    this.chipSignature = '';
  }

  private ensureRoot(): ShadowRoot {
    if (this.root) return this.root;
    const host = document.createElement('div');
    host.id = HOST_ID;
    document.body.append(host);
    this.root = host.attachShadow({ mode: 'open' });
    this.root.append(h('style', {}, STYLE));
    this.pop = h('div', { class: 'pop', role: 'tooltip', hidden: true });
    this.kpop = h('div', { class: 'kpop', hidden: true });
    this.kpop.addEventListener('mouseenter', () => this.abbrechenSchliessen());
    this.kpop.addEventListener('mouseleave', () => this.spaeterSchliessen());
    // Working inside the card (No form, Yes) keeps it open.
    // Capture: the card itself stops the events from bubbling out to GTM.
    this.kpop.addEventListener('mousedown', () => this.kOffen && (this.kOffen.gepinnt = true), true);
    this.kpop.addEventListener('focusin', () => this.kOffen && (this.kOffen.gepinnt = true), true);
    // Escape inside the card (the card keeps its keys from GTM, so the document never hears it): close, focus to the dot.
    this.kpop.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !this.kOffen) return;
        const dot = this.kOffen.dot;
        this.schliesseKarten();
        this.fokusOhneKarte = true;
        dot.focus();
        this.fokusOhneKarte = false;
      },
      true,
    );
    this.root.append(this.pop, this.kpop);
    return this.root;
  }

  private renderChip(kind: EntityKind, b: DetailBefunde): void {
    const signature = `${getLang()}|${kind}|${b.name}|${b.counts.critical}/${b.counts.warning}/${b.counts.info}|${b.eintraege.length}`;
    if (signature === this.chipSignature && this.chip && !this.chip.hidden) return;
    this.chipSignature = signature;
    const root = this.ensureRoot();
    const chip = h('div', { class: 'chip', tabindex: '0', role: 'button', 'aria-label': this.texts.summary(b.counts.critical, b.counts.warning, b.counts.info) });
    chip.append(h('span', { class: 'name' }, b.name));
    for (const sev of SEVERITIES) if (b.counts[sev]) chip.append(h('span', { class: `lbl ${sev}` }, etikettZahl(sev, b.counts[sev])));
    this.hover(chip, () => this.popContent(b.eintraege, this.texts.summary(b.counts.critical, b.counts.warning, b.counts.info)));
    chip.addEventListener('click', () => this.onOpen(kind, b.name));
    chip.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), this.onOpen(kind, b.name)));
    if (this.chip) this.chip.replaceWith(chip);
    else root.append(chip);
    this.chip = chip;
  }

  /** The labels sit right of the element's name (.gtm-veditor_entity-name, measured); without it: top centre. */
  private positionChip(): void {
    const chip = this.chip;
    if (!chip || chip.hidden) return;
    const name = feldZiel([...document.querySelectorAll<HTMLElement>('.gtm-sheet .gtm-veditor_entity-name')]);
    if (!name) {
      chip.classList.remove('am-namen');
      chip.style.top = chip.style.left = '';
      return;
    }
    const r = name.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(name);
    const tr = text.getBoundingClientRect();
    const right = tr.width > 0 ? Math.min(r.right, tr.right) : r.right;
    chip.classList.add('am-namen');
    chip.style.left = `${Math.round(right + 14)}px`;
    chip.style.top = `${Math.round(r.top + r.height / 2 - chip.offsetHeight / 2)}px`;
  }

  /**
   * Dots left of fields: fields of the element's findings and fields of its suggestions (one dot per field). Returns
   * the ids of the suggestions that got a dot at their field.
   */
  private placeDots(kind: EntityKind, b: DetailBefunde | null, karten: VorschlagKarte[]): Set<number> {
    const plaetze = new Map<HTMLElement, Platz>();
    const ziel = (sel: string) => feldZiel([...document.querySelectorAll<HTMLElement>(sel)]);
    for (const m of b?.felder ?? []) {
      // Class from the template type and a plain parameter key; both are word characters only (feldKlasse).
      const z = m.klasse ? ziel(`.gtm-sheet [class~="${m.klasse}"]`) : null;
      if (!z) continue;
      const p = plaetze.get(z) ?? { feld: m.feld, eintraege: [], karten: [] };
      p.eintraege.push(...m.eintraege.filter((e) => !p.eintraege.includes(e)));
      plaetze.set(z, p);
    }
    const amFeld = new Set<number>();
    for (const k of karten) {
      const z = k.ort === CONSENT_ORT ? ziel('.gtm-sheet gtm-tag-consent-form') : k.ort ? ziel(`.gtm-sheet [class~="${k.ort}"]`) : null;
      if (!z) continue;
      const p = plaetze.get(z) ?? { feld: k.vorschlag.feld, eintraege: [], karten: [] };
      p.karten.push(k);
      plaetze.set(z, p);
      amFeld.add(k.vorschlag.vorschlag_id);
    }
    const keep = new Set<HTMLElement>();
    const werte = new Set<HTMLElement>();
    for (const [z, p] of plaetze) {
      const sev = p.karten.length ? schlimmste([...p.eintraege, ...p.karten.map((k) => ({ severity: k.stufe }))]) : schlimmste(p.eintraege);
      const anzahl = Math.max(p.eintraege.length, p.karten.length);
      const signature = `${getLang()}|${p.feld}|${sev}|${anzahl}|${p.karten.map((k) => `${k.vorschlag.vorschlag_id}:${k.lage}:${k.ja}`).join(',')}`;
      const first = z.firstElementChild as HTMLElement | null;
      const dot = first?.getAttribute(DOT_ATTR) === signature ? first : this.fieldDot(p, sev, anzahl, signature, z, kind, b?.name ?? '');
      if (dot !== first) z.prepend(dot);
      keep.add(dot);
      if (p.karten.length) {
        // The affected value, lightly highlighted (text fields: .vt-text-input-wrapper, measured).
        const wert = z.querySelector<HTMLElement>('.vt-text-input-wrapper');
        if (wert) werte.add(wert);
        if (this.oeffneVorschlag !== null && p.karten.some((k) => k.vorschlag.vorschlag_id === this.oeffneVorschlag)) {
          this.oeffneVorschlag = null;
          z.scrollIntoView({ block: 'center' });
          this.oeffneKarten(dot, z, p.karten, true);
        }
      }
    }
    for (const d of this.dots) if (!keep.has(d)) d.remove();
    this.dots = keep;
    this.markiere(werte);
    if (this.kOffen && !keep.has(this.kOffen.dot)) this.schliesseKarten();
    return amFeld;
  }

  private markiere(werte: Set<HTMLElement>): void {
    for (const el of this.markiert) {
      if (werte.has(el)) continue;
      el.removeAttribute(MARK_ATTR);
      el.style.removeProperty('background-color');
      el.style.removeProperty('box-shadow');
      el.style.removeProperty('border-radius');
    }
    for (const el of werte) {
      if (el.hasAttribute(MARK_ATTR)) continue;
      el.setAttribute(MARK_ATTR, '');
      // Background and a same-coloured ring instead of padding: GTM's layout does not move.
      el.style.setProperty('background-color', '#fdf3d0');
      el.style.setProperty('box-shadow', '0 0 0 4px #fdf3d0');
      el.style.setProperty('border-radius', '3px');
    }
    this.markiert = werte;
  }

  /** Suggestions without a dot at their field: together at the top of the tag editor, in the page flow. */
  private placeOben(karten: VorschlagKarte[]): void {
    const editor = karten.length ? feldZiel([...document.querySelectorAll<HTMLElement>('.gtm-sheet gtm-tag-editor')]) : null;
    if (!editor || !this.aktionen) {
      this.obenHost?.remove();
      this.obenHost = null;
      return;
    }
    const signature = `${getLang()}|${karten.map((k) => `${k.vorschlag.vorschlag_id}:${k.lage}:${k.ja}:${k.vorschlag.zustand}:${k.altLokal ?? ''}`).join(',')}`;
    if (!this.obenHost || this.obenHost.getAttribute(CARD_ATTR) !== signature) {
      this.obenHost?.remove();
      const host = document.createElement('div');
      host.setAttribute(CARD_ATTR, signature);
      host.style.cssText = 'display:block;margin:12px auto;max-width:760px;';
      const root = host.attachShadow({ mode: 'open' });
      root.append(
        h('style', {}, `:host { all: initial; display: block; } .oben { display: flex; flex-direction: column; gap: 8px; } ${KARTE_CSS} .vk { width: auto; }`),
        h('div', { class: 'oben' }, ...karten.map((k) => vorschlagKarte(k, this.aktionen!))),
      );
      this.obenHost = host;
    }
    if (this.obenHost.parentElement !== editor) editor.prepend(this.obenHost);
  }

  private fieldDot(p: Platz, sev: Severity, anzahl: number, signature: string, ziel: HTMLElement, kind: EntityKind, name: string): HTMLElement {
    const dot = markerDot(sev, anzahl, true);
    dot.setAttribute(DOT_ATTR, signature);
    dot.tabIndex = 0;
    dot.setAttribute('role', 'button');
    dot.setAttribute('aria-label', [...p.karten.map((k) => k.vorschlag.titel || k.vorschlag.text), ...p.eintraege.map((e) => e.finding.title)].filter(Boolean).join('; '));
    // Left of the field without moving GTM's layout: out of the flow, at the field's top left, shifted to the left.
    dot.style.position = 'absolute';
    dot.style.marginLeft = '-26px';
    dot.style.marginTop = '2px';
    dot.style.zIndex = '1';
    dot.style.cursor = 'pointer';
    if (p.karten.length) {
      // Suggestion: the card opens on hover and stays open on click.
      const karten = p.karten;
      dot.addEventListener('mouseenter', () => this.oeffneKarten(dot, ziel, karten, false));
      dot.addEventListener('focus', () => !this.fokusOhneKarte && this.oeffneKarten(dot, ziel, karten, false));
      dot.addEventListener('mouseleave', () => this.spaeterSchliessen());
      const pin = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.oeffneKarten(dot, ziel, karten, true);
      };
      dot.setAttribute('aria-expanded', 'false');
      dot.addEventListener('click', pin);
      dot.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        pin(e);
        // The card sits at the end of the page, outside the tab order after the dot: the keyboard goes into the card,
        // onto the card itself (not onto Yes, so a second Enter never writes by accident). Tab then reaches Yes / No.
        this.kpop?.querySelector<HTMLElement>('.vk')?.focus();
      });
      return dot;
    }
    // Finding entries: the popover sits under the whole field, so it never covers the value it explains.
    this.hover(dot, () => this.popContent(p.eintraege), ziel);
    // Our own dot: the click (or Enter / Space) opens the panel and never reaches GTM.
    const oeffnen = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      this.onOpen(kind, name);
    };
    dot.addEventListener('click', oeffnen);
    dot.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && oeffnen(e));
    return dot;
  }

  private oeffneKarten(dot: HTMLElement, ziel: HTMLElement, karten: VorschlagKarte[], pin: boolean): void {
    if (!this.aktionen) return;
    this.abbrechenSchliessen();
    this.hidePop();
    this.ensureRoot();
    const same = this.kOffen?.dot === dot && !this.kpop!.hidden;
    if (!same) this.kpop!.replaceChildren(...karten.map((k) => vorschlagKarte(k, this.aktionen!)));
    if (this.kOffen && this.kOffen.dot !== dot) this.kOffen.dot.setAttribute('aria-expanded', 'false');
    dot.setAttribute('aria-expanded', 'true');
    this.kOffen = { dot, ziel, gepinnt: pin || (same && this.kOffen!.gepinnt) };
    this.kpop!.hidden = false;
    this.positionKarten();
  }

  /** The card under the field, aligned with its left edge; above it when there is no room below. */
  private positionKarten(): void {
    if (!this.kOffen || !this.kpop || this.kpop.hidden) return;
    const r = this.kOffen.ziel.getBoundingClientRect();
    const hgt = this.kpop.offsetHeight;
    const w = this.kpop.offsetWidth;
    const top = r.bottom + 10 + hgt <= innerHeight - 8 ? r.bottom + 10 : Math.max(8, r.top - hgt - 10);
    const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    this.kpop.style.top = `${Math.round(top)}px`;
    this.kpop.style.left = `${Math.round(left)}px`;
  }

  private spaeterSchliessen(): void {
    if (!this.kOffen || this.kOffen.gepinnt) return;
    this.abbrechenSchliessen();
    this.kSchliessen = setTimeout(() => this.kOffen && !this.kOffen.gepinnt && this.schliesseKarten(), 280);
  }

  private abbrechenSchliessen(): void {
    if (this.kSchliessen) clearTimeout(this.kSchliessen);
    this.kSchliessen = null;
  }

  private schliesseKarten(): void {
    this.abbrechenSchliessen();
    this.kOffen?.dot.setAttribute('aria-expanded', 'false');
    this.kOffen = null;
    if (this.kpop) {
      this.kpop.hidden = true;
      this.kpop.replaceChildren();
    }
  }

  /** `unter`: the popover opens under this element instead of under the anchor (a field dot: under the whole field). */
  private hover(anchor: HTMLElement, content: () => Node[], unter?: HTMLElement): void {
    const show = () => this.showPop(unter ?? anchor, content());
    anchor.addEventListener('mouseenter', show);
    anchor.addEventListener('focus', show);
    anchor.addEventListener('mouseleave', () => this.hidePop());
    anchor.addEventListener('blur', () => this.hidePop());
  }

  /** What the problem is; "How to fix" only for entries whose rule has a fix for this element. */
  private popContent(eintraege: readonly DetailEintrag[], summary?: string): Node[] {
    const shown = eintraege.slice(0, MAX_EINTRAEGE);
    return [
      summary ? h('p', { class: 'sum' }, summary) : null,
      ...shown.map((e) => {
        const x = eintragText(e);
        return h(
          'div',
          { class: 'item' },
          h('div', { class: 'what' }, h('span', { class: 'sev', style: `background:${COLORS[e.severity]}` }), x.problem),
          x.meldung ? h('div', { class: 'msg' }, x.meldung) : null,
          x.fix ? h('div', { class: 'fix' }, h('span', { class: 'fix-label' }, `${this.texts.fixTitle()}: `), h('span', { class: 'fix-new' }, x.fix)) : null,
        );
      }),
      eintraege.length > shown.length ? h('div', { class: 'more' }, `+${eintraege.length - shown.length}`) : null,
    ].filter((n): n is HTMLDivElement | HTMLParagraphElement => !!n);
  }

  private showPop(anchor: HTMLElement, content: Node[]): void {
    if (this.kOffen?.gepinnt) return;
    this.ensureRoot();
    const pop = this.pop!;
    pop.replaceChildren(...content);
    pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const hgt = pop.offsetHeight;
    const top = r.bottom + 6 + hgt <= innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - hgt - 6);
    const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
  }

  private hidePop(): void {
    if (this.pop) this.pop.hidden = true;
  }
}
