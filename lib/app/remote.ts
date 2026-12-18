import { fixtureGuidance, FIXTURE_LABEL } from "./fixtures";
import { proposalSchema, requestSchema, type WorkflowProposal, type WorkflowRequest } from "../workflows/contracts";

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

export async function fetchCatalogue(query: string): Promise<{ mode: "live" | "fixture"; services: { id: string; titleDe: string; titleEn: string }[] }> {
  try {
    const response = await fetch(`/api/catalogue?q=${encodeURIComponent(query)}`);
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { services: { id: string; titleDe: string; titleEn: string }[] };
    return { mode: "live", services: body.services };
  } catch {
    const services = [
      { id: "99115005104001", titleDe: "Anmeldung einer Wohnung", titleEn: "Register a main residence" },
      { id: "99085001012004", titleDe: "Reisepass beantragen", titleEn: "German passport" },
      { id: "99900900906952", titleDe: "Fahrzeugregister", titleEn: "Vehicle records" },
      { id: "99107023011003", titleDe: "Wohngeld Änderung", titleEn: "Housing benefit change" },
    ].filter((item) => `${item.titleDe} ${item.titleEn} ${item.id}`.toLowerCase().includes(query.toLowerCase()));
    return { mode: "fixture", services };
  }
}

export async function requestAnalysis(request: WorkflowRequest): Promise<{ mode: "live" | "fixture"; proposal: WorkflowProposal; error?: string }> {
  const parsed = requestSchema.parse(request);
  try {
    const response = await fetch("/api/cursor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(parsed),
    });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { mode?: "live" | "fixture"; proposal: unknown };
    return { mode: body.mode ?? "live", proposal: proposalSchema.parse(body.proposal) };
  } catch {
    return {
      mode: "fixture",
      error: "POST /api/cursor is not available on this branch.",
      proposal: {
        sourceIds: ["letter:page-1"],
        quotes: [],
        tasks: [],
        missingFacts: [],
        warnings: [FIXTURE_LABEL],
        elapsedMs: 0,
        mode: "fixture",
        summary: "No live analysis ran. The reviewed text stays in the case.",
      },
    };
  }
}

export async function voiceAvailability(): Promise<{ mode: "live" | "simulated"; reason: string; callUrl?: string }> {
  try {
    const response = await fetch("/api/voice");
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { live?: boolean; mode?: string; reason?: string; callUrl?: string };
    const live = body.mode === "live" || body.live === true;
    return {
      mode: live ? "live" : "simulated",
      reason: body.reason ?? (live ? "Mazed is configured." : "Mazed is not configured. This pairing is simulated."),
      callUrl: live ? body.callUrl : undefined,
    };
  } catch {
    return { mode: "simulated", reason: "GET /api/voice is not available. This pairing screen is a labeled simulation." };
  }
}

/** Starts a pairing and never opens callUrl. The token stays out of the returned text. */
export async function startVoicePairing(goal: string): Promise<{ mode: "live" | "simulated"; reason: string; callUrl?: string }> {
  const status = await voiceAvailability();
  try {
    const response = await fetch("/api/voice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "start", goal }),
    });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { mode?: string };
    const mode = body.mode === "live" ? "live" : status.mode;
    return {
      mode,
      callUrl: mode === "live" ? status.callUrl : undefined,
      reason: `${status.reason} A ${mode} pairing started. The hosted call stays closed until you open it.`,
    };
  } catch {
    return { ...status, reason: `${status.reason} Starting a pairing did not succeed.` };
  }
}
