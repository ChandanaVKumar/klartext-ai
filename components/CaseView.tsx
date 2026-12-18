"use client";

import { useState } from "react";
import type { CaseRecord, ContactPreference, Snapshot } from "@/lib/domain";
import { STATUS_LABEL } from "@/lib/domain";
import { makeId, stamp } from "@/lib/ids";
import { approveExport, attachFile, changeCity, confirmReceipt, copyFile, setAlcohol, setReply, toggleStep } from "@/lib/app/state";
import { buildAnswerSheet, buildCalendar, buildReplyPdf, downloadBytes, draftReply } from "@/lib/app/exports";
import { fetchGuidance, requestAnalysis } from "@/lib/app/remote";
import { MOVE_CITIES } from "@/lib/app/places";
import { plateVerdict } from "@/lib/app/plates";
import { StatusMark, bucketMark, clock, monoDate } from "./ui";

const BUCKET_LABEL: Record<string, string> = {
  ready: "Ready",
  "needs-answer": "Needs you",
  waiting: "Waiting",
  done: "Done",
};

export function CaseView({
  record,
  snapshot,
  commit,
  open,
  close,
}: {
  record: CaseRecord;
  snapshot: Snapshot;
  commit: (next: Snapshot) => Promise<void>;
  open: (id: string) => void;
  close: () => void;
}) {
  const [reply, setReplyText] = useState(record.reply ?? draftReply(record));
  const [contact, setContact] = useState<ContactPreference>(record.contact ?? "Post");
  const [name, setName] = useState(snapshot.settings.displayName);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [guidance, setGuidance] = useState<string>("");
  const [receiptText, setReceiptText] = useState("");
  const children = snapshot.cases.filter((item) => item.parentCaseId === record.id);
  const parent = snapshot.cases.find((item) => item.id === record.parentCaseId);
  const approved = Boolean(record.approval) && !record.shieldPaused;
  const doneCount = record.completedStepIds.length;
  const currentStepId = record.checklist.find((item) => !record.completedStepIds.includes(item.id))?.id;
  const due = monoDate(record.date);
  const attention = record.status === "action" || Boolean(record.shieldPaused);

  async function onFile(file: File) {
    const text = await file.text().catch(() => "");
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
    if (!record.approval) return;
    const bytes = await buildReplyPdf(record.reply || reply, record.approval.name, record.approval.sample);
    downloadBytes(`${record.id}-reply.pdf`, bytes, "application/pdf");
  }

  async function exportForm() {
    if (!record.approval) return;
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

  const metaLine = [
    `${record.checklist.length} steps`,
    `${doneCount} done`,
    record.reference ? `Ref ${record.reference}` : null,
    due ? `Next: ${due}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="case">
      <section className="case-main">
        <div className="case-top">
          <span className="crumb"><button type="button" onClick={close}>Cases</button>/<strong>{record.title}</strong></span>
          <span className={attention ? "pill-status attention" : "pill-status"}><span className="dot" aria-hidden="true" />{STATUS_LABEL[record.status]}</span>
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
          <p className="mode-fixture">Fixture label: letter reading and Shield rows on this screen are not live provider output.</p>
        </header>

        {record.stale && <div className="banner">{record.staleReason}</div>}
        {record.shieldPaused && <div className="banner">The affected reply is paused. The deadline stays on the case. Use the verification draft and an official portal you open yourself.</div>}

        <section className="panel steps" aria-labelledby="checklist">
          <div className="panel-head"><h2 id="checklist">Checklist</h2><span className="mono muted" style={{ fontSize: 11.5 }}>{doneCount}/{record.checklist.length}</span></div>
          {record.checklist.map((item) => {
            const done = record.completedStepIds.includes(item.id);
            const isCurrent = item.id === currentStepId;
            return (
              <label key={item.id} className={isCurrent ? "panel-row step-check current" : "panel-row step-check"}>
                <input className="sr-only" type="checkbox" checked={done} onChange={() => commit(toggleStep(snapshot, record.id, item.id))} />
                <StatusMark mark={done ? "done" : isCurrent ? "active" : "waiting"} />
                <span className="row-text"><strong>{item.label}</strong></span>
                <span className={isCurrent ? "step-state attention" : "step-state"}>{done ? "Done" : isCurrent ? "Next" : "Open"}</span>
              </label>
            );
          })}
        </section>

        {record.steps.length > 0 && (
          <section className="panel steps" aria-labelledby="roadmap">
            <div className="panel-head"><h2 id="roadmap">Roadmap</h2></div>
            {record.formation && (
              <div className="question">
                <span>Will you serve alcohol?</span>
                <button className="btn-quiet" type="button" onClick={() => commit(setAlcohol(snapshot, record.id, "yes"))}>Yes</button>
                <button className="btn-quiet" type="button" onClick={() => commit(setAlcohol(snapshot, record.id, "no"))}>No</button>
              </div>
            )}
            {record.steps.filter((step) => step.bucket !== "not-applicable").map((step) => (
              <div key={step.id} className="panel-row">
                <StatusMark mark={bucketMark(step.bucket)} />
                <div className="row-text step-detail">
                  <strong>{step.title}</strong>
                  <span className="row-sub">{[step.authority, step.reason].filter(Boolean).join(" · ")}</span>
                  {step.officialUrl && <a href={step.officialUrl}>{step.officialUrl}</a>}
                </div>
                <span className={step.bucket === "needs-answer" ? "step-state attention" : "step-state"}>{BUCKET_LABEL[step.bucket] ?? step.bucket}</span>
              </div>
            ))}
          </section>
        )}

        <section className="panel" aria-labelledby="summary">
          <div className="panel-head"><h2 id="summary">Summary</h2></div>
          <div className="panel-body">
            <p>{record.nextAction}</p>
            <details className="disclosure">
              <summary>Original text</summary>
              <pre>{record.sourceText}</pre>
            </details>
            {record.translation && <p className="prose">{record.translation}</p>}
          </div>
        </section>

        <section className="panel" aria-labelledby="shield">
          <div className="panel-head"><h2 id="shield">Shield</h2><span className="mono muted" style={{ fontSize: 11.5 }}>{record.findings.length} FINDINGS</span></div>
          {record.findings.length === 0 && !record.verificationDraft && <p className="empty">No findings on this case.</p>}
          {record.findings.map((finding) => (
            <article key={finding.id} className={finding.necessity === "unsafe" ? "finding unsafe" : "finding"}>
              <span className="field-name">{finding.field} · {finding.necessity}</span>
              <p>{finding.observation}</p>
              <p className="quote">{finding.evidence}</p>
              <p className="muted">{finding.uncertainty}</p>
              <p>Safe next step: {finding.safeNextStep}</p>
            </article>
          ))}
          {record.verificationDraft && <div className="panel-body"><pre className="log-box">{record.verificationDraft}</pre></div>}
        </section>

        <section className="panel" aria-labelledby="reply">
          <div className="panel-head"><h2 id="reply">Reply</h2>{approved && <span className="mono muted" style={{ fontSize: 11.5 }}>APPROVED</span>}</div>
          <div className="panel-body">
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
            <label className="check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I reviewed this reply</label>
            <div className="actions">
              <button className="btn-quiet" type="button" onClick={() => commit(setReply(snapshot, record.id, reply, contact))}>Save reply</button>
              <button className="btn-primary" type="button" disabled={!confirmed || !name || record.shieldPaused} onClick={() => commit(approveExport(setReply(snapshot, record.id, reply, contact), record.id, name))}>Approve export</button>
              <button className="btn-quiet" type="button" disabled={!approved} onClick={exportReply}>Reply PDF</button>
              <button className="btn-quiet" type="button" disabled={!approved} onClick={exportForm}>Answer sheet</button>
              <button className="btn-quiet" type="button" disabled={!record.date} onClick={exportCalendar}>Calendar</button>
            </div>
            {error && <p role="alert" className="error">{error}</p>}
          </div>
        </section>

        <section className="panel" aria-labelledby="receipt">
          <div className="panel-head"><h2 id="receipt">Receipt</h2></div>
          <div className="panel-body">
            <textarea rows={4} value={receiptText} placeholder="Paste a submission receipt" aria-label="Submission receipt" onChange={(event) => setReceiptText(event.target.value)} />
            <div className="actions">
              <button className="btn-quiet" type="button" onClick={() => commit(confirmReceipt(snapshot, record.id, {
                id: makeId("receipt"),
                issuer: record.office,
                caseReference: record.reference ?? "",
                timestamp: stamp(),
                listedFiles: record.files.map((file) => file.name),
                confirmation: "confirmed",
                source: receiptText || "pasted receipt",
              }))}>Confirm receipt match</button>
            </div>
            {record.receipts.map((item) => <p key={item.id} className="mono" style={{ fontSize: 12.5 }}>{item.confirmation.toUpperCase()}: {item.caseReference || item.source}</p>)}
          </div>
        </section>

        <section className="panel" aria-labelledby="source">
          <div className="panel-head"><h2 id="source">Official source</h2></div>
          <div className="panel-body">
            <div className="actions">
              {record.procedureId && (
                <button className="btn-quiet" type="button" onClick={async () => {
                  const result = await fetchGuidance(record.procedureId!);
                  setGuidance(`${result.mode}: ${result.overview ?? ""} ${result.source}`);
                }}>Load service {record.procedureId}</button>
              )}
              <button className="btn-quiet" type="button" onClick={async () => {
                const result = await requestAnalysis({ operation: "analyze", caseId: record.id, revision: record.revision, consent: true, excerpt: record.sourceText.slice(0, 4000), role: "analyst" });
                setGuidance(`${result.mode}: ${result.proposal.summary}`);
              }}>Ask for a fixture analysis</button>
            </div>
            {guidance && <p className="prose">{guidance}</p>}
          </div>
        </section>

        <section className="panel" aria-labelledby="activity">
          <div className="panel-head"><h2 id="activity">Activity</h2></div>
          <div className="log">
            {record.activity.map((item) => (
              <div key={item.id} className="log-row">
                <span className="t">{clock(item.at)}</span>
                <span className="tag">{item.kind}</span>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </section>
      </section>

      <aside className="case-rail">
        {attention && (
          <div className="attention-card">
            <span className="label">NEEDS YOU</span>
            <strong>{record.nextAction}</strong>
            {record.shieldPaused && <p>The reply is paused until the sender is verified.</p>}
          </div>
        )}

        <div className="rail-block">
          <span className="rail-label">Deadline</span>
          {record.date ? (
            <div className="rail-date"><span className="mono">{due ?? record.date}</span><span style={{ fontSize: 13.5 }}>{record.nextAction}</span></div>
          ) : (
            <p className="muted" style={{ fontSize: 13.5 }}>No due date</p>
          )}
        </div>

        <div className="rail-block">
          <span className="rail-label">Files in this case</span>
          {record.files.map((file) => (
            <div key={file.id} className="file-row"><span>{file.name}</span><span className="mono">{file.copiedFrom ? "Copied" : file.role}</span></div>
          ))}
          <label className="drop">Choose a file
            <input data-testid="attach-file" type="file" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onFile(file);
            }} />
          </label>
          {parent && parent.files[0] && <button className="btn-quiet" type="button" onClick={() => commit(copyFile(snapshot, parent.id, record.id, parent.files[0].id))}>Copy a parent file</button>}
        </div>

        {(parent || children.length > 0 || record.city) && (
          <div className="rail-block">
            <span className="rail-label">Linked cases</span>
            {parent && <button className="linkish" type="button" onClick={() => open(parent.id)}>{parent.title}</button>}
            {children.map((item) => <button key={item.id} className="linkish" type="button" onClick={() => open(item.id)}>{item.title}{item.stale ? " · stale" : ""}</button>)}
            {record.city && (
              <label className="field">City
                <select value={record.city} onChange={(event) => commit(changeCity(snapshot, record.id, event.target.value))}>
                  {MOVE_CITIES.map((city) => <option key={city}>{city}</option>)}
                  <option>Dresden</option>
                </select>
              </label>
            )}
          </div>
        )}

        <div className="rail-block">
          <span className="rail-label">Readiness</span>
          <p style={{ fontSize: 13.5 }}>{doneCount} / {record.checklist.length} checked</p>
          <p className="muted" style={{ fontSize: 13.5 }}>{approved ? `Approved by ${record.approval?.name}` : "Not approved"}</p>
        </div>

        <p className="faint" style={{ fontSize: 12.5, lineHeight: 1.5 }}>Klara asks first. She never signs, pays or submits without your approval.</p>
      </aside>
    </div>
  );
}
