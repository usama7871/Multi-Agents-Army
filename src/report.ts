import type { TraceEntry } from "./types/state.js";

export interface RunStats {
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

export function summarize(trace: readonly TraceEntry[]): RunStats {
  return trace.reduce<RunStats>(
    (acc, entry) => ({
      calls: acc.calls + 1,
      tokensIn: acc.tokensIn + entry.tokensIn,
      tokensOut: acc.tokensOut + entry.tokensOut,
      costUsd: acc.costUsd + entry.costUsd,
    }),
    { calls: 0, tokensIn: 0, tokensOut: 0, costUsd: 0 },
  );
}

export function formatMoney(usd: number): string {
  return `$${usd.toFixed(6)}`;
}

export function formatTrace(trace: readonly TraceEntry[]): string {
  const header = [
    "agent".padEnd(11),
    "model".padEnd(26),
    "in".padStart(6),
    "out".padStart(6),
    "cost".padStart(11),
    "ms".padStart(7),
    "note",
  ].join(" ");
  const rows = trace.map((entry) =>
    [
      entry.node.padEnd(11),
      entry.model.slice(0, 26).padEnd(26),
      String(entry.tokensIn).padStart(6),
      String(entry.tokensOut).padStart(6),
      formatMoney(entry.costUsd).padStart(11),
      String(Math.round(entry.ms)).padStart(7),
      entry.note,
    ].join(" "),
  );
  return [header, "-".repeat(header.length), ...rows].join("\n");
}

export function formatStats(stats: RunStats, elapsedMs: number): string {
  return (
    `${stats.calls} LLM calls | ${stats.tokensIn.toLocaleString("en-US")} in / ` +
    `${stats.tokensOut.toLocaleString("en-US")} out | est. ${formatMoney(stats.costUsd)} | ` +
    `${(elapsedMs / 1000).toFixed(1)}s`
  );
}
