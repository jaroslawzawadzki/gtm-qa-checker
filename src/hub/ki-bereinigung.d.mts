// Types for src/hub/ki-bereinigung.mjs (verbatim copy from the Tracking Hub, see scripts/hub-sync.mjs).

/** A text before it goes to the AI. JSON is cleaned as a tree (field names count), anything else as plain text. */
export function bereinigeText(s: string): string;

/** A value under a field name: code, secret and personal fields are replaced (GTM variable references stay). */
export function bereinigeWert(feld: string, wert: string): string;
