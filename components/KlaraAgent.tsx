"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bot, CalendarPlus, Check, ChevronRight, ExternalLink, EyeOff, FileText, ImageUp, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import type { CaseRecord, Snapshot } from "@/lib/domain";
import { makeId, stamp } from "@/lib/ids";
import { setReply, update } from "@/lib/app/state";
import { buildCalendar, downloadBytes } from "@/lib/app/exports";
import { maskLetter, unmask } from "@/lib/mask";
import type { KlaraEvent, KlaraResult } from "@/lib/server/klara-agent";
import { PanelHead } from "./ui";

type Step = Extract<KlaraEvent, { type: "step" }>;
type TimelineItem =
  | { kind: "step"; step: Step }
  | { kind: "phase"; label: string; phase: string }
  | { kind: "thinking"; text: string }
  | { kind: "message"; text: string }
  | { kind: "review"; check: string; ok: boolean; detail: string };

interface Status { enabled: boolean; model: string; reason?: string; budget: { usedCents: number; capCents: number; runs: number } | null }

const TOOL_LABEL: Record<string, string> = {
  submit_transcription: "Vision",
  read_letter: "Read",
  check_sender: "Shield",
  lookup_official_source: "Research",
  search_federal_services: "Search",
  get_federal_guidance: "Guidance",
  set_deadline: "Deadline",
  add_checklist: "Plan",
  draft_reply: "Reply",
};

const cache = new Map<string, { result: KlaraResult; timeline: TimelineItem[] }>();

async function photoPayload(file: File): Promise<{ data: string; mimeType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return { data: url.slice(url.indexOf(",") + 1), mimeType: "image/jpeg" };
}

export function KlaraAgent({ record, snapshot, commit, notify }: {
  record: CaseRecord;
  snapshot: Snapshot;
  commit: (next: Snapshot) => Promise<void>;
  notify: (message: string) => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [running, setRunning] = useState(false);
  const [timeline, setTimeline] = useState<TimelineItem[]>(() => cache.get(record.id)?.timeline ?? []);
  const [result, setResult] = useState<KlaraResult | null>(() => cache.get(record.id)?.result ?? null);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState<Extract<KlaraEvent, { type: "usage" }> | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoConsent, setPhotoConsent] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const listEnd = useRef<HTMLDivElement>(null);

  const masked = useMemo(() => maskLetter(record.sourceText ?? ""), [record.sourceText]);
  const map = useMemo(() => ({ ...masked.map, ...(result?.transcriptMap ?? {}) }), [masked.map, result?.transcriptMap]);
  const maskedCount = Object.keys(masked.map).length;

  useEffect(() => { void fetch("/api/klara").then((r) => r.json()).then(setStatus).catch(() => setStatus(null)); }, [running]);
  useEffect(() => { listEnd.current?.scrollIntoView({ block: "nearest" }); }, [timeline.length]);
  useEffect(() => () => abort.current?.abort(), []);

  async function run() {
    if (running) return;
    setRunning(true); setError(""); setResult(null); setTimeline([]); setUsage(null);
    const controller = new AbortController();
    abort.current = controller;
    const items: TimelineItem[] = [];
    const push = (item: TimelineItem) => {
      if (item.kind === "step") {
        const at = items.findIndex((x) => x.kind === "step" && x.step.id === item.step.id);
        if (at >= 0) items[at] = item; else items.push(item);
      } else items.push(item);
      setTimeline([...items]);
    };
    try {
      const body: Record<string, unknown> = { maskedText: masked.masked, placeholders: Object.keys(masked.map), city: record.city };
      if (photo) { body.image = await photoPayload(photo); body.imageConsent = photoConsent; }
      const response = await fetch("/api/klara", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? "Klara is unavailable.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          const event = JSON.parse(line) as KlaraEvent;
          if (event.type === "step") push({ kind: "step", step: event });
          else if (event.type === "phase") push({ kind: "phase", label: event.label, phase: event.phase });
          else if (event.type === "thinking") push({ kind: "thinking", text: event.text });
          else if (event.type === "message") push({ kind: "message", text: event.text });
          else if (event.type === "review") push({ kind: "review", check: event.check, ok: event.ok, detail: event.detail });
          else if (event.type === "usage") setUsage(event);
          else if (event.type === "error") setError(event.message);
          else if (event.type === "result") { setResult(event.result); cache.set(record.id, { result: event.result, timeline: [...items] }); }
        }
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Klara failed.");
    } finally {
      setRunning(false);
    }
  }

  const replyLocal = result?.reply ? unmask(result.reply.bodyDe, map) : "";
  const local = (text: string) => unmask(text, map);

  async function applyToCase() {
    if (!result) return;
    let next = update(snapshot, record.id, (current) => ({
      ...current,
      explanation: local(result.summary),
      translation: result.translation ? local(result.translation) : current.translation,
      date: result.risk.level === "high" ? current.date : result.deadline?.date ?? current.date,
      nextAction: local(result.checklist[0]?.title ?? result.whatTheyWant[0] ?? current.nextAction),
      checklist: result.checklist.length ? result.checklist.map((s) => ({ id: makeId("step"), label: local(s.title) })) : current.checklist,
      completedStepIds: result.checklist.length ? [] : current.completedStepIds,
      activity: [{ id: makeId("act"), kind: "live" as const, label: `Klara (${result.model}) worked the letter: ${result.review.filter((r) => r.ok).length}/${result.review.length} reviewer checks passed`, at: stamp(), ok: result.review.every((r) => r.ok) }, ...current.activity],
      updatedAt: stamp(),
    }));
    if (replyLocal) next = setReply(next, record.id, replyLocal);
    await commit(next);
    notify("Klara's plan, deadline and reply were added to the case");
  }

  function calendar() {
    if (!result?.deadline) return;
    const out = buildCalendar(result.deadline.date, record.id);
    if (out.value) downloadBytes(`${record.id}-deadline.ics`, new TextEncoder().encode(out.value), "text/calendar");
    else setError(out.error ?? "Calendar export failed");
  }

  const enabled = status?.enabled;
  const passed = result?.review.filter((r) => r.ok).length ?? 0;

  return (
    <section className="panel klara" aria-labelledby="klara">
      <PanelHead
        id="klara"
        icon={<Bot size={15} />}
        title="Klara · agent"
        aside={<span className="mono small muted">{status?.model ?? "grok"} · Grok Build{status?.budget ? ` · $${(status.budget.usedCents / 100).toFixed(2)} / $${(status.budget.capCents / 100).toFixed(0)}` : ""}</span>}
      />
      <div className="panel-body">
        {!result && !running && (
          <>
            <p className="klara-lede">Klara reads the letter, checks the sender, researches the official rules, sets the deadline, writes your checklist and drafts the German reply. A reviewer then checks every claim against the letter and sources.</p>
            <details className="disclosure klara-privacy">
              <summary><EyeOff size={13} aria-hidden /> What Grok will see · {maskedCount} personal detail{maskedCount === 1 ? "" : "s"} masked on this device</summary>
              <pre className="log-box">{masked.masked || "No letter text yet. Add text on the Letter tab or use a photo."}</pre>
              <p className="muted small">Names, addresses, IBANs, phone numbers, emails and reference numbers are replaced on your device. The real values never leave it and are filled back into the reply locally.</p>
            </details>
            <div className="klara-photo">
              <label className="btn-tool">
                <ImageUp size={14} aria-hidden /> {photo ? photo.name : "Use a photo instead"}
                <input type="file" accept="image/*" capture="environment" hidden onChange={(event) => { setPhoto(event.target.files?.[0] ?? null); setPhotoConsent(false); }} />
              </label>
              {photo && (
                <label className="check small"><input type="checkbox" checked={photoConsent} onChange={(event) => setPhotoConsent(event.target.checked)} /> Send this photo to Grok. It is <strong>not masked</strong>; use a fictional or covered letter.</label>
              )}
            </div>
            <div className="actions">
              <button className="btn-accent" type="button" disabled={!enabled || (photo ? !photoConsent : masked.masked.trim().length < 40)} onClick={() => void run()}>
                <Sparkles size={15} aria-hidden /> Let Klara work on this letter
              </button>
              {!enabled && status && <span className="muted small">{status.reason}</span>}
            </div>
          </>
        )}

        {(running || timeline.length > 0) && (
          <ol className="klara-timeline" aria-live="polite">
            {timeline.map((item, index) => {
              if (item.kind === "phase") return <li key={index} className="klara-phase"><ChevronRight size={13} aria-hidden />{item.label}</li>;
              if (item.kind === "thinking") return <li key={index} className="klara-thinking">{item.text}</li>;
              if (item.kind === "message") return <li key={index} className="klara-message">{item.text}</li>;
              if (item.kind === "review") return (
                <li key={index} className={`klara-review ${item.ok ? "ok" : "bad"}`}>
                  {item.ok ? <Check size={13} aria-label="passed" /> : <X size={13} aria-label="failed" />}<strong>{item.check}</strong><span>{item.detail}</span>
                </li>
              );
              const s = item.step;
              return (
                <li key={s.id} className={`klara-step ${s.status}`}>
                  <span className="klara-step-icon">{s.status === "running" ? <Loader2 size={13} className="spin" aria-label="running" /> : s.status === "done" ? <Check size={13} aria-label="done" /> : <AlertTriangle size={13} aria-label="error" />}</span>
                  <span className="klara-tool mono">{TOOL_LABEL[s.tool] ?? s.tool}</span>
                  <span className="klara-step-label">{s.label}{s.detail && <small>{s.detail}</small>}</span>
                </li>
              );
            })}
            {running && <li className="klara-phase"><Loader2 size={13} className="spin" aria-hidden />Working…</li>}
            <div ref={listEnd} />
          </ol>
        )}
        {running && <div className="actions"><button className="btn-quiet" type="button" onClick={() => abort.current?.abort()}>Stop</button></div>}
        {error && <p role="alert" className="error">{error}</p>}

        {result && (
          <div className="klara-result">
            <div className="klara-headline">
              <span className={`klara-risk ${result.risk.level}`}>{result.requestType} · {result.risk.level} risk</span>
              <p>{local(result.summary)}</p>
            </div>

            {result.risk.level !== "low" && result.risk.reasons.length > 0 && (
              <div className="banner" role="status"><ShieldCheck size={14} aria-hidden /> {local(result.risk.reasons.join(" "))}</div>
            )}

            <div className="klara-grid">
              <div>
                <span className="field-name">What they want</span>
                <ul className="klara-list">{result.whatTheyWant.map((w) => <li key={w}>{local(w)}</li>)}</ul>
                {result.ifIgnored && <p className="muted small">If ignored: {local(result.ifIgnored)}</p>}
              </div>
              <div>
                <span className="field-name">{result.risk.level === "high" ? "Pressure date in the letter" : "Deadline"}</span>
                {result.deadline && result.risk.level === "high" ? (
                  <>
                    <p className="klara-deadline">{new Date(`${result.deadline.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} <span className="mono small">DON&apos;T ACT ON IT</span></p>
                    <p className="muted small">Shield paused this case. Verify with the real sender first; Klara did not draft a reply.</p>
                  </>
                ) : result.deadline ? (
                  <>
                    <p className="klara-deadline">{new Date(`${result.deadline.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} <span className="mono small">VERIFIED</span></p>
                    <p className="muted small">“{result.deadline.quote}”</p>
                    <button className="btn-quiet" type="button" onClick={calendar}><CalendarPlus size={14} aria-hidden /> Add to calendar</button>
                  </>
                ) : <p className="muted small">No absolute deadline printed in the letter.</p>}
              </div>
            </div>

            {result.checklist.length > 0 && (
              <div>
                <span className="field-name">Your plan</span>
                <ol className="klara-plan">
                  {result.checklist.map((step) => {
                    const source = result.sources.find((s) => s.id === step.sourceId);
                    return <li key={step.title}><strong>{local(step.title)}</strong><span>{local(step.detail)}</span>{source && <a href={source.url} target="_blank" rel="noreferrer">{source.title} <ExternalLink size={11} aria-hidden /></a>}</li>;
                  })}
                </ol>
              </div>
            )}

            {replyLocal && (
              <div>
                <span className="field-name"><FileText size={12} aria-hidden /> Draft reply · {local(result.reply?.subject ?? "")}</span>
                <pre className="log-box klara-reply">{replyLocal}</pre>
                <p className="muted small">{local(result.reply?.explanationEn ?? "")} Your details were filled in on this device.</p>
              </div>
            )}

            {result.sources.length > 0 && (
              <div className="klara-sources">
                <span className="field-name">Sources Klara consulted</span>
                {result.sources.map((s) => <a key={s.id} href={s.url} target="_blank" rel="noreferrer">{s.title}{s.fetched ? " · read" : " · link"} <ExternalLink size={11} aria-hidden /></a>)}
              </div>
            )}

            <details className="disclosure">
              <summary>Reviewer · {passed}/{result.review.length} checks passed</summary>
              <ul className="klara-list">{result.review.map((r) => <li key={r.check}>{r.ok ? "✓" : "✗"} {r.check}: {r.detail}</li>)}</ul>
            </details>
            {result.translation && <details className="disclosure"><summary>English translation</summary><pre className="log-box">{unmask(result.translation, map)}</pre></details>}
            {result.openQuestions.length > 0 && <details className="disclosure"><summary>Open questions ({result.openQuestions.length})</summary><ul className="klara-list">{result.openQuestions.map((q) => <li key={q}>{local(q)}</li>)}</ul></details>}

            <div className="actions">
              <button className="btn-accent" type="button" onClick={() => void applyToCase()}><Check size={14} aria-hidden /> Add plan, deadline &amp; reply to case</button>
              <button className="btn-quiet" type="button" onClick={() => { cache.delete(record.id); setResult(null); setTimeline([]); }}>Run again</button>
              {usage && <span className="mono small muted">{usage.estimated ? "≤" : ""}${(usage.cents / 100).toFixed(2)} this run · ${(usage.usedCents / 100).toFixed(2)} of ${(usage.capCents / 100).toFixed(0)} used</span>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
