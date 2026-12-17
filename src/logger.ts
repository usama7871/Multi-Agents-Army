import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Role } from "./config.js";
import { formatStats, formatTrace, type RunStats } from "./report.js";
import type { ArmyState, Reflection, TraceEntry } from "./types/state.js";

export interface RunLogInput {
  startedAt: string;
  threadId: string;
  task: string;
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

export interface LogPaths {
  json: string;
  md: string;
}

function renderMarkdown(log: RunLogInput): string {
  const lines: string[] = [
    `# Run ${log.threadId}`,
    "",
    `- Started: ${log.startedAt}`,
    `- Task: ${log.task}`,
    `- Provider: ${log.provider}`,
    `- Models: ${Object.entries(log.models)
      .map(([role, model]) => `${role}=${model}`)
      .join(", ")}`,
    `- Reflection: ${log.reflect ? "on" : "off"}`,
    `- Usage: ${formatStats(log.stats, log.elapsedMs)}`,
  ];

  if (log.error) {
    lines.push("", "## Error", "", "```", log.error, "```");
  }

  const state = log.state;
  if (state?.plan) {
    lines.push("", "## Plan", "", `Goal: ${state.plan.goal}`, "");
    state.plan.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
    lines.push("", `Research: ${state.plan.needsResearch ? "yes" : "no"}`, "");
    lines.push("Success criteria:");
    for (const criterion of state.plan.successCriteria) lines.push(`- ${criterion}`);
  }

  if (state?.research) {
    lines.push("", "## Research notes", "", state.research);
  }

  if (log.trace.length > 0) {
    lines.push("", "## Calls", "", "```", formatTrace(log.trace), "```");
  }

  if (state?.critique) {
    lines.push(
      "",
      "## Critique",
      "",
      `Score: ${state.critique.score}/100 — ${state.critique.approved ? "APPROVED" : "NOT APPROVED"}`,
      `Revisions used: ${state.revision}`,
    );
    for (const issue of state.critique.issues) lines.push(`- Issue: ${issue}`);
    if (state.critique.fix) lines.push(`- Fix: ${state.critique.fix}`);
  }

  if (state?.draft) {
    lines.push("", "## Final deliverable", "", state.draft);
  }

  if (log.reflection) {
    lines.push("", "## Reflection", "", `Strategy: ${log.reflection.strategyChange}`);
    for (const hint of log.reflection.promptHints) lines.push(`- Hint: ${hint}`);
    for (const failure of log.reflection.whatFailed) lines.push(`- Failed: ${failure}`);
  }

  return `${lines.join("\n")}\n`;
}

/** Never throws: logging must not break a run. */
export function writeRunLog(dir: string, log: RunLogInput): LogPaths | null {
  try {
    mkdirSync(dir, { recursive: true });
    const stamp = log.startedAt.replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    const base = join(dir, `${stamp}-${log.threadId}`);
    const jsonPath = `${base}.json`;
    const mdPath = `${base}.md`;
    const json = `${JSON.stringify(log, null, 2)}\n`;
    const markdown = renderMarkdown(log);

    writeFileSync(jsonPath, json, "utf8");
    writeFileSync(mdPath, markdown, "utf8");
    writeFileSync(join(dir, "latest.json"), json, "utf8");
    writeFileSync(join(dir, "latest.md"), markdown, "utf8");

    return { json: jsonPath, md: mdPath };
  } catch (error) {
    console.warn(`[log] could not write to ${dir}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
