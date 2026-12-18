"use client";

import { useEffect, useState } from "react";
import { Activity, CheckCircle2, ClipboardList, FileSearch, ListChecks, Mail, PenLine, Receipt as ReceiptIcon, Route as RouteIcon, ShieldCheck, Trash2 } from "lucide-react";
import type { CaseRecord, ContactPreference, Snapshot } from "@/lib/domain";
import { STATUS_LABEL } from "@/lib/domain";
import { makeId, stamp } from "@/lib/ids";
import { approveExport, attachFile, changeCity, confirmReceipt, copyFile, setReply, toggleStep } from "@/lib/app/state";
import { buildAnswerSheet, buildCalendar, buildReplyPdf, downloadBytes, draftReply } from "@/lib/app/exports";
import { fetchGuidance, requestPrivateAnalysis } from "@/lib/app/remote";
import { preparePrivateAnalysis } from "@/lib/app/private-analysis";
import { privateAnalysisText } from "@/lib/workflows/demo-input";
import { interveneLetter } from "@/lib/shield/findings";
import { MOVE_CITIES } from "@/lib/app/places";
import { plateVerdict } from "@/lib/app/plates";
import { readLocalDocument } from "@/lib/pdf-intake";
import { compareFollowUp, readReceipt, receiptFromDraft } from "@/lib/receipts";
import { contextFor, nextInterviewQuestion } from "@/lib/interview";
import { SourceRefresh } from "./SourceRefresh";
import { ContextInterview } from "./ContextInterview";
import { VoiceCall } from "./VoiceCall";
import { KlaraAgent } from "./KlaraAgent";
import { maskLetter } from "@/lib/mask";
import { DropZone, Empty, PanelHead, StatusMark, bucketMark, clock, daysUntil, monoDate, relativeDays } from "./ui";

/** Masked brief for the voice agent: what Klara (or local review) concluded for this case. */
function caseBrief(record: CaseRecord): string {
  const lines = [
    `Case: ${record.title} (${record.office ?? "unknown sender"})`,
    record.explanation ? `Summary: ${record.explanation}` : "",
    record.date ? `Deadline: ${record.date}` : "",
    record.checklist.length ? `Plan: ${record.checklist.map((step, index) => `${index + 1}. ${step.label}`).join(" ")}` : "",
    record.reply ? "A German reply has been drafted on the Reply tab." : "",
  ].filter(Boolean).join("\n");
  return maskLetter(lines).masked;
}

export const CASE_TABS = ["plan", "letter", "reply", "activity"] as const;
export type CaseTab = (typeof CASE_TABS)[number];

const TAB_LABEL: Record<CaseTab, string> = { plan: "Plan", letter: "Letter", reply: "Reply", activity: "Activity" };

const BUCKET_LABEL: Record<string, string> = {
  ready: "Ready",
  "needs-answer": "Needs you",
  waiting: "Waiting",
  done: "Done",
};

const KNOWN_CITIES = [...MOVE_CITIES, "Dresden"];
const CITY_PATTERN = /^[\p{L} .()-]{2,60}$/u;

export function CaseView({
  record,
  snapshot,
  commit,
  open,
  close,
  tab,
  onTab,
  onComplete,
  onDelete,
  notify,
}: {
  record: CaseRecord;
  snapshot: Snapshot;
  commit: (next: Snapshot) => Promise<void>;
  open: (id: string) => void;
  close: () => void;
  tab: CaseTab;
  onTab: (tab: CaseTab) => void;
  onComplete: () => void;
  onDelete: () => void;
  notify: (message: string) => void;
}) {
  const [reply, setReplyText] = useState(record.reply ?? draftReply(record));
  // Pick up replies written elsewhere (for example Klara's draft applied to the case).
  useEffect(() => { if (record.reply) setReplyText(record.reply); }, [record.reply]);
  const [contact, setContact] = useState<ContactPreference>(record.contact ?? "Post");
  const [name, setName] = useState(snapshot.settings.displayName);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [guidance, setGuidance] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [receiptText, setReceiptText] = useState("");
  const [receiptReviewed, setReceiptReviewed] = useState(false);
  const [followUpText, setFollowUpText] = useState("");
  const [followUp, setFollowUp] = useState<ReturnType<typeof compareFollowUp>>();
  const [otherCity, setOtherCity] = useState("");
  const parsedReceipt = receiptText.trim() ? readReceipt(receiptText) : undefined;
  const receiptMatches = Boolean(parsedReceipt?.caseReference && parsedReceipt.caseReference === record.reference && parsedReceipt.timestamp);
  const children = snapshot.cases.filter((item) => item.parentCaseId === record.id);
  const parent = snapshot.cases.find((item) => item.id === record.parentCaseId);
  const context = contextFor(record);
  const needsContext = Boolean(nextInterviewQuestion(record)) || Boolean(context && !record.city);
  const approved = !needsContext && Boolean(record.approval) && !record.shieldPaused && !record.stale;
  const doneCount = record.completedStepIds.length;
  const currentStepId = record.checklist.find((item) => !record.completedStepIds.includes(item.id))?.id;
  const due = monoDate(record.date);
  const days = daysUntil(record.date);
  const attention = record.status === "action" || Boolean(record.shieldPaused) || needsContext;
  const findings = record.findings.length;

  async function onFile(file: File) {
    let text: string;
    try {
      const pages = await readLocalDocument(file);
      if (pages.some((page) => page.source === "pending")) {
        setFileError("Some pages have no readable text. Attach a text PDF or a text version for local verification.");
        return;
      }
      text = pages.map((page) => page.text).join("\n\n");
    } catch (failure) {
      setFileError(failure instanceof Error ? failure.message : "The file could not be read.");
      return;
    }
    const verdict = plateVerdict(text, record.plate);
    if (verdict === "mismatch") {
      setFileError(`${file.name} does not match plate ${record.plate}. It was not attached.`);
      return;
    }
    const result = attachFile(snapshot, record.id, {
      id: makeId("file"),
      name: file.name,
      mime: file.type || "text/plain",
      size: file.size,
      text,
      role: "attachment",
      plate: verdict === "match" ? record.plate : undefined,
      createdAt: stamp(),
    });
    if (result.error) {
      setFileError(result.error);
      return;
    }
    setFileError("");
    await commit(result.snapshot);
    notify(`Attached ${file.name}`);
  }

  async function exportReply() {
    if (!record.approval || !approved) return;
    try {
      const bytes = await buildReplyPdf(record.reply || reply, record.approval.name, record.approval.sample);
      downloadBytes(`${record.id}-reply.pdf`, bytes, "application/pdf");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not export the reply.");
    }
  }

  async function exportForm() {
    if (!record.approval || !approved) return;
    const bytes = await buildAnswerSheet({
      reference: record.reference ?? "",
      plate: record.plate ?? "",
      contact: record.contact ?? contact,
      sample: record.approval.sample,
    });
    downloadBytes(`${record.id}-form.pdf`, bytes, "application/pdf");
  }

  function exportCalendar() {
    if (!record.date) return;
    const result = buildCalendar(record.date, record.id);
    if (!result.value) {
      setError(result.error ?? "Calendar export failed");
      return;
    }
    downloadBytes(`${record.id}-deadline.ics`, new TextEncoder().encode(result.value), "text/calendar");
  }

  function applyOtherCity() {
    const city = otherCity.trim();
    if (!CITY_PATTERN.test(city) || city === record.city) return;
    void commit(changeCity(snapshot, record.id, city));
    setOtherCity("");
    notify(`Municipality set to ${city}`);
  }

  const metaLine = [
    `${record.checklist.length} steps`,
    `${doneCount} done`,
    record.reference ? `Ref ${record.reference}` : null,
    due ? `Next: ${due}` : null,
  ].filter(Boolean).join(" · ");

  const tabBadge: Record<CaseTab, React.ReactNode> = {
    plan: needsContext ? <span className="tab-badge attention">!</span> : <span className="tab-badge">{doneCount}/{record.checklist.length}</span>,
    letter: findings ? <span className={record.shieldPaused ? "tab-badge attention" : "tab-badge"}>{findings}</span> : null,
    reply: approved ? <span className="tab-badge"><CheckCircle2 size={12} aria-label="approved" /></span> : null,
    activity: <span className="tab-badge">{record.activity.length}</span>,
  };

  const attentionCard = (
    <div className="attention-card">
      <span className="label">NEEDS YOU</span>
      <strong>{needsContext ? "Answer a few questions about your situation" : record.nextAction}</strong>
      {record.shieldPaused && <p>The reply is paused until the sender is verified.</p>}
      {needsContext && tab !== "plan" && <button className="btn-accent" type="button" onClick={() => onTab("plan")}>Answer questions</button>}
      {!needsContext && record.shieldPaused && tab !== "letter" && <button className="btn-accent" type="button" onClick={() => onTab("letter")}>Review Shield</button>}
    </div>
  );

  return (
    <div className="case">
      <section className="case-main">
        <div className="case-top">
          <nav className="crumb" aria-label="Breadcrumb"><button type="button" onClick={close}>Cases</button><span aria-hidden="true">/</span><strong>{record.title}</strong></nav>
          <div className="case-top-actions">
            <span className={attention ? "pill-status attention" : "pill-status"}><span className="dot" aria-hidden="true" />{STATUS_LABEL[record.status]}</span>
            <button className="btn-quiet sm" type="button" onClick={onComplete}>{record.status === "done" ? "Reopen" : "Mark complete"}</button>
            <button className="icon-btn danger" type="button" aria-label="Delete case" title="Delete case" onClick={onDelete}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
        </div>

        <header className="case-head">
          <span className="meta">{record.office}</span>
          <h1 className="title">{record.title}</h1>
          <span className="meta">{metaLine}</span>
          {record.checklist.length > 0 && (
            <div className="segments" style={{ gridTemplateColumns: `repeat(${record.checklist.length}, minmax(0, 1fr))` }} aria-hidden="true">
              {record.checklist.map((item) => (
                <span key={item.id} className={record.completedStepIds.includes(item.id) ? "done" : item.id === currentStepId ? "active" : ""} />
              ))}
            </div>
          )}
          {record.explanation && <p className="prose">{record.explanation}</p>}
          <p className="mode-fixture"><ShieldCheck size={13} aria-hidden="true" />Shield and masking run on this device. Klara (Grok) only sees the masked letter.</p>
        </header>

        {attention && <div className="mobile-only">{attentionCard}</div>}
        {record.stale && <div className="banner" role="status">{record.staleReason}</div>}
        {record.shieldPaused && (
          <div className="banner" role="status">
            The affected reply is paused. The deadline stays on the case. Use the verification draft or{" "}
            <a href={interveneLetter(record.sourceText, record.office).contactRoute} target="_blank" rel="noreferrer">open the independently sourced contact route</a>.
          </div>
        )}

        <div className="tabs" role="tablist" aria-label="Case sections">
          {CASE_TABS.map((item) => (
            <button
              key={item}
              id={`tab-${item}`}
              className="tab"
              role="tab"
              type="button"
              aria-selected={tab === item}
              aria-controls={`panel-${item}`}
              tabIndex={tab === item ? 0 : -1}
              onClick={() => onTab(item)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                const index = CASE_TABS.indexOf(item) + (event.key === "ArrowRight" ? 1 : -1);
                const next = CASE_TABS[(index + CASE_TABS.length) % CASE_TABS.length];
                onTab(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
            >
              {TAB_LABEL[item]}{tabBadge[item]}
            </button>
          ))}
        </div>

        <div className="tab-panel" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "plan" && (
            <>
              {record.kind !== "formation" && record.sourceText?.trim() && <KlaraAgent record={record} snapshot={snapshot} commit={commit} notify={notify} />}
              <ContextInterview record={record} snapshot={snapshot} commit={commit} />

              <section className="panel steps" aria-labelledby="checklist">
                <PanelHead id="checklist" icon={<ListChecks size={15} />} title={`Checklist${needsContext ? " · provisional" : ""}`} aside={<span className="mono muted small">{doneCount}/{record.checklist.length}</span>} />
                {needsContext && <p className="panel-note">Answer the context questions before confirming these steps.</p>}
                {record.checklist.length === 0 && <Empty title="No checklist for this case" />}
                {record.checklist.map((item) => {
                  const done = record.completedStepIds.includes(item.id);
                  const isCurrent = item.id === currentStepId;
                  return (
                    <label key={item.id} className={`panel-row step-check${isCurrent ? " current" : ""}${needsContext ? " is-disabled" : ""}`}>
                      <input className="sr-only" type="checkbox" disabled={needsContext} checked={done} onChange={() => commit(toggleStep(snapshot, record.id, item.id))} />
                      <StatusMark mark={done ? "done" : isCurrent ? "active" : "waiting"} />
                      <span className="row-text"><strong>{item.label}</strong></span>
                      <span className={isCurrent ? "step-state attention" : "step-state"}>{done ? "Done" : isCurrent ? "Next" : "Open"}</span>
                    </label>
                  );
                })}
              </section>

              {record.steps.length > 0 && (
                <section className="panel steps" aria-labelledby="roadmap">
                  <PanelHead id="roadmap" icon={<RouteIcon size={15} />} title="Roadmap" />
                  {record.steps.filter((step) => step.bucket !== "not-applicable").map((step) => (
                    <div key={step.id} className="panel-row">
                      <StatusMark mark={bucketMark(step.bucket)} />
                      <div className="row-text step-detail">
                        <strong>{step.title}</strong>
                        <span className="row-sub">{[step.authority, step.reason].filter(Boolean).join(" · ")}</span>
                        {step.officialUrl && <a href={step.officialUrl} target="_blank" rel="noreferrer">{step.officialUrl.replace(/^https?:\/\//, "")} ↗</a>}
                      </div>
                      <span className={step.bucket === "needs-answer" ? "step-state attention" : "step-state"}>{BUCKET_LABEL[step.bucket] ?? step.bucket}</span>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}

          {tab === "letter" && (
            <>
              <section className="panel" aria-labelledby="summary">
                <PanelHead id="summary" icon={<Mail size={15} />} title="Summary" />
                <div className="panel-body">
                  <p>{record.nextAction}</p>
                  <details className="disclosure">
                    <summary>Original text</summary>
                    <pre className="log-box">{record.sourceText}</pre>
                  </details>
                  {record.evidence.length > 0 && (
                    <details className="disclosure">
                      <summary>Show source passages</summary>
                      {record.evidence.map((item) => <blockquote key={item.id} className="quote">{item.page ? `Page ${item.page} · ` : ""}{item.quote}</blockquote>)}
                    </details>
                  )}
                </div>
              </section>

              <section className="panel" aria-labelledby="shield">
                <PanelHead id="shield" icon={<ShieldCheck size={15} />} title="Shield" aside={<span className="mono muted small">{findings} {findings === 1 ? "FINDING" : "FINDINGS"}</span>} />
                {findings === 0 && !record.verificationDraft && <Empty title="No findings on this case" />}
                {record.findings.map((finding) => (
                  <article key={finding.id} className={finding.necessity === "unsafe" ? "finding unsafe" : "finding"}>
                    <span className="field-name">{finding.field} · {finding.necessity}</span>
                    <p>{finding.observation}</p>
                    <p className="quote">{finding.evidence}</p>
                    <p className="muted">{finding.uncertainty}</p>
                    <p><span className="muted">Safe next step:</span> {finding.safeNextStep}</p>
                  </article>
                ))}
                {record.verificationDraft && <div className="panel-body"><span className="field-name">Verification draft</span><pre className="log-box">{record.verificationDraft}</pre></div>}
              </section>

              <section className="panel" aria-labelledby="source">
                <PanelHead id="source" icon={<FileSearch size={15} />} title="Official source" />
                <div className="panel-body">
                  <SourceRefresh record={record} />
                  {record.procedureId && (
                    <div className="actions">
                      <button className="btn-quiet" type="button" onClick={async () => {
                        const result = await fetchGuidance(record.procedureId!);
                        setGuidance(`${result.mode}: ${result.overview ?? ""} ${result.source}`);
                      }}>Load service {record.procedureId}</button>
                    </div>
                  )}
                  <details className="disclosure">
                    <summary>Review what AI can see</summary>
                    <pre className="log-box">{privateAnalysisText(preparePrivateAnalysis(record))}</pre>
                    <p className="muted small">Only these categories are shared when live AI is enabled. Confirm the original details locally.</p>
                    <div className="actions">
                      <button className="btn-quiet" type="button" disabled={analyzing} onClick={async () => {
                        setAnalyzing(true);
                        try {
                          const result = await requestPrivateAnalysis(preparePrivateAnalysis(record));
                          setGuidance(`${result.mode === "live" ? "AI guidance" : "Local preview · No AI request was sent"}: ${result.proposal.summary}`);
                        } catch (failure) {
                          setGuidance(failure instanceof Error ? failure.message : "Analysis unavailable.");
                        } finally {
                          setAnalyzing(false);
                        }
                      }}>{analyzing ? "Analyzing…" : "Analyze these categories"}</button>
                    </div>
                  </details>
                  {guidance && <p className="result" role="status">{guidance}</p>}
                </div>
              </section>
            </>
          )}

          {tab === "reply" && (
            <>
              <section className="panel" aria-labelledby="reply">
                <PanelHead id="reply" icon={<PenLine size={15} />} title="Reply" aside={approved ? <span className="mono small accent-ok">APPROVED</span> : null} />
                <div className="panel-body">
                  {needsContext && <p className="panel-note flush">Finish the context questions on the Plan tab before approving an export.</p>}
                  <div className="field-row">
                    <label className="field">Contact
                      <select value={contact} onChange={(event) => setContact(event.target.value as ContactPreference)}>
                        <option>Post</option>
                        <option>Telefon</option>
                      </select>
                    </label>
                    <label className="field">Name on the export
                      <input value={name} onChange={(event) => setName(event.target.value)} />
                    </label>
                  </div>
                  <label className="field">Reply
                    <textarea rows={9} value={reply} onChange={(event) => setReplyText(event.target.value)} />
                  </label>
                  <label className="check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I reviewed this reply</label>
                  <div className="actions">
                    <button className="btn-quiet" type="button" onClick={async () => { await commit(setReply(snapshot, record.id, reply, contact)); notify("Reply saved"); }}>Save reply</button>
                    <button className="btn-primary" type="button" disabled={needsContext || !confirmed || !name.trim() || record.shieldPaused || record.stale} onClick={async () => { await commit(approveExport(setReply(snapshot, record.id, reply, contact), record.id, name)); notify("Export approved"); }}>Approve export</button>
                  </div>
                  <div className="export-row">
                    <span className="field-name">Downloads</span>
                    <div className="actions">
                      <button className="btn-quiet" type="button" disabled={!approved} onClick={exportReply}>Reply PDF</button>
                      {record.kind === "permit" && <button className="btn-quiet" type="button" disabled={!approved} onClick={exportForm}>Answer sheet</button>}
                      <button className="btn-quiet" type="button" disabled={!record.date} onClick={exportCalendar}>Calendar</button>
                    </div>
                    {!approved && <span className="muted small">PDF exports unlock after approval.</span>}
                  </div>
                  {error && <p role="alert" className="error">{error}</p>}
                </div>
              </section>

              <section className="panel" aria-labelledby="receipt">
                <PanelHead id="receipt" icon={<ReceiptIcon size={15} />} title="Receipt" aside={record.receipts.length ? <span className="mono muted small">{record.receipts.length} CONFIRMED</span> : null} />
                <div className="panel-body">
                  <textarea rows={4} value={receiptText} placeholder="Paste a submission receipt" aria-label="Submission receipt" onChange={(event) => { setReceiptText(event.target.value); setReceiptReviewed(false); }} />
                  {parsedReceipt && <p className={receiptMatches ? "result" : "result warn"}>{receiptMatches ? "Matching reference and receipt date found. Review the sender and listed files." : "A matching reference and receipt date are required."}</p>}
                  {parsedReceipt?.listedFiles.length ? <ul className="plain-list">{parsedReceipt.listedFiles.map((file, index) => <li key={index}>{file}</li>)}</ul> : null}
                  <label className="check"><input type="checkbox" checked={receiptReviewed} disabled={!receiptMatches} onChange={(event) => setReceiptReviewed(event.target.checked)} /> I reviewed the sender and receipt</label>
                  <div className="actions">
                    <button className="btn-quiet" type="button" disabled={!parsedReceipt || !receiptMatches || !receiptReviewed} onClick={() => {
                      if (!parsedReceipt || !receiptMatches || !receiptReviewed) return;
                      void commit(confirmReceipt(snapshot, record.id, {
                        ...receiptFromDraft(parsedReceipt, makeId("receipt")),
                        confirmation: "confirmed",
                        source: "User-reviewed receipt",
                      }));
                      setReceiptText("");
                      setReceiptReviewed(false);
                      notify("Receipt confirmed");
                    }}>Confirm receipt match</button>
                  </div>
                  {record.receipts.map((item) => <p key={item.id} className="mono small">{item.confirmation.toUpperCase()}: {item.caseReference || item.source}</p>)}
                </div>
                <div className="panel-sub">
                  <h3>Follow-up letter</h3>
                  <textarea rows={4} value={followUpText} aria-label="Follow-up text" placeholder="Paste the follow-up text" onChange={(event) => { setFollowUpText(event.target.value); setFollowUp(undefined); }} />
                  <div className="actions">
                    <button className="btn-quiet" type="button" disabled={!followUpText.trim()} onClick={() => setFollowUp(compareFollowUp(record, followUpText))}>Compare with confirmed receipts</button>
                  </div>
                  {followUp && (
                    <div role="status" className={followUp.matched ? "result" : "result warn"}>
                      <p>{followUp.matched ? "Matching receipt found" : "No verified match"}</p>
                      {followUp.reasons.map((reason) => <p key={reason} className="muted small">{reason}</p>)}
                      {followUp.draft && <pre className="log-box">{followUp.draft}</pre>}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {tab === "activity" && (
            <section className="panel" aria-labelledby="activity">
              <PanelHead id="activity" icon={<Activity size={15} />} title="Activity" aside={<span className="mono muted small">{record.activity.length} EVENTS</span>} />
              {record.activity.length === 0 && <Empty title="No activity yet" />}
              <ol className="timeline">
                {[...record.activity].reverse().map((item) => (
                  <li key={item.id} className={item.ok ? "" : "failed"}>
                    <span className="t">{clock(item.at)}</span>
                    <span className="tag">{item.kind}</span>
                    <span>{item.label}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </section>

      <aside className="case-rail" aria-label="Case details">
        {attention && <div className="desktop-only">{attentionCard}</div>}

        <div className="rail-block">
          <span className="rail-label">Deadline</span>
          {record.date ? (
            <div className="rail-date"><span className="mono">{due ?? record.date}</span><span><span className="rail-strong">{record.nextAction}</span><span className={days !== undefined && days <= 7 ? "rail-sub accent" : "rail-sub"}>{relativeDays(days)}</span></span></div>
          ) : (
            <p className="muted small">No due date</p>
          )}
        </div>

        <div className="rail-block">
          <span className="rail-label">Files in this case</span>
          {record.files.map((file) => (
            <div key={file.id} className="file-row"><span>{file.name}</span><span className="mono">{file.copiedFrom ? "Copied" : file.role}</span></div>
          ))}
          <DropZone label="Attach a file" hint="Click or drag · checked locally" testId="attach-file" onFile={(file) => void onFile(file)} />
          {fileError && <p role="alert" className="error">{fileError}</p>}
          {parent && parent.files[0] && <button className="btn-quiet" type="button" onClick={async () => { await commit(copyFile(snapshot, parent.id, record.id, parent.files[0].id)); notify("Copied a file from the parent case"); }}>Copy a parent file</button>}
        </div>

        {(parent || children.length > 0 || record.city || context) && (
          <div className="rail-block">
            <span className="rail-label">Place &amp; linked cases</span>
            {parent && <button className="linked" type="button" onClick={() => open(parent.id)}><span className="faint small">Parent</span>{parent.title}</button>}
            {children.map((item) => <button key={item.id} className="linked" type="button" onClick={() => open(item.id)}><span className="faint small">Follow-up</span>{item.title}{item.stale ? " · stale" : ""}</button>)}
            {(record.city || context) && (
              <label className="field">City
                <select value={record.city ?? ""} onChange={(event) => { void commit(changeCity(snapshot, record.id, event.target.value)); notify(`Municipality set to ${event.target.value}`); }}>
                  <option value="" disabled>Choose city</option>
                  {MOVE_CITIES.map((city) => <option key={city}>{city}</option>)}
                  <option>Dresden</option>
                  {record.city && !KNOWN_CITIES.includes(record.city) && <option>{record.city}</option>}
                </select>
              </label>
            )}
            {context && (
              <label className="field">Other municipality
                <span className="inline-input">
                  <input
                    placeholder="City name only"
                    maxLength={60}
                    value={otherCity}
                    onChange={(event) => setOtherCity(event.target.value)}
                    onBlur={applyOtherCity}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); applyOtherCity(); } }}
                  />
                </span>
              </label>
            )}
          </div>
        )}

        <div className="rail-block">
          <span className="rail-label">Readiness</span>
          <div className="readiness">
            <span className="bar"><span style={{ width: `${record.checklist.length ? Math.round((doneCount / record.checklist.length) * 100) : 0}%` }} /></span>
            <span className="mono small">{doneCount}/{record.checklist.length}</span>
          </div>
          <p className="muted small"><ClipboardList size={13} aria-hidden="true" /> {approved ? `Approved by ${record.approval?.name}` : "Not approved"}</p>
        </div>

        <div className="rail-block call-card">
          <span className="rail-label">Talk it through</span>
          <p className="muted small">Ask a question aloud, or turn on your camera or share your screen so Klara can see the letter. Audio and any shared video go to Mazed.</p>
          <VoiceCall compact lockContext brief={caseBrief(record)} context={record.kind === "formation" ? "formation" : record.kind === "move" ? "move" : record.kind === "vehicle" ? "vehicle" : "letter"} />
        </div>

        <p className="faint small">Klara asks first. Nothing is signed, sent or submitted without your approval.</p>
      </aside>
    </div>
  );
}
