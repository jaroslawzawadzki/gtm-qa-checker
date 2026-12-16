import { localStore } from '../shared/extensionContext';
import { datenLayerForm } from '../hub/ki-bereinigung.mjs';

const events = ['add_shipping_info', 'add_payment_info', 'purchase'];
const fields = ['value','currency','transaction_id','items','user_data','email','phone_number','address','shipping_tier','payment_type','tax','shipping','coupon','item_id','price','quantity'];
export function previewShape(event: string, raw: string) {
  if (!events.includes(event)) return null;
  const rows = datenLayerForm(raw);
  if (!Array.isArray(rows) || !rows.some(row => row.trim() === 'event: ' + event)) return null;
  const names = rows.map(row => row.trim().split(':')[0]);
  return { event, keys: fields.filter(field => names.includes(field)), time: Date.now(), page: 'preview' };
}
export async function rememberShape(container: string | null, event: string, raw: string) {
  if (!container || !/^GTM-[A-Z0-9]{4,12}$/.test(container)) return;
  const shape = previewShape(event, raw);
  if (shape) await localStore.set({ ['previewShape:' + container + ':' + event]: shape });
}
export async function previewShapes(container: string) {
  if (typeof chrome === 'undefined') return [];
  const ids = events.map(e => 'previewShape:' + container + ':' + e);
  const entries = await localStore.get(ids);
  return ids.flatMap((id, i) => {
    const row = entries[id];
    if (!row || row.event !== events[i] || !Array.isArray(row.keys) || !Number.isSafeInteger(row.time)
      || row.time > Date.now() || Date.now() - row.time > 86400000) return [];
    return [{ event: events[i], keys: fields.filter(k => row.keys.includes(k)), time: row.time, page: 'preview' }];
  });
}
