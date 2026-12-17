#!/usr/bin/env node
import { runArmy } from "./graph/run.js";
import { formatStats, formatTrace } from "./report.js";
import { oneLine, truncate } from "./util.js";

const EXAMPLE_TASK =
  "Research and write a short analysis on the economics of small modular reactors (SMRs) for powering AI data centers.";

interface CliOptions {
  task: string;
  mock: boolean;
  reflect: boolean;
  help: boolean;
}

const USAGE = `Usage:
  npm start -- "Your task here" [--mock] [--no-reflect]

Flags:
  --mock        Run the graph offline with deterministic mock models (no API key, $0)
  --no-reflect  Skip the reflection/evolution step (saves one LLM call)
  -h, --help    Show this help

Env: see .env.example (PROVIDER, <PROVIDER>_API_KEY, MODEL_*, CRITIC_THRESHOLD, MAX_REVISIONS)`;

function parseArgs(argv: readonly string[]): CliOptions {
  const words: string[] = [];
  let mock = false;
  let reflect = true;
  let help = false;

  for (const arg of argv) {
    if (arg === "--mock") mock = true;
    else if (arg === "--no-reflect") reflect = false;
    else if (arg === "-h" || arg === "--help") help = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown flag: ${arg}`);
    else words.push(arg);
  }

  return {
    task: words.join(" ").trim() || EXAMPLE_TASK,
    mock,
    reflect,
    help,
  };
}

function printBullets(label: string, items: readonly string[]): void {
  if (items.length === 0) return;
  console.log(`${label}:`);
  for (const item of items) console.log(`  - ${item}`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }

  console.log("Multi-Agent Army (LangGraph) — Supervisor · Researcher · Executor · Critic");
  if (options.mock) console.log("Mode: OFFLINE MOCK (no network, $0)");
  console.log(`Task: ${options.task}\n`);

  const result = await runArmy({
    task: options.task,
    mock: options.mock,
    reflect: options.reflect,
  });
  const { state } = result;

  console.log("=== Shared blackboard ===");
  if (state.plan) {
    console.log(`Goal: ${state.plan.goal}`);
    console.log(`Research needed: ${state.plan.needsResearch ? "yes" : "no"}`);
    console.log(`Steps:\n${state.plan.steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n")}`);
    printBullets("Success criteria", state.plan.successCriteria);
  }
  if (state.research) {
    console.log(`\nResearch notes (${state.research.length} chars):\n${truncate(state.research, 700)}`);
  }

  console.log("\n=== Calls (chronological, shared state) ===");
  console.log(formatTrace(result.trace));

  console.log("\n=== Final deliverable ===");
  console.log(state.draft);

  console.log("\n=== Critic ===");
  if (state.critique) {
    console.log(
      `Score ${state.critique.score}/100 — ${state.critique.approved ? "APPROVED (early stop)" : "NOT APPROVED (budget spent)"} | revisions used: ${state.revision}`,
    );
    printBullets("Open issues", state.critique.issues);
    if (state.critique.fix) console.log(`Fix: ${state.critique.fix}`);
  } else {
    console.log("No critique was produced.");
  }

  console.log("\n=== Cost ===");
  console.log(`Provider: ${result.provider}`);
  const models = [...new Set(Object.values(result.models))];
  console.log(`Models: ${models.join(", ")}`);
  console.log(formatStats(result.stats, result.elapsedMs));
  console.log("(estimated at list prices; Gemini/Groq/OpenRouter/Ollama free tiers are $0)");
  if (result.stats.costUsd === 0 && !result.mock) {
    console.log("Note: $0 means the free tier, or the provider did not report token usage.");
  }

  if (result.reflection) {
    const reflection = result.reflection;
    console.log("\n=== Reflection (saved for future runs) ===");
    printBullets("What worked", reflection.whatWorked);
    printBullets("What failed", reflection.whatFailed);
    printBullets("Prompt hints", reflection.promptHints);
    console.log(`Strategy change: ${oneLine(reflection.strategyChange, 240)}`);
    console.log(result.mock ? "Memory: not updated (mock run)" : `Memory: ${result.memoryFile}`);
  } else if (result.reflect === false) {
    console.log("\nReflection skipped (--no-reflect or REFLECT=0).");
  } else {
    console.log("\nReflection unavailable (the reflector call failed; the run above is still valid).");
  }

  console.log(`\nThread: ${result.threadId}${result.mock ? " | mock mode" : ""}`);
  if (result.logPaths) {
    console.log(`Run log: ${result.logPaths.md}`);
    console.log(`JSON   : ${result.logPaths.json}`);
  } else {
    console.log("Run logging disabled (LOG=0).");
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError: ${message}`);
  if (/429|quota|credit|rate.?limit|insufficient/i.test(message)) {
    console.error(
      "Hint: free-tier limit reached. Retry later, set MAX_REVISIONS=0 or run with --no-reflect, " +
        "or switch PROVIDER (groq/openrouter/ollama). Offline check: npm run demo:mock",
    );
  }
  process.exitCode = 1;
});
