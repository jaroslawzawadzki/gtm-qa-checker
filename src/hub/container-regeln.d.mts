// Types for the Hub rule code (src/hub/container-regeln.mjs is a verbatim copy from the Tracking Hub, see scripts/hub-sync.mjs).
export type HubZustand = 'verletzt' | 'eingehalten' | 'nicht_pruefbar' | 'nicht_anwendbar';

export interface HubTreffer {
  container: 'web' | 'server';
  /** GTM tag id (tagId of the input), null when the input carried none. */
  tag_id: string | null;
  tag: string;
  typ: string;
  grund: string;
  felder: Record<string, unknown>;
  abdruck: string;
}

export interface HubUnsicher {
  container: 'web' | 'server';
  tag_id: string | null;
  tag: string;
  typ: string;
  grund: string;
}

export interface HubErgebnis {
  regel: string;
  version: number;
  zustand: HubZustand;
  treffer: HubTreffer[];
  unsicher: HubUnsicher[];
  grund: string | null;
}

export interface HubRegel {
  schluessel: string;
  /** Display name. The key (schluessel) stays the identity. */
  name?: string;
  version: number;
  braucht: string;
  dringlichkeit: string;
  text: string;
  felder: string[];
  nicht_pruefbar: string;
  /** Reason recorded at the rule (e.g. a decision with its date and the evaluation it refers to). */
  begruendung?: string;
}

/** Container version in the shape of the Tag Manager API (tag[], trigger[], variable[], customTemplate[]). */
export interface HubContainer {
  tag: unknown[];
  trigger: unknown[];
  variable: unknown[];
  /** Custom templates: API shape, or { typ: tag type id, name } as the extension supplies it. */
  customTemplate?: unknown[];
}

export interface HubEingabe {
  web: HubContainer | null;
  server: HubContainer | null;
  kein_server?: boolean;
}

/** Fixed word lists, one place for Hub and extension. `container`: used by the Hub rules. `extension`: used by the extension's own rules. */
export const FESTE_LISTEN: {
  readonly container: { readonly kauf_wort: RegExp; readonly fast_wort: RegExp; readonly consent_wort: RegExp; readonly cmp_name: RegExp; readonly personenfeld: RegExp };
  readonly extension: {
    readonly kauf_ereignis: RegExp;
    readonly conversion_ereignis: RegExp;
    readonly vorschau_conversion_ereignis: RegExp;
    readonly pii_teil: readonly string[];
    readonly pii_schalter_teil: readonly string[];
    readonly server_url_namen: readonly string[];
    readonly consent_ausnahme: readonly string[];
  };
};
export const CONTAINER_REGELN: HubRegel[];
export function wendeAn(regel: HubRegel, eingabe: HubEingabe, einstellung?: Record<string, unknown>): HubErgebnis;
export function regelNachSchluessel(schluessel: string): HubRegel | null;
export function regelstand(): string;
/** cv: the container (only customTemplate is read, to recognise a CMP template by its name). */
export function istBannerTag(tag: unknown, cv?: { customTemplate?: unknown[] } | null): boolean;
/** Notes without a verdict: number of paused tags per container. */
export function hinweise(eingabe: HubEingabe): {
  /** pausierte_tags: a count. fast_script_pausiert: a fixed note, always "not checkable, check live", never an error. */
  art: string;
  container: 'web' | 'server';
  anzahl: number;
  von?: number;
  text: string;
  schluessel?: string;
  version?: number;
  zustand?: 'nicht_pruefbar';
  tags?: { tag_id: string | null; tag: string }[];
}[];
/** Template name of FAST Script (whole word FAST plus "Script"). The tag's own name never counts. */
export function istFastScriptName(name: string | null | undefined): boolean;
export function istGoogleTyp(typ: string): boolean;
export function vorlagenName(cv: unknown, tag: unknown): string | null;
export function istFastTag(tag: unknown, cv: unknown): boolean;
