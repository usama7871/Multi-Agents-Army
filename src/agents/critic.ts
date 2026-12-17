import { callJson, type Llm } from "../llm.js";
import { CriticOutputSchema } from "../types/state.js";
import { bulleted, truncate } from "../util.js";
import type { NodeFn } from "./supervisor.js";

const SYSTEM = `You are the Critic. Score the draft against the success criteria.
Rules:
- 80+ means publishable as-is.
- Be specific and harsh; no praise, no restating the draft.
- Max 3 issues. Each issue <= 20 words.
- fix: one imperative sentence describing the smallest change that reaches 80+.
Reply with JSON only.`;

export function makeCritic(llm: Llm, threshold: number): NodeFn {
  return async (state) => {
    const plan = state.plan;
    const { data, entry } = await callJson(
      llm,
      "critic",
      CriticOutputSchema,
      SYSTEM,
      [
        `TASK:\n${truncate(state.task, 600)}`,
        `SUCCESS CRITERIA:\n${bulleted(plan?.successCriteria ?? ["Accurate, complete, useful"])}`,
        `DRAFT:\n${truncate(state.draft, 5000)}`,
      ].join("\n\n"),
      state.revision > 0 ? "re-review" : "review",
    );

    const critique = {
      ...data,
      score: Math.round(data.score),
      approved: data.score >= threshold,
    };
    return { critique, trace: [entry] };
  };
}
