// Test build only (TESTFASSUNG=1 npm run build), the GTM tab's half of the auto-reload (src/background/testReload.ts):
// - at start a ping wakes the service worker, so its build-stamp poller runs (after an extension reload Chrome starts
//   the new service worker only on an event);
// - when the extension was reloaded, this content script is cut off from it (chrome.runtime.id is gone): the tab
//   reloads itself and gets the new content script. A page reload needs no permission.
// - Daniel, 2026-12-11: only without an open detail view (.gtm-sheet), its unsaved input would be lost. With one open
//   the tab is not reloaded, a hint in the page says to reload it after saving or closing.
// Not in the default build or the package (build.config.mjs, tests/testfassung.test.mjs).
import type { RuntimeMsg } from '../shared/messages';
import { defineMessages } from '../i18n';
import { istSichtbar } from './detailView';

const MARK = '[gtmqa:testfassung]';
const CHECK_MS = 2000;

const tr = defineMessages({
  en: { hinweis: 'GTM QA Checker was updated. Reload this page once the open view is saved or closed.' },
  de: { hinweis: 'GTM QA Checker wurde aktualisiert. Lade die Seite neu, sobald die offene Ansicht gespeichert oder geschlossen ist.' },
  pl: { hinweis: 'GTM QA Checker został zaktualizowany. Odśwież stronę, gdy otwarty widok zostanie zapisany lub zamknięty.' },
});

/** After the extension was reloaded: reload the tab only when no detail view is open, else only show a hint. */
export function nachErweiterungsNeuladen(offeneAnsichten: number): 'neu_laden' | 'hinweis' {
  return offeneAnsichten === 0 ? 'neu_laden' : 'hinweis';
}

function zeigeHinweis(): void {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('data-gtmqa-testfassung', 'hinweis');
  el.textContent = tr('hinweis');
  el.style.cssText =
    'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;max-width:520px;padding:10px 14px;' +
    'background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:10px;box-shadow:0 4px 14px rgba(52,2,84,.16);' +
    "font:500 13px/1.4 'Segoe UI',system-ui,Arial,sans-serif;";
  document.body.append(el);
}

export function reloadTabWithExtension(): void {
  chrome.runtime.sendMessage({ type: 'ping' } satisfies RuntimeMsg).catch(() => undefined);
  const timer = setInterval(() => {
    let alive = false;
    try {
      alive = !!chrome.runtime?.id;
    } catch {
      alive = false;
    }
    if (alive) return;
    clearInterval(timer);
    const offen = [...document.querySelectorAll<HTMLElement>('.gtm-sheet')].filter(istSichtbar).length;
    if (nachErweiterungsNeuladen(offen) === 'hinweis') {
      console.info(`${MARK} extension reloaded: detail view open, tab not reloaded`);
      zeigeHinweis();
      return;
    }
    console.info(`${MARK} extension reloaded: reloading this tab`);
    location.reload();
  }, CHECK_MS);
}
