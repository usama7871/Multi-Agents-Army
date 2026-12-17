export type Provider = "gemini" | "groq" | "openai" | "openrouter" | "ollama" | "ollama-cloud";
export type Role = "supervisor" | "researcher" | "executor" | "critic" | "reflector";

export const PROVIDERS: readonly Provider[] = [
  "gemini",
  "groq",
  "openai",
  "openrouter",
  "ollama",
  "ollama-cloud",
];

export const ROLES: readonly Role[] = [
  "supervisor",
  "researcher",
  "executor",
  "critic",
  "reflector",
];

export interface ProviderInfo {
  id: Provider;
  label: string;
  tagline: string;
  keyEnv: string | null;
  keyUrl: string | null;
}

export const PROVIDER_INFO: Record<Provider, ProviderInfo> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    tagline: "Free tier friendly · gemini-3.5-flash-lite",
    keyEnv: "GEMINI_API_KEY",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  groq: {
    id: "groq",
    label: "Groq",
    tagline: "Very fast free tier · llama-3.1-8b-instant",
    keyEnv: "GROQ_API_KEY",
    keyUrl: "https://console.groq.com/keys",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    tagline: "Paid list prices · gpt-4o-mini",
    keyEnv: "OPENAI_API_KEY",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    tagline: "Free models available · gemma-4-26b :free",
    keyEnv: "OPENROUTER_API_KEY",
    keyUrl: "https://openrouter.ai/keys",
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local)",
    tagline: "No key · runs on your machine at :11434",
    keyEnv: null,
    keyUrl: "https://ollama.com",
  },
  "ollama-cloud": {
    id: "ollama-cloud",
    label: "Ollama Cloud",
    tagline: "Hosted Ollama · needs key + credits",
    keyEnv: "OLLAMA_API_KEY",
    keyUrl: "https://ollama.com/account/keys",
  },
};

export const ROLE_INFO: Record<Role, { label: string; description: string }> = {
  supervisor: { label: "Supervisor", description: "Plans the task and decides if research is worth a call." },
  researcher: { label: "Researcher", description: "Gathers focused notes when the plan needs them." },
  executor: { label: "Executor", description: "Writes the draft and applies critic fixes." },
  critic: { label: "Critic", description: "Scores the draft and lists concrete issues." },
  reflector: { label: "Reflection", description: "Post-run step that saves prompt hints for next time." },
};

export function providerLabel(id: string): string {
  const info = PROVIDER_INFO[id as Provider];
  if (info) return info.label;
  if (id.startsWith("mock")) return "Offline mock";
  return id;
}

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface KeyStatus {
  configured: boolean;
  source: "local" | "environment" | "none";
  /** Absent on older servers; defaults to true for everything except local Ollama. */
  needsKey?: boolean;
}

export interface PublicKeyInfo extends KeyStatus {
  hint: string | null;
}

export interface Settings {
  provider: Provider;
  models: Record<Role, string>;
  criticThreshold: number;
  maxRevisions: number;
  maxOutputTokens: number;
  reflect: boolean;
  key: PublicKeyInfo;
  keys: Record<Provider, KeyStatus>;
}

export interface ProviderMeta {
  id: Provider;
  baseUrl: string;
  keyEnv: string | null;
  defaults: Record<Role, string>;
  needsKey?: boolean;
}

export interface SettingsResponse {
  settings: Settings;
  providers: ProviderMeta[];
  roles: readonly Role[];
  baseProvider: Provider;
}

export interface Plan {
  goal: string;
  steps: string[];
  needsResearch: boolean;
  researchQuestion: string;
  successCriteria: string[];
  maxRevisions: number;
}

export interface Critique {
  score: number;
  issues: string[];
  fix: string;
  approved: boolean;
}

export interface Reflection {
  whatWorked: string[];
  whatFailed: string[];
  promptHints: string[];
  strategyChange: string;
}

export interface TraceEntry {
  node: Role;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  ms: number;
  note: string;
}

export interface RunStats {
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

export type RunStatus = "running" | "done" | "error" | "canceled";

export interface RunStateView {
  plan: Plan | null;
  research: string;
  draft: string;
  critique: Critique | null;
  revision: number;
}

export interface RunLogRef {
  md: string;
  json: string;
}

export interface RunDetail {
  id: string;
  status: RunStatus;
  task: string;
  mock: boolean;
  reflect: boolean;
  provider: string;
  models: Record<Role, string>;
  startedAt: string;
  finishedAt: string | null;
  elapsedMs: number;
  currentNode: string | null;
  stats: RunStats;
  trace: TraceEntry[];
  state: RunStateView;
  reflection: Reflection | null;
  error: string | null;
  log: RunLogRef | null;
}

export interface RunSummary {
  id: string;
  file: string;
  task: string;
  startedAt: string;
  provider: string;
  mock: boolean;
  reflect: boolean;
  elapsedMs: number;
  stats: RunStats;
  score: number | null;
  approved: boolean | null;
  revision: number | null;
  status: "done" | "error" | "canceled";
  error: string | null;
}

export interface Lesson {
  at: string;
  task: string;
  score: number;
  strategy: string;
  hints: string[];
}

export interface NodeUsage {
  node: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

export interface DashboardTotals {
  runs: number;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  avgScore: number | null;
  approvalRate: number | null;
  scoredRuns: number;
}

export interface SeriesPoint {
  id: string;
  at: string;
  task: string;
  score: number | null;
  calls: number;
  costUsd: number;
}

export interface DashboardData {
  totals: DashboardTotals;
  recent: RunSummary[];
  series: SeriesPoint[];
  usage: NodeUsage[];
  lessons: Lesson[];
  hints: string[];
  memoryFile: string;
  active: RunDetail | null;
}

export interface MemoryData {
  lessons: Lesson[];
  hints: string[];
  file: string;
}
