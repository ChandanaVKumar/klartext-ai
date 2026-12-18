"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, CalendarDays, Camera, Folder, House, Mic } from "lucide-react";
import type { Snapshot } from "@/lib/domain";
import { STATUS_LABEL } from "@/lib/domain";
import { PERMIT_LETTER } from "@/lib/app/seed";
import { loadSnapshot, saveSnapshot } from "@/lib/app/persist";
import { caseFromReviewedText, childCase, deleteCase, linkChild, restoreSeed, searchCases, setStatus } from "@/lib/app/state";
import { voiceAvailability } from "@/lib/app/remote";
import { Mark } from "./Artwork";
import { CaseView } from "./CaseView";
import { StatusMark, caseMark, clock, monoDate } from "./ui";

type View = "overview" | "cases" | "documents";

const GUIDED_CHOICES = ["I am moving to Berlin", "Renew my German passport in Dresden", "I need a birth certificate", "Wohngeld change"];
const LOG_ROWS = 6;

export function Workspace() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>("overview");
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setFilter] = useState("all");
  const [dialog, setDialog] = useState<"scan" | "task" | "call" | "settings" | "deadlines" | null>(null);
  const [draft, setDraft] = useState("");
  const [ask, setAsk] = useState("");
  const [pages, setPages] = useState<{ page: number; text: string; source: string }[]>([]);
  const [voiceNote, setVoiceNote] = useState("");
  const queue = useRef(Promise.resolve());
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    void loadSnapshot().then(setSnapshot);
  }, []);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (dialog && !node.open) node.showModal();
    if (!dialog && node.open) node.close();
  }, [dialog]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setDraft("");
        setDialog("task");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function commit(next: Snapshot) {
    setSnapshot(next);
    queue.current = queue.current.then(() => saveSnapshot(next));
    await queue.current;
  }

  if (!snapshot) return <main className="page-loading">Loading cases…</main>;
  const current = snapshot;
  const active = current.cases.filter((item) => item.status !== "done");
  const needsYou = active.filter((item) => item.status === "action");
  const dated = current.cases.filter((item) => item.date);
  const selected = current.cases.find((item) => item.id === openId) ?? null;
  const results = searchCases(current.cases, query, status);
  const now = new Date();
  const hour = now.getHours();
  const hello = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const today = `${now.toLocaleDateString("en-GB", { weekday: "long" })} · ${now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`;
  const documents = current.cases.flatMap((item) => item.files.map((file) => ({ ...file, caseTitle: item.title, caseId: item.id })));
  const soonest = active.map((item) => item.date).filter(Boolean).sort()[0];
  const log = current.cases
    .flatMap((item) => item.activity.map((entry) => ({ ...entry, caseTitle: item.title, caseId: item.id })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, LOG_ROWS);

  async function createFromText(text: string, entry: string) {
    const record = caseFromReviewedText(text, entry);
    await commit({ ...current, cases: [record, ...current.cases] });
    setDialog(null);
    setOpenId(record.id);
    setView("cases");
    setDraft("");
    setAsk("");
  }

  function go(next: View) {
    setView(next);
    setOpenId(null);
  }

  function openScan() {
    setDraft("");
    setPages([]);
    setDialog("scan");
  }

  function openCall() {
    setVoiceNote("");
    setDialog("call");
  }

  const navCurrent = (id: View) => (!selected && view === id ? "page" : undefined);

  return (
    <div className="app">
      <aside className="sidebar">
        <button className="brand" type="button" onClick={() => go("overview")}>
          <Mark />
          <span className="brand-word">Klartext</span>
        </button>
        <button className="ask-btn" type="button" onClick={() => { setDraft(""); setDialog("task"); }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="avatar-k" aria-hidden="true">K</span>Ask Klara</span>
          <span className="kbd" aria-hidden="true">⌘K</span>
        </button>
        <nav className="side-nav" aria-label="Primary">
          <button className="side-link" type="button" aria-current={navCurrent("overview")} onClick={() => go("overview")}>
            <House size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Home</span>
          </button>
          <button className="side-link" type="button" aria-current={selected || view === "cases" ? "page" : undefined} onClick={() => go("cases")}>
            <Folder size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Cases</span><span className="side-count">{active.length}</span>
          </button>
          <button className="side-link" type="button" onClick={() => setDialog("deadlines")}>
            <CalendarDays size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Deadlines</span><span className="side-count">{dated.length}</span>
          </button>
          <button className="side-link" type="button" aria-current={navCurrent("documents")} onClick={() => go("documents")}>
            <Archive size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Vault</span><span className="side-count">{documents.length}</span>
          </button>
        </nav>
        {active.length > 0 && (
          <div className="side-cases">
            <span className="side-label">Active cases</span>
            {active.map((item) => (
              <button key={item.id} className="side-link" type="button" aria-current={item.id === openId ? "page" : undefined} onClick={() => setOpenId(item.id)}>
                <span className={item.status === "action" ? "dot dot-accent" : "dot"} aria-hidden="true" />
                <span className="grow">{item.title}</span>
              </button>
            ))}
          </div>
        )}
        <button className="user" type="button" aria-label="Settings" onClick={() => setDialog("settings")}>
          <span className="user-initial" aria-hidden="true">{current.settings.displayName.slice(0, 1)}</span>
          <span className="user-text"><strong>{current.settings.displayName}</strong><span>Settings</span></span>
        </button>
      </aside>

      <main className="main">
        {!selected && view === "overview" && (
          <div className="page">
            <header className="greeting">
              <span className="meta">{today}</span>
              <h1 className="display">{hello}, {current.settings.displayName}.</h1>
              <p className="lede">
                Klara is handling {active.length} {active.length === 1 ? "case" : "cases"} for you.
                {needsYou.length > 0 && <> <strong>{needsYou.length === 1 ? "One thing needs" : `${needsYou.length} things need`} your decision.</strong></>}
              </p>
            </header>

            <div className="stack">
              <form className="composer" onSubmit={(event) => { event.preventDefault(); if (ask.trim()) void createFromText(ask, "describe"); }}>
                <textarea
                  rows={2}
                  aria-label="What do you need to get done?"
                  placeholder="What do you need to get done? For example: “I am moving to Berlin.”"
                  value={ask}
                  required
                  onChange={(event) => setAsk(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <div className="composer-bar">
                  <div className="composer-tools">
                    <button className="btn-tool" type="button" onClick={openScan}><Camera size={16} strokeWidth={1.8} aria-hidden="true" />Scan a letter</button>
                    <button className="btn-tool" type="button" onClick={openCall}><Mic size={16} strokeWidth={1.8} aria-hidden="true" />Call Klara</button>
                  </div>
                  <button className="btn-primary lg" type="submit">Ask Klara<span className="kbd-dark" aria-hidden="true">↵</span></button>
                </div>
              </form>
              <div className="chips">
                {GUIDED_CHOICES.map((choice) => (
                  <button key={choice} className="chip" type="button" onClick={() => setAsk(choice)}>{choice}</button>
                ))}
              </div>
            </div>

            <div className="split">
              <section className="panel" aria-labelledby="needs-you">
                <div className="panel-head"><h2 id="needs-you">Needs you</h2><span className="mono accent" style={{ fontSize: 11 }}>{needsYou.length}</span></div>
                {needsYou.length === 0 && <p className="empty">Nothing needs you right now.</p>}
                {needsYou.map((item, index) => (
                  <div key={item.id} className="panel-row">
                    <div className="row-text"><strong>{item.nextAction}</strong><span className="row-sub">{item.title} · {item.office}</span></div>
                    <button className={index === 0 ? "btn-accent" : "btn-quiet"} type="button" onClick={() => setOpenId(item.id)}>{index === 0 ? "Review" : "Open"}</button>
                  </div>
                ))}
              </section>
              <section className="panel" aria-labelledby="klara-log">
                <div className="panel-head"><h2 id="klara-log">Klara’s log</h2><button className="linkish" type="button" style={{ fontSize: 12.5 }} onClick={() => go("cases")}>All cases</button></div>
                {log.length === 0 && <p className="empty">No activity yet.</p>}
                {log.length > 0 && (
                  <div className="log">
                    {log.map((entry) => (
                      <div key={`${entry.caseId}-${entry.id}`} className="log-row">
                        <span className="t">{clock(entry.at)}</span>
                        <span className="k">{entry.caseTitle}</span>
                        <span>{entry.label} <span className="tag">· {entry.kind}</span></span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <section className="panel table" aria-label="Active cases">
              <div className="table-inner">
                <div className="table-row table-head" aria-hidden="true"><span>CASE</span><span>PROGRESS</span><span>NEXT STEP</span><span className="due">DUE</span></div>
                {active.length === 0 && <p className="empty">No active cases. Ask Klara or scan a letter to start one.</p>}
                {active.map((item) => {
                  const done = item.completedStepIds.length;
                  const total = item.checklist.length;
                  return (
                    <button key={item.id} className="table-row" type="button" onClick={() => setOpenId(item.id)}>
                      <span className="cell-stack"><strong>{item.title}</strong><span className="row-sub">{item.office}</span></span>
                      <span className="progress">
                        <span className="bar"><span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></span>
                        <span className="mono muted" style={{ fontSize: 11.5 }}>{done}/{total}</span>
                      </span>
                      <span style={{ color: "var(--text-2)" }}>{item.nextAction}</span>
                      <span className="due" style={item.date && item.date === soonest ? { color: "var(--accent)" } : undefined}>{monoDate(item.date) ?? "—"}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {!selected && view === "cases" && (
          <div className="page">
            <header className="greeting">
              <span className="meta">{current.cases.length} cases · {needsYou.length} need you</span>
              <h1 className="title">Cases</h1>
            </header>
            <div className="toolbar">
              <input aria-label="Search cases" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" />
              <select aria-label="Status" value={status} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">All statuses</option>
                <option value="action">Action needed</option>
                <option value="progress">In progress</option>
                <option value="waiting">Waiting</option>
                <option value="submitted">Submitted, awaiting confirmation</option>
                <option value="done">Completed</option>
              </select>
            </div>
            <section className="panel">
              {results.length === 0 && <p className="empty">No cases match.</p>}
              {results.map((item) => (
                <div key={item.id} className="case-line">
                  <button className="case-open" type="button" onClick={() => setOpenId(item.id)}>
                    <StatusMark mark={caseMark(item.status)} />
                    <span className="cell-stack"><strong>{item.title}</strong><span className="row-sub">{item.office}</span></span>
                  </button>
                  <span className={item.status === "action" ? "status-tag needs" : "status-tag"}>{STATUS_LABEL[item.status]}</span>
                  <div className="case-actions">
                    <button className="btn-quiet" type="button" onClick={() => commit(setStatus(current, item.id, "done"))}>Mark complete</button>
                    <button className="btn-danger" type="button" onClick={() => commit(deleteCase(current, item.id))}>Delete</button>
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}

        {!selected && view === "documents" && (
          <div className="page">
            <header className="greeting">
              <span className="meta">{documents.length} files</span>
              <h1 className="title">Vault</h1>
            </header>
            <section className="panel">
              {documents.length === 0 && <p className="empty">Original letters stay on each case. Attachments and approved exports appear here. Downloads do not change status.</p>}
              {documents.map((file) => (
                <div key={file.id} className="panel-row">
                  <div className="row-text"><strong>{file.name}</strong><button className="linkish row-sub" type="button" onClick={() => setOpenId(file.caseId)}>{file.caseTitle}</button></div>
                  <span className="status-tag">{file.role}</span>
                </div>
              ))}
            </section>
          </div>
        )}

        {selected && <CaseView key={selected.id} record={selected} snapshot={current} commit={commit} open={setOpenId} close={() => go("cases")} />}
      </main>

      <nav className="bottom-nav" aria-label="Primary mobile">
        <button type="button" aria-current={navCurrent("overview")} onClick={() => go("overview")}><House size={18} aria-hidden="true" />Home</button>
        <button type="button" aria-current={selected || view === "cases" ? "page" : undefined} onClick={() => go("cases")}><Folder size={18} aria-hidden="true" />Cases</button>
        <button type="button" onClick={() => setDialog("deadlines")}><CalendarDays size={18} aria-hidden="true" />Deadlines</button>
        <button type="button" aria-current={navCurrent("documents")} onClick={() => go("documents")}><Archive size={18} aria-hidden="true" />Vault</button>
      </nav>

      <dialog ref={dialogRef} onClose={() => setDialog(null)} onCancel={() => setDialog(null)}>
        {dialog === "scan" && (
          <form className="stack" onSubmit={(event) => { event.preventDefault(); void createFromText(draft, "scan"); }}>
            <h2>Scan a letter</h2>
            <p className="muted">Review the extracted text before saving. Image OCR stays pending until feature/intelligence accepts a consented page.</p>
            <label className="drop">Drop a text file or paste the letter
              <input type="file" accept="image/*,.pdf,.txt" onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 32 * 1024 * 1024) { setDraft("This file is larger than 32 MB."); return; }
                const text = await file.text();
                setPages([{ page: 1, text, source: file.type === "application/pdf" ? "pending" : "manual" }]);
                setDraft(text);
              }} />
            </label>
            {pages.map((page) => <p key={page.page} className="page-label">PAGE {page.page}: {page.source.toUpperCase()}</p>)}
            <textarea aria-label="Extracted text" rows={8} value={draft} onChange={(event) => setDraft(event.target.value)} required />
            <div className="spread">
              <button className="btn-quiet" type="button" onClick={() => { setDraft(PERMIT_LETTER); setPages([{ page: 1, text: PERMIT_LETTER, source: "selectable" }]); }}>Use the fictional permit letter</button>
              <button className="btn-primary" type="submit">Save case</button>
            </div>
          </form>
        )}
        {dialog === "task" && (
          <form className="stack" onSubmit={(event) => { event.preventDefault(); void createFromText(draft, "describe"); }}>
            <h2>Ask Klara</h2>
            <p className="muted">Describe what you need to get done. Klara turns it into a case.</p>
            <textarea aria-label="Task" rows={5} value={draft} onChange={(event) => setDraft(event.target.value)} required />
            <div className="spread">
              <button className="btn-quiet" type="button" onClick={async () => {
                const move = caseFromReviewedText("I am moving to Berlin", "describe");
                const vehicle = childCase(move, "vehicle");
                await commit(linkChild({ ...current, cases: [move, ...current.cases] }, move.id, vehicle));
                setDialog(null);
                setOpenId(move.id);
              }}>Start a Berlin move with a vehicle case</button>
              <button className="btn-primary" type="submit">Create case</button>
            </div>
          </form>
        )}
        {dialog === "call" && (
          <div className="stack">
            <h2>Call Klara</h2>
            <p className="mode-fixture">Local guided fallback. A hosted Mazed call opens only after feature/intelligence reports a live URL.</p>
            {GUIDED_CHOICES.map((choice) => (
              <button key={choice} className="btn-quiet choice" type="button" onClick={() => { setDraft(choice); setDialog("task"); }}>{choice}</button>
            ))}
            <button className="btn-primary" type="button" onClick={async () => {
              const availability = await voiceAvailability();
              setVoiceNote(`${availability.mode}: ${availability.reason}`);
            }}>Check pairing status</button>
            {voiceNote && <p className="mode-fixture">{voiceNote}</p>}
          </div>
        )}
        {dialog === "settings" && (
          <form className="stack" onSubmit={(event) => { event.preventDefault(); setDialog(null); }}>
            <h2>Settings</h2>
            <label className="field">Display name
              <input value={current.settings.displayName} onChange={(event) => commit({ ...current, settings: { ...current.settings, displayName: event.target.value } })} />
            </label>
            <div className="spread">
              <button className="btn-quiet" type="button" onClick={() => commit(restoreSeed(current))}>Restore seed data</button>
              <button className="btn-primary" type="submit">Close</button>
            </div>
          </form>
        )}
        {dialog === "deadlines" && (
          <div className="stack">
            <h2>Deadlines</h2>
            {dated.length === 0 && <p className="muted">No dated cases.</p>}
            {dated.map((item) => (
              <div key={item.id} className="rail-date">
                <span className="mono">{monoDate(item.date) ?? item.date}</span>
                <span><strong style={{ fontWeight: 500 }}>{item.title}</strong> <span className="muted">· {item.nextAction}</span></span>
              </div>
            ))}
            <button className="btn-primary" type="button" onClick={() => setDialog(null)}>Close</button>
          </div>
        )}
      </dialog>
    </div>
  );
}
