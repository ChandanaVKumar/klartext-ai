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
  const [receiptText, setReceiptText] = useState("");
  const children = snapshot.cases.filter((item) => item.parentCaseId === record.id);
  const parent = snapshot.cases.find((item) => item.id === record.parentCaseId);
  const approved = Boolean(record.approval) && !record.shieldPaused;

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
          <p className="mode-fixture">Shield uses local checks, not a model. Guidance and analysis name fixture or live on their own result. A hosted call is never opened from this screen.</p>
        </div>
        {record.stale && <div className="banner">{record.staleReason}</div>}
        {record.shieldPaused && <div className="banner">The affected reply is paused. The deadline stays on the case. Use the verification draft and an official portal you open yourself.</div>}
        <section className="card">
          <h3>Summary</h3>
          <p>{record.nextAction}</p>
          <details className="disclosure">
            <summary>Original text</summary>
            <pre>{record.sourceText}</pre>
          </details>
          {record.translation && <p>{record.translation}</p>}
        </section>
        <section className="card">
          <h3>Checklist</h3>
          {record.checklist.map((item) => (
            <label key={item.id} className="row">
              <input type="checkbox" checked={record.completedStepIds.includes(item.id)} onChange={() => commit(toggleStep(snapshot, record.id, item.id))} />
              <span>{item.label}</span>
            </label>
          ))}
        </section>
        {record.steps.length > 0 && (
          <section className="card">
            <h3>Roadmap</h3>
            {record.formation && (
              <div className="row">
                <span>Will you serve alcohol?</span>
                <button className="btn-quiet" type="button" onClick={() => commit(setAlcohol(snapshot, record.id, "yes"))}>Yes</button>
                <button className="btn-quiet" type="button" onClick={() => commit(setAlcohol(snapshot, record.id, "no"))}>No</button>
              </div>
            )}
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
          {record.procedureId && (
            <button className="btn-quiet" type="button" onClick={async () => {
              const result = await fetchGuidance(record.procedureId!);
              setGuidance(`${result.mode}: ${result.overview ?? ""} ${result.source}`);
            }}>Load service {record.procedureId}</button>
          )}
          {guidance && <p>{guidance}</p>}
          <button className="btn-quiet" type="button" onClick={async () => {
            const result = await requestAnalysis({ operation: "analyze", caseId: record.id, revision: record.revision, consent: true, excerpt: record.sourceText.slice(0, 4000), role: "analyst" });
            setGuidance(`${result.mode}: ${result.proposal.summary} ${result.proposal.warnings.join(" ")}`.trim());
          }}>Analyse the reviewed text</button>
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
            <button className="btn-primary" type="button" disabled={!confirmed || !name || record.shieldPaused} onClick={() => commit(approveExport(setReply(snapshot, record.id, reply, contact), record.id, name))}>Approve export</button>
            <button className="btn-quiet" type="button" disabled={!approved} onClick={exportReply}>Reply PDF</button>
            <button className="btn-quiet" type="button" disabled={!approved} onClick={exportForm}>Answer sheet</button>
            <button className="btn-quiet" type="button" disabled={!record.date} onClick={exportCalendar}>Calendar</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
        <section className="card">
          <h3>Receipt</h3>
          <textarea rows={4} value={receiptText} placeholder="Paste a submission receipt" onChange={(event) => setReceiptText(event.target.value)} />
          <button className="btn-quiet" type="button" onClick={() => commit(confirmReceipt(snapshot, record.id, {
            id: makeId("receipt"),
            issuer: record.office,
            caseReference: record.reference ?? "",
            timestamp: stamp(),
            listedFiles: record.files.map((file) => file.name),
            confirmation: "confirmed",
            source: receiptText || "pasted receipt",
          }))}>Confirm receipt match</button>
          {record.receipts.map((item) => <p key={item.id}>{item.confirmation}: {item.caseReference || item.source}</p>)}
        </section>
        <section className="card">
          <h3>Activity</h3>
          {record.activity.map((item) => <p key={item.id} className="activity">{item.kind}: {item.label}</p>)}
        </section>
      </div>
      <aside className="rail stack">
        <section className="card">
          <h3>Linked cases</h3>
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
        </section>
        <section className="card">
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
