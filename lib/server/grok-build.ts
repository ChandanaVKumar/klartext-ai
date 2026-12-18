import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ALLOWED_MODELS, WorkflowError, type WorkflowProposal } from "../workflows/contracts";
import { ROLE_INSTRUCTIONS, LIMITS } from "../workflows/roles";
import { privateAnalysisText, type PrivateAnalysisInput } from "../workflows/demo-input";

let liveDemoStarted = false;

export interface ProviderStatus {
  configured: boolean;
  model: (typeof ALLOWED_MODELS)[number];
  sdk: string;
  mode: "live" | "fixture";
  reason?: string;
}

export function providerStatus(): ProviderStatus {
  const key = process.env.GROK_BUILD_API_KEY || process.env.CURSOR_API_KEY;
  const enabled = process.env.AMTLY_ENABLE_PRIVATE_GROK === "1" && Boolean(key);
  const model = ALLOWED_MODELS[0];
  return {
    configured: enabled,
    model,
    sdk: "@cursor/sdk",
    mode: enabled ? "live" : "fixture",
    reason: enabled ? undefined : "Live analysis is disabled. Local document handling stays available.",
  };
}

export async function runGrokBuild(input: PrivateAnalysisInput, signal: AbortSignal): Promise<WorkflowProposal> {
  const status = providerStatus();
  if (!status.configured) throw new WorkflowError(status.reason ?? "Unapproved provider.", "unapproved");
  const model = process.env.GROK_BUILD_MODEL || status.model;
  if (!ALLOWED_MODELS.includes(model as (typeof ALLOWED_MODELS)[number])) {
    throw new WorkflowError(`Model ${model} is not on the allowlist.`, "unapproved");
  }
  if (signal.aborted) throw new WorkflowError("Cancelled.", "cancelled");
  const sanitized = privateAnalysisText(input);
  if (liveDemoStarted) throw new WorkflowError("One live analysis per server start.", "budget");
  liveDemoStarted = true;
  const workspace = await mkdtemp(path.join(tmpdir(), "amtly-grok-"));
  const started = Date.now();
  try {
    const sdk = await import("@cursor/sdk");
    const agent = await sdk.Agent.create({
      apiKey: process.env.GROK_BUILD_API_KEY || process.env.CURSOR_API_KEY,
      model: { id: model },
      tools: [],
      local: { cwd: workspace, settingSources: [] },
    });
    try {
      if (signal.aborted) throw new WorkflowError("Cancelled.", "cancelled");
      const prompt = [
        ROLE_INSTRUCTIONS.analyst,
        "You have only broad categories; the original letter stays on the user’s device. Give a cautious explanation and next step. Do not invent dates, exact requests, quotes, sources or links. Respond with a JSON object.",
        sanitized,
      ].join("\n\n");
      const run = await agent.send({ text: prompt }, {
        limits: { maxSteps: 1, maxOutputTokens: 700 },
        outputSchema: PROPOSAL_OUTPUT_SCHEMA,
      });
      const cancel = () => { void run.cancel().catch(() => {}); };
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      const result = await run.wait().finally(() => signal.removeEventListener("abort", cancel));
      if (result.status !== "finished") throw new WorkflowError("Analysis did not finish.", "unapproved");
      if (signal.aborted) throw new WorkflowError("Cancelled.", "cancelled");
      const text = typeof result.result === "string" ? result.result : JSON.stringify(result.result ?? "");
      const structured =
        result.structuredOutput && typeof result.structuredOutput === "object" && !Array.isArray(result.structuredOutput)
          ? (result.structuredOutput as Record<string, unknown>)
          : undefined;
      const json = structured ?? extractJson(text.slice(0, LIMITS.maxOutputChars));
      return {
        sourceIds: [],
        quotes: [],
        tasks: [],
        missingFacts: asStrings(json.missingFacts),
        warnings: asStrings(json.warnings),
        elapsedMs: Date.now() - started,
        mode: "live",
        summary: String(json.summary ?? text).slice(0, 1200),
      };
    } finally {
      await agent[Symbol.asyncDispose]();
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

const PROPOSAL_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    sourceIds: { type: "array", items: { type: "string" } },
    quotes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          quote: { type: "string" },
          sourceId: { type: "string" },
        },
        required: ["quote", "sourceId"],
      },
    },
    missingFacts: { type: "array", items: { type: "string" } },
    warnings: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "sourceIds", "quotes", "missingFacts", "warnings"],
};

function extractJson(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return { summary: text };
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return { summary: text };
  }
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}
