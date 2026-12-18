"use client";

import { useState } from "react";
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

import { SourceRefresh } from "./SourceRefresh";
import { ContextInterview } from "./ContextInterview";
import { contextFor, nextInterviewQuestion } from "@/lib/interview";

export function CaseView({
  record,
  snapshot,
  commit,
  open,
}: {
  record: CaseRecord;
  snapshot: Snapshot;
  commit: (next: Snapshot) => Promise<void>;
  open: (id: string) => void;
}) {
  const [reply, setReplyText] = useState(record.reply ?? draftReply(record));
  const [contact, setContact] = useState<ContactPreference>(record.contact ?? "Post");
  const [name, setName] = useState(snapshot.settings.displayName);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [guidance, setGuidance] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [receiptText, setReceiptText] = useState("");
  const [receiptReviewed, setReceiptReviewed] = useState(false);
  const [followUpText, setFollowUpText] = useState("");
  const [followUp, setFollowUp] = useState<ReturnType<typeof compareFollowUp>>();
  const parsedReceipt = receiptText.trim() ? readReceipt(receiptText) : undefined;
  const receiptMatches = Boolean(parsedReceipt?.caseReference && parsedReceipt.caseReference === record.reference && parsedReceipt.timestamp);
  const children = snapshot.cases.filter((item) => item.parentCaseId === record.id);
  const parent = snapshot.cases.find((item) => item.id === record.parentCaseId);
  const needsContext = Boolean(nextInterviewQuestion(record)) || Boolean(contextFor(record) && !record.city);
  const approved = !needsContext && Boolean(record.approval) && !record.shieldPaused && !record.stale;

  async function onFile(file: File) {
    let text: string;
    try {
      const pages = await readLocalDocument(file);
      if (pages.some((page) => page.source === "pending")) {
        setError("Some pages have no readable text. Attach a text PDF or a text version for local verification.");
        return;
      }
      text = pages.map((page) => page.text).join("\n\n");
    } catch (error) {
      setError(error instanceof Error ? error.message : "The file could not be read.");
      return;
    }
    const verdict = plateVerdict(text, record.plate);
    if (verdict === "mismatch") {
      setError(`${file.name} does not match plate ${record.plate}. It was not attached.`);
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
      setError(result.error);
      return;
    }
    setError("");
    await commit(result.snapshot);
  }

  async function exportReply() {
    if (!record.approval || !approved) return;
    try {
      const bytes = await buildReplyPdf(record.reply || reply, record.approval.name, record.approval.sample);
      downloadBytes(`${record.id}-reply.pdf`, bytes, "application/pdf");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not export the reply.");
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

  return (
    <div className="detail">
      <div className="stack">
        <div>
          <p className="kicker">{record.office}</p>
          <div className="spread">
            <h2 className="section-title">{record.title}</h2>
            <span className="pill">{STATUS_LABEL[record.status]}</span>
          </div>
          <p>{record.explanation}</p>
          <p className="mode-fixture">Shield and document review run locally. AI analysis receives only the categories you review.</p>
        </div>
        {record.stale && <div className="banner">{record.staleReason}</div>}
        {record.shieldPaused && <div className="banner">The affected reply is paused. The deadline stays on the case. Use the verification draft or <a href={interveneLetter(record.sourceText, record.office).contactRoute} target="_blank" rel="noreferrer">open the independently sourced contact route</a>.</div>}
        <section className="card">
          <h3>Summary</h3>
          <p>{record.nextAction}</p>
          <details className="disclosure">
            <summary>Original text</summary>
            <pre>{record.sourceText}</pre>
          </details>
          {record.evidence.length > 0 && <details className="disclosure">
            <summary>Show source passages</summary>
            {record.evidence.map((item) => <blockquote key={item.id}>{item.page ? `Page ${item.page} · ` : ""}{item.quote}</blockquote>)}
          </details>}
        </section>
        <ContextInterview record={record} snapshot={snapshot} commit={commit} />
        <section className="card">
          <h3>Checklist{needsContext ? " · provisional" : ""}</h3>
          {needsContext && <p className="muted">Answer the context questions before confirming these steps.</p>}
          {record.checklist.map((item) => (
            <label key={item.id} className="row">
              <input type="checkbox" disabled={needsContext} checked={record.completedStepIds.includes(item.id)} onChange={() => commit(toggleStep(snapshot, record.id, item.id))} />
              <span>{item.label}</span>
            </label>
          ))}
        </section>
        {record.steps.length > 0 && (
          <section className="card">
            <h3>Roadmap</h3>
            <ul>
              {record.steps.filter((step) => step.bucket !== "not-applicable").map((step) => (
                <li key={step.id}>
                  <strong>{step.title}</strong> · {step.bucket}
                  <div className="muted">{step.reason}</div>
                  {step.officialUrl && <a href={step.officialUrl}>{step.officialUrl}</a>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="card">
          <h3>Shield</h3>
          {record.findings.map((finding) => (
            <article key={finding.id} className={finding.necessity === "unsafe" ? "finding unsafe" : "finding"}>
              <strong>{finding.field}</strong>
              <p>{finding.observation}</p>
              <p className="quote">{finding.evidence}</p>
              <p className="muted">{finding.uncertainty}</p>
              <p>Safe next step: {finding.safeNextStep}</p>
            </article>
          ))}
          {record.verificationDraft && <pre>{record.verificationDraft}</pre>}
        </section>
        <section className="card">
          <h3>Official source</h3>
          <SourceRefresh record={record} />
          {record.procedureId && (
            <button className="btn-quiet" type="button" onClick={async () => {
              const result = await fetchGuidance(record.procedureId!);
              setGuidance(`${result.mode}: ${result.overview ?? ""} ${result.source}`);
            }}>Load service {record.procedureId}</button>
          )}
          {guidance && <p>{guidance}</p>}
          <details className="disclosure">
            <summary>Review what AI can see</summary>
            <pre>{privateAnalysisText(preparePrivateAnalysis(record))}</pre>
            <p className="muted">Only these categories are shared when live AI is enabled. Confirm the original details locally.</p>
            <button className="btn-quiet" type="button" disabled={analyzing} onClick={async () => {
              setAnalyzing(true);
              try {
                const result = await requestPrivateAnalysis(preparePrivateAnalysis(record));
                setGuidance(`${result.mode === "live" ? "AI guidance" : "Local preview · No AI request was sent"}: ${result.proposal.summary}`);
              } catch (error) {
                setGuidance(error instanceof Error ? error.message : "Analysis unavailable.");
              } finally {
                setAnalyzing(false);
              }
            }}>{analyzing ? "Analyzing…" : "Analyze these categories"}</button>
          </details>
        </section>
        <section className="card">
          <h3>Reply</h3>
          <label className="field">Contact
            <select value={contact} onChange={(event) => setContact(event.target.value as ContactPreference)}>
              <option>Post</option>
              <option>Telefon</option>
            </select>
          </label>
          <label className="field">Reply
            <textarea rows={8} value={reply} onChange={(event) => setReplyText(event.target.value)} />
          </label>
          <label className="field">Name on the export
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="row"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I reviewed this reply</label>
          <div className="row">
            <button className="btn-quiet" type="button" onClick={() => commit(setReply(snapshot, record.id, reply, contact))}>Save reply</button>
            <button className="btn-primary" type="button" disabled={needsContext || !confirmed || !name.trim() || record.shieldPaused || record.stale} onClick={() => commit(approveExport(setReply(snapshot, record.id, reply, contact), record.id, name))}>Approve export</button>
            <button className="btn-quiet" type="button" disabled={!approved} onClick={exportReply}>Reply PDF</button>
            {record.kind === "permit" && <button className="btn-quiet" type="button" disabled={!approved} onClick={exportForm}>Answer sheet</button>}
            <button className="btn-quiet" type="button" disabled={!record.date} onClick={exportCalendar}>Calendar</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
        <section className="card">
          <h3>Receipt</h3>
          <textarea rows={4} value={receiptText} placeholder="Paste a submission receipt" onChange={(event) => { setReceiptText(event.target.value); setReceiptReviewed(false); }} />
          {parsedReceipt && <p>{receiptMatches ? "Matching reference and receipt date found. Review the sender and listed files." : "A matching reference and receipt date are required."}</p>}
          {parsedReceipt?.listedFiles.length ? <ul>{parsedReceipt.listedFiles.map((file, index) => <li key={index}>{file}</li>)}</ul> : null}
          <label className="row"><input type="checkbox" checked={receiptReviewed} disabled={!receiptMatches} onChange={(event) => setReceiptReviewed(event.target.checked)} /> I reviewed the sender and receipt</label>
          <button className="btn-quiet" type="button" disabled={!parsedReceipt || !receiptMatches || !receiptReviewed} onClick={() => {
            if (!parsedReceipt || !receiptMatches || !receiptReviewed) return;
            void commit(confirmReceipt(snapshot, record.id, {
              ...receiptFromDraft(parsedReceipt, makeId("receipt")),
              confirmation: "confirmed",
              source: "User-reviewed receipt",
            }));
            setReceiptText("");
            setReceiptReviewed(false);
          }}>Confirm receipt match</button>
          {record.receipts.map((item) => <p key={item.id}>{item.confirmation}: {item.caseReference || item.source}</p>)}
          <h3>Follow-up letter</h3>
          <textarea rows={4} value={followUpText} aria-label="Follow-up text" placeholder="Paste the follow-up text" onChange={(event) => { setFollowUpText(event.target.value); setFollowUp(undefined); }} />
          <button className="btn-quiet" type="button" disabled={!followUpText.trim()} onClick={() => setFollowUp(compareFollowUp(record, followUpText))}>Compare with confirmed receipts</button>
          {followUp && <div role="status">
            <p>{followUp.matched ? "Matching receipt found" : "No verified match"}</p>
            {followUp.reasons.map((reason) => <p key={reason}>{reason}</p>)}
            {followUp.draft && <pre>{followUp.draft}</pre>}
          </div>}

        </section>
        <section className="card">
          <h3>Activity</h3>
          {record.activity.map((item) => <p key={item.id} className="activity">{item.kind}: {item.label}</p>)}
        </section>
      </div>
      <aside className="rail stack">
        <section className="card visual-call-card">
          <p className="kicker">Mazed Percept-1</p>
          <h3>Talk it through. Show the letter.</h3>
          <p>Ask a question aloud or share a fictional letter with the visual assistant. Sharing audio or video sends it to Mazed.</p>
          <a className="btn-primary" href={`http://127.0.0.1:4190/?context=${record.kind === "formation" ? "formation" : record.kind === "move" ? "move" : record.kind === "vehicle" ? "vehicle" : "letter"}`} target="_blank" rel="noreferrer">Open voice & visual assistant ↗</a>
          <p className="muted">English · explicit sharing · two-minute limit · local companion required. Calls do not automatically change your case.</p>
        </section>
        <section className="card">
          <h3>Linked cases</h3>
          {parent && <button className="linkish" type="button" onClick={() => open(parent.id)}>{parent.title}</button>}
          {children.map((item) => <button key={item.id} className="linkish" type="button" onClick={() => open(item.id)}>{item.title}{item.stale ? " · stale" : ""}</button>)}
          {(record.city || contextFor(record)) && (
            <label className="field">City
              <select value={record.city ?? ""} onChange={(event) => commit(changeCity(snapshot, record.id, event.target.value))}>
                <option value="" disabled>Choose city</option>
                {MOVE_CITIES.map((city) => <option key={city}>{city}</option>)}
                <option>Dresden</option>
                {record.city && ![...MOVE_CITIES, "Dresden"].includes(record.city) && <option>{record.city}</option>}
              </select>
            </label>
          )}
        </section>
        <section className="card">
          {contextFor(record) && <label className="field">Other municipality<input placeholder="City name only" maxLength={60} onBlur={event => { const city = event.target.value.trim(); if (/^[\p{L} .()-]{2,60}$/u.test(city) && city !== record.city) void commit(changeCity(snapshot, record.id, city)); }} /></label>}
          <h3>Deadline</h3>
          <p>{record.date ?? "No due date"}</p>
        </section>
        <section className="card">
          <h3>Files</h3>
          <label className="drop">Choose a file
            <input data-testid="attach-file" type="file" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onFile(file);
            }} />
          </label>
          {record.files.map((file) => <p key={file.id}>{file.name}{file.copiedFrom ? " · copied" : ""}</p>)}
          {parent && parent.files[0] && <button className="btn-quiet" type="button" onClick={() => commit(copyFile(snapshot, parent.id, record.id, parent.files[0].id))}>Copy a parent file</button>}
        </section>
        <section className="card">
          <h3>Readiness</h3>
          <p>{record.completedStepIds.length} / {record.checklist.length} checked</p>
          <p>{approved ? `Approved by ${record.approval?.name}` : "Not approved"}</p>
        </section>
      </aside>
    </div>
  );
}
