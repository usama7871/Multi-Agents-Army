import { existsSync } from "node:fs";

/** Load .env once, without a dependency. Node >= 20.12. */
if (existsSync(".env")) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Ignore malformed .env; env vars can still be provided by the shell.
  }
}

export type Provider = "groq" | "gemini" | "openai" | "openrouter" | "ollama" | "ollama-cloud";
export type Role = "supervisor" | "researcher" | "executor" | "critic" | "reflector";

export const ROLES: readonly Role[] = ["supervisor", "researcher", "executor", "critic", "reflector"];

/** USD per 1M tokens. */
export interface Price {
  input: number;
  output: number;
}

const FREE: Price = { input: 0, output: 0 };

interface ProviderPreset {
  baseUrl: string;
  /** First name is the primary env var; the rest are accepted aliases. */
  keyEnvs: readonly string[];
  defaults: Record<Role, string>;
}

const DEFAULT_MODELS: Record<Provider, string> = {
  groq: "llama-3.1-8b-instant",
  gemini: "gemini-3.5-flash-lite",
  openai: "gpt-4o-mini",
  // OpenRouter retires free slugs without notice; this one is verified free.
  openrouter: "google/gemma-4-26b-a4b-it:free",
  ollama: "llama3.2:3b",
  "ollama-cloud": "gpt-oss:20b",
};

function defaultsFor(provider: Provider): Record<Role, string> {
  const model = DEFAULT_MODELS[provider];
  return {
    supervisor: model,
    researcher: model,
    executor: model,
    critic: model,
    reflector: model,
  };
}

const PRESETS: Record<Provider, ProviderPreset> = {
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    keyEnvs: ["GROQ_API_KEY"],
    defaults: defaultsFor("groq"),
  },
  // Gemini's OpenAI-compatible endpoint: no @langchain/google-genai dependency needed.
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyEnvs: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
    defaults: defaultsFor("gemini"),
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    keyEnvs: ["OPENAI_API_KEY"],
    defaults: defaultsFor("openai"),
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    keyEnvs: ["OPENROUTER_API_KEY"],
    defaults: defaultsFor("openrouter"),
  },
  ollama: {
    baseUrl: "http://localhost:11434/v1",
    keyEnvs: [],
    defaults: defaultsFor("ollama"),
  },
  // Hosted Ollama (requires an API key + credits/subscription on ollama.com).
  "ollama-cloud": {
    baseUrl: "https://ollama.com/v1",
    keyEnvs: ["OLLAMA_API_KEY"],
    defaults: defaultsFor("ollama-cloud"),
  },
};

/** List prices (paid tier). Groq/Gemini/OpenRouter/Ollama free tiers cost $0 in practice. */
const PRICES: Record<string, Price> = {
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1-nano": { input: 0.1, output: 0.4 },
  "llama-3.1-8b-instant": { input: 0.05, output: 0.08 },
  "llama-3.3-70b-versatile": { input: 0.59, output: 0.79 },
  "meta-llama/llama-3.3-70b-instruct:free": FREE,
  "google/gemma-4-26b-a4b-it:free": FREE,
  "llama3.2:3b": FREE,
  "gpt-oss:20b": FREE,
  "gemini-3.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "gemini-2.0-flash-lite": { input: 0.075, output: 0.3 },
};

export interface ArmyConfig {
  provider: Provider;
  baseUrl: string;
  apiKey: string;
  apiKeyEnv: string | null;
  models: Record<Role, string>;
  criticThreshold: number;
  maxRevisions: number;
  maxOutputTokens: number;
  temperature: number;
  reflect: boolean;
  memoryFile: string;
  logDir: string | null;
  timeoutMs: number;
}

function isProvider(value: string): value is Provider {
  return Object.hasOwn(PRESETS, value);
}

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function firstEnv(names: readonly string[]): string | undefined {
  for (const name of names) {
    const value = env(name);
    if (value) return value;
  }
  return undefined;
}

/** Providers that currently have a usable key in the environment. */
export function providersWithKeys(): Provider[] {
  return (Object.keys(PRESETS) as Provider[]).filter(
    (provider) => provider !== "ollama" && firstEnv(PRESETS[provider].keyEnvs) !== undefined,
  );
}

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = env(name);
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isNaN(value) ? fallback : Math.min(max, Math.max(min, value));
}

export function loadConfig(): ArmyConfig {
  const providerName = (env("PROVIDER") ?? "groq").toLowerCase();
  if (!isProvider(providerName)) {
    throw new Error(`Unknown PROVIDER "${providerName}". Use: ${Object.keys(PRESETS).join(", ")}`);
  }
  const preset = PRESETS[providerName];
  const baseModel = env("MODEL");

  const models = {} as Record<Role, string>;
  for (const role of ROLES) {
    models[role] =
      env(`MODEL_${role.toUpperCase()}`) ?? baseModel ?? preset.defaults[role];
  }

  const apiKey = env("LLM_API_KEY") ?? firstEnv(preset.keyEnvs) ?? "";
  const rawTemperature = Number.parseFloat(env("TEMPERATURE") ?? "0");

  return {
    provider: providerName,
    baseUrl: env("LLM_BASE_URL") ?? preset.baseUrl,
    apiKey,
    apiKeyEnv: preset.keyEnvs[0] ?? null,
    models,
    criticThreshold: intEnv("CRITIC_THRESHOLD", 80, 50, 100),
    maxRevisions: intEnv("MAX_REVISIONS", 1, 0, 2),
    maxOutputTokens: intEnv("MAX_OUTPUT_TOKENS", 700, 128, 4096),
    temperature: Number.isNaN(rawTemperature) ? 0 : Math.min(1, Math.max(0, rawTemperature)),
    reflect: env("REFLECT") !== "0",
    memoryFile: env("MEMORY_FILE") ?? ".memory/lessons.json",
    logDir: env("LOG") === "0" ? null : env("LOG_DIR") ?? "logs",
    timeoutMs: intEnv("LLM_TIMEOUT_MS", 60_000, 5_000, 300_000),
  };
}

export function priceFor(model: string): Price {
  if (model.startsWith("mock")) return FREE;
  const key = Object.keys(PRICES).find((candidate) => model.includes(candidate));
  // Unknown models: assume gpt-4o-mini list price (conservative).
  return key ? (PRICES[key] ?? { input: 0.15, output: 0.6 }) : { input: 0.15, output: 0.6 };
}

export function estimateCost(model: string, tokensIn: number, tokensOut: number): number {
  const price = priceFor(model);
  return (tokensIn / 1_000_000) * price.input + (tokensOut / 1_000_000) * price.output;
}

export const PROVIDERS: readonly Provider[] = Object.keys(PRESETS) as Provider[];

export function providerDefaults(provider: Provider): Record<Role, string> {
  return { ...PRESETS[provider].defaults };
}

export function providerBaseUrl(provider: Provider): string {
  return PRESETS[provider].baseUrl;
}

export function providerKeyEnv(provider: Provider): string | null {
  return PRESETS[provider].keyEnvs[0] ?? null;
}

/**
 * The key configured for this specific provider in the environment (if any).
 * Every provider's key env var is honoured independently of PROVIDER, so a
 * single .env can hold keys for Gemini, OpenRouter, Groq, ... at once.
 */
export function providerEnvKey(provider: Provider): string | undefined {
  return firstEnv(PRESETS[provider].keyEnvs);
}

/** True when this provider needs an API key at all (local Ollama does not). */
export function providerNeedsKey(provider: Provider): boolean {
  return provider !== "ollama";
}
