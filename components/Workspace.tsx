"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArrowRight, CalendarDays, Camera, FileText, Folder, House, Inbox, Phone, Search, Sparkles } from "lucide-react";
import type { CaseRecord, CaseStatus, Snapshot } from "@/lib/domain";
import { STATUS_LABEL } from "@/lib/domain";
import { PERMIT_LETTER } from "@/lib/app/seed";
import { loadSnapshot, saveSnapshot } from "@/lib/app/persist";
import { caseFromReviewedText, childCase, deleteCase, linkChild, restoreSeed, searchCases, setStatus } from "@/lib/app/state";
import { searchServices } from "@/lib/service";
import { readLocalDocument, type ExtractedPage } from "@/lib/pdf-intake";
import { ProfileLedger } from "./ContextInterview";
import { Mark } from "./Artwork";
import { CaseView, CASE_TABS, type CaseTab } from "./CaseView";
import { Modal } from "./Modal";
import { VoiceCall, type Phase } from "./VoiceCall";
import { DropZone, Empty, PanelHead, StatusMark, Toasts, caseMark, clock, daysUntil, monoDate, relativeDays, type Toast } from "./ui";

/* ---------- Routing: the URL hash is the source of truth, so back, forward and refresh work ---------- */

type Route =
  | { name: "home" }
  | { name: "cases" }
  | { name: "deadlines" }
  | { name: "vault" }
  | { name: "case"; id: string; tab: CaseTab };

function parseRoute(hash: string): Route {
  const [name, id, tab] = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (name === "cases" || name === "deadlines" || name === "vault") return { name };
  if (name === "case" && id) return { name: "case", id, tab: (CASE_TABS as readonly string[]).includes(tab) ? (tab as CaseTab) : "plan" };
  return { name: "home" };
}

function routeHash(route: Route): string {
  if (route.name === "case") return `#/case/${encodeURIComponent(route.id)}${route.tab === "plan" ? "" : `/${route.tab}`}`;
  return route.name === "home" ? "#/" : `#/${route.name}`;
}

const PAGE_TITLE: Record<Route["name"], string> = { home: "Home", cases: "Cases", deadlines: "Deadlines", vault: "Vault", case: "Case" };

type DialogName = "scan" | "task" | "call" | "settings";

const GUIDED_CHOICES = ["I am moving to Berlin", "I want to open a café in Berlin", "Renew my German passport in Dresden", "Wohngeld change"];
const LOG_ROWS = 6;
const CATALOGUE_HITS = 6;

export function Workspace() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [route, setRoute] = useState<Route>({ name: "home" });
  const [query, setQuery] = useState("");
  const [status, setFilter] = useState("all");
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [draft, setDraft] = useState("");
  const [ask, setAsk] = useState("");
  const [pages, setPages] = useState<ExtractedPage[]>([]);
  const [reading, setReading] = useState(false);
  const [intakeError, setIntakeError] = useState("");
  const intakeVersion = useRef(0);
  const [catalogueQuery, setCatalogueQuery] = useState("residence");
  const [callPhase, setCallPhase] = useState<Phase>("idle");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const queue = useRef(Promise.resolve());
  const latest = useRef<Snapshot | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void loadSnapshot().then((loaded) => { latest.current = loaded; setSnapshot(loaded); });
  }, []);

  useEffect(() => {
    const sync = () => setRoute(parseRoute(window.location.hash));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const routeKey = route.name === "case" ? `case:${route.id}` : route.name;
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [routeKey]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setDraft("");
        setDialog((open) => open ?? "task");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((items) => items.filter((item) => item.id !== id)), []);
  const notify = useCallback((message: string, action?: Toast["action"]) => {
    const id = ++toastId.current;
    setToasts((items) => [...items.slice(-2), { id, message, action }]);
  }, []);

  const commit = useCallback(async (next: Snapshot) => {
    latest.current = next;
    setSnapshot(next);
    queue.current = queue.current.catch(() => {}).then(() => saveSnapshot(next));
    await queue.current;
  }, []);

  const catalogueHits = useMemo(
    () => (catalogueQuery.trim().length < 2 ? [] : searchServices(catalogueQuery).slice(0, CATALOGUE_HITS)),
    [catalogueQuery],
  );

  const selected = snapshot && route.name === "case" ? snapshot.cases.find((item) => item.id === route.id) ?? null : null;

  useEffect(() => {
    const name = route.name === "case" ? selected?.title ?? "Case" : PAGE_TITLE[route.name];
    document.title = `${name} · Klartext`;
  }, [route.name, selected?.title]);

  function go(next: Route) {
    const hash = routeHash(next);
    if (window.location.hash === hash || (hash === "#/" && !window.location.hash)) setRoute(next);
    else window.location.hash = hash;
  }

  function openCase(id: string, tab: CaseTab = "plan") {
    go({ name: "case", id, tab });
  }

  function openScan() {
    intakeVersion.current++;
    setReading(false);
    setIntakeError("");
    setDraft("");
    setPages([]);
    setDialog("scan");
  }

  function openTask(text = "") {
    setDraft(text);
    setDialog("task");
  }

  if (!snapshot) {
    return (
      <div className="app">
        <div className="page-loading" role="status"><span className="spinner" aria-hidden="true" />Loading your cases…</div>
      </div>
    );
  }

  const current = snapshot;
  const active = current.cases.filter((item) => item.status !== "done");
  const needsYou = active.filter((item) => item.status === "action");
  const dated = current.cases
    .filter((item) => item.date && item.status !== "done")
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  const results = searchCases(current.cases, query, status);
  const now = new Date();
  const hour = now.getHours();
  const hello = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const today = `${now.toLocaleDateString("en-GB", { weekday: "long" })} · ${now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`;
  const documents = current.cases.flatMap((item) => item.files.map((file) => ({ ...file, caseTitle: item.title, caseId: item.id })));
  const soonest = dated[0];
  const log = current.cases
    .flatMap((item) => item.activity.map((entry) => ({ ...entry, caseTitle: item.title, caseId: item.id })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, LOG_ROWS);

  async function createFromText(text: string, entry: "scan" | "describe") {
    const extracted = pages.map((page) => page.text).filter(Boolean).join("\n\n");
    const reviewedPages = entry === "scan" && text === extracted ? pages : undefined;
    const record = caseFromReviewedText(text, entry, reviewedPages);
    await commit({ ...current, cases: [record, ...current.cases] });
    setDialog(null);
    setDraft("");
    setAsk("");
    openCase(record.id);
    notify(`Case created: ${record.title}`);
  }

  async function readScan(file: File) {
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
      if (version === intakeVersion.current) setIntakeError(error instanceof Error ? error.message : "Could not read the file.");
    } finally {
      if (version === intakeVersion.current) setReading(false);
    }
  }

  async function removeCase(record: CaseRecord) {
    const before = current;
    const after = deleteCase(before, record.id);
    await commit(after);
    if (route.name === "case" && route.id === record.id) go({ name: "cases" });
    notify(`Deleted “${record.title}”`, {
      label: "Undo",
      run: () => {
        const latestSnapshot = latest.current ?? after;
        void commit(latestSnapshot === after ? before : { ...latestSnapshot, cases: [record, ...latestSnapshot.cases] });
      },
    });
  }

  async function completeCase(record: CaseRecord) {
    const previous: CaseStatus = record.status;
    await commit(setStatus(current, record.id, "done"));
    notify(`Marked complete: ${record.title}`, {
      label: "Undo",
      run: () => { if (latest.current) void commit(setStatus(latest.current, record.id, previous)); },
    });
  }

  async function reopenCase(record: CaseRecord) {
    await commit(setStatus(current, record.id, "progress"));
    notify(`Reopened: ${record.title}`);
  }

  const isActive = (name: Route["name"]) => (route.name === name ? "page" : undefined);
  const casesActive = route.name === "cases" || route.name === "case" ? "page" : undefined;

  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <button className="brand" type="button" onClick={() => go({ name: "home" })} aria-label="Klartext home">
          <Mark />
          <span className="brand-word">Klartext</span>
        </button>
        <button className="ask-btn" type="button" onClick={() => openTask()}>
          <span className="ask-btn-label"><span className="avatar-k" aria-hidden="true">K</span>Ask Klara</span>
          <span className="kbd" aria-hidden="true">⌘K</span>
        </button>
        <nav className="side-nav" aria-label="Primary">
          <button className="side-link" type="button" aria-current={isActive("home")} onClick={() => go({ name: "home" })}>
            <House size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Home</span>
          </button>
          <button className="side-link" type="button" aria-current={casesActive} onClick={() => go({ name: "cases" })}>
            <Folder size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Cases</span><span className="side-count">{active.length}</span>
          </button>
          <button className="side-link" type="button" aria-current={isActive("deadlines")} onClick={() => go({ name: "deadlines" })}>
            <CalendarDays size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Deadlines</span><span className="side-count">{dated.length}</span>
          </button>
          <button className="side-link" type="button" aria-current={isActive("vault")} onClick={() => go({ name: "vault" })}>
            <Archive size={17} strokeWidth={1.8} aria-hidden="true" /><span className="grow">Vault</span><span className="side-count">{documents.length}</span>
          </button>
        </nav>
        {active.length > 0 && (
          <div className="side-cases">
            <span className="side-label">Active cases</span>
            {active.map((item) => (
              <button key={item.id} className="side-link" type="button" title={item.title} aria-current={selected?.id === item.id ? "page" : undefined} onClick={() => openCase(item.id)}>
                <span className={item.status === "action" ? "dot dot-accent" : "dot"} aria-hidden="true" />
                <span className="grow">{item.title}</span>
              </button>
            ))}
          </div>
        )}
        <button className="user" type="button" aria-label="Settings" onClick={() => setDialog("settings")}>
          <span className="user-initial" aria-hidden="true">{(current.settings.displayName || "?").slice(0, 1).toUpperCase()}</span>
          <span className="user-text"><strong>{current.settings.displayName || "Your name"}</strong><span>Settings &amp; privacy</span></span>
        </button>
      </aside>

      <main className="main" id="main" tabIndex={-1}>
        <div className="view" key={routeKey}>
          {route.name === "home" && (
            <div className="page">
              <header className="greeting">
                <span className="meta">{today}</span>
                <h1 className="display">{hello}, {current.settings.displayName || "there"}.</h1>
                <p className="lede">
                  Klara is handling {active.length} {active.length === 1 ? "case" : "cases"} for you.
                  {needsYou.length > 0 && <> <strong>{needsYou.length === 1 ? "One thing needs" : `${needsYou.length} things need`} your decision.</strong></>}
                </p>
              </header>

              <div className="stack">
                <form className="composer" onSubmit={(event) => { event.preventDefault(); if (ask.trim()) void createFromText(ask, "describe"); }}>
                  <label className="sr-only" htmlFor="composer">What do you need to get done?</label>
                  <textarea
                    id="composer"
                    ref={composer}
                    rows={2}
                    placeholder="What do you need to get done? For example: “I am moving to Berlin.”"
                    value={ask}
                    onChange={(event) => setAsk(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
                  />
                  <div className="composer-bar">
                    <div className="composer-tools">
                      <button className="btn-tool" type="button" onClick={openScan}><Camera size={16} strokeWidth={1.8} aria-hidden="true" />Scan a letter</button>
                      <button className="btn-tool" type="button" onClick={() => setDialog("call")}><Phone size={16} strokeWidth={1.8} aria-hidden="true" />Call Klara</button>
                    </div>
                    <button className="btn-primary lg" type="submit" disabled={!ask.trim()}>Ask Klara<span className="kbd-dark" aria-hidden="true">↵</span></button>
                  </div>
                </form>
                <div className="chips" aria-label="Suggestions">
                  {GUIDED_CHOICES.map((choice) => (
                    <button key={choice} className="chip" type="button" onClick={() => { setAsk(choice); composer.current?.focus(); }}>{choice}</button>
                  ))}
                </div>
              </div>

              <div className="stats">
                <button className="stat" type="button" onClick={() => go({ name: "cases" })}>
                  <span className="stat-label">Active cases</span>
                  <span className="stat-value">{active.length}</span>
                  <span className="stat-sub">{current.cases.length - active.length} completed</span>
                </button>
                <button className={needsYou.length ? "stat stat-attention" : "stat"} type="button" onClick={() => (needsYou[0] ? openCase(needsYou[0].id) : go({ name: "cases" }))}>
                  <span className="stat-label">Needs you</span>
                  <span className="stat-value">{needsYou.length}</span>
                  <span className="stat-sub">{needsYou.length ? "Decisions waiting" : "All clear"}</span>
                </button>
                <button className="stat" type="button" onClick={() => go({ name: "deadlines" })}>
                  <span className="stat-label">Next deadline</span>
                  <span className="stat-value">{monoDate(soonest?.date) ?? "—"}</span>
                  <span className="stat-sub">{soonest ? relativeDays(daysUntil(soonest.date)) : "Nothing scheduled"}</span>
                </button>
                <button className="stat" type="button" onClick={() => go({ name: "vault" })}>
                  <span className="stat-label">Vault</span>
                  <span className="stat-value">{documents.length}</span>
                  <span className="stat-sub">{documents.length === 1 ? "file" : "files"} across cases</span>
                </button>
              </div>

              <div className="split">
                <section className="panel" aria-labelledby="needs-you">
                  <PanelHead id="needs-you" title="Needs you" aside={<span className="count-badge accent">{needsYou.length}</span>} />
                  {needsYou.length === 0 && <Empty title="Nothing needs you right now">Klara will flag decisions here.</Empty>}
                  {needsYou.map((item, index) => (
                    <div key={item.id} className="panel-row">
                      <div className="row-text"><strong>{item.nextAction}</strong><span className="row-sub">{item.title} · {item.office}</span></div>
                      <button className={index === 0 ? "btn-accent" : "btn-quiet"} type="button" onClick={() => openCase(item.id)}>{index === 0 ? "Review" : "Open"}</button>
                    </div>
                  ))}
                </section>
                <section className="panel" aria-labelledby="klara-log">
                  <PanelHead id="klara-log" title="Klara’s log" aside={<span className="meta">Latest {log.length}</span>} />
                  {log.length === 0 && <Empty title="No activity yet" />}
                  {log.length > 0 && (
                    <ol className="log">
                      {log.map((entry) => (
                        <li key={`${entry.caseId}-${entry.id}`}>
                          <button className="log-row" type="button" onClick={() => openCase(entry.caseId, "activity")}>
                            <span className="t">{clock(entry.at)}</span>
                            <span className="k">{entry.caseTitle}</span>
                            <span className="l">{entry.label} <span className="tag">· {entry.kind}</span></span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>

              <section className="panel table" aria-labelledby="active-table">
                <PanelHead id="active-table" title="Active cases" aside={<button className="link-btn" type="button" onClick={() => go({ name: "cases" })}>All cases<ArrowRight size={14} aria-hidden="true" /></button>} />
                {active.length === 0 ? (
                  <Empty icon={<Inbox size={20} />} title="No active cases">Ask Klara or scan a letter to start one.</Empty>
                ) : (
                  <div className="table-scroll">
                    <div className="table-inner">
                      <div className="table-row table-head" aria-hidden="true"><span>CASE</span><span>PROGRESS</span><span>NEXT STEP</span><span className="due">DUE</span></div>
                      {active.map((item) => {
                        const done = item.completedStepIds.length;
                        const total = item.checklist.length;
                        return (
                          <button key={item.id} className="table-row" type="button" onClick={() => openCase(item.id)}>
                            <span className="cell-case"><StatusMark mark={caseMark(item.status)} /><span className="cell-stack"><strong>{item.title}</strong><span className="row-sub">{item.office}</span></span></span>
                            <span className="progress">
                              <span className="bar"><span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></span>
                              <span className="mono muted small">{done}/{total}</span>
                            </span>
                            <span className="cell-next">{item.nextAction}</span>
                            <span className={item.date && item.id === soonest?.id ? "due accent" : "due"}>{monoDate(item.date) ?? "—"}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {route.name === "cases" && (
            <div className="page">
              <header className="page-head">
                <div className="greeting">
                  <span className="meta">{current.cases.length} cases · {needsYou.length} need you</span>
                  <h1 className="title">Cases</h1>
                </div>
                <div className="page-actions">
                  <button className="btn-quiet" type="button" onClick={openScan}><Camera size={16} aria-hidden="true" />Scan a letter</button>
                  <button className="btn-primary" type="button" onClick={() => openTask()}><Sparkles size={16} aria-hidden="true" />New case</button>
                </div>
              </header>
              <div className="toolbar">
                <label className="search">
                  <Search size={16} aria-hidden="true" />
                  <input aria-label="Search cases" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title, office, reference or city" />
                </label>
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
                {results.length === 0 && (
                  <Empty icon={<Search size={20} />} title={current.cases.length ? "No cases match" : "No cases yet"}>
                    {current.cases.length ? <button className="link-btn" type="button" onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</button> : "Ask Klara or scan a letter to start one."}
                  </Empty>
                )}
                {results.map((item) => (
                  <div key={item.id} className="case-line">
                    <button className="case-open" type="button" onClick={() => openCase(item.id)}>
                      <StatusMark mark={caseMark(item.status)} />
                      <span className="cell-stack"><strong>{item.title}</strong><span className="row-sub">{item.office}</span></span>
                    </button>
                    {item.date && <span className="status-tag">{monoDate(item.date)}</span>}
                    <span className={item.status === "action" ? "status-tag needs" : "status-tag"}>{STATUS_LABEL[item.status]}</span>
                    <div className="case-actions">
                      {item.status === "done"
                        ? <button className="btn-quiet sm" type="button" onClick={() => reopenCase(item)}>Reopen</button>
                        : <button className="btn-quiet sm" type="button" onClick={() => completeCase(item)}>Mark complete</button>}
                      <button className="btn-danger sm" type="button" onClick={() => removeCase(item)}>Delete</button>
                    </div>
                  </div>
                ))}
              </section>
            </div>
          )}

          {route.name === "deadlines" && (
            <div className="page">
              <header className="greeting">
                <span className="meta">{dated.length} open {dated.length === 1 ? "deadline" : "deadlines"}</span>
                <h1 className="title">Deadlines</h1>
              </header>
              <section className="panel">
                {dated.length === 0 && <Empty icon={<CalendarDays size={20} />} title="No deadlines">Dates found in your letters appear here.</Empty>}
                {dated.map((item) => {
                  const days = daysUntil(item.date);
                  const urgent = days !== undefined && days <= 7;
                  return (
                    <button key={item.id} className="deadline-row" type="button" onClick={() => openCase(item.id)}>
                      <span className={urgent ? "date-block urgent" : "date-block"}>
                        <span className="date-day">{monoDate(item.date)?.slice(0, 2)}</span>
                        <span className="date-month">{monoDate(item.date)?.slice(3)}</span>
                      </span>
                      <span className="cell-stack"><strong>{item.nextAction}</strong><span className="row-sub">{item.title} · {item.office}</span></span>
                      <span className={urgent ? "status-tag needs" : "status-tag"}>{relativeDays(days)}</span>
                    </button>
                  );
                })}
              </section>
            </div>
          )}

          {route.name === "vault" && (
            <div className="page">
              <header className="greeting">
                <span className="meta">{documents.length} {documents.length === 1 ? "file" : "files"}</span>
                <h1 className="title">Vault</h1>
                <p className="lede small-lede">Attachments and approved exports from every case. Original letters stay on each case. Downloads do not change status.</p>
              </header>
              <section className="panel">
                {documents.length === 0 && <Empty icon={<Archive size={20} />} title="The vault is empty">Files you attach to a case appear here.</Empty>}
                {documents.map((file) => (
                  <div key={file.id} className="panel-row">
                    <FileText size={18} className="faint" aria-hidden="true" />
                    <div className="row-text"><strong>{file.name}</strong><button className="link-btn row-sub" type="button" onClick={() => openCase(file.caseId)}>{file.caseTitle}</button></div>
                    <span className="status-tag">{file.copiedFrom ? "copied" : file.role}</span>
                  </div>
                ))}
              </section>
            </div>
          )}

          {route.name === "case" && selected && (
            <CaseView
              key={selected.id}
              record={selected}
              snapshot={current}
              commit={commit}
              open={(id) => openCase(id)}
              close={() => go({ name: "cases" })}
              tab={route.tab}
              onTab={(tab) => go({ name: "case", id: selected.id, tab })}
              onComplete={() => (selected.status === "done" ? reopenCase(selected) : completeCase(selected))}
              onDelete={() => removeCase(selected)}
              notify={notify}
            />
          )}
          {route.name === "case" && !selected && (
            <div className="page">
              <Empty icon={<Folder size={20} />} title="This case no longer exists">
                It may have been deleted. <button className="link-btn" type="button" onClick={() => go({ name: "cases" })}>Back to cases</button>
              </Empty>
            </div>
          )}
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Primary mobile">
        <button type="button" aria-current={isActive("home")} onClick={() => go({ name: "home" })}><House size={18} aria-hidden="true" />Home</button>
        <button type="button" aria-current={casesActive} onClick={() => go({ name: "cases" })}><Folder size={18} aria-hidden="true" />Cases</button>
        <button type="button" aria-current={isActive("deadlines")} onClick={() => go({ name: "deadlines" })}><CalendarDays size={18} aria-hidden="true" />Deadlines</button>
        <button type="button" aria-current={isActive("vault")} onClick={() => go({ name: "vault" })}><Archive size={18} aria-hidden="true" />Vault</button>
      </nav>

      <Modal open={dialog === "scan"} title="Scan a letter" subtitle="PDF text is extracted on this device. For photographed or scanned pages, type or paste the relevant text before saving." onClose={() => setDialog(null)}>
        <form className="stack" onSubmit={(event) => { event.preventDefault(); if (!reading && draft.trim()) void createFromText(draft, "scan"); }}>
          <DropZone label="Choose a PDF, image or text file" hint="or drag it here · up to 32 MB" accept="image/*,.pdf,.txt" disabled={reading} onFile={(file) => void readScan(file)} />
          {reading && <p className="status-line" role="status"><span className="spinner" aria-hidden="true" />Reading locally…</p>}
          {intakeError && <p className="error" role="alert">{intakeError}</p>}
          {pages.length > 0 && <div className="page-tags">{pages.map((page) => <span key={page.page} className="page-label">Page {page.page}: {page.source}</span>)}</div>}
          <label className="field">Extracted text
            <textarea aria-label="Extracted text" disabled={reading} rows={8} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="The letter's text appears here. Review and correct it before saving." required />
          </label>
          <div className="modal-actions">
            <button className="btn-quiet" type="button" disabled={reading} onClick={() => { setIntakeError(""); setDraft(PERMIT_LETTER); setPages([{ page: 1, text: PERMIT_LETTER, source: "selectable" }]); }}>Use the fictional permit letter</button>
            <button className="btn-primary" type="submit" disabled={reading || !draft.trim()}>Save case</button>
          </div>
        </form>
      </Modal>

      <Modal open={dialog === "task"} title="Ask Klara" subtitle="Describe what you need to get done. Klara turns it into a case with steps and official sources." onClose={() => setDialog(null)}>
        <form className="stack" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) void createFromText(draft, "describe"); }}>
          <label className="field">Task
            <textarea aria-label="Task" rows={4} value={draft} autoFocus onChange={(event) => setDraft(event.target.value)} placeholder="For example: I want to open a café in Berlin." required />
          </label>
          <details className="disclosure catalogue">
            <summary>Browse official services</summary>
            <label className="search">
              <Search size={16} aria-hidden="true" />
              <input aria-label="Search services" type="search" value={catalogueQuery} onChange={(event) => setCatalogueQuery(event.target.value)} placeholder="Search the federal catalogue" />
            </label>
            {catalogueQuery.trim().length >= 2 && catalogueHits.length === 0 && <p className="muted small">No services match “{catalogueQuery}”.</p>}
            {catalogueHits.length > 0 && (
              <ul className="hits">
                {catalogueHits.map((item) => (
                  <li key={item.id}>
                    <button className="hit" type="button" onClick={() => setDraft(item.titleEn)}>
                      <span className="cell-stack"><strong>{item.titleEn}</strong><span className="row-sub">{item.titleDe}</span></span>
                      <span className="status-tag">local index</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </details>
          <div className="modal-actions">
            <button className="btn-quiet" type="button" onClick={async () => {
              const move = caseFromReviewedText("I am moving to Berlin", "describe");
              const vehicle = childCase(move, "vehicle");
              await commit(linkChild({ ...current, cases: [move, ...current.cases] }, move.id, vehicle));
              setDialog(null);
              openCase(move.id);
              notify("Case created: Berlin move with a linked vehicle case");
            }}>Start a Berlin move with a vehicle case</button>
            <button className="btn-primary" type="submit" disabled={!draft.trim()}>Create case</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={dialog === "call"}
        title="Call Klara"
        subtitle="A conversation with eyes on the letter. Powered by Mazed Percept-1."
        onClose={() => setDialog(null)}
        dismissible={callPhase === "idle"}
        size="lg"
      >
        <div className="stack">
          <p className="prose">Talk through a move, a business or a vehicle task. Turn on camera or share a selected screen to discuss a fictional letter together.</p>
          <p className="banner">Microphone and any shared video go directly to Mazed. Local PDF privacy protection does not mask a live video feed. Use a sample or cover personal details first.</p>
          <VoiceCall context="letter" onPhaseChange={setCallPhase} />
          <p className="muted small">Want something to show? Open the <a href="/samples/tk-letter-viewer.html" target="_blank" rel="noreferrer">fictional TK letter</a> in another tab and share it. No Grok request is made.</p>
        </div>
      </Modal>

      <Modal open={dialog === "settings"} title="Settings & privacy" subtitle="Cases are saved in this browser profile. Use fictional data in the shared demo. Delete a case to remove its saved content." onClose={() => setDialog(null)} size="lg">
        <form className="stack" onSubmit={(event) => { event.preventDefault(); setDialog(null); }}>
          <label className="field">Display name
            <input value={current.settings.displayName} onChange={(event) => commit({ ...current, settings: { ...current.settings, displayName: event.target.value } })} />
          </label>
          <ProfileLedger snapshot={current} commit={commit} />
          <div className="modal-actions">
            <button className="btn-quiet" type="button" onClick={async () => { await commit(restoreSeed(current)); notify("Sample cases restored"); }}>Restore seed data</button>
            <button className="btn-primary" type="submit">Done</button>
          </div>
        </form>
      </Modal>

      <Toasts items={toasts} dismiss={dismissToast} />
    </div>
  );
}
