import { z } from "zod";
import { reserveSponsorBudget } from "./sponsor-budget";

// Selectors only. Never accept user text, document URLs, identifiers or profile facts.
export const SOURCES = {
  "registration-berlin": { title: "Berlin residence registration", url: "https://service.berlin.de/dienstleistung/120686/" },
  "registration-hamburg": { title: "Hamburg service finder", url: "https://www.hamburg.de/service/" },
  "registration-munich": { title: "Munich residence registration", url: "https://stadt.muenchen.de/service/info/wohnsitz-anmelden/10425886/" },
  "registration-federal": { title: "Federal residence registration", url: "https://verwaltung.bund.de/leistungsverzeichnis/de/leistung/99115005104001" },
  "registration-exceptions": { title: "BMG section 27", url: "https://www.gesetze-im-internet.de/bmg/__27.html" },
  "formation-federal": { title: "Federal service portal", url: "https://verwaltung.bund.de/" },
  "health-income-tk": { title: "TK: proving income as a voluntary member", url: "https://www.tk.de/techniker/versicherung/gut-versichert-in-jeder-lebenslage/freiwillige-krankenversicherung-tk/einkommen-nachweisen-2006756" },
  "health-contributions-federal": { title: "Federal portal: health insurance contributions for voluntary members", url: "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=freiwillige%20Krankenversicherung%20Beitrag" },
  "tax-assessment-federal": { title: "Federal portal: income tax assessment and objections", url: "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=Einkommensteuer%20Einspruch" },
  "tax-deadlines-law": { title: "Tax code §355 AO: one-month objection period", url: "https://www.gesetze-im-internet.de/ao_1977/__355.html" },
  "vehicle-federal": { title: "Federal vehicle service search", url: "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=Kraftfahrzeug%20Zulassung" },
} as const;
export const sourceRequest = z.object({ source: z.enum(Object.keys(SOURCES) as [keyof typeof SOURCES, ...(keyof typeof SOURCES)[]]), provider: z.enum(["olostep", "apify"]) }).strict();
export function sourceSelector(kind: string, city?: string): keyof typeof SOURCES {
  if (kind === "formation") return "formation-federal";
  if (kind === "vehicle") return "vehicle-federal";
  return city === "Berlin" ? "registration-berlin" : city === "Hamburg" ? "registration-hamburg" : city === "Munich" ? "registration-munich" : "registration-federal";
}
interface SourceResult {mode: string; source: string; title: string; reason: string; provider?: string; fetchedAt?: string; content?: string}
const cache = new Map<string, { at: number; value: SourceResult }>();
async function json(url: string, token: string, body?: unknown) {
  const response = await fetch(url, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(40_000), redirect: "error", cache: "no-store" });
  if (!response.ok) throw Error("Provider request failed. No automatic retry.");
  const text = await response.text();
  if (text.length > 1_000_000) throw Error("Provider response exceeds the local limit.");
  return JSON.parse(text);
}
export async function refreshSource(input: z.infer<typeof sourceRequest>) {
  const source = SOURCES[input.source];
  if (process.env.AMTLY_ENABLE_SPONSOR_LOOKUP !== "1") return { mode: "reviewed", source: source.url, title: source.title, reason: "Sponsor requests are disabled. The reviewed official link is available without credits." };
  const provider = input.provider;
  const token = provider === "olostep" ? process.env.OLOSTEP_API_KEY : process.env.APIFY_TOKEN;
  if (!token || process.env.AMTLY_SPONSOR_NO_PAYMENT_CONFIRMED !== "1") throw Error("Account credit and no-payment controls must be verified before live requests.");
  const key = provider + ":" + input.source;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) return cached.value;
  let content = "";
  if (provider === "olostep") {
    const credit = await json("https://api.olostep.com/user/credits/info", token);
    if (credit.allow_usage !== true || typeof credit.credits !== "number" || credit.credits < 1000) throw Error("Credit preflight failed. Request blocked.");
    await reserveSponsorBudget("olostep", 10); // generous reservation for a plain one-page scrape; no LLM extraction
    const response = await json("https://api.olostep.com/v1/scrapes", token, { url_to_scrape: source.url, formats: ["markdown"] });
    content = typeof response.result?.markdown_content === "string" ? response.result.markdown_content : "";
  } else {
    const account = await json("https://api.apify.com/v2/users/me", token);
    const limits = await json("https://api.apify.com/v2/users/me/limits", token);
    if (account.data?.plan?.id !== "FREE" || typeof limits.data?.limits?.maxMonthlyUsageUsd !== "number" || limits.data.limits.maxMonthlyUsageUsd > 55 || typeof limits.data?.current?.monthlyUsageUsd !== "number" || limits.data.current.monthlyUsageUsd > limits.data.limits.maxMonthlyUsageUsd - 1) throw Error("Free-plan credit preflight failed. Request blocked.");
    // Both the ledger and Apify enforce limits. No subscription/rental or residential proxy.
    await reserveSponsorBudget("apify", 0.1);
    const response = await json("https://api.apify.com/v2/actors/apify~website-content-crawler/runs?build=0.3.114&timeout=30&memory=512&maxTotalChargeUsd=0.1&maxItems=1&restartOnError=false&waitForFinish=35", token, { startUrls: [{ url: source.url }], crawlerType: "cheerio", maxCrawlPages: 1, maxCrawlDepth: 0, maxConcurrency: 1, maxRequestRetries: 0, requestTimeoutSecs: 15, proxyConfiguration: { useApifyProxy: true }, saveMarkdown: true });
    if (response.data?.status !== "SUCCEEDED" || !/^[a-zA-Z0-9]+$/.test(response.data?.defaultDatasetId ?? "")) throw Error("The capped source refresh did not finish. No retry.");
    const rows = await json(`https://api.apify.com/v2/datasets/${response.data.defaultDatasetId}/items?limit=1&clean=true`, token);
    content = typeof rows[0]?.markdown === "string" ? rows[0].markdown : typeof rows[0]?.text === "string" ? rows[0].text : "";
  }
  if (!content) throw Error("No readable source returned. Use the official link.");
  const value = { mode: "live", provider, source: source.url, title: source.title, fetchedAt: new Date().toISOString(), content: content.slice(0, 20_000), reason: "Fetched public source text; not an authority decision or an authenticity verdict." };
  cache.set(key, { value, at: Date.now() });
  return value;
}
