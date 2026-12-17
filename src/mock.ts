import type { Llm, LlmRequest, LlmResponse } from "./llm.js";
import type { Role } from "./config.js";
import { ROLES } from "./config.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Approximate token count, good enough for a cost preview. */
const tokens = (text: string) => Math.max(1, Math.ceil(text.length / 4));

const PLAN = JSON.stringify({
  goal: "Explain whether SMRs are a cost-effective power source for AI data centers.",
  steps: [
    "List the main capex and opex drivers of SMRs",
    "Compare SMR LCOE with grid power and gas",
    "Draft a 300-word analysis with risks",
  ],
  needsResearch: true,
  researchQuestion: "What are the main cost drivers and LCOE range of SMRs for data centers?",
  successCriteria: [
    "States an LCOE range",
    "Covers capex, fuel, and regulatory risk",
    "Ends with a clear recommendation",
  ],
  maxRevisions: 1,
});

const RESEARCH = [
  "- SMRs are factory-built reactors, typically 50-300 MWe, aiming to cut construction risk.",
  "- NuScale's first US project was cancelled in 2023 after costs rose to ~$9,300/kW.",
  "- Vendor targets are ~$3,000-5,000/kW capex, but no Western design has been delivered at scale.",
  "- LCOE estimates range roughly $60-120/MWh; gas with CCS is ~$60-90/MWh (?)",
  "- Data centers need 24/7 power; SMRs offer high capacity factor (~90%) but long lead times.",
  "- Regulatory approval (NRC) takes years per design and per site.",
].join("\n");

const DRAFT_V1 = `## SMRs for AI data centers: promising, not yet cheap

Small modular reactors (SMRs) are an attractive story for hyperscalers: 24/7 carbon-free
power, factory construction, and a small footprint next to a campus. The economics, however,
are still unproven.

**Capex.** Vendors target $3,000-5,000 per kW, which would make an SMR competitive with new
nuclear builds. The only recent Western attempt, NuScale's Carbon Free Power Project, was
cancelled in 2023 after projected costs rose to roughly $9,300 per kW. First-of-a-kind
projects usually exceed targets.

**LCOE.** Published estimates cluster around $60-120 per MWh, against $60-90 per MWh for
gas with carbon capture. SMRs win only where gas prices are high or carbon is priced.

**Speed.** Data centers are being built in 18-24 months; an SMR needs 5-10 years including
licensing. Grid connections, gas turbines, and batteries will meet near-term demand.

**Verdict.** SMRs are a credible 2030s option for large, patient operators. For 2025-2030
capacity, they are not the cost-effective choice.`;

const DRAFT_V2 = `## SMRs for AI data centers: a 2030s option, not a 2025 fix

Small modular reactors (SMRs) promise 24/7 carbon-free power from factory-built units of
50-300 MWe. For AI data centers the fit is real, but the economics remain unproven.

**Capex.** Vendors target $3,000-5,000 per kW. That is below recent large-nuclear costs, but
the only recent Western project, NuScale's Carbon Free Power Project, was cancelled in 2023
after estimates reached roughly $9,300 per kW. First-of-a-kind units historically overrun.

**LCOE.** Published estimates cluster around $60-120 per MWh, versus $60-90 per MWh for gas
with carbon capture. SMRs are competitive only with high gas prices or a carbon price.

**Fuel and opex.** Fuel is a small share of lifetime cost; staffing, security, and
decommissioning dominate. Remote operation and shared site staff are the main cost levers.

**Regulatory risk.** NRC design certification takes years, and each site needs its own
license. This is the largest schedule risk and is outside the operator's control.

**Speed.** Data centers are commissioned in 18-24 months; SMRs need 5-10 years. Near-term
demand will be met with gas, grid contracts, and batteries.

**Verdict.** SMRs are a credible 2030s option for large, patient operators with a carbon
mandate. For 2025-2030 capacity they are not the cost-effective choice; hybrid gas plus
PPAs is.`;

const REFLECTION = JSON.stringify({
  whatWorked: [
    "Single research pass was enough; no extra retrieval calls needed.",
    "Critic caught two concrete gaps on the first review.",
  ],
  whatFailed: [
    "First draft omitted regulatory risk and an explicit LCOE range.",
    "Critic prompt did not demand those criteria up front.",
  ],
  promptHints: [
    "Put success criteria in the Executor prompt before the research notes.",
    "Require an explicit numeric range when the task is quantitative.",
    "Ask the Critic for a one-sentence fix to speed up revision.",
  ],
  strategyChange: "Keep one revision; add quantified criteria to the first Executor prompt.",
});

/** Offline, deterministic stand-in: proves the graph and costs without any API key. */
export class MockLlm implements Llm {
  readonly model: string;
  private criticCalls = 0;

  constructor() {
    this.model = "mock";
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    await sleep(20);
    let text: string;
    switch (request.node) {
      case "supervisor":
        text = PLAN;
        break;
      case "researcher":
        text = RESEARCH;
        break;
      case "executor":
        text = request.user.includes("CRITIC ISSUES") ? DRAFT_V2 : DRAFT_V1;
        break;
      case "critic": {
        this.criticCalls += 1;
        text =
          this.criticCalls === 1
            ? JSON.stringify({
                score: 72,
                issues: [
                  "No LCOE range is stated",
                  "Regulatory/permitting risk is missing",
                ],
                fix: "Add an LCOE range and a short regulatory risk paragraph.",
              })
            : JSON.stringify({ score: 88, issues: [], fix: "" });
        break;
      }
      case "reflector":
        text = REFLECTION;
        break;
    }
    const input = `${request.system}\n${request.user}`;
    return { text, tokensIn: tokens(input), tokensOut: tokens(text) };
  }
}

export function createMockLlms(): Record<Role, Llm> {
  const llms = {} as Record<Role, Llm>;
  for (const role of ROLES) llms[role] = new MockLlm();
  return llms;
}
