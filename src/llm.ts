import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { estimateCost, providersWithKeys, ROLES, type ArmyConfig, type Role } from "./config.js";
import type { NodeName, TraceEntry } from "./types/state.js";
import { truncate } from "./util.js";

export interface LlmRequest {
  node: NodeName;
  system: string;
  user: string;
}

export interface LlmResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
}

export interface Llm {
  readonly model: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
}

function textOf(message: AIMessage): string {
  const content = message.content;
  if (typeof content === "string") return content;
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      return "text" in part && typeof part.text === "string" ? part.text : "";
    })
    .join("");
}

function usageOf(message: AIMessage): { tokensIn: number; tokensOut: number } {
  const usage = message.usage_metadata;
  if (usage) {
    return { tokensIn: usage.input_tokens ?? 0, tokensOut: usage.output_tokens ?? 0 };
  }
  const legacy = message.response_metadata["tokenUsage"] as
    | { promptTokens?: number; completionTokens?: number }
    | undefined;
  return { tokensIn: legacy?.promptTokens ?? 0, tokensOut: legacy?.completionTokens ?? 0 };
}

/** Any OpenAI-compatible endpoint (Groq, OpenRouter, Ollama, OpenAI, ...). */
export class OpenAiCompatibleLlm implements Llm {
  readonly model: string;
  private readonly client: ChatOpenAI;

  constructor(options: {
    model: string;
    apiKey: string;
    baseUrl: string;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
  }) {
    this.model = options.model;
    this.client = new ChatOpenAI({
      model: options.model,
      apiKey: options.apiKey || "local",
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      timeout: options.timeoutMs,
      maxRetries: 1,
      configuration: { baseURL: options.baseUrl },
    });
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    const message = await this.client.invoke([
      new SystemMessage(request.system),
      new HumanMessage(request.user),
    ]);
    return { text: textOf(message), ...usageOf(message) };
  }
}

export function createLlms(config: ArmyConfig): Record<Role, Llm> {
  if (!config.apiKey && config.provider !== "ollama") {
    const alternatives = providersWithKeys().filter((provider) => provider !== config.provider);
    const hint = alternatives.length
      ? ` Found keys for: ${alternatives.join(", ")} — set PROVIDER=<name> in .env.`
      : "";
    throw new Error(
      `Missing API key (${config.apiKeyEnv ?? "LLM_API_KEY"}). ` +
        `Copy .env.example to .env and add your key, or run the offline demo: npm run demo:mock.${hint}`,
    );
  }
  const llms = {} as Record<Role, Llm>;
  for (const role of ROLES) {
    llms[role] = new OpenAiCompatibleLlm({
      model: config.models[role],
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      temperature: config.temperature,
      maxTokens: config.maxOutputTokens,
      timeoutMs: config.timeoutMs,
    });
  }
  return llms;
}

export function makeTraceEntry(
  node: NodeName,
  model: string,
  tokensIn: number,
  tokensOut: number,
  ms: number,
  note: string,
): TraceEntry {
  return {
    node,
    model,
    tokensIn,
    tokensOut,
    costUsd: estimateCost(model, tokensIn, tokensOut),
    ms,
    note,
  };
}

export async function callText(
  llm: Llm,
  node: NodeName,
  system: string,
  user: string,
  note: string,
): Promise<{ text: string; entry: TraceEntry }> {
  const started = Date.now();
  const response = await llm.complete({ node, system, user });
  const entry = makeTraceEntry(
    node,
    llm.model,
    response.tokensIn,
    response.tokensOut,
    Date.now() - started,
    note,
  );
  return { text: response.text.trim(), entry };
}

function extractJson(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("no JSON object found in reply");
  return JSON.parse(cleaned.slice(start, end + 1));
}

/**
 * One call (two only if the model returns invalid JSON). That is the whole
 * "structured output" mechanism: works on every OpenAI-compatible free tier.
 */
export async function callJson<S extends z.ZodType>(
  llm: Llm,
  node: NodeName,
  schema: S,
  system: string,
  user: string,
  note: string,
): Promise<{ data: z.infer<S>; entry: TraceEntry }> {
  const shape = JSON.stringify(z.toJSONSchema(schema));
  const prompt = `${user}\n\nReturn ONLY valid JSON matching this schema:\n${shape}`;
  const started = Date.now();
  let tokensIn = 0;
  let tokensOut = 0;
  let lastError = "unknown error";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const userPrompt =
      attempt === 1
        ? prompt
        : `${prompt}\n\nYour previous reply was invalid (${truncate(lastError, 240)}). Return corrected JSON only.`;
    const response = await llm.complete({ node, system, user: userPrompt });
    tokensIn += response.tokensIn;
    tokensOut += response.tokensOut;

    try {
      const parsed = schema.safeParse(extractJson(response.text));
      if (parsed.success) {
        return {
          data: parsed.data,
          entry: makeTraceEntry(
            node,
            llm.model,
            tokensIn,
            tokensOut,
            Date.now() - started,
            attempt === 1 ? note : `${note} (retry)`,
          ),
        };
      }
      lastError = parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
        .join("; ");
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  throw new Error(`[${node}] invalid structured output after 2 attempts: ${lastError}`);
}
