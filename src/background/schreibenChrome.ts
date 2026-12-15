// Chrome wiring of the write module (service worker only: chrome.identity is not available in content scripts).
// Token: chrome.identity.getAuthToken with the scope from the manifest (tagmanager.edit.containers), i.e. the Google
// account of the Chrome profile. The person who said Yes is in the Hub protocol (device password of the link).
import { loadSettings } from '../shared/storage';
import { legeElementeAn, type ElementAuftrag } from './kiElemente';
import { vorschlaegeFrisch } from '../shared/hubSync';
import { hubDevice } from '../shared/hubSyncInstance';
import { sha256Hex } from '../shared/vorschlaege';
import { schreibeVorschlag, type ApiAntwort, type SchreibAuftrag, type SchreibErgebnis } from './gtmSchreiben';
import { legeKiVariableAn, type KiAnlageAuftrag, type KiAnlegenErgebnis } from './kiAnlegen';
import { kiVorpruefen, schreibeKiVorschlag, type KiSchreibAuftrag, type KiSchreibErgebnis } from './kiSchreiben';

/** Only the extension's own content script on Tag Manager may ask for a write. */
export function erlaubterAbsender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && /^https:\/\/tagmanager\.google\.com\//.test(sender.tab?.url ?? sender.url ?? '');
}

async function http(method: 'GET' | 'PUT' | 'POST', url: string, token: string, body?: unknown): Promise<ApiAntwort> {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // A token Google no longer accepts is dropped, so the next try asks Chrome for a fresh one.
  if (res.status === 401) await chrome.identity.removeCachedAuthToken({ token }).catch(() => undefined);
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** Same token as the rule suggestions (scope from the manifest). */
async function token(): Promise<string> {
  const r = await chrome.identity.getAuthToken({ interactive: true });
  if (!r?.token) throw new Error('no token');
  return r.token;
}

/** One RPC to the Hub as the linked person; only an explicit ok: true counts. */
async function hubOk(name: string, args: object): Promise<unknown> {
  const r = (await hubDevice.rpc(name, args as Record<string, unknown>)) as { ok?: boolean } | null;
  if (r?.ok !== true) throw new Error(`${name} not confirmed`);
  return r;
}

/** A suggestion of Claude into the workspace (src/background/kiSchreiben.ts). */
export function kiSchreibenAusfuehren(auftrag: KiSchreibAuftrag): Promise<KiSchreibErgebnis> {
  return schreibeKiVorschlag(auftrag, {
    clientId: () => chrome.runtime.getManifest().oauth2?.client_id ?? '',
    async hubLesen(container) {
      if (!(await loadSettings()).hubSync) throw new Error('Hub switch is off');
      return vorschlaegeFrisch(hubDevice, container);
    },
    protokoll: (args) => hubOk('agenten_ki_aenderung_protokollieren', args),
    entscheiden: (args) => hubOk('agenten_ki_vorschlag_entscheiden', args),
    token,
    http,
    uuid: () => crypto.randomUUID(),
    sha256: sha256Hex,
  });
}

/** Read only: does the old value of this step still match the workspace? (kiSchreiben.ts, kiVorpruefen) */
export function kiVorpruefenAusfuehren(auftrag: KiSchreibAuftrag): Promise<string | null> {
  return kiVorpruefen(auftrag, { clientId: () => chrome.runtime.getManifest().oauth2?.client_id ?? '', token, http });
}

/** Step 1 of an accepted suggestion of Claude: one new code-free variable in the workspace (kiAnlegen.ts). */
export function kiElementeAusfuehren(auftrag: ElementAuftrag) {
  return legeElementeAn(auftrag, {
    clientId: () => chrome.runtime.getManifest().oauth2?.client_id ?? '',
    async hubLesen(container) {
      if (!(await loadSettings()).hubSync) throw new Error('Hub switch is off');
      return vorschlaegeFrisch(hubDevice, container);
    },
    protokoll: args => hubOk('agenten_ki_element_anlage_protokollieren', args),
    token, http, uuid: () => crypto.randomUUID(),
  });
}

export function kiAnlegenAusfuehren(auftrag: KiAnlageAuftrag): Promise<KiAnlegenErgebnis> {
  return legeKiVariableAn(auftrag, {
    clientId: () => chrome.runtime.getManifest().oauth2?.client_id ?? '',
    async hubLesen(container) {
      if (!(await loadSettings()).hubSync) throw new Error('Hub switch is off');
      return vorschlaegeFrisch(hubDevice, container);
    },
    protokoll: (args) => hubOk('agenten_ki_anlage_protokollieren', args),
    token,
    http,
    uuid: () => crypto.randomUUID(),
  });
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
    token,
    http,
    uuid: () => crypto.randomUUID(),
  });
}
