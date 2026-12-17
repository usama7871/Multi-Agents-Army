import { performance } from "node:perf_hooks";
import { reflectOnRun } from "../agents/reflector.js";
import { loadConfig, type ArmyConfig, type Role } from "../config.js";
import { createLlms, type Llm } from "../llm.js";
import { writeRunLog, type LogPaths } from "../logger.js";
import { loadHints } from "../memory/lessons.js";
import { createMockLlms } from "../mock.js";
import { summarize, type RunStats } from "../report.js";
import type { ArmyState, Reflection, TraceEntry } from "../types/state.js";
import { buildGraph } from "./workflow.js";

export interface RunOptions {
  task: string;
  mock: boolean;
  reflect: boolean;
  /** Deterministic id, used by the web UI so it can poll before the run finishes. */
  threadId?: string;
  /** Settings from the web UI override env-based config. */
  config?: ArmyConfig;
}

export interface RunHooks {
  /** Fired after each graph node with its partial state update. */
  onNode?: (node: string, update: Partial<ArmyState>) => void;
  signal?: AbortSignal;
}

export interface RunResult {
  state: ArmyState;
  trace: TraceEntry[];
  stats: RunStats;
  reflection: Reflection | null;
  elapsedMs: number;
  threadId: string;
  provider: string;
  models: Record<Role, string>;
  memoryFile: string;
  mock: boolean;
  reflect: boolean;
  logPaths: LogPaths | null;
}

export async function runArmy(options: RunOptions, hooks: RunHooks = {}): Promise<RunResult> {
  const config = options.config ?? loadConfig();
  const reflect = options.reflect && config.reflect;
  const hints = loadHints(config.memoryFile);
  const threadId =
    options.threadId ?? `army-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const provider = options.mock ? "mock (offline)" : config.provider;
  const models: Record<Role, string> = options.mock
    ? {
        supervisor: "mock",
        researcher: "mock",
        executor: "mock",
        critic: "mock",
        reflector: "mock",
      }
    : config.models;

  const logFailure = (error: unknown, elapsedMs: number): void => {
    if (!config.logDir) return;
    writeRunLog(config.logDir, {
      startedAt,
      threadId,
      task: options.task,
      provider,
      models,
      mock: options.mock,
      reflect,
      elapsedMs,
      state: null,
      trace: [],
      stats: summarize([]),
      reflection: null,
      error: error instanceof Error ? error.message : String(error),
    });
  };

  let llms: Record<Role, Llm>;
  try {
    llms = options.mock ? createMockLlms() : createLlms(config);
  } catch (error) {
    logFailure(error, performance.now() - started);
    throw error;
  }

  const graph = buildGraph({
    llms,
    hints,
    criticThreshold: config.criticThreshold,
    maxRevisions: config.maxRevisions,
  });

  let state: ArmyState;

  try {
    const runConfig = {
      configurable: { thread_id: threadId },
      recursionLimit: 20,
      streamMode: "updates" as const,
      ...(hooks.signal ? { signal: hooks.signal } : {}),
    };
    const stream = await graph.stream({ task: options.task }, runConfig);

    for await (const chunk of stream) {
      for (const [node, update] of Object.entries(chunk as Record<string, unknown>)) {
        try {
          hooks.onNode?.(node, update as Partial<ArmyState>);
        } catch {
          // UI progress hooks must never fail a run.
        }
      }
    }

    const snapshot = await graph.getState({ configurable: { thread_id: threadId } });
    if (!snapshot.values) throw new Error("run finished without a final state");
    state = snapshot.values as ArmyState;
  } catch (error) {
    logFailure(error, performance.now() - started);
    throw error;
  }

  const trace = [...state.trace];
  let reflection: Reflection | null = null;

  // Evolution step runs after (and outside) the 4-agent workflow.
  if (reflect && !hooks.signal?.aborted) {
    const result = await reflectOnRun(
      llms.reflector,
      config.memoryFile,
      state,
      summarize(trace),
      !options.mock, // mock reflections must not pollute real prompts
    );
    reflection = result.reflection;
    if (result.entry) trace.push(result.entry);
  }

  const stats = summarize(trace);
  const elapsedMs = performance.now() - started;
  const logPaths = config.logDir
    ? writeRunLog(config.logDir, {
        startedAt,
        threadId,
        task: options.task,
        provider,
        models,
        mock: options.mock,
        reflect,
        elapsedMs,
        state,
        trace,
        stats,
        reflection,
      })
    : null;

  return {
    state,
    trace,
    stats,
    reflection,
    elapsedMs,
    threadId,
    provider,
    models,
    memoryFile: config.memoryFile,
    mock: options.mock,
    reflect,
    logPaths,
  };
}
