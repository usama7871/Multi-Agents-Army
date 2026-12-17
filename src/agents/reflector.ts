import type { RunStats } from "../report.js";
import { callJson, type Llm } from "../llm.js";
import { saveLesson } from "../memory/lessons.js";
import {
  ReflectionSchema,
  type ArmyState,
  type Reflection,
  type TraceEntry,
} from "../types/state.js";
import { bulleted, truncate } from "../util.js";

const SYSTEM = `You are the Reflector. Analyze one finished agent run and propose cheap improvements.
Rules:
- Optimize for fewer LLM calls, shorter prompts, and sharper task decomposition.
- Each promptHint must be imperative, reusable, and <= 20 words.
- No code changes, no new tools, no praise.
Reply with JSON only.`;

function runLog(state: ArmyState, stats: RunStats): string {
  const critique = state.critique;
  return [
    `TASK:\n${truncate(state.task, 600)}`,
    `PLAN STEPS:\n${bulleted(state.plan?.steps ?? ["unknown"])}`,
    `RESEARCH USED: ${state.research ? "yes" : "no"}`,
    `REVISIONS: ${state.revision}`,
    `CRITIC SCORE: ${critique ? `${critique.score}/100` : "n/a"}`,
    `CRITIC ISSUES:\n${bulleted(critique?.issues.length ? critique.issues : ["none"])}`,
    `LLM CALLS: ${stats.calls} | tokens in/out: ${stats.tokensIn}/${stats.tokensOut} | est. cost: $${stats.costUsd.toFixed(6)}`,
    `FINAL DRAFT EXCERPT:\n${truncate(state.draft, 1500)}`,
  ].join("\n\n");
}

/**
 * Post-run reflection (not part of the 4-agent graph). One cheap call that
 * turns the run log into prompt hints for the next run. Never fails a run.
 */
export async function reflectOnRun(
  llm: Llm,
  memoryFile: string,
  state: ArmyState,
  stats: RunStats,
  persist: boolean,
): Promise<{ reflection: Reflection | null; entry: TraceEntry | null }> {
  try {
    const { data, entry } = await callJson(
      llm,
      "reflector",
      ReflectionSchema,
      SYSTEM,
      runLog(state, stats),
      "reflection (post-run)",
    );
    if (persist) {
      try {
        saveLesson(memoryFile, state.task, state.critique?.score ?? 0, data);
      } catch (error) {
        console.warn(
          `[reflection] could not write ${memoryFile}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return { reflection: data, entry };
  } catch (error) {
    console.warn(
      `[reflection] skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { reflection: null, entry: null };
  }
}
