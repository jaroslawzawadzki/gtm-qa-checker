// Chrome wiring of the write module (service worker only: chrome.identity is not available in content scripts).
// Token: chrome.identity.getAuthToken with the scope from the manifest (tagmanager.edit.containers), i.e. the Google
// account of the Chrome profile. The person who said Yes is in the Hub protocol (device password of the link).
import { loadSettings } from '../shared/storage';
import { vorschlaegeFrisch } from '../shared/hubSync';
import { hubDevice } from '../shared/hubSyncInstance';
import { schreibeVorschlag, type ApiAntwort, type SchreibAuftrag, type SchreibErgebnis } from './gtmSchreiben';

/** Only the extension's own content script on Tag Manager may ask for a write. */
export function erlaubterAbsender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && /^https:\/\/tagmanager\.google\.com\//.test(sender.tab?.url ?? sender.url ?? '');
}

async function http(method: 'GET' | 'PUT', url: string, token: string, body?: unknown): Promise<ApiAntwort> {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // A token Google no longer accepts is dropped, so the next try asks Chrome for a fresh one.
  if (res.status === 401) await chrome.identity.removeCachedAuthToken({ token }).catch(() => undefined);
  return { status: res.status, body: await res.json().catch(() => null) };
}

export function schreibenAusfuehren(auftrag: SchreibAuftrag): Promise<SchreibErgebnis> {
  return schreibeVorschlag(auftrag, {
    clientId: () => chrome.runtime.getManifest().oauth2?.client_id ?? '',
    async hubLesen(container) {
      if (!(await loadSettings()).hubSync) throw new Error('Hub switch is off');
      return vorschlaegeFrisch(hubDevice, container);
    },
    async protokoll(args) {
      const r = (await hubDevice.rpc('agenten_aenderung_protokollieren', args as unknown as Record<string, unknown>)) as { ok?: boolean } | null;
      if (r?.ok !== true) throw new Error('protocol not confirmed');
      return r;
    },
    async token() {
      const r = await chrome.identity.getAuthToken({ interactive: true });
      if (!r?.token) throw new Error('no token');
      return r.token;
    },
    http,
    uuid: () => crypto.randomUUID(),
  });
}
