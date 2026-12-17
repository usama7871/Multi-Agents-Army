import { randomUUID } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { basename, join } from "node:path";
import type { ArmyConfig, Role } from "../src/config.js";
import { runArmy, type RunResult } from "../src/graph/run.js";
import { loadHints, loadLessons, type Lesson } from "../src/memory/lessons.js";
import { summarize, type RunStats } from "../src/report.js";
import type {
  ArmyState,
  Critique,
  Plan,
  Reflection,
  TraceEntry,
} from "../src/types/state.js";
import { resolveArmyConfig } from "./army-config.js";
import { getStoredSettings } from "./store.js";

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

interface RunRecord extends RunDetail {
  userId: string;
  controller: AbortController;
  result: RunResult | null;
}

const MAX_LOG_FILES = 100;

const runs = new Map<string, RunRecord>();

export function userPaths(userId: string): { memoryFile: string; logDir: string } {
  return {
    memoryFile: join(".memory", "users", `${userId}.json`),
    logDir: join("logs", "users", userId),
  };
}

function emptyState(): RunStateView {
  return { plan: null, research: "", draft: "", critique: null, revision: 0 };
}

function mockModels(): Record<Role, string> {
  return {
    supervisor: "mock",
    researcher: "mock",
    executor: "mock",
    critic: "mock",
    reflector: "mock",
  };
}

function toDetail(record: RunRecord): RunDetail {
  const running = record.status === "running";
  return {
    id: record.id,
    status: record.status,
    task: record.task,
    mock: record.mock,
    reflect: record.reflect,
    provider: record.provider,
    models: record.models,
    startedAt: record.startedAt,
    finishedAt: record.finishedAt,
    elapsedMs: running ? Date.now() - Date.parse(record.startedAt) : record.elapsedMs,
    currentNode: record.currentNode,
    stats: running ? summarize(record.trace) : record.stats,
    trace: [...record.trace],
    state: { ...record.state },
    reflection: record.reflection,
    error: record.error,
    log: record.log,
  };
}

export function activeRun(userId: string): RunDetail | null {
  for (const record of runs.values()) {
    if (record.userId === userId && record.status === "running") return toDetail(record);
  }
  return null;
}

export function getRun(userId: string, id: string): RunDetail | null {
  const record = runs.get(id);
  if (!record || record.userId !== userId) return null;
  return toDetail(record);
}

export interface StartRunInput {
  task: string;
  mock: boolean;
  reflect: boolean;
}

export type StartRunResult =
  | { run: RunDetail; conflict?: undefined }
  | { run?: undefined; conflict: string };

export function startRun(userId: string, input: StartRunInput, base: ArmyConfig): StartRunResult {
  const active = activeRun(userId);
  if (active) return { conflict: active.id };

  const settings = getStoredSettings(userId, base);
  const paths = userPaths(userId);
  const config: ArmyConfig = { ...resolveArmyConfig(base, settings), ...paths };

  const id = `army-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const record: RunRecord = {
    id,
    userId,
    status: "running",
    task: input.task,
    mock: input.mock,
    reflect: input.reflect && config.reflect,
    provider: input.mock ? "mock (offline)" : config.provider,
    models: input.mock ? mockModels() : config.models,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    elapsedMs: 0,
    currentNode: null,
    stats: summarize([]),
    trace: [],
    state: emptyState(),
    reflection: null,
    error: null,
    log: null,
    controller: new AbortController(),
    result: null,
  };
  runs.set(id, record);

  void execute(record, config, input).catch((error: unknown) => {
    console.error(`[run ${id}] unexpected failure`, error);
  });

  return { run: toDetail(record) };
}

async function execute(record: RunRecord, config: ArmyConfig, input: StartRunInput): Promise<void> {
  try {
    const result = await runArmy(
      {
        task: input.task,
        mock: input.mock,
        reflect: record.reflect,
        threadId: record.id,
        config,
      },
      {
        signal: record.controller.signal,
        onNode: (node, update) => {
          record.currentNode = node;
          if (update.plan !== undefined) record.state.plan = update.plan;
          if (update.research !== undefined) record.state.research = update.research;
          if (update.draft !== undefined) record.state.draft = update.draft;
          if (update.critique !== undefined) record.state.critique = update.critique;
          if (update.revision !== undefined) record.state.revision = update.revision;
          if (Array.isArray(update.trace)) record.trace = [...record.trace, ...update.trace];
        },
      },
    );

    record.status = "done";
    record.result = result;
    record.provider = result.provider;
    record.models = result.models;
    record.trace = result.trace;
    record.stats = result.stats;
    record.state = {
      plan: result.state.plan,
      research: result.state.research,
      draft: result.state.draft,
      critique: result.state.critique,
      revision: result.state.revision,
    };
    record.reflection = result.reflection;
    record.elapsedMs = result.elapsedMs;
    record.log = result.logPaths
      ? { md: basename(result.logPaths.md), json: basename(result.logPaths.json) }
      : null;
  } catch (error) {
    const aborted = record.controller.signal.aborted;
    record.status = aborted ? "canceled" : "error";
    record.error = aborted ? "Canceled by user." : errorMessage(error);
    record.elapsedMs = Date.now() - Date.parse(record.startedAt);
  } finally {
    record.finishedAt = new Date().toISOString();
    record.currentNode = null;
    record.stats = summarize(record.trace);
    pruneLogs(record.userId);
  }
}

export function cancelRun(userId: string, id: string): boolean {
  const record = runs.get(id);
  if (!record || record.userId !== userId || record.status !== "running") return false;
  record.controller.abort();
  record.status = "canceled";
  record.finishedAt = new Date().toISOString();
  record.error = "Canceled by user.";
  record.elapsedMs = Date.now() - Date.parse(record.startedAt);
  record.currentNode = null;
  return true;
}

/* ------------------------------------------------------------------ */
/* Log-backed history                                                  */
/* ------------------------------------------------------------------ */

interface StoredLog {
  threadId: string;
  task: string;
  startedAt: string;
  provider: string;
  models: Record<Role, string>;
  mock: boolean;
  reflect: boolean;
  elapsedMs: number;
  state: ArmyState | null;
  trace: TraceEntry[];
  stats: RunStats;
  reflection: Reflection | null;
  error?: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseLog(raw: string): StoredLog | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const log = value as Record<string, unknown>;
    if (typeof log["threadId"] !== "string" || typeof log["task"] !== "string") return null;
    if (typeof log["startedAt"] !== "string") return null;
    if (!Array.isArray(log["trace"])) return null;
    return value as unknown as StoredLog;
  } catch {
    return null;
  }
}

interface LogEntry {
  file: string;
  log: StoredLog;
}

function loadLogs(userId: string): LogEntry[] {
  const dir = userPaths(userId).logDir;
  if (!existsSync(dir)) return [];

  const entries: LogEntry[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".json") || file === "latest.json") continue;
    try {
      const log = parseLog(readFileSync(join(dir, file), "utf8"));
      if (log) entries.push({ file, log });
    } catch {
      // Unreadable log: skip.
    }
  }
  entries.sort((a, b) => Date.parse(b.log.startedAt) - Date.parse(a.log.startedAt));
  return entries;
}

function statsOf(log: StoredLog): RunStats {
  const stats = log.stats;
  if (stats && typeof stats.calls === "number") return stats;
  return summarize(log.trace);
}

function statusOf(log: StoredLog): "done" | "error" | "canceled" {
  if (!log.error) return "done";
  return /abort|cancel/i.test(log.error) ? "canceled" : "error";
}

function summaryOf(entry: LogEntry): RunSummary {
  const { log } = entry;
  return {
    id: log.threadId,
    file: entry.file,
    task: log.task,
    startedAt: log.startedAt,
    provider: log.provider,
    mock: Boolean(log.mock),
    reflect: Boolean(log.reflect),
    elapsedMs: typeof log.elapsedMs === "number" ? log.elapsedMs : 0,
    stats: statsOf(log),
    score: log.state?.critique?.score ?? null,
    approved: log.state?.critique?.approved ?? null,
    revision: log.state?.revision ?? null,
    status: statusOf(log),
    error: log.error ?? null,
  };
}

export function listRuns(userId: string, limit = 50): RunSummary[] {
  return loadLogs(userId).slice(0, limit).map(summaryOf);
}

export function logFilePath(userId: string, file: string): string | null {
  const name = basename(file);
  if (name !== file) return null;
  if (!/^[A-Za-z0-9._-]+\.(json|md)$/.test(name)) return null;
  if (name === "latest.json" || name === "latest.md") return null;
  const path = join(userPaths(userId).logDir, name);
  return existsSync(path) ? path : null;
}

export function readLogFile(userId: string, file: string): string | null {
  const path = logFilePath(userId, file);
  if (!path) return null;
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

export function readLogDetail(userId: string, file: string): RunDetail | null {
  if (!file.endsWith(".json")) return null;
  const raw = readLogFile(userId, file);
  if (!raw) return null;
  const log = parseLog(raw);
  if (!log) return null;

  const state = log.state;
  const status = statusOf(log);
  return {
    id: log.threadId,
    status,
    task: log.task,
    mock: Boolean(log.mock),
    reflect: Boolean(log.reflect),
    provider: log.provider,
    models: log.models ?? {},
    startedAt: log.startedAt,
    finishedAt: new Date(
      Date.parse(log.startedAt) + (typeof log.elapsedMs === "number" ? log.elapsedMs : 0),
    ).toISOString(),
    elapsedMs: typeof log.elapsedMs === "number" ? log.elapsedMs : 0,
    currentNode: null,
    stats: statsOf(log),
    trace: log.trace,
    state: {
      plan: state?.plan ?? null,
      research: state?.research ?? "",
      draft: state?.draft ?? "",
      critique: state?.critique ?? null,
      revision: state?.revision ?? 0,
    },
    reflection: log.reflection ?? null,
    error: log.error ?? null,
    log: { json: file, md: file.replace(/\.json$/, ".md") },
  };
}

export function deleteHistory(userId: string): void {
  if (activeRun(userId)) throw new Error("Stop the running task before clearing history.");
  for (const [id, record] of runs) {
    if (record.userId === userId && record.status !== "running") runs.delete(id);
  }
  rmSync(userPaths(userId).logDir, { recursive: true, force: true });
}

function pruneLogs(userId: string): void {
  const dir = userPaths(userId).logDir;
  if (!existsSync(dir)) return;
  try {
    const files = readdirSync(dir)
      .filter((file) => file.endsWith(".json") && file !== "latest.json")
      .map((file) => ({ file, mtime: statSync(join(dir, file)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);

    for (const { file } of files.slice(MAX_LOG_FILES)) {
      for (const target of [file, file.replace(/\.json$/, ".md")]) {
        try {
          unlinkSync(join(dir, target));
        } catch {
          // Already gone.
        }
      }
    }
  } catch {
    // Pruning is best-effort.
  }
}

export function dashboard(userId: string): DashboardData {
  const entries = loadLogs(userId);
  const summaries = entries.map(summaryOf);
  const scored = summaries.filter((run) => run.score !== null);

  const totals: DashboardTotals = {
    runs: summaries.length,
    calls: summaries.reduce((sum, run) => sum + run.stats.calls, 0),
    tokensIn: summaries.reduce((sum, run) => sum + run.stats.tokensIn, 0),
    tokensOut: summaries.reduce((sum, run) => sum + run.stats.tokensOut, 0),
    costUsd: summaries.reduce((sum, run) => sum + run.stats.costUsd, 0),
    avgScore: scored.length
      ? scored.reduce((sum, run) => sum + (run.score ?? 0), 0) / scored.length
      : null,
    approvalRate: scored.length
      ? scored.filter((run) => run.approved).length / scored.length
      : null,
    scoredRuns: scored.length,
  };

  const usageMap = new Map<string, NodeUsage>();
  for (const { log } of entries) {
    for (const entry of log.trace) {
      const current = usageMap.get(entry.node) ?? {
        node: entry.node,
        calls: 0,
        tokensIn: 0,
        tokensOut: 0,
        costUsd: 0,
      };
      current.calls += 1;
      current.tokensIn += entry.tokensIn;
      current.tokensOut += entry.tokensOut;
      current.costUsd += entry.costUsd;
      usageMap.set(entry.node, current);
    }
  }

  const recent = summaries.slice(0, 12);
  const series = summaries
    .slice(0, 18)
    .reverse()
    .map((run) => ({
      id: run.id,
      at: run.startedAt,
      task: run.task,
      score: run.score,
      calls: run.stats.calls,
      costUsd: run.stats.costUsd,
    }));

  const { memoryFile } = userPaths(userId);

  return {
    totals,
    recent,
    series,
    usage: [...usageMap.values()],
    lessons: loadLessons(memoryFile),
    hints: loadHints(memoryFile),
    memoryFile,
    active: activeRun(userId),
  };
}

export function readMemory(userId: string): {
  lessons: Lesson[];
  hints: string[];
  file: string;
} {
  const { memoryFile } = userPaths(userId);
  return { lessons: loadLessons(memoryFile), hints: loadHints(memoryFile), file: memoryFile };
}

export function resetMemory(userId: string): void {
  rmSync(userPaths(userId).memoryFile, { force: true });
}
