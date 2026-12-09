// Official Tag Manager API v2, used only from the service worker with the Chrome profile's Google account
// (chrome.identity + the OAuth client in manifest.json). Reading the container still goes through the user's GTM
// session (injected.ts); this API is the path for write access, which is granted per person by Google's consent screen.
// Step 1 (this file): connect and a read-only access test. Writes come later and only into an own workspace, never publish.

const BASE = 'https://tagmanager.googleapis.com/tagmanager/v2/';

type AuthResult = { token?: string } | string | undefined;

function authToken(interactive: boolean): Promise<string | null> {
  return new Promise((resolve, reject) => {
    // Called with a callback: the result is a string in older Chrome versions and an object in newer ones.
    const get = chrome.identity.getAuthToken as unknown as (d: { interactive: boolean }, cb: (r: AuthResult) => void) => void;
    get({ interactive }, (r) => {
      const err = chrome.runtime.lastError;
      if (err) {
        // Not interactive and no consent yet is a normal state, not an error.
        if (!interactive) resolve(null);
        else reject(new Error(err.message ?? 'Google sign-in failed'));
        return;
      }
      const token = typeof r === 'string' ? r : r?.token;
      resolve(token ?? null);
    });
  });
}

function dropToken(token: string): Promise<void> {
  return new Promise((resolve) => chrome.identity.removeCachedAuthToken({ token }, () => resolve()));
}

/** true when this profile already gave consent (no window is opened). */
export async function isConnected(): Promise<boolean> {
  return (await authToken(false)) !== null;
}

/** Opens Google's consent window if needed. */
export async function connect(): Promise<void> {
  if (!(await authToken(true))) throw new Error('Google sign-in returned no token');
}

export async function disconnect(): Promise<void> {
  const token = await authToken(false);
  if (token) await dropToken(token);
  await new Promise<void>((resolve) => chrome.identity.clearAllCachedAuthTokens(() => resolve()));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One call with one token refresh on 401 and a calm retry on quota answers (429 / 403 rateLimitExceeded). */
async function apiCall<T>(method: 'GET' | 'POST' | 'PUT', path: string, payload?: unknown): Promise<T> {
  let token = await authToken(false);
  if (!token) throw new Error('not connected');
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    if (res.ok) return (await res.json()) as T;
    const body = await res.text();
    if (res.status === 401 && attempt === 0) {
      await dropToken(token);
      token = await authToken(false);
      if (!token) throw new Error('not connected');
      continue;
    }
    if (res.status === 429 || (res.status === 403 && /rateLimitExceeded|quota/i.test(body))) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    let message = `HTTP ${res.status}`;
    try {
      message = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? message;
    } catch {
      // keep the status
    }
    throw new ApiError(res.status, message);
  }
  throw new Error('Tag Manager API quota: try again in a minute');
}

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const apiGet = <T>(path: string) => apiCall<T>('GET', path);

export interface AccessTest {
  workspaces: string[];
}

/** Read-only: lists the container's workspaces through the official API. Proves sign-in, API and container access. */
export async function testAccess(accountId: string, containerId: string): Promise<AccessTest> {
  if (!/^\d+$/.test(accountId) || !/^\d+$/.test(containerId)) throw new Error('no container open');
  const r = await apiGet<{ workspace?: { name?: string }[] }>(`accounts/${accountId}/containers/${containerId}/workspaces`);
  return { workspaces: (r.workspace ?? []).map((w) => w.name ?? '?') };
}

// --- step 2: fixes, written only into the own workspace "QA-Fix …", never published -------------------------------

export const FIX_WORKSPACE_PREFIX = 'QA-Fix';
/** GTM allows at most 3 workspaces in a free container; we never take the last free one silently. */
const MAX_WORKSPACES = 3;

export interface NameFix {
  kind: 'tag' | 'trigger' | 'variable';
  id: string;
  /** Name the QA saw; the rename is skipped when the element is named differently in the workspace. */
  name: string;
  suggestion: string;
}

/**
 * notInWorkspace: the element is missing in the own workspace (unpublished elsewhere). nameChanged: named differently
 * than in the QA. referencedByName: variables ({{Name}}) and sequenced tags (setupTag/teardownTag) are referenced by
 * NAME; the GTM UI updates those references on rename, the API is not trusted to – renamed only once that is built.
 */
export type FixSkip = 'notInWorkspace' | 'nameChanged' | 'referencedByName';

export interface FixResult {
  workspaceName: string;
  workspaceUrl: string;
  created: boolean;
  done: { name: string; suggestion: string }[];
  skipped: { name: string; why: FixSkip }[];
}

interface Workspace {
  path: string;
  workspaceId: string;
  name: string;
}

const COLLECTION: Record<NameFix['kind'], string> = { tag: 'tags', trigger: 'triggers', variable: 'variables' };

/** The own workspace: reused while it exists (until it is published or deleted), otherwise created. */
async function fixWorkspace(accountId: string, containerId: string): Promise<{ ws: Workspace; created: boolean }> {
  const base = `accounts/${accountId}/containers/${containerId}`;
  const list = (await apiGet<{ workspace?: Workspace[] }>(`${base}/workspaces`)).workspace ?? [];
  const own = list.find((w) => w.name.startsWith(FIX_WORKSPACE_PREFIX));
  if (own) return { ws: own, created: false };
  if (list.length >= MAX_WORKSPACES) throw new Error('workspaceLimit');
  const day = new Date().toISOString().slice(0, 10);
  const ws = await apiCall<Workspace>('POST', `${base}/workspaces`, {
    name: `${FIX_WORKSPACE_PREFIX} ${day}`,
    description: 'Created by GTM QA Checker after approval. Review the changes, then publish or delete this workspace.',
  });
  return { ws, created: true };
}

/**
 * Renames elements in the own workspace. Each element is read first: only its name changes (fingerprint check, so
 * a parallel edit is never overwritten), and an element named differently than in the QA is left alone.
 */
export async function applyNameFixes(accountId: string, containerId: string, fixes: NameFix[]): Promise<FixResult> {
  if (!/^\d+$/.test(accountId) || !/^\d+$/.test(containerId)) throw new Error('no container open');
  const clean = fixes.filter((f) => f.kind in COLLECTION && /^\d+$/.test(f.id) && f.suggestion.trim() && f.suggestion !== f.name);
  if (!clean.length) throw new Error('nothing to fix');
  const { ws, created } = await fixWorkspace(accountId, containerId);
  const result: FixResult = {
    workspaceName: ws.name,
    workspaceUrl: `https://tagmanager.google.com/#/container/accounts/${accountId}/containers/${containerId}/workspaces/${ws.workspaceId}`,
    created,
    done: [],
    skipped: [],
  };
  // Tag names used in tag sequencing of any tag in the workspace (read once, only when tags are renamed).
  let sequenced: Set<string> | null = null;
  const sequencedNames = async (): Promise<Set<string>> => {
    if (sequenced) return sequenced;
    type Seq = { tagName?: string }[] | undefined;
    const tags = (await apiGet<{ tag?: { setupTag?: Seq; teardownTag?: Seq }[] }>(`${ws.path}/tags`)).tag ?? [];
    sequenced = new Set(tags.flatMap((x) => [...(x.setupTag ?? []), ...(x.teardownTag ?? [])].map((s) => s.tagName ?? '')));
    return sequenced;
  };
  for (const fix of clean) {
    if (fix.kind === 'variable' || (fix.kind === 'tag' && (await sequencedNames()).has(fix.name))) {
      result.skipped.push({ name: fix.name, why: 'referencedByName' });
      continue;
    }
    const path = `${ws.path}/${COLLECTION[fix.kind]}/${fix.id}`;
    let entity: { name?: string; fingerprint?: string } & Record<string, unknown>;
    try {
      entity = await apiGet(path);
    } catch (e) {
      // Created in another workspace and never published: the own workspace (based on the live version) lacks it.
      if (e instanceof ApiError && e.status === 404) {
        result.skipped.push({ name: fix.name, why: 'notInWorkspace' });
        continue;
      }
      throw e;
    }
    if (entity.name === fix.suggestion) {
      result.done.push({ name: fix.name, suggestion: fix.suggestion }); // already fixed earlier
      continue;
    }
    if (entity.name !== fix.name) {
      result.skipped.push({ name: fix.name, why: 'nameChanged' });
      continue;
    }
    await apiCall('PUT', `${path}?fingerprint=${encodeURIComponent(entity.fingerprint ?? '')}`, { ...entity, name: fix.suggestion });
    result.done.push({ name: fix.name, suggestion: fix.suggestion });
    await sleep(400); // the API allows only a few writes per second and user
  }
  return result;
}
