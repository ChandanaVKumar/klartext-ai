import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ALLOWED_MODELS, WorkflowError, type WorkflowProposal, type WorkflowRequest } from "../workflows/contracts";
import { ROLE_INSTRUCTIONS, LIMITS } from "../workflows/roles";

export interface ProviderStatus {
  configured: boolean;
  model: (typeof ALLOWED_MODELS)[number];
  sdk: string;
  mode: "live" | "fixture";
  reason?: string;
}

export function providerStatus(): ProviderStatus {
  const key = process.env.GROK_BUILD_API_KEY || process.env.CURSOR_API_KEY;
  const model = ALLOWED_MODELS[0];
  return {
    configured: Boolean(key),
    model,
    sdk: "@cursor/sdk",
    mode: key ? "live" : "fixture",
    reason: key ? undefined : "GROK_BUILD_API_KEY or CURSOR_API_KEY is not set. Fixture mode stays available.",
  };
}

export async function runGrokBuild(request: WorkflowRequest, signal: AbortSignal): Promise<WorkflowProposal> {
  const status = providerStatus();
  if (!status.configured) throw new WorkflowError(status.reason ?? "Unapproved provider.", "unapproved");
  const model = process.env.GROK_BUILD_MODEL || status.model;
  if (!ALLOWED_MODELS.includes(model as (typeof ALLOWED_MODELS)[number])) {
    throw new WorkflowError(`Model ${model} is not on the allowlist.`, "unapproved");
  }
  const role = request.role ?? (request.operation === "plan" ? "planner" : request.operation === "review" ? "reviewer" : "analyst");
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
      const prompt = [
        ROLE_INSTRUCTIONS[role],
        "Respond with one JSON object only. No markdown.",
        `Operation: ${request.operation}`,
        `Goal: ${request.goal ?? ""}`,
        `Excerpt: ${request.excerpt ?? ""}`,
      ].join("\n\n");
      const image = request.image && request.mimeType
        ? {
            text: prompt,
            images: [
              {
                data: request.image.replace(/^data:[^;]+;base64,/, ""),
                mimeType: request.mimeType,
              },
            ],
          }
        : { text: prompt };
      const run = await agent.send(image, { limits: { maxSteps: 2, maxOutputTokens: 1500 } });
      const result = await run.wait();
      if (signal.aborted) throw new WorkflowError("Cancelled.", "cancelled");
      const text = typeof result.result === "string" ? result.result : JSON.stringify(result.result ?? "");
      const json = extractJson(text.slice(0, LIMITS.maxOutputChars));
      return {
        sourceIds: asStrings(json.sourceIds),
        quotes: Array.isArray(json.quotes) ? json.quotes.map((item) => ({
          quote: String((item as { quote?: string }).quote ?? ""),
          sourceId: String((item as { sourceId?: string }).sourceId ?? "letter:page-1"),
        })) : [],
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
