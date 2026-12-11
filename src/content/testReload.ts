// Test build only (TESTFASSUNG=1 npm run build), the GTM tab's half of the auto-reload (src/background/testReload.ts):
// - at start a ping wakes the service worker, so its build-stamp poller runs (after an extension reload Chrome starts
//   the new service worker only on an event);
// - when the extension was reloaded, this content script is cut off from it (chrome.runtime.id is gone): the tab
//   reloads itself and gets the new content script. A page reload needs no permission.
// Not in the default build or the package (build.config.mjs, tests/testfassung.test.mjs).
import type { RuntimeMsg } from '../shared/messages';

const MARK = '[gtmqa:testfassung]';
const CHECK_MS = 2000;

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
    console.info(`${MARK} extension reloaded: reloading this tab`);
    location.reload();
  }, CHECK_MS);
}
