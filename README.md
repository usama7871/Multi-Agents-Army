# Multi-Agent Army (LangGraph.js, TypeScript)

Four agents, one shared typed state (blackboard), one graph — built to burn as few tokens as possible.

```
START → supervisor ──(research needed?)──→ researcher ──┐
             │                                          │
             └──────────────→ executor ←─────────────────┘
                                  │
                                  ▼
                               critic ──(approved or budget spent)──→ END
                                  │
                                  └──(issues remain)──→ executor again (max 2 revisions)

post-run, outside the graph: reflection → .memory/lessons.json → next run's prompts
```

Exactly **4 agents** in the graph. Reflection is a post-run step, not a fifth agent.

| Agent | Role | Calls per run |
|---|---|---|
| Supervisor | Decomposes the task, sets success criteria, decides if research is worth a call, sets revision budget | 1 |
| Researcher | Compact notes, no browsing | 0–1 |
| Executor | Writes the deliverable; rewrites only on critic feedback | 1–3 |
| Critic | Scores 0–100, max 3 issues, one-sentence fix | 1–3 |
| Reflection step | Post-run analysis → hints saved for future runs | 0–1 |

Typical run: **7 calls** (6 in the graph + 1 reflection). Best case: **3 calls** (no research, first draft approved, `--no-reflect`). Hard cap: **9 calls** at `MAX_REVISIONS=2`.

## Quick start

Requires **Node.js >= 20.12** (uses `process.loadEnvFile`, no dotenv dependency).

```bash
npm install

# offline proof, no API key, $0
npm run demo:mock

# real run with a free Gemini key: https://aistudio.google.com/apikey
cp .env.example .env          # Windows: copy .env.example .env
# .env.example already sets PROVIDER=gemini — just add GEMINI_API_KEY=...

npm start -- "Research and write a short analysis on the economics of small modular reactors (SMRs) for powering AI data centers."
```

More ways to run:

```bash
npm start -- "Compare SQLite and Postgres for a single-user desktop app" --no-reflect
npx tsx src/index.ts "Your task" --mock
npm run typecheck
```

| Flag | Effect |
|---|---|
| `--mock` | Deterministic offline models; exercises the full graph, costs $0 |
| `--no-reflect` | Skips the reflection call (also `REFLECT=0`) |
| `--help` | Usage |

## Local dashboard

The same graph also ships with a local web control room: mission-control KPIs, a run form with live agent progress, full run reports, searchable history, per-account settings, and evolution-memory management. The API binds to **127.0.0.1 only**.

```bash
# development: API on 8787 + Vite with hot reload on 5173
npm run dev

# production: build the SPA once, then serve everything from 8787
npm run build:web
npm run dashboard
```

Open <http://localhost:5173> in development or <http://127.0.0.1:8787> after a build. The first visit asks you to create a local account — there is no cloud login and no email verification.

| Script | Purpose |
|---|---|
| `npm run dev` | API + Vite dev server together (concurrently) |
| `npm run api` | API only, serving the last built SPA if present |
| `npm run web` | Vite dev server only (proxies `/api` to 8787) |
| `npm run build:web` | Type-checks and builds the SPA into `dist/web/` |
| `npm run dashboard` | Production-style local server on <http://127.0.0.1:8787> |
| `npm run typecheck` | Strict TypeScript for both the graph and the web UI |

### What the dashboard controls

- **Dashboard** — runs, approval rate, average critic score, estimated cost, token totals, score trend, per-agent token usage, recent runs, active-run banner and saved prompt hints.
- **New run** — task input, example tasks, provider/key status, offline mock, reflection toggle, live timeline and blackboard, cancel button, then the full report (score ring, plan, critique, draft, research, call trace, reflection, on-disk log links).
- **History** — the newest 100 runs per account, stored as Markdown + JSON, with full reports and a clear-history action.
- **Settings** — provider preset, one model per role, API key entry + connection test, critic threshold, revision budget, max output tokens, reflection default, evolution-memory inspection/reset.
- **Account** — display name, password change, session sign-out.

One account can have **one active run at a time** (a second request returns `409` with the active run id). Cancelling stops the run after the current model call, then writes the partial log.

### Accounts, keys and data

Passwords are hashed with **scrypt**; sessions are signed HttpOnly cookies valid for 30 days. API keys entered in Settings are encrypted at rest with **AES-256-GCM** in `data/settings.json`, using key material derived from `data/session.secret` (created on first boot). Keys from `.env` are used directly and never copied to disk. The UI only ever sees a key's source (`env` / `local`) and last four characters.

Web accounts are isolated on disk:

```
data/users.json                 scrypt password hashes + public profile
data/settings.json              per-user provider/model guardrails + sealed keys
data/session.secret             local encryption/session secret (never commit)
logs/users/<userId>/*.md|json   per-account run history
.memory/users/<userId>.json     per-account evolution memory
```

`.env` remains the machine-wide default (`PROVIDER`, `MODEL_*`, keys); a user's saved Settings override it for their web runs. Mock runs in the web UI still never persist reflections. `.gitignore` excludes `data/`, `logs/` and `.memory/`.

### Local-only security

The server checks the request origin, throttles failed logins, and serves the SPA from the same origin — but it is a single-user local tool, not a hardened multi-tenant deployment. Do **not** expose port 8787 to the internet; there is no TLS and no account-recovery flow.

## Providers (all OpenAI-compatible)

Set `PROVIDER` and the matching key. Every role can use a different model via `MODEL_<ROLE>`.

| `PROVIDER` | Key env | Default model | Free tier |
|---|---|---|---|
| `gemini` | `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | `gemini-3.5-flash-lite` | Yes |
| `groq` | `GROQ_API_KEY` | `llama-3.1-8b-instant` | Yes, generous daily limits |
| `openai` | `OPENAI_API_KEY` | `gpt-4o-mini` | No, but ~$0.001/run |
| `openrouter` | `OPENROUTER_API_KEY` | `meta-llama/llama-3.3-70b-instruct:free` | Yes |
| `ollama` | none | `llama3.2:3b` | Fully local |

Gemini is called through Google's OpenAI-compatible endpoint (`/v1beta/openai`), so there is **no extra SDK or dependency** — the same `@langchain/openai` client handles it.

Any OpenAI-compatible endpoint works: set `LLM_BASE_URL` and `LLM_API_KEY`. On a local model, `LLM_BASE_URL=http://localhost:11434/v1`, `PROVIDER=ollama`.

To upgrade only the writer, keep the rest cheap:

```env
MODEL_EXECUTOR=gemini-3.5-flash
```

## How the cost rules are enforced

- **Structured JSON, no chat loops.** Every agent is a single `invoke` with a short system prompt + one user message. Supervisor/critic/reflector return JSON validated by Zod; one automatic retry only if parsing fails.
- **Supervisor can skip the Researcher.** `needsResearch: false` removes a whole API call.
- **Early stopping.** The Critic's score ≥ `CRITIC_THRESHOLD` (default 80) ends the loop immediately. Otherwise the Supervisor's `maxRevisions` (0–2, clamped by `MAX_REVISIONS`) caps rewrites. No unbounded reflection loops.
- **Bounded context.** Research is capped at ~140 words; task 1.2k chars, notes 4k chars, draft 6k chars for revisions, output 700 tokens.
- **Token/cost logging.** Every call is recorded in a shared trace (input/output tokens, ms, USD at list price) and printed as a table plus a total. Free tiers report `$0`.
- **Light memory.** At most 3 short hints from past runs are injected, capped at 160 chars each. No RAG, no embeddings.
- **Checkpointing.** `MemorySaver` (in-memory), one thread per run — free.
- **Four agents only.** The reflection call runs after the graph completes, so the collaborating team stays at 1 Supervisor + 3 specialists.

## Self-evolution (v1, prompt-level only)

After each run (outside the graph) the reflection step gets a compact run log (plan, score, issues, call/token counts, draft excerpt) and returns:

```json
{
  "whatWorked": ["..."],
  "whatFailed": ["..."],
  "promptHints": ["Require an explicit numeric range when the task is quantitative."],
  "strategyChange": "..."
}
```

Hints are appended to `.memory/lessons.json` (last 20 runs). The newest 3 hints are injected into the Supervisor and Executor prompts of the next run. That is the whole evolution loop: no code modification, no fine-tuning, no extra calls beyond the single reflection call.

Mock runs show the reflection but never write to `.memory/`, so demo data cannot pollute real prompts.

To reset evolution: delete `.memory/lessons.json` (or the `.memory/` folder).

## Run logs

Every run writes a Markdown and JSON log, including failures:

```bash
npm run logs                          # prints logs/latest.md
npm run logs -- logs/20261216-084304-army-xxxx.md
```

- `logs/<timestamp>-army-<id>.md` — readable report: plan, research, call/trace table, cost, critique, draft, reflection
- `logs/<timestamp>-army-<id>.json` — same data, machine-readable
- `logs/latest.md` / `logs/latest.json` — most recent CLI run
- Web runs go to `logs/users/<userId>/` with the same filenames; the History page reads from there.
- API keys are never written to logs.
- `LOG=0` disables logging; `LOG_DIR=other/folder` changes the CLI location.

## Files

```
src/
  index.ts              CLI: example task, flags, output, cost report
  config.ts             env loading, provider presets, list-price table
  llm.ts                OpenAI-compatible client, JSON call + retry, zod, trace
  mock.ts               offline deterministic models (mock mode)
  logger.ts             per-run Markdown + JSON logs
  logs.ts               prints logs/latest.md
  report.ts             token/cost aggregation and formatting
  util.ts               truncate / bullets / dedupe
  types/state.ts        Zod schemas + LangGraph Annotation.Root blackboard
  agents/
    supervisor.ts       plan + research decision + revision budget
    researcher.ts       one short research call
    executor.ts         draft / revise
    critic.ts           score, issues, fix → approved
    reflector.ts        post-run reflection call, saves lessons (outside the graph)
  graph/
    workflow.ts         StateGraph wiring + conditional edges
    run.ts              load config/memory, invoke graph, return result
  memory/lessons.ts     read/write .memory/lessons.json, hint selection
server/
  index.ts              Express 5 API: auth, settings, runs, history, dashboard, SPA
  auth.ts               scrypt passwords, signed session cookies, login throttle
  store.ts              users, per-user settings, AES-256-GCM key sealing
  runs.ts               run lifecycle, live progress, cancel, history, per-user logs
  army-config.ts        settings schema + provider/base-URL resolution
web/
  index.html            Vite entry
  src/App.tsx           auth gate + router shell
  src/Dashboard.tsx     KPIs, charts, recent runs, memory
  src/RunPage.tsx       run form + live polling view
  src/RunDetailView.tsx full report (score, plan, critique, draft, trace, reflection)
  src/History.tsx       per-account run list + stored report detail
  src/Settings.tsx      provider, models, keys, guardrails, memory
  src/Account.tsx       profile, password, session
  src/ui.tsx            design primitives, icons, charts, Markdown renderer
  src/styles.css        dark control-room theme
dist/web/               production SPA build (generated by npm run build:web)
```

## Extending

- **Add an agent:** add a node in `graph/workflow.ts`, a Zod schema for its output, and create `src/agents/<name>.ts` returning a partial state update. Add a field to `ArmyState` if it writes new shared data.
- **Add web search:** extend `makeResearcher` with a single `search(query)` call and truncate the results. The graph shape and every other agent stay unchanged.
- **Change models:** env only (`MODEL_*`), no code changes.
- **Persist checkpoints:** swap `MemorySaver` for `@langchain/langgraph-checkpoint-sqlite` when you need resumability.

## Example run (mock mode)

```
$ npm run demo:mock

Multi-Agent Army (LangGraph) — Supervisor · Researcher · Executor · Critic
Mode: OFFLINE MOCK (no network, $0)
Task: Research and write a short analysis on the economics of small modular reactors (SMRs) for powering AI data centers.

=== Shared blackboard ===
Goal: Explain whether SMRs are a cost-effective power source for AI data centers.
Research needed: yes
Steps:
  1. List the main capex and opex drivers of SMRs
  2. Compare SMR LCOE with grid power and gas
  3. Draft a 300-word analysis with risks
Success criteria:
  - States an LCOE range
  - Covers capex, fuel, and regulatory risk
  - Ends with a clear recommendation

=== Calls (chronological, shared state) ===
agent       model                          in    out        cost      ms note
-----------------------------------------------------------------------------
supervisor  mock                          294    119   $0.000000      53 plan
researcher  mock                          180    126   $0.000000      32 notes
executor    mock                          331    264   $0.000000      29 draft
critic      mock                          498     39   $0.000000      32 review
executor    mock                          489    344   $0.000000      23 revision 1
critic      mock                          578      9   $0.000000      21 re-review
reflector   mock                          659    147   $0.000000      35 reflection (post-run)

=== Critic ===
Score 88/100 — APPROVED (early stop) | revisions used: 1

=== Cost ===
Provider: mock (offline)
Models: mock
7 LLM calls | 3,029 in / 1,048 out | est. $0.000000 | 0.4s

=== Reflection (saved for future runs) ===
What failed:
  - First draft omitted regulatory risk and an explicit LCOE range.
Prompt hints:
  - Require an explicit numeric range when the task is quantitative.
Strategy change: Keep one revision; add quantified criteria to the first Executor prompt.
Memory: not updated (mock run)

Thread: army-mxpv17ad-o8ucgl | mock mode
Run log: logs/20261216-084304-army-mxpv17ad.md
JSON   : logs/20261216-084304-army-mxpv17ad.json
```

The second run's Supervisor prompt automatically includes hints saved by real runs (not mock runs).

## Notes & limitations

- Cost numbers are **list prices**; Gemini/Groq/OpenRouter free tiers and Ollama are actually $0. Some free endpoints omit token usage, in which case the report shows 0 tokens.
- Gemini Pro/flash models may spend tokens on internal thinking; the default `gemini-3.5-flash-lite` is the cheapest/fastest option. If a model name is retired, override it with `MODEL=...` (or the Settings page) - no code change. Gemini retires model IDs for new users over time; the Settings page's **Test connection** surfaces a retired model immediately.
- The Researcher uses model knowledge only. That is deliberate for v1 (zero search cost); plug in a search function if the task needs fresh facts.
- Reflection optimizes prompts, not code. Generated hints are untrusted LLM text and are only appended to prompts, never evaluated or executed.
- Free tiers rate-limit. `maxRetries: 1` plus the 2-attempt JSON retry keeps requests low; run `--no-reflect` if you are near a daily cap.

## Dependencies

Exact versions are pinned in `package.json`:

- `@langchain/langgraph` 1.8.1
- `@langchain/core` 1.5.5
- `@langchain/openai` 1.8.8
- `zod` 4.6.7
- dashboard: `express` 5, `react` 19, `react-dom` 19
- dev: `typescript` 5.9.3, `tsx` 4.23.16, `vite` 8, `@vitejs/plugin-react`, `concurrently`, `@types/node` 24.x

Gemini, Groq, OpenRouter, and Ollama all share the same OpenAI-compatible client, so adding a provider needs no new package. The UI uses no charting or routing library: charts are SVG and routing is a small hash router.
