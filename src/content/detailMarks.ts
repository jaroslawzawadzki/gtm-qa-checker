// Findings in GTM's detail view of one tag, trigger or variable (Daniel, 2026-12-11), DOM part. Logic: detailView.ts.
//  - At the top: the element's name with one number dot per colour; hover (or focus) lists its findings.
//  - Left of a field: one number dot (worst colour, number of findings); hover shows what the problem is and, only when
//    the rule has a fix for this element, how to fix it. The field is found by its class <type>--<key> inside the open
//    sheet (.gtm-sheet), only for measured template types (detailView.ts). Exactly one visible match = dot; none,
//    several or hidden = summary only.
// Read only: nothing in GTM is clicked, typed or saved. A click on our own dot or summary opens the panel; the click
// does not reach GTM.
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
  type FeldMarke,
} from './detailView';
import { COLORS, markerDot } from './markerDot';
import { h } from './panel/dom';

export interface DetailTexts {
  summary(critical: number, warning: number, info: number): string;
  fixTitle(): string;
}

const HOST_ID = 'gtm-qa-checker-detail';
/** Our own dots in GTM's DOM carry this attribute (value = signature, so an unchanged dot is not replaced). */
const DOT_ATTR = 'data-gtmqa-detail';
const MAX_EINTRAEGE = 8;

const STYLE = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; }
.chip {
  position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 2147483646;
  display: flex; align-items: center; gap: 4px; max-width: 46vw; padding: 4px 10px 4px 6px;
  background: #fff; border: 1px solid #e5e7eb; border-radius: 999px; box-shadow: 0 4px 14px rgba(52, 2, 84, .10);
  font: 600 12px/1.2 'GtmQaInter', Inter, 'Segoe UI', system-ui, Arial, sans-serif; color: #111827; cursor: pointer;
}
.chip[hidden] { display: none; }
.chip:focus-visible { outline: 2px solid #340254; outline-offset: 2px; }
.chip .name { margin-left: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
`;

export class DetailMarks {
  private findings: readonly Finding[] = [];
  private includeNaming = true;
  private snapshot: Snapshot | null = null;
  private root: ShadowRoot | null = null;
  private chip: HTMLElement | null = null;
  private pop: HTMLElement | null = null;
  private chipSignature = '';
  private dots = new Set<HTMLElement>();

  constructor(
    private readonly texts: DetailTexts,
    private readonly onOpen: (kind: EntityKind, name: string) => void,
  ) {
    window.addEventListener('scroll', () => this.hidePop(), true);
  }

  /** New QA result (or none), whether naming findings are shown, and the container data it ran on (template types). */
  set(findings: readonly Finding[], includeNaming: boolean, snapshot: Snapshot | null): void {
    this.findings = findings;
    this.includeNaming = includeNaming;
    this.snapshot = snapshot;
    this.chipSignature = '';
  }

  /** Called after GTM changed its page (batched by the overlay). */
  scan(): void {
    const nameEl = feldZiel([...document.querySelectorAll<HTMLElement>('.gtm-sheet .gtm-veditor_entity-name')]);
    const route = offenesElement(location.hash, nameEl?.textContent ?? null, this.snapshot);
    const typ = route ? vorlagenTyp(this.snapshot, route.kind, route.id) : '';
    const b = route ? detailBefunde(this.findings, route.kind, route.id, this.includeNaming, typ) : null;
    if (!route || !b) return this.clear();
    this.renderChip(route.kind, b);
    this.placeDots(route.kind, b);
  }

  private clear(): void {
    for (const d of this.dots) d.remove();
    this.dots.clear();
    if (this.chip) this.chip.hidden = true;
    this.chipSignature = '';
    this.hidePop();
  }

  private ensureRoot(): ShadowRoot {
    if (this.root) return this.root;
    const host = document.createElement('div');
    host.id = HOST_ID;
    document.body.append(host);
    this.root = host.attachShadow({ mode: 'open' });
    this.root.append(h('style', {}, STYLE));
    this.pop = h('div', { class: 'pop', role: 'tooltip', hidden: true });
    this.root.append(this.pop);
    return this.root;
  }

  private renderChip(kind: EntityKind, b: DetailBefunde): void {
    const signature = `${kind}|${b.name}|${b.counts.critical}/${b.counts.warning}/${b.counts.info}|${b.eintraege.length}`;
    if (signature === this.chipSignature && this.chip && !this.chip.hidden) return;
    this.chipSignature = signature;
    const root = this.ensureRoot();
    const chip = h('div', { class: 'chip', tabindex: '0', role: 'button', 'aria-label': this.texts.summary(b.counts.critical, b.counts.warning, b.counts.info) });
    for (const sev of SEVERITIES) if (b.counts[sev]) chip.append(markerDot(sev, b.counts[sev], true));
    chip.append(h('span', { class: 'name' }, b.name));
    this.hover(chip, () => this.popContent(b.eintraege, this.texts.summary(b.counts.critical, b.counts.warning, b.counts.info)));
    chip.addEventListener('click', () => this.onOpen(kind, b.name));
    chip.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), this.onOpen(kind, b.name)));
    if (this.chip) this.chip.replaceWith(chip);
    else root.append(chip);
    this.chip = chip;
  }

  private placeDots(kind: EntityKind, b: DetailBefunde): void {
    const keep = new Set<HTMLElement>();
    for (const m of b.felder) {
      // Class from the template type and a plain parameter key; both are word characters only (feldKlasse).
      const ziel = m.klasse ? feldZiel([...document.querySelectorAll<HTMLElement>(`.gtm-sheet [class~="${m.klasse}"]`)]) : null;
      if (!ziel) continue;
      const signature = `${m.feld}|${schlimmste(m.eintraege)}|${m.eintraege.length}`;
      const first = ziel.firstElementChild as HTMLElement | null;
      const dot = first?.getAttribute(DOT_ATTR) === signature ? first : this.fieldDot(m, signature, kind, b.name);
      if (dot !== first) ziel.prepend(dot);
      keep.add(dot);
    }
    for (const d of this.dots) if (!keep.has(d)) d.remove();
    this.dots = keep;
  }

  private fieldDot(m: FeldMarke, signature: string, kind: EntityKind, name: string): HTMLElement {
    const sev: Severity = schlimmste(m.eintraege);
    const dot = markerDot(sev, m.eintraege.length, true);
    dot.setAttribute(DOT_ATTR, signature);
    dot.tabIndex = 0;
    dot.setAttribute('role', 'button');
    dot.setAttribute('aria-label', m.eintraege.map((e) => e.finding.title).join('; '));
    // Left of the field without moving GTM's layout: out of the flow, at the field's top left, shifted to the left.
    dot.style.position = 'absolute';
    dot.style.marginLeft = '-26px';
    dot.style.marginTop = '2px';
    dot.style.zIndex = '1';
    dot.style.cursor = 'pointer';
    this.hover(dot, () => this.popContent(m.eintraege));
    // Our own dot: the click opens the panel and never reaches GTM.
    dot.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onOpen(kind, name);
    });
    return dot;
  }

  private hover(anchor: HTMLElement, content: () => Node[]): void {
    const show = () => this.showPop(anchor, content());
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
