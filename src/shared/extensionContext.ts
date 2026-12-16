import { defineMessages, isLang, setLang } from '../i18n';

const tr = defineMessages({
  en: { message: 'The connection to GTM QA Checker was lost. Save any open changes before reloading this page.', reload: 'Reload' },
  de: { message: 'Die Verbindung zum GTM QA Checker wurde getrennt. Speichere offene Änderungen, bevor du diese Seite neu lädst.', reload: 'Neu laden' },
  pl: { message: 'Utracono połączenie z GTM QA Checker. Zapisz zmiany przed ponownym wczytaniem tej strony.', reload: 'Odśwież' },
});

class ContextLost extends Error {
  constructor() { super(tr('message')); }
}

// Only installed in the two isolated content scripts, never in the service worker.
let notify: (() => void) | undefined;
let lost = false;

function disconnect(): false {
  if (!lost && notify) {
    lost = true;
    notify();
  }
  return false;
}

export function contextReady(): boolean {
  if (lost) return false;
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) return true;
  } catch {
    // After an update even reading an extension API property can throw.
  }
  return disconnect();
}

export function watchContext(hostId: string, browserLanguage = globalThis.navigator?.language): boolean {
  // Until settings have loaded, including when a stale tab can no longer read them.
  const fallback = browserLanguage?.split('-')[0];
  if (isLang(fallback)) setLang(fallback);
  notify = () => {
    const show = () => {
      const host = document.getElementById(hostId);
      if (host) host.inert = true;
      const hint = document.createElement('div');
      hint.id = 'gtm-qa-context-lost';
      hint.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:2147483647;width:min(520px,94vw)';
      const root = hint.attachShadow({ mode: 'closed' });
      const box = document.createElement('div');
      box.style.cssText = 'background:white;color:#111827;border:1px solid #6e3bb0;border-radius:10px;padding:14px;font:500 14px/1.5 system-ui';
      const text = document.createElement('div');
      text.setAttribute('role', 'alert');
      text.textContent = tr('message');
      const button = document.createElement('button');
      button.type = 'button';
      button.style.cssText = 'margin-top:8px;padding:6px 12px;border:0;border-radius:6px;background:#340254;color:white;font:inherit;cursor:pointer';
      button.textContent = tr('reload');
      button.addEventListener('click', () => location.reload());
      box.append(text, button);
      root.append(box);
      document.body.append(hint);
    };
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show, { once: true });
  };
  window.addEventListener('focus', contextReady);
  document.addEventListener('visibilitychange', contextReady);
  // A click can land before the next timer tick. Never intercept the host application's controls.
  document.addEventListener('click', event => {
    if ((event.target as Element | null)?.id === hostId && !contextReady()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('unhandledrejection', event => {
    // Fire-and-forget tasks have already notified the user. Leave all other failures alone.
    if (event.reason instanceof ContextLost && lost) event.preventDefault();
  });
  return contextReady();
}

// Reject interrupted operations. Returning empty settings or pretending a write succeeded
// could cause a stale tab to overwrite the user's settings.
async function withLocal<T>(run: (area: chrome.storage.StorageArea) => Promise<T>): Promise<T> {
  if (notify && !contextReady()) throw new ContextLost();
  try {
    const area = typeof chrome === 'undefined' ? undefined : chrome.storage?.local;
    if (!area) throw new ContextLost();
    const result = await run(area);
    if (notify && !contextReady()) throw new ContextLost();
    return result;
  } catch (error) {
    if (error instanceof ContextLost || /extension context invalidated/i.test(String(error)) || (notify && !contextReady())) {
      disconnect();
      throw new ContextLost();
    }
    throw error;
  }
}

export const localStore = {
  get: (keys: string | string[] | null) => withLocal(area => area.get(keys)),
  set: (items: Record<string, unknown>) => withLocal(area => area.set(items)),
  remove: (keys: string[]) => withLocal(area => area.remove(keys)),
};
