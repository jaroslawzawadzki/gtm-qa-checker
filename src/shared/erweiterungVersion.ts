// The extension sends its version with every request to the Tracking Hub (decision Daniel 15.12.2026, for 0.9.3): the
// Hub answers older clients in the form their contract still accepts (0.9.2 and older send no version at all).
// Header name agreed with the Hub: x-erweiterung-version, value the manifest version (three numbers). The CORS preflight
// of hub-db allows it (measured 15.12.2026); /ki/v1 runs in the service worker and needs no preflight.

export const VERSION_KOPF = 'x-erweiterung-version';

const FORM = /^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/;

/** The manifest version, read at call time; null outside the extension or in an unexpected form. */
export function erweiterungVersion(): string | null {
  try {
    const v = (globalThis as { chrome?: { runtime?: { getManifest?: () => { version?: unknown } } } }).chrome?.runtime?.getManifest?.().version;
    return typeof v === 'string' && FORM.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** The header to spread into every Hub request; empty when the version is not known. */
export function versionKopf(): Record<string, string> {
  const v = erweiterungVersion();
  return v ? { [VERSION_KOPF]: v } : {};
}
