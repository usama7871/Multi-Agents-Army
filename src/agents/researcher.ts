import { callText, type Llm } from "../llm.js";
import type { NodeFn } from "./supervisor.js";
import { bulleted, truncate } from "../util.js";

const SYSTEM = `You are the Researcher. Produce compact research notes that answer one question.
Rules:
- No browsing. Use high-confidence general knowledge only.
- Max 140 words, bullet points, no preamble.
- Mark uncertain claims with (?). Write "unknown" instead of guessing.
- Include concrete numbers when they are reliable.`;

export function makeResearcher(llm: Llm): NodeFn {
  return async (state) => {
    const plan = state.plan;
    const criteria = plan ? bulleted(plan.successCriteria) : "- Accurate and useful";
    const { text, entry } = await callText(
      llm,
      "researcher",
      SYSTEM,
      [
        `TASK:\n${truncate(state.task, 800)}`,
        `GOAL:\n${plan?.goal ?? state.task}`,
        `QUESTION:\n${plan?.researchQuestion ?? state.task}`,
        `SUCCESS CRITERIA:\n${criteria}`,
      ].join("\n\n"),
      "notes",
    );
    return { research: text, trace: [entry] };
  };
}
