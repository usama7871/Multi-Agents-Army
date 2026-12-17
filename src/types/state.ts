import { Annotation } from "@langchain/langgraph";
import { z } from "zod";

export const PlanSchema = z.object({
  goal: z.string().min(1),
  steps: z.array(z.string().min(1)).min(1).max(6),
  needsResearch: z.boolean(),
  researchQuestion: z.string().default(""),
  successCriteria: z.array(z.string().min(1)).min(1).max(5),
  maxRevisions: z.number().int().min(0).max(2).default(1),
});
export type Plan = z.infer<typeof PlanSchema>;

export const CriticOutputSchema = z.object({
  score: z.number().min(0).max(100),
  issues: z.array(z.string().min(1)).max(5).default([]),
  fix: z.string().default(""),
});
export type CriticOutput = z.infer<typeof CriticOutputSchema>;

export interface Critique extends CriticOutput {
  approved: boolean;
}

export const ReflectionSchema = z.object({
  whatWorked: z.array(z.string()).max(3).default([]),
  whatFailed: z.array(z.string()).max(3).default([]),
  promptHints: z.array(z.string()).max(3).default([]),
  strategyChange: z.string().default(""),
});
export type Reflection = z.infer<typeof ReflectionSchema>;

export const NODE_NAMES = ["supervisor", "researcher", "executor", "critic", "reflector"] as const;
export type NodeName = (typeof NODE_NAMES)[number];

export const TraceEntrySchema = z.object({
  node: z.enum(NODE_NAMES),
  model: z.string(),
  tokensIn: z.number().int().nonnegative(),
  tokensOut: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  ms: z.number().nonnegative(),
  note: z.string(),
});
export type TraceEntry = z.infer<typeof TraceEntrySchema>;

/** Shared blackboard. Every agent reads this and returns a partial update. */
export const ArmyState = Annotation.Root({
  task: Annotation<string>(),
  plan: Annotation<Plan | null>({ reducer: (_prev, next) => next, default: () => null }),
  research: Annotation<string>({ reducer: (_prev, next) => next, default: () => "" }),
  draft: Annotation<string>({ reducer: (_prev, next) => next, default: () => "" }),
  critique: Annotation<Critique | null>({ reducer: (_prev, next) => next, default: () => null }),
  revision: Annotation<number>({ reducer: (_prev, next) => next, default: () => 0 }),
  trace: Annotation<TraceEntry[]>({
    reducer: (prev, next) => prev.concat(next),
    default: () => [],
  }),
});
export type ArmyState = typeof ArmyState.State;
