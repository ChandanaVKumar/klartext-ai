"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, ChevronRight, FileText, FolderOpen, LayoutDashboard } from "lucide-react";
import type { Snapshot } from "@/lib/domain";
import { STATUS_LABEL } from "@/lib/domain";
import { formatDayMonth } from "@/lib/ids";
import { PERMIT_LETTER } from "@/lib/app/seed";
import { loadSnapshot, saveSnapshot } from "@/lib/app/persist";
import { caseFromReviewedText, childCase, deleteCase, linkChild, restoreSeed, searchCases, setStatus } from "@/lib/app/state";
import { ProfileLedger } from "./ContextInterview";
import { searchServices } from "@/lib/service";
import { readLocalDocument, type ExtractedPage } from "@/lib/pdf-intake";
import { BerlinArt, Mark } from "./Artwork";
import { CaseView } from "./CaseView";

type View = "overview" | "cases" | "documents";

export function Workspace() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>("overview");
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setFilter] = useState("all");
  const [dialog, setDialog] = useState<"scan" | "task" | "call" | "settings" | "deadlines" | null>(null);
  const [draft, setDraft] = useState("");
  const [pages, setPages] = useState<ExtractedPage[]>([]);
  const [reading, setReading] = useState(false);
  const [intakeError, setIntakeError] = useState("");
  const intakeVersion = useRef(0);
  const [catalogueQuery, setCatalogueQuery] = useState("residence");
  const [catalogueHits, setCatalogueHits] = useState<{ id: string; titleDe: string; titleEn: string; mode: string }[]>([]);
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

  async function commit(next: Snapshot) {
    setSnapshot(next);
    queue.current = queue.current.catch(() => {}).then(() => saveSnapshot(next));
    await queue.current;
  }

  if (!snapshot) return <main className="frame">Loading cases…</main>;
  const current = snapshot;
  const active = current.cases.filter((item) => item.status !== "done");
  const selected = current.cases.find((item) => item.id === openId) ?? null;
  const results = searchCases(current.cases, query, status);
  const hour = new Date().getHours();
  const hello = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const documents = current.cases.flatMap((item) => item.files.map((file) => ({ ...file, caseTitle: item.title, caseId: item.id })));

  async function createFromText(entry: string) {
    const extracted = pages.map((page) => page.text).filter(Boolean).join("\n\n");
    const reviewedPages = entry === "scan" && draft === extracted ? pages : undefined;
    const record = caseFromReviewedText(draft, entry, reviewedPages);
    await commit({ ...current, cases: [record, ...current.cases] });
    setDialog(null);
    setOpenId(record.id);
    setView("cases");
    setDraft("");
  }

  return (
    <div className="shell">
      <header className="header">
        <button className="brand" type="button" onClick={() => { setView("overview"); setOpenId(null); }}>
          <Mark />
          <span className="word">Amtly</span>
        </button>
        <nav className="tabs" aria-label="Primary">
          <Tab id="overview" label="Overview" icon={<LayoutDashboard size={18} />} view={view} setView={setView} clear={() => setOpenId(null)} />
          <Tab id="cases" label="My cases" icon={<FolderOpen size={18} />} view={view} setView={setView} clear={() => setOpenId(null)} />
          <Tab id="documents" label="Documents" icon={<FileText size={18} />} view={view} setView={setView} clear={() => setOpenId(null)} />
        </nav>
        <div className="header-tools">
          <button className="icon-btn" type="button" aria-label="Deadlines" onClick={() => setDialog("deadlines")}><Bell size={18} /></button>
          <button className="avatar" type="button" aria-label="Settings" onClick={() => setDialog("settings")}>{current.settings.displayName.slice(0, 1)}</button>
        </div>
      </header>
      <main className="frame">
        {!selected && view === "overview" && (
          <>
            <section className="hero">
              <BerlinArt />
              <div className="hero-copy">
                <h1>{hello}, {current.settings.displayName}<span className="dot">.</span></h1>
                <p className="lede">What would you like to take care of today?</p>
                <div className="hero-actions">
                  <button className="btn-primary" type="button" onClick={() => { intakeVersion.current++; setReading(false); setIntakeError(""); setDraft(""); setPages([]); setDialog("scan"); }}>Scan a letter</button>
                  <button className="btn-secondary" type="button" onClick={() => { setDraft(""); setDialog("task"); }}>Describe a task</button>
                  <button className="btn-secondary" type="button" onClick={() => { setDialog("call"); }}>Call Amtly</button>
                </div>
              </div>
            </section>
            <section className="dashboard">
              <article className="card">
                <div className="card-head">
                  <h2>Active cases <span className="chip">{active.length}</span></h2>
                  <button className="linkish" type="button" onClick={() => setView("cases")}>View all</button>
                </div>
                {active.slice(0, 4).map((item) => (
                  <button key={item.id} className="case-row" type="button" onClick={() => setOpenId(item.id)}>
                    <span className={`tile ${item.kind}`} />
                    <span><strong>{item.title}</strong><p className="office">{item.office}</p></span>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </article>
              <article className="card">
                <div className="card-head">
                  <h2>Upcoming</h2>
                  <button className="linkish" type="button" onClick={() => setDialog("deadlines")}>View all deadlines</button>
                </div>
                {current.cases.filter((item) => item.date).map((item) => {
                  const tile = formatDayMonth(item.date);
                  return (
                    <button key={item.id} className="deadline-row" type="button" onClick={() => setOpenId(item.id)}>
                      <span className="date-tile"><strong>{tile?.day}</strong><span>{tile?.month}</span></span>
                      <span><strong>{item.nextAction}</strong><p className="office">{item.title}</p></span>
                    </button>
                  );
                })}
              </article>
            </section>
          </>
        )}
        {!selected && view === "cases" && (
          <section>
            <h2 className="section-title">My cases</h2>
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
            {results.map((item) => (
              <div key={item.id} className="case-row">
                <button type="button" onClick={() => setOpenId(item.id)}><strong>{item.title}</strong><p className="office">{item.office}</p></button>
                <span className="pill">{STATUS_LABEL[item.status]}</span>
                <button className="btn-quiet" type="button" onClick={() => commit(setStatus(current, item.id, "done"))}>Mark complete</button>
                <button className="btn-danger" type="button" onClick={() => commit(deleteCase(current, item.id))}>Delete</button>
              </div>
            ))}
          </section>
        )}
        {!selected && view === "documents" && (
          <section>
            <h2 className="section-title">Documents</h2>
            {documents.length === 0 && <p className="muted">Original letters stay on each case. Attachments and approved exports appear here. Downloads do not change status.</p>}
            {documents.map((file) => <p key={file.id}>{file.role}: {file.name} · {file.caseTitle}</p>)}
          </section>
        )}
        {selected && <CaseView key={selected.id} record={selected} snapshot={current} commit={commit} open={setOpenId} />}
      </main>
      <nav className="bottom-nav" aria-label="Primary mobile">
        <button type="button" className={view === "overview" ? "active" : ""} onClick={() => { setView("overview"); setOpenId(null); }}>Overview</button>
        <button type="button" className={view === "cases" ? "active" : ""} onClick={() => { setView("cases"); setOpenId(null); }}>My cases</button>
        <button type="button" className={view === "documents" ? "active" : ""} onClick={() => { setView("documents"); setOpenId(null); }}>Documents</button>
      </nav>
      <dialog ref={dialogRef} onClose={() => setDialog(null)} onCancel={() => setDialog(null)}>
        {dialog === "scan" && (
          <form className="stack" onSubmit={(event) => { event.preventDefault(); if (!reading) void createFromText("scan"); }}>
            <h2>Scan a letter</h2>
            <p>PDF text is extracted on this device. For photographed or scanned pages, type or paste the relevant text before saving.</p>
            <label className="drop">Choose a PDF, image or text file
              <input type="file" accept="image/*,.pdf,.txt" disabled={reading} onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                const version = ++intakeVersion.current;
                setReading(true);
                setIntakeError("");
                setDraft("");
                setPages([]);
                try {
                  const extracted = await readLocalDocument(file);
                  if (version !== intakeVersion.current) return;
                  setPages(extracted);
                  setDraft(extracted.map((page) => page.text).filter(Boolean).join("\n\n"));
                  if (extracted.some((page) => page.source === "pending")) {
                    setIntakeError("Some pages have no selectable text. Add their text manually.");
                  }
                } catch (error) {
                  if (version === intakeVersion.current) {
                    setIntakeError(error instanceof Error ? error.message : "Could not read the file.");
                  }
                } finally {
                  if (version === intakeVersion.current) setReading(false);
                }
              }} />
            </label>
            {reading && <p role="status">Reading locally…</p>}
            {intakeError && <p role="alert">{intakeError}</p>}
            {pages.map((page) => <p key={page.page} className="page-label">Page {page.page}: {page.source}</p>)}
            <textarea aria-label="Extracted text" disabled={reading} rows={8} value={draft} onChange={(event) => setDraft(event.target.value)} required />
            <div className="row">
              <button className="btn-quiet" type="button" disabled={reading} onClick={() => { setIntakeError(""); setDraft(PERMIT_LETTER); setPages([{ page: 1, text: PERMIT_LETTER, source: "selectable" }]); }}>Use the fictional permit letter</button>
              <button className="btn-primary" type="submit" disabled={reading}>Save case</button>
            </div>
          </form>
        )}
        {dialog === "task" && (
          <form className="stack" onSubmit={(event) => { event.preventDefault(); void createFromText("describe"); }}>
            <h2>Describe a task</h2>
            <textarea aria-label="Task" rows={5} value={draft} onChange={(event) => setDraft(event.target.value)} required />
            <label className="field">Catalogue
              <input aria-label="Search services" value={catalogueQuery} onChange={(event) => setCatalogueQuery(event.target.value)} />
            </label>
            <button className="btn-quiet" type="button" onClick={() => {
              setCatalogueHits(searchServices(catalogueQuery).map((item) => ({ ...item, mode: "local index" })));
            }}>Search the catalogue</button>
            {catalogueHits.map((item) => (
              <button key={item.id} className="btn-quiet" type="button" onClick={() => setDraft(item.titleEn)}>
                {item.mode}: {item.titleDe}
              </button>
            ))}
            <button className="btn-quiet" type="button" onClick={async () => {
              const move = caseFromReviewedText("I am moving to Berlin", "describe");
              const vehicle = childCase(move, "vehicle");
              await commit(linkChild({ ...current, cases: [move, ...current.cases] }, move.id, vehicle));
              setDialog(null);
              setOpenId(move.id);
            }}>Start a Berlin move with a vehicle case</button>
            <button className="btn-primary" type="submit">Create case</button>
          </form>
        )}
        {dialog === "call" && (
          <div className="stack">
            <h2>Call Amtly</h2>
            <p className="kicker">Powered by Mazed Percept-1</p>
            <h3>A conversation with eyes on the letter</h3>
            <p>Talk through a move, a business or a vehicle task. Turn on camera or share a selected screen to discuss a fictional letter together.</p>
            <p className="banner">Microphone and any shared video go directly to Mazed. Local PDF privacy protection does not mask a live video feed. Use a sample or cover personal details first.</p>
            <a className="btn-primary" href="http://127.0.0.1:4190/?context=letter" target="_blank" rel="noreferrer">Open voice & visual assistant ↗</a>
            <p className="muted">English · Two minutes per call · No automatic restart · Requires the local voice companion. No Grok request is made.</p>
          </div>
        )}
        {dialog === "settings" && (
          <form className="stack" onSubmit={(event) => { event.preventDefault(); setDialog(null); }}>
            <h2>Settings</h2>
            <p>Cases are saved in this browser profile. Use fictional data in the shared demo. Delete a case to remove its saved content.</p>
            <label className="field">Display name
              <input value={current.settings.displayName} onChange={(event) => commit({ ...current, settings: { ...current.settings, displayName: event.target.value } })} />
            </label>
            <ProfileLedger snapshot={current} commit={commit} />
            <button className="btn-quiet" type="button" onClick={() => commit(restoreSeed(current))}>Restore seed data</button>
            <button className="btn-primary" type="submit">Close</button>
          </form>
        )}
        {dialog === "deadlines" && (
          <div className="stack">
            <h2>Deadlines</h2>
            {current.cases.filter((item) => item.date).map((item) => <p key={item.id}>{item.date} · {item.title} · {item.nextAction}</p>)}
            <button className="btn-primary" type="button" onClick={() => setDialog(null)}>Close</button>
          </div>
        )}
      </dialog>
      </div>
  );
}

function Tab({ id, label, icon, view, setView, clear }: { id: View; label: string; icon: React.ReactNode; view: View; setView: (view: View) => void; clear: () => void }) {
  return (
    <button className={view === id ? "tab active" : "tab"} type="button" onClick={() => { setView(id); clear(); }}>
      {icon}
      <strong>{label}</strong>
    </button>
  );
}
