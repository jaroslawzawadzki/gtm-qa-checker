// MV3 service worker: toggles the panel and runs AI calls through the Tracking Hub (host_permissions bypass CORS here,
// and the device password read from chrome.storage never enters the GTM page context).
import { setLang } from '../i18n';
import { complete, einschaetzung, type EinschaetzungAntwort } from '../llm/providers';
import { buildPreviewPrompt, buildSystemPrompt } from '../llm/prompt';
import { effectiveAiRules, hubAiAccess } from '../shared/hubSyncInstance';
import type { LlmResponse, RuntimeMsg } from '../shared/messages';
import { SCHREIBTEIL } from '../shared/fassung';
import { loadSettings, purgeLegacyAiSettings } from '../shared/storage';
import type { SchreibErgebnis } from './gtmSchreiben';
import type { KiAnlegenErgebnis } from './kiAnlegen';
import type { KiSchreibErgebnis } from './kiSchreiben';
import { erlaubterAbsender, kiAnlegenAusfuehren, kiSchreibenAusfuehren, kiVorpruefenAusfuehren, schreibenAusfuehren } from './schreibenChrome';
import { startTestReload } from './testReload';
import { kiElementeAusfuehren } from './schreibenChrome';

/** Set by build.config.mjs: true only in the test build (TESTFASSUNG=1). */
declare const __TESTFASSUNG__: boolean;

// Test build only: reload the extension after every new build. In other builds this branch and the module are dropped.
if (__TESTFASSUNG__) startTestReload();

// AI runs through the Hub since 0.6: a provider key stored by an earlier version is deleted once (install and update).
chrome.runtime.onInstalled.addListener(() => {
  void purgeLegacyAiSettings();
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined || !/^https:\/\/(tagmanager|tagassistant)\.google\.com\//.test(tab.url ?? '')) return;
  chrome.tabs.sendMessage(tab.id, { type: 'panel:toggle' } satisfies RuntimeMsg).catch(() => {
    // Content script not present yet (tab opened before install): a page reload fixes it.
  });
});

chrome.runtime.onMessage.addListener((msg: RuntimeMsg, sender, sendResponse: (r: LlmResponse | { ok: true } | SchreibErgebnis | KiSchreibErgebnis | KiAnlegenErgebnis | Awaited<ReturnType<typeof kiElementeAusfuehren>> | { grund: string | null } | EinschaetzungAntwort) => void) => {
  if (msg.type === 'ping') {
    sendResponse({ ok: true });
    return false;
  }
  // Store build without the write part: no handler, the write module is not in the bundle (src/shared/fassung.ts).
  if (SCHREIBTEIL && msg.type === 'vorschlag:schreiben') {
    if (!erlaubterAbsender(sender)) {
      sendResponse({ ok: false, grund: 'absender', geschrieben: false });
      return false;
    }
    schreibenAusfuehren(msg.auftrag)
      .then(sendResponse)
      .catch((e: unknown) => sendResponse({ ok: false, grund: 'fehler', detail: e instanceof Error ? e.message : String(e), geschrieben: false }));
    return true; // async response
  }
  // A ticked and confirmed suggestion of Claude: one field at one tag or variable in the workspace (kiSchreiben.ts).
  if (SCHREIBTEIL && msg.type === 'ki:schreiben') {
    if (!erlaubterAbsender(sender)) {
      sendResponse({ ok: false, grund: 'absender', geschrieben: false });
      return false;
    }
    kiSchreibenAusfuehren(msg.auftrag)
      .then(sendResponse)
      .catch((e: unknown) => sendResponse({ ok: false, grund: 'fehler', detail: e instanceof Error ? e.message : String(e), geschrieben: false }));
    return true; // async response
  }
  // Several steps: first every old value read (nothing written), then the variable of step 1, then the changes.
  if (SCHREIBTEIL && msg.type === 'ki:vorpruefen') {
    if (!erlaubterAbsender(sender)) {
      sendResponse({ grund: 'absender' });
      return false;
    }
    kiVorpruefenAusfuehren(msg.auftrag)
      .then((grund) => sendResponse({ grund }))
      .catch(() => sendResponse({ grund: 'lesen_fehlgeschlagen' }));
    return true; // async response
  }
  if (SCHREIBTEIL && msg.type === 'ki:elemente') {
    if (!erlaubterAbsender(sender)) {
      sendResponse({ok:false,grund:'absender'});
      return false;
    }
    kiElementeAusfuehren(msg.auftrag).then(sendResponse).catch(() => sendResponse({ok:false,grund:'fehler'}));
    return true;
  }
  if (SCHREIBTEIL && msg.type === 'ki:anlegen') {
    if (!erlaubterAbsender(sender)) {
      sendResponse({ ok: false, grund: 'absender', geschrieben: false });
      return false;
    }
    kiAnlegenAusfuehren(msg.auftrag)
      .then(sendResponse)
      .catch((e: unknown) => sendResponse({ ok: false, grund: 'fehler', detail: e instanceof Error ? e.message : String(e), geschrieben: false }));
    return true; // async response
  }
  if (msg.type === 'ki:einschaetzung') {
    // Same access as the other AI kinds: Hub switch on, Hub address set, profile linked. Otherwise no request.
    hubAiAccess()
      .then((hub) => einschaetzung(hub, msg.inhalt))
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false, grund: 'keine Verbindung' }));
    return true; // async response
  }
  if (msg.type === 'llm:summarize' || msg.type === 'llm:preview') {
    // AI rules: the team's from the Hub (last known answer, only with the Hub switch on), then the person's own.
    Promise.all([loadSettings(), effectiveAiRules(), hubAiAccess()])
      .then(([settings, aiRules, hub]) => {
        // Error messages and the answer follow the user's language.
        setLang(settings.language);
        const rules = aiRules.map((r) => r.text);
        const preview = msg.type === 'llm:preview';
        const system = preview ? buildPreviewPrompt(settings.language, rules) : buildSystemPrompt(settings.language, rules);
        return complete(hub, preview ? 'vorschau' : 'zusammenfassung', system, msg.input);
      })
      .then((r) => sendResponse({ ok: true, text: r.text, model: r.model }))
      .catch((err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true; // async response
  }
  return false;
});
