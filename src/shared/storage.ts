// Extension settings persisted in chrome.storage.local.
import type { Lang } from '../i18n';
import { FESTE_LISTEN } from '../hub/container-regeln.mjs';

export type LlmProvider = 'openai' | 'anthropic' | 'gemini';

export interface Settings {
  /** UI, report and AI summary language. */
  language: Lang;
  llmProvider: LlmProvider;
  llmModel: string;
  apiKey: string;
  /** Optional extra naming rule for tags/triggers/variables, as a RegExp source. */
  namingPattern: string;
  /** Expected server_container_url for server-side tagging; empty = only check consistency. */
  expectedServerContainerUrl: string;
  /** Enforce the agency taxonomy ([SST] Platform - Event, ce/pv triggers, DLV/CJS/... variables). */
  namingTaxonomy: boolean;
  /** Show naming findings in the markers inside GTM's lists/menu (always as blue/info, so they don't drown real problems). */
  markersHideNaming: boolean;
  /** Tag Assistant (Preview): review new events with AI automatically (batched). */
  previewAutoAi: boolean;
  /** Show the agency's Google tag best practices on GTM's container Settings page. */
  settingsGuide: boolean;
  /**
   * Send "not an error" and thumb markings to the Tracking Hub's knowledge base and fetch the team's markings.
   * Off by default; needs the Hub login. With it off nothing is sent, fetched or queued.
   */
  hubSync: boolean;
  /** Address of the Tracking Hub's API and its public client key (the pair the Hub's web page ships with; not secrets). */
  hubUrl: string;
  hubKey: string;
  /** Tags exempt from consent checks: tag type id (cvt_…) or template name. Empty by default – see DEFAULT_SETTINGS. */
  consentExempt: string[];
  /** Keywords used to classify value variables / dataLayer keys. */
  financialKeywords: {
    gross: string[];
    net: string[];
    neutral: string[];
  };
}

export const DEFAULT_MODELS: Record<LlmProvider, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-opus-5-5',
  gemini: 'gemini-2.5-flash',
};

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  llmProvider: 'anthropic',
  llmModel: DEFAULT_MODELS.anthropic,
  apiKey: '',
  // Empty = naming check disabled until the agency sets its convention.
  namingPattern: '',
  expectedServerContainerUrl: '',
  namingTaxonomy: true,
  markersHideNaming: false,
  settingsGuide: true,
  previewAutoAi: true,
  hubSync: false,
  hubUrl: '',
  hubKey: '',
  // FAST needs no consent, and FAST behind consent is wrong (decision Daniel, 2026-12-01). Matched on the template
  // name or tag type id, never on the tag's own name (see isConsentExempt).
  consentExempt: [...FESTE_LISTEN.extension.consent_ausnahme],
  financialKeywords: {
    gross: ['brutto', 'gross', 'total', 'incl', 'with_tax'],
    net: ['netto', 'net', 'subtotal', 'excl', 'without_tax'],
    neutral: ['value', 'revenue', 'price', 'tax', 'shipping'],
  },
};

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const stored = (await chrome.storage.local.get(KEY))[KEY] as Partial<Settings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    financialKeywords: { ...DEFAULT_SETTINGS.financialKeywords, ...stored?.financialKeywords },
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}
