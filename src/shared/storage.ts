// Extension settings persisted in chrome.storage.local.
import { localStore } from './extensionContext';
import type { Lang } from '../i18n';
import { FESTE_LISTEN } from '../hub/container-regeln.mjs';
import { LIVE_AUDIT_STANDARD, liveAuditStufe, type LiveAuditStufe } from '../preview/auditPlan';

export interface Settings {
  /** UI, report and AI summary language. AI itself runs through the Tracking Hub (src/llm/providers.ts). */
  language: Lang;
  /** Optional extra naming rule for tags/triggers/variables, as a RegExp source. */
  namingPattern: string;
  /** Expected server_container_url for server-side tagging; empty = only check consistency. */
  expectedServerContainerUrl: string;
  /** Enforce the agency taxonomy ([SST] Platform - Event, ce/pv triggers, DLV/CJS/... variables). */
  namingTaxonomy: boolean;
  /** Show naming findings in the markers inside GTM's lists/menu (always as blue/info, so they don't drown real problems). */
  markersHideNaming: boolean;
  /** Tag Assistant (Preview): review checked events with AI (batched); never while the live audit is off. */
  previewAutoAi: boolean;
  /** Tag Assistant (Preview): live audit off, only on the button "Check events", or automatic (0.9.3, src/preview/auditPlan.ts). */
  previewAudit: LiveAuditStufe;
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

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  // Empty = naming check disabled until the agency sets its convention.
  namingPattern: '',
  expectedServerContainerUrl: '',
  namingTaxonomy: true,
  markersHideNaming: false,
  settingsGuide: true,
  previewAutoAi: true,
  // Decision Daniel 15.12.2026: the audit selects events in Tag Assistant only when asked, until it can read them
  // without selecting them.
  previewAudit: LIVE_AUDIT_STANDARD,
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

/** Settings of versions before 0.6, when every person entered an own AI provider, model and key. AI runs through the Hub now. */
const LEGACY_AI_KEYS = ['llmProvider', 'llmModel', 'apiKey'] as const;

export async function loadSettings(): Promise<Settings> {
  const stored = { ...((await localStore.get(KEY))[KEY] as Record<string, unknown> | undefined) } as Partial<Settings> & Record<string, unknown>;
  // A stored key of an older version is never handed on, not even inside the settings object.
  for (const k of LEGACY_AI_KEYS) delete stored[k];
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    previewAudit: liveAuditStufe(stored.previewAudit),
    financialKeywords: { ...DEFAULT_SETTINGS.financialKeywords, ...stored?.financialKeywords },
  };
}

/** Deletes the AI provider, model and key an older version stored (once, on install and update). Returns whether any was there. */
export async function purgeLegacyAiSettings(): Promise<boolean> {
  const stored = (await localStore.get(KEY))[KEY] as Record<string, unknown> | undefined;
  if (!stored || !LEGACY_AI_KEYS.some((k) => k in stored)) return false;
  const rest = { ...stored };
  for (const k of LEGACY_AI_KEYS) delete rest[k];
  await localStore.set({ [KEY]: rest });
  return true;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await localStore.set({ [KEY]: next });
  return next;
}
