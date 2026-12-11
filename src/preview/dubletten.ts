// Duplicate order ids in a Tag Assistant session, computed locally (decision Daniel 2026-12-12): the order id and any
// hash of it never go to the AI. The AI only gets the flag transaction_id_doppelt and the count transaction_id_anzahl.
// Pure functions, no DOM, so the tests can run them in Node.

/** Variables whose value is the order id (GTM names like "DLV - transaction_id", "DLV - ecommerce.order_id"). */
const ID_VARIABLE = /transaction.?id|order.?id|bestell.?(nr|nummer|id)/i;
/** The order id in the dataLayer text of Tag Assistant ({transaction_id: "...", ...}). */
const ID_IM_DATENLAYER = /["']?transaction_id["']?\s*:\s*["']?([^"',}\]\s]+)/;
/** Values that are no order id: empty, undefined, a GTM reference that did not resolve. */
const KEINE_ID = /^(|""|''|undefined|null|\{\{.*\}\})$/;

export interface DublettenQuelle {
  variables?: Record<string, string>;
  dataLayer?: string;
}

/** The order id of one event, or null when the event carries none. Variables first, then the dataLayer. */
export function bestellKennung(d: DublettenQuelle): string | null {
  for (const [name, wert] of Object.entries(d.variables ?? {})) {
    const w = (wert ?? '').trim().replace(/^"(.*)"$/, '$1');
    if (ID_VARIABLE.test(name) && !KEINE_ID.test(w)) return w;
  }
  const m = ID_IM_DATENLAYER.exec(d.dataLayer ?? '');
  return m && !KEINE_ID.test(m[1]) ? m[1] : null;
}

/**
 * For each event key: the flag and the count, only for events that carry an order id. The count is the number of
 * events of the session (all audited events, not only the batch) with the same id.
 */
export function dublettenKennzeichen(ereignisse: { key: string; data?: DublettenQuelle }[]): Map<string, { transaction_id_doppelt: boolean; transaction_id_anzahl: number }> {
  const kennung = new Map<string, string>();
  const anzahl = new Map<string, number>();
  for (const e of ereignisse) {
    const id = e.data ? bestellKennung(e.data) : null;
    if (id === null) continue;
    kennung.set(e.key, id);
    anzahl.set(id, (anzahl.get(id) ?? 0) + 1);
  }
  const aus = new Map<string, { transaction_id_doppelt: boolean; transaction_id_anzahl: number }>();
  for (const [key, id] of kennung) {
    const n = anzahl.get(id) ?? 1;
    aus.set(key, { transaction_id_doppelt: n > 1, transaction_id_anzahl: n });
  }
  return aus;
}
