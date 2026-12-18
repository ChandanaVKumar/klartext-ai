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

function decodeXml(value: string): string {
  return value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
}

export function germanModules(xml: string): { code: string; text: string }[] {
  const result: { code: string; text: string }[] = [];
  const re =
    /<(?:[\w]+:)?leikaTextmodul\b[^>]*>[\s\S]*?<(?:[\w]+:)?code>([^<]+)<\/(?:[\w]+:)?code>[\s\S]*?<\/(?:[\w]+:)?leikaTextmodul>([\s\S]*?)(?=<(?:[\w]+:)?leikaTextmodul\b|<(?:[\w]+:)?modulTextIndividuell\b|<(?:[\w]+:)?modulFachlicheFreigabe\b|<(?:[\w]+:)?typisierung\b|$)/g;
  for (const match of xml.matchAll(re)) {
    const code = match[1]?.trim();
    if (!code) continue;
    const texts = [...match[2].matchAll(/<(?:[\w]+:)?inhalt\b[^>]*languageCode="de(?:-DE)?"[^>]*>([\s\S]*?)<\/(?:[\w]+:)?inhalt>/g)].map(
      (item) => htmlToText(decodeXml(item[1] ?? "")),
    );
    const text = texts.map((item) => item.trim()).filter(Boolean).join("\n");
    if (text) result.push({ code, text });
  }
  return result;
}

export function fieldsFromFederalText(json: Record<string, unknown>, xml = ""): GuidancePayload["fields"] {
  const modules = germanModules(xml);
  const take = (codes: string[]) =>
    modules
      .filter((item) => codes.includes(item.code))
      .map((item) => item.text)
      .join("\n");
  const overview = take(["02", "03", "24"]) || pick(json, ["titel", "title", "beschreibung", "teaser"]);
  const documents = take(["14"]) || pick(json, ["unterlagen", "dokumente", "requiredDocuments"]);
  const requirements = take(["09", "06"]) || pick(json, ["voraussetzungen", "requirements"]);
  const office = pick(json, ["behoerde", "zustaendigeStelle", "organisation"]);
  return {
    overview,
    documents,
    requirements,
    office,
  };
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
  let json: Record<string, unknown> = {};
  let jsonError: string | undefined;
  let xml = "";
  let xmlError: string | undefined;
  try {
    const response = await fetchImpl(`https://fimportal.de/api/v1/leistung-steckbriefe/${id}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`FIM responded ${response.status}`);
    json = (await response.json()) as Record<string, unknown>;
  } catch (error) {
    jsonError = error instanceof Error ? error.message : "Official detail request failed.";
  }
  try {
    const response = await fetchImpl(`https://fimportal.de/api/v1/leistung-steckbriefe/${id}/xzufi`, {
      headers: { accept: "application/xml" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`FIM xzufi responded ${response.status}`);
    xml = await response.text();
  } catch (error) {
    xmlError = error instanceof Error ? error.message : "Official text request failed.";
  }
  const fields = fieldsFromFederalText(json, xml);
  if (!fields.overview) fields.overview = `${known.titleDe} / ${known.titleEn}`;
  const missing = (["documents", "requirements", "office"] as const).filter((key) => !fields[key]);
  const payload: GuidancePayload = {
    id,
    source,
    retrievedAt: new Date().toISOString(),
    fallback: missing.length > 0 || Boolean(jsonError),
    fields,
    error: [
      missing.length ? `Federal text has no ${missing.join(", ")}. Use the portal link.` : "",
      jsonError ?? "",
      xmlError ?? "",
    ]
      .filter(Boolean)
      .join(" "),
  };
  if (!payload.error) delete payload.error;
  if (!payload.fallback) cache.set(id, payload);
  return payload;
}

export function clearGuidanceCache() {
  cache.clear();
}
