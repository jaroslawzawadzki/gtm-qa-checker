// Test build only (TESTFASSUNG=1 npm run build): the extension reloads itself when a new build lands in its folder.
// build.mjs writes build-stamp.txt into dist after every build. This poller reads it every 2 s through
// chrome.runtime.getURL (the extension's own file, no new permission) and calls chrome.runtime.reload() when it
// changed. The open GTM tabs then reload themselves (src/content/testReload.ts) and wake the new service worker.
// The default build and the package do not contain this module (build.config.mjs sets __TESTFASSUNG__ to false and
// the bundler drops the dead branch; tests/testfassung.test.mjs checks the bundles).

const TESTFASSUNG_MARK = '[gtmqa:testfassung]';
const STAMP_URL = 'build-stamp.txt';
const POLL_MS = 2000;
/** The stamp of the build that is running now. */
const STAMP_KEY = 'testBuildStamp';

async function readStamp(): Promise<string | null> {
  try {
    const res = await fetch(chrome.runtime.getURL(STAMP_URL), { cache: 'no-store' });
    return res.ok ? (await res.text()).trim() || null : null;
  } catch {
    return null;
  }
}

export function startTestReload(): void {
  let busy = false;
  const poll = async () => {
    if (busy) return;
    busy = true;
    try {
      const stamp = await readStamp();
      // Reading storage is an extension API call: it resets the service worker's idle timer (Chrome 110 and later),
      // so the poller keeps running while the browser is open.
      const known = (await chrome.storage.local.get(STAMP_KEY))[STAMP_KEY] as string | undefined;
      if (!stamp) return;
      if (known === undefined) {
        await chrome.storage.local.set({ [STAMP_KEY]: stamp });
      } else if (known !== stamp) {
        await chrome.storage.local.set({ [STAMP_KEY]: stamp });
        console.info(`${TESTFASSUNG_MARK} new build ${stamp}: reloading the extension`);
        chrome.runtime.reload();
      }
    } finally {
      busy = false;
    }
  };
  void poll();
  setInterval(() => void poll(), POLL_MS);
}
