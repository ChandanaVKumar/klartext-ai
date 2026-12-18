"use client";
import { useState } from "react";
import type { CaseRecord } from "@/lib/domain";
export function SourceRefresh({ record }: { record: CaseRecord }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ reason?: string; error?: string; content?: string; source?: string; fetchedAt?: string; mode?: string }>();
  const source = record.kind === "formation" ? "formation-federal" : record.kind === "vehicle" ? "vehicle-federal" : record.city === "Berlin" ? "registration-berlin" : record.city === "Hamburg" ? "registration-hamburg" : record.city === "Munich" ? "registration-munich" : "registration-federal";
  if (!["formation", "vehicle", "move"].includes(record.kind)) return null;
  async function refresh(provider: "olostep" | "apify") {
    setBusy(true);
    try { const response = await fetch("/api/sources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, source }) }); setResult(await response.json()); }
    catch { setResult({ error: "Source refresh is unavailable. Use the reviewed official links." }); }
    finally { setBusy(false); }
  }
  return <div className="disclosure"><h4>Check the public source</h4><p className="muted">Fetch an official page through Olostep or Apify. Only a fixed public URL is shared, with no case text or profile answers. Live requests require configured sponsor limits.</p><div className="row"><button type="button" className="btn-quiet" disabled={busy} onClick={() => refresh("olostep")}>Refresh with Olostep</button><button type="button" className="btn-quiet" disabled={busy} onClick={() => refresh("apify")}>Refresh with Apify</button></div>{result && <div role="status"><p>{result.mode === "live" ? "Public source fetched" : "Reviewed source"} · {result.error ?? result.reason}</p>{result.source && <a href={result.source} target="_blank" rel="noreferrer">Open official source ↗</a>}{result.fetchedAt && <p className="muted">Retrieved {result.fetchedAt}</p>}{result.content && <details><summary>Read fetched source text</summary><pre style={{ whiteSpace: "pre-wrap", maxHeight: 420, overflow: "auto" }}>{result.content}</pre></details>}</div>}</div>;
}
