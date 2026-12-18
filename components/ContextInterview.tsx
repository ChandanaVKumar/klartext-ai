"use client";

import { useState } from "react";
import type { CaseRecord, Snapshot } from "@/lib/domain";
import { answerInterview, answersFor, contextFor, forgetProfile, nextInterviewQuestion, questionsFor, recommendationsFor, savedSuggestion } from "@/lib/interview";

export function ContextInterview({ record, snapshot, commit }: { record: CaseRecord; snapshot: Snapshot; commit: (next: Snapshot) => Promise<void> }) {
  const [remember, setRemember] = useState(false);
  const [editing, setEditing] = useState<string>();
  if (!contextFor(record)) return null;
  const questions = questionsFor(record);
  const question = questions.find(q => q.key === editing) ?? nextInterviewQuestion(record);
  const answers = answersFor(record);
  const suggestion = question && savedSuggestion(snapshot, question);
  const submit = async (value: string) => {
    if (!question) return;
    await commit(answerInterview(snapshot, record.id, question.key, value, remember && snapshot.settings.profileReuse, record.revision));
    setEditing(undefined); setRemember(false);
  };
  return <section className="card context-card" aria-label="Context interview">
    <div className="spread"><p className="kicker">A plan for your situation</p><span className="pill">{contextFor(record) === "formation" ? "Business" : contextFor(record) === "move" ? "Moving home" : "Vehicle"}</span></div>
    <p className="muted">{Object.keys(answers).length} confirmed answers · Saved on this device. Nothing in this interview is sent to AI.</p>
    {question ? <div key={question.key} className="interview-question">
      <h3>{question.prompt}</h3><p>{question.why}</p>
      {suggestion && <div className="banner">Your saved answer: <strong>{suggestion.value}</strong> · Confirmed {suggestion.confirmedAt.slice(0, 10)}. Is it still correct? <button className="btn-quiet" type="button" onClick={() => submit(suggestion.value)}>Use this answer</button></div>}
      <div className="interview-options">{question.options.map(option => <button className="btn-quiet" type="button" key={option.value} onClick={() => submit(option.value)}>{option.label}</button>)}</div>
      {question.reusable && snapshot.settings.profileReuse && <label className="row"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /> Remember this answer for future cases</label>}
    </div> : <h3>Your context check is complete</h3>}
    {Object.keys(answers).length > 0 && <details className="disclosure"><summary>Review or correct answers</summary>{questions.filter(q => answers[q.key]).map(q => <div className="spread" key={q.key}><span>{q.prompt} <strong>{answers[q.key]}</strong></span><button className="btn-quiet" type="button" onClick={() => setEditing(q.key)}>Change</button></div>)}<p className="muted">Changing an earlier answer clears later answers, checklist confirmations and export approval.</p></details>}
    <div className="recommendations">{recommendationsFor(record).map(item => <article key={item.title}><h4>{item.title}</h4><p>{item.detail}</p><a href={item.url} target="_blank" rel="noreferrer">Official guidance ↗</a></article>)}</div>
    {!record.city && <p className="banner">Choose your municipality in the case sidebar before following local steps. Unlisted cities use the federal portal and require a local check.</p>}
  </section>;
}

export function ProfileLedger({ snapshot, commit }: { snapshot: Snapshot; commit: (next: Snapshot) => Promise<void> }) {
  return <section className="card">
    <h3>Your reusable facts</h3>
    <p>Only answers you choose to remember appear here. They are stored in this browser, unencrypted, and are never silently treated as current.</p>
    <label className="row"><input type="checkbox" checked={snapshot.settings.profileReuse} onChange={e => commit({ ...snapshot, settings: { ...snapshot.settings, profileReuse: e.target.checked } })} /> Offer saved answers in future cases</label>
    {(snapshot.profile?.facts ?? []).map(fact => <div className="spread" key={fact.key}><span>{fact.key}: <strong>{fact.value}</strong><small> · {fact.confirmedAt.slice(0, 10)}</small></span><button type="button" className="btn-quiet" onClick={() => commit(forgetProfile(snapshot, fact.key))}>Forget</button></div>)}
    {!snapshot.profile?.facts.length && <p className="muted">No reusable facts saved yet.</p>}
    {!!snapshot.profile?.facts.length && <button className="btn-quiet" type="button" onClick={() => commit(forgetProfile(snapshot))}>Forget all reusable facts</button>}
    <p className="muted">Forgetting a reusable fact removes it from this ledger. Delete individual cases to remove their original answers too.</p>
  </section>;
}
