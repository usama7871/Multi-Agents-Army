import type {
  DashboardData,
  MemoryData,
  Provider,
  Role,
  RunDetail,
  RunSummary,
  SettingsResponse,
  User,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? "GET",
    credentials: "same-origin",
  };
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  init.headers = headers;

  const response = await fetch(path, init);
  if (!response.ok) {
    let message = response.statusText || `HTTP ${response.status}`;
    let payload: unknown;
    try {
      const data = (await response.json()) as { error?: string };
      payload = data;
      if (data.error) message = data.error;
    } catch {
      // Non-JSON error body.
    }
    if (response.status === 401) onUnauthorized?.();
    throw new ApiError(response.status, message, payload);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface StartRunInput {
  task: string;
  mock: boolean;
  reflect: boolean;
}

export interface TestResult {
  ok: boolean;
  provider: Provider;
  model: string;
  latencyMs: number;
  reply: string;
  tokensIn: number;
  tokensOut: number;
}

export const api = {
  me: () => request<{ user: User }>("/api/auth/me"),

  login: (email: string, password: string) =>
    request<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: { email, password },
    }),

  register: (email: string, name: string, password: string) =>
    request<{ user: User }>("/api/auth/register", {
      method: "POST",
      body: { email, name, password },
    }),

  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  updateProfile: (name: string) =>
    request<{ user: User }>("/api/auth/profile", { method: "PATCH", body: { name } }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>("/api/auth/password", {
      method: "POST",
      body: { currentPassword, newPassword },
    }),

  settings: () => request<SettingsResponse>("/api/settings"),

  saveSettings: (input: {
    provider: Provider;
    models: Record<Role, string>;
    criticThreshold: number;
    maxRevisions: number;
    maxOutputTokens: number;
    reflect: boolean;
    apiKey?: string;
    clearApiKey?: boolean;
    apiKeys?: Partial<Record<Provider, string>>;
    clearApiKeys?: Provider[];
  }) => request<{ settings: SettingsResponse["settings"] }>("/api/settings", { method: "PUT", body: input }),

  testKey: (input: { provider: Provider; model?: string; apiKey?: string }) =>
    request<TestResult>("/api/settings/test", { method: "POST", body: input }),

  memory: () => request<MemoryData>("/api/memory"),

  resetMemory: () => request<{ ok: boolean }>("/api/memory", { method: "DELETE" }),

  startRun: (input: StartRunInput) =>
    request<{ run: RunDetail }>("/api/runs", { method: "POST", body: input }),

  getRun: (id: string) => request<{ run: RunDetail }>(`/api/runs/${encodeURIComponent(id)}`),

  activeRun: () => request<{ run: RunDetail | null }>("/api/runs/active"),

  cancelRun: (id: string) =>
    request<{ ok: boolean }>(`/api/runs/${encodeURIComponent(id)}/cancel`, { method: "POST" }),

  history: (limit = 50) =>
    request<{ runs: RunSummary[] }>(`/api/runs/history?limit=${limit}`),

  historyDetail: (file: string) =>
    request<{ run: RunDetail }>(`/api/runs/history/${encodeURIComponent(file)}`),

  clearHistory: () => request<{ ok: boolean }>("/api/runs/history", { method: "DELETE" }),

  dashboard: () => request<DashboardData>("/api/dashboard"),
};

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}
