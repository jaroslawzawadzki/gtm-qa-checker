// MV3 service worker: toggles the panel and runs LLM calls (host_permissions bypass CORS here,
// and the API key read from chrome.storage never enters the GTM page context).
import { setLang } from '../i18n';
import { complete } from '../llm/providers';
import { buildPreviewPrompt, buildSystemPrompt } from '../llm/prompt';
import { effectiveAiRules } from '../shared/hubSyncInstance';
import type { GtmApiResponse, LlmResponse, RuntimeMsg } from '../shared/messages';
import * as gtmApi from './gtmApi';
import { loadSettings } from '../shared/storage';

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined || !/^https:\/\/(tagmanager|tagassistant)\.google\.com\//.test(tab.url ?? '')) return;
  chrome.tabs.sendMessage(tab.id, { type: 'panel:toggle' } satisfies RuntimeMsg).catch(() => {
    // Content script not present yet (tab opened before install): a page reload fixes it.
  });
});

chrome.runtime.onMessage.addListener((msg: RuntimeMsg, _sender, sendResponse: (r: LlmResponse | { ok: true }) => void) => {
  if (msg.type === 'ping') {
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type === 'llm:summarize' || msg.type === 'llm:preview') {
    // AI rules: the team's from the Hub (last known answer, only with the Hub switch on), then the person's own.
    Promise.all([loadSettings(), effectiveAiRules()])
      .then(([settings, aiRules]) => {
        // Error messages and the answer follow the user's language.
        setLang(settings.language);
        const rules = aiRules.map((r) => r.text);
        const system = msg.type === 'llm:preview' ? buildPreviewPrompt(settings.language, rules) : buildSystemPrompt(settings.language, rules);
        return complete(settings, system, msg.input);
      })
      .then((r) => sendResponse({ ok: true, text: r.text, model: r.model }))
      .catch((err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true; // async response
  }
  if (msg.type === 'gtm:fixNames') {
    const reply = sendResponse as unknown as (r: GtmApiResponse) => void;
    gtmApi
      .applyNameFixes(msg.accountId, msg.containerId, msg.fixes)
      .then((fix) => reply({ ok: true, fix }))
      .catch((err: unknown) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  }
  if (msg.type === 'gtm:status' || msg.type === 'gtm:connect' || msg.type === 'gtm:disconnect' || msg.type === 'gtm:test') {
    const reply = sendResponse as unknown as (r: GtmApiResponse) => void;
    const run = async (): Promise<GtmApiResponse> => {
      if (msg.type === 'gtm:status') return { ok: true, connected: await gtmApi.isConnected() };
      if (msg.type === 'gtm:connect') return (await gtmApi.connect(), { ok: true, connected: true });
      if (msg.type === 'gtm:disconnect') return (await gtmApi.disconnect(), { ok: true, connected: false });
      return { ok: true, connected: true, workspaces: (await gtmApi.testAccess(msg.accountId, msg.containerId)).workspaces };
    };
    run()
      .then(reply)
      .catch((err: unknown) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  }
  return false;
});
