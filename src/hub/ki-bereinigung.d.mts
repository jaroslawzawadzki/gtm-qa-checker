// Types for src/hub/ki-bereinigung.mjs (verbatim copy from the Tracking Hub, see scripts/hub-sync.mjs).

/** A text before it goes to the AI. JSON is cleaned as a tree (field names count), anything else as plain text. */
export function bereinigeText(s: string): string;

/** A value under a field name: code, secret and personal fields are replaced (GTM variable references stay). */
export function bereinigeWert(feld: string, wert: string): string;

/** Shape of a value instead of the value: [Text, n Zeichen], [Zahl], [leer], [Liste, n Eintraege], [Objekt: keys]. */
export function form(wert: unknown): string | boolean | null;

/** A value under a field name: kept only where field and format are on the allowlist, otherwise its shape. */
export function wertOderForm(feld: string, wert: unknown): string | boolean | null;

/** A finding text of the extension: names and paths stay, values become shapes, no Custom JS excerpt. */
export function befundText(s: string): string;

/** The dataLayer text of Tag Assistant as lines "key: shape" indented by depth (or the shape of the text). */
export function datenLayerForm(text: string): string[] | string;

/** Strict cleaning before the AI (allowlist): JSON cleaned field by field and returned as JSON, other text only as shape. */
export function bereinigeStreng(s: string): string;
