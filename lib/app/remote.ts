import { fixtureGuidance } from "./fixtures";
import type { PrivateAnalysisInput } from "../workflows/demo-input";
import { proposalSchema, type WorkflowProposal } from "../workflows/contracts";

export interface GuidanceView {
  mode: "live" | "fixture";
  id: string;
  source: string;
  fallback: boolean;
  overview?: string;
  error?: string;
}

export async function fetchGuidance(id: string): Promise<GuidanceView> {
  try {
    const response = await fetch(`/api/guidance?id=${encodeURIComponent(id)}`);
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { source?: string; fallback?: boolean; fields?: { overview?: string }; error?: string };
    return {
      mode: body.fallback ? "fixture" : "live",
      id,
      source: body.source ?? fixtureGuidance(id).source,
      fallback: Boolean(body.fallback),
      overview: body.fields?.overview,
      error: body.error,
    };
  } catch {
    const fixture = fixtureGuidance(id);
    return { mode: "fixture", id, source: fixture.source, fallback: true, overview: fixture.fields.overview, error: fixture.error };
  }
}

export async function requestPrivateAnalysis(categories: PrivateAnalysisInput): Promise<{ mode: "live" | "fixture"; proposal: WorkflowProposal }> {
  const response = await fetch("/api/cursor", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(categories),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Analysis unavailable.");
  const proposal = proposalSchema.parse(result.proposal);
  return { mode: proposal.mode, proposal };
}

export async function voiceAvailability(): Promise<{ reason: string }> {
  try {
    const response = await fetch("/api/voice");
    if (!response.ok) throw new Error();
    const status = (await response.json()) as { reason?: string };
    return { reason: status.reason ?? "Local guided intake is available." };
  } catch {
    return { reason: "Voice status is unavailable. Use guided text intake." };
  }
}
