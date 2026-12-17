import { z } from "zod";
import {
  PROVIDERS,
  providerBaseUrl,
  providerDefaults,
  providerEnvKey,
  providerKeyEnv,
  providerNeedsKey,
  ROLES,
  type ArmyConfig,
  type Provider,
  type Role,
} from "../src/config.js";
import type { StoredSettings } from "./store.js";

export const ProviderSchema = z.enum(PROVIDERS as unknown as [Provider, ...Provider[]]);

export const SettingsInputSchema = z.object({
  provider: ProviderSchema,
  models: z.object({
    supervisor: z.string().trim().min(1).max(120),
    researcher: z.string().trim().min(1).max(120),
    executor: z.string().trim().min(1).max(120),
    critic: z.string().trim().min(1).max(120),
    reflector: z.string().trim().min(1).max(120),
  }),
  criticThreshold: z.number().int().min(50).max(100),
  maxRevisions: z.number().int().min(0).max(2),
  maxOutputTokens: z.number().int().min(128).max(4096),
  reflect: z.boolean(),
  /** Key for the selected provider (single-key shorthand). */
  apiKey: z.string().max(500).optional(),
  clearApiKey: z.boolean().optional(),
  /** Keys for any number of providers, sent together from the Settings page. */
  apiKeys: z.record(ProviderSchema, z.string().max(500)).optional(),
  clearApiKeys: z.array(ProviderSchema).max(20).optional(),
});

export type SettingsInput = z.infer<typeof SettingsInputSchema>;

/** Keys never contain whitespace; pasting from a password manager often adds some. */
export function cleanKey(value: string | undefined | null): string {
  return (value ?? "").replace(/\s+/g, "");
}

export function applySettingsInput(existing: StoredSettings, input: SettingsInput): StoredSettings {
  const apiKeys: Partial<Record<Provider, string>> = { ...existing.apiKeys };
  if (input.clearApiKey) delete apiKeys[input.provider];
  for (const provider of input.clearApiKeys ?? []) delete apiKeys[provider];
  for (const [provider, raw] of Object.entries(input.apiKeys ?? {})) {
    const key = cleanKey(raw);
    if (key) apiKeys[provider as Provider] = key;
    else delete apiKeys[provider as Provider];
  }
  const single = cleanKey(input.apiKey);
  if (single) apiKeys[input.provider] = single;
  return {
    provider: input.provider,
    models: input.models,
    apiKeys,
    criticThreshold: input.criticThreshold,
    maxRevisions: input.maxRevisions,
    maxOutputTokens: input.maxOutputTokens,
    reflect: input.reflect,
  };
}

export interface ResolvedKey {
  key: string;
  source: "local" | "environment" | "none";
}

/**
 * Where the key for `provider` comes from:
 *   1. the account's encrypted key for that provider,
 *   2. the active .env provider's key (LLM_API_KEY override or its own env var),
 *   3. that provider's own env var — so one .env can hold several providers' keys.
 */
export function resolveProviderKey(
  base: ArmyConfig,
  settings: StoredSettings,
  provider: Provider,
): ResolvedKey {
  const local = cleanKey(settings.apiKeys[provider]);
  if (local) return { key: local, source: "local" };
  if (provider === base.provider && base.apiKey) {
    return { key: base.apiKey, source: "environment" };
  }
  const fromEnv = providerEnvKey(provider);
  if (fromEnv) return { key: fromEnv, source: "environment" };
  return { key: "", source: "none" };
}

export function resolveArmyConfig(base: ArmyConfig, settings: StoredSettings): ArmyConfig {
  const provider = settings.provider;
  const resolved = resolveProviderKey(base, settings, provider);
  return {
    ...base,
    provider,
    baseUrl: providerBaseUrl(provider),
    apiKey: resolved.key,
    apiKeyEnv: providerKeyEnv(provider),
    models: { ...providerDefaults(provider), ...settings.models },
    criticThreshold: settings.criticThreshold,
    maxRevisions: settings.maxRevisions,
    maxOutputTokens: settings.maxOutputTokens,
    reflect: settings.reflect,
  };
}

export function activeKeyInfo(
  base: ArmyConfig,
  settings: StoredSettings,
): { source: "local" | "environment" | "none"; hint: string | null; configured: boolean } {
  const resolved = resolveProviderKey(base, settings, settings.provider);
  if (resolved.source === "local") {
    return { source: "local", hint: `••••${resolved.key.slice(-4)}`, configured: true };
  }
  if (resolved.source === "environment") {
    return { source: "environment", hint: "from environment", configured: true };
  }
  return { source: "none", hint: null, configured: false };
}

export function publicSettings(base: ArmyConfig, settings: StoredSettings) {
  return {
    provider: settings.provider,
    models: settings.models,
    criticThreshold: settings.criticThreshold,
    maxRevisions: settings.maxRevisions,
    maxOutputTokens: settings.maxOutputTokens,
    reflect: settings.reflect,
    key: activeKeyInfo(base, settings),
    keys: Object.fromEntries(
      PROVIDERS.map((provider) => {
        const resolved = resolveProviderKey(base, settings, provider);
        return [
          provider,
          {
            configured: resolved.source !== "none",
            source: resolved.source,
            needsKey: providerNeedsKey(provider),
          },
        ];
      }),
    ),
  };
}

export function providersMeta() {
  return PROVIDERS.map((provider) => ({
    id: provider,
    baseUrl: providerBaseUrl(provider),
    keyEnv: providerKeyEnv(provider),
    defaults: providerDefaults(provider),
    needsKey: providerNeedsKey(provider),
  }));
}

export const ROLES_META: readonly Role[] = ROLES;
