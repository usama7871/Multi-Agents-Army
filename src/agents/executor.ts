import { callText, type Llm } from "../llm.js";
import { bulleted, numbered, truncate } from "../util.js";
import type { NodeFn } from "./supervisor.js";

const SYSTEM = `You are the Executor. Write the final deliverable in Markdown.
Rules:
- Lead with the answer. No meta commentary.
- Max 400 words; short paragraphs or bullets.
- Use the research notes; do not invent unsupported numbers.
- Cover every success criterion.
- If critic feedback is present, fix every issue without rewriting what already works.`;

export function makeExecutor(llm: Llm, hints: readonly string[]): NodeFn {
  return async (state) => {
    const plan = state.plan;
    const critique = state.critique;
    const isRevision = critique !== null;
    const lessons = hints.length
      ? `\nLessons from past runs:\n${hints.map((hint) => `- ${hint}`).join("\n")}`
      : "";

    const parts = [
      `TASK:\n${truncate(state.task, 800)}`,
      `GOAL:\n${plan?.goal ?? state.task}`,
      `SUCCESS CRITERIA:\n${bulleted(plan?.successCriteria ?? ["Accurate and useful"])}`,
    ];

    if (isRevision) {
      parts.push(
        `CURRENT DRAFT:\n${truncate(state.draft, 6000)}`,
        `CRITIC SCORE: ${critique.score}/100`,
        `CRITIC ISSUES:\n${bulleted(critique.issues.length ? critique.issues : ["Improve clarity and completeness"])}`,
        `CRITIC FIX: ${critique.fix || "Address the issues above."}`,
        "Rewrite the full deliverable. Keep what works.",
      );
    } else {
      parts.push(
        `PLAN:\n${numbered(plan?.steps ?? ["Draft the deliverable"])}`,
        `RESEARCH NOTES:\n${truncate(state.research || "none", 4000)}${lessons}`,
      );
    }

    const { text, entry } = await callText(
      llm,
      "executor",
      SYSTEM,
      parts.join("\n\n"),
      isRevision ? `revision ${state.revision + 1}` : "draft",
    );

    return {
      draft: text,
      revision: isRevision ? state.revision + 1 : state.revision,
      trace: [entry],
    };
  };
}
