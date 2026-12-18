import { serviceById, portalUrl } from "../service";

export interface GuidancePayload {
  id: string;
  source: string;
  retrievedAt: string;
  fallback: boolean;
  fields: {
    documents?: string;
    requirements?: string;
    overview?: string;
    office?: string;
  };
  error?: string;
}

const cache = new Map<string, GuidancePayload>();

export function htmlToText(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function pick(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return htmlToText(value);
  }
  return undefined;
}

export async function loadGuidance(id: string, fetchImpl: typeof fetch = fetch): Promise<GuidancePayload> {
  const known = serviceById(id);
  if (!known) {
    return {
      id,
      source: "https://verwaltung.bund.de/",
      retrievedAt: new Date().toISOString(),
      fallback: true,
      fields: {},
      error: "Identifier is not in the local directory.",
    };
  }
  const cached = cache.get(id);
  if (cached) return cached;
  const source = portalUrl(id);
  try {
    const response = await fetchImpl(`https://fimportal.de/api/v1/leistung-steckbriefe/${id}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`FIM responded ${response.status}`);
    const body = (await response.json()) as Record<string, unknown>;
    const payload: GuidancePayload = {
      id,
      source,
      retrievedAt: new Date().toISOString(),
      fallback: false,
      fields: {
        overview: pick(body, ["titel", "title", "beschreibung", "teaser"]),
        documents: pick(body, ["unterlagen", "dokumente", "requiredDocuments"]),
        requirements: pick(body, ["voraussetzungen", "requirements"]),
        office: pick(body, ["behoerde", "zustaendigeStelle", "organisation"]),
      },
    };
    cache.set(id, payload);
    return payload;
  } catch (error) {
    const payload: GuidancePayload = {
      id,
      source,
      retrievedAt: new Date().toISOString(),
      fallback: true,
      fields: {
        overview: `${known.titleDe} / ${known.titleEn}`,
      },
      error: error instanceof Error ? error.message : "Official detail request failed.",
    };
    return payload;
  }
}

export function clearGuidanceCache() {
  cache.clear();
}
