import { END, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import type { Role } from "../config.js";
import { makeCritic } from "../agents/critic.js";
import { makeExecutor } from "../agents/executor.js";
import { makeResearcher } from "../agents/researcher.js";
import { makeSupervisor } from "../agents/supervisor.js";
import type { Llm } from "../llm.js";
import { ArmyState, type ArmyState as ArmyStateType } from "../types/state.js";

export interface GraphDeps {
  llms: Record<Role, Llm>;
  hints: readonly string[];
  criticThreshold: number;
  maxRevisions: number;
}

/** Exactly 4 nodes: supervisor, researcher, executor, critic. */
export function buildGraph(deps: GraphDeps) {
  const afterCritic = (state: ArmyStateType): "executor" | typeof END => {
    const approved = state.critique?.approved ?? false;
    const budget = Math.min(state.plan?.maxRevisions ?? 1, deps.maxRevisions);
    // Early stopping: approval or spent revision budget ends the workflow.
    return approved || state.revision >= budget ? END : "executor";
  };

  return new StateGraph(ArmyState)
    .addNode("supervisor", makeSupervisor(deps.llms.supervisor, deps.hints))
    .addNode("researcher", makeResearcher(deps.llms.researcher))
    .addNode("executor", makeExecutor(deps.llms.executor, deps.hints))
    .addNode("critic", makeCritic(deps.llms.critic, deps.criticThreshold))
    .addEdge(START, "supervisor")
    // Supervisor decides whether research is worth an extra API call.
    .addConditionalEdges(
      "supervisor",
      (state) =>
        state.plan?.needsResearch && state.plan.researchQuestion
          ? "researcher"
          : "executor",
      ["researcher", "executor"],
    )
    .addEdge("researcher", "executor")
    .addEdge("executor", "critic")
    .addConditionalEdges("critic", afterCritic, ["executor", END])
    .compile({ checkpointer: new MemorySaver() });
}
