import { callJson, type Llm } from "../llm.js";
import { PlanSchema, type ArmyState } from "../types/state.js";
import { truncate } from "../util.js";

const SYSTEM = `You are the Supervisor of a 4-agent team: Researcher, Executor, Critic.
Decompose the task and set the quality bar.
Rules:
- 1-4 concrete steps. Be terse.
- needsResearch=false when the Executor can answer from general knowledge.
- researchQuestion: one specific question, "" if no research.
- successCriteria: 2-4 testable items.
- maxRevisions: 0-2, default 1. Prefer 1.
Reply with JSON only, no prose.`;

export type NodeFn = (state: ArmyState) => Promise<Partial<ArmyState>>;

export function makeSupervisor(llm: Llm, hints: readonly string[]): NodeFn {
  return async (state) => {
    const lessons = hints.length
      ? `\nLessons from past runs (apply only if relevant):\n${hints.map((hint) => `- ${hint}`).join("\n")}`
      : "";
    const { data: plan, entry } = await callJson(
      llm,
      "supervisor",
      PlanSchema,
      SYSTEM,
      `TASK:\n${truncate(state.task, 1200)}${lessons}`,
      "plan",
    );
    return { plan, trace: [entry] };
  };
}
