import type { CaseFile, CaseRecord, CaseStatus, ContactPreference, Receipt, Snapshot } from "../domain";
import { makeId, stamp } from "../ids";
import { fixtureActivity, fixtureFindings, fixtureFormationSteps, fixtureMoveSteps, readReviewedText } from "./fixtures";
import { plateVerdict } from "./plates";
import { MOVE_LINKS, MOVE_SECTIONS } from "./places";
import { seedCases, seedSnapshot } from "./seed";

export function createSnapshot(): Snapshot {
  return seedSnapshot();
}

export function upsert(snapshot: Snapshot, record: CaseRecord): Snapshot {
  const cases = snapshot.cases.slice();
  const index = cases.findIndex((item) => item.id === record.id);
  if (index === -1) cases.unshift(record);
  else cases[index] = record;
  return { ...snapshot, cases };
}

export function update(snapshot: Snapshot, id: string, recipe: (record: CaseRecord) => CaseRecord): Snapshot {
  const current = snapshot.cases.find((item) => item.id === id);
  if (!current) return snapshot;
  return upsert(snapshot, recipe(current));
}

export function deleteCase(snapshot: Snapshot, id: string): Snapshot {
  return {
    ...snapshot,
    cases: snapshot.cases
      .filter((item) => item.id !== id)
      .map((item) =>
        item.parentCaseId === id
          ? {
              ...item,
              parentCaseId: undefined,
              revision: item.revision + 1,
              updatedAt: stamp(),
              activity: [...item.activity, fixtureActivity("Detached because the parent case was deleted. Copied files stay here.")],
            }
          : item,
      ),
  };
}

export function searchCases(cases: CaseRecord[], query: string, status = "all"): CaseRecord[] {
  const q = query.trim().toLowerCase();
  return cases.filter((item) => {
    if (status !== "all" && item.status !== status) return false;
    if (!q) return true;
    return `${item.title} ${item.office} ${item.nextAction} ${item.reference ?? ""} ${item.city ?? ""}`.toLowerCase().includes(q);
  });
}

function clearApproval(record: CaseRecord): CaseRecord {
  return { ...record, approval: null, revision: record.revision + 1, updatedAt: stamp() };
}

export function toggleStep(snapshot: Snapshot, id: string, stepId: string): Snapshot {
  return update(snapshot, id, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    completedStepIds: record.completedStepIds.includes(stepId)
      ? record.completedStepIds.filter((item) => item !== stepId)
      : [...record.completedStepIds, stepId],
  }));
}

export function changeCity(snapshot: Snapshot, id: string, city: string): Snapshot {
  const current = snapshot.cases.find((item) => item.id === id);
  if (!current || current.city === city) return snapshot;
  const links = MOVE_LINKS[city];
  let next = update(snapshot, id, (record) => ({
    ...clearApproval(record),
    city,
    region: city,
    office: record.kind === "move" ? (links ? `${city} Bürgeramt` : "Federal portal") : record.office,
    steps: record.kind === "formation" ? fixtureFormationSteps({ city, alcohol: record.formation?.alcohol, activity: record.formation?.activity }) : fixtureMoveSteps(city),
    checklist: record.kind === "move" ? MOVE_SECTIONS.map((item) => ({ id: item.id, label: item.label })) : record.checklist,
    completedStepIds: record.kind === "move" ? [] : record.completedStepIds,
    files: record.files.filter((file) => !file.boundToCity || file.boundToCity === city),
    coverageNote: links ? undefined : `${city} uses the federal service page and the region selector.`,
    explanation: links ? `Local ${city} links replace the previous city pack.` : `No reviewed municipal pack for ${city}.`,
    activity: [...record.activity, fixtureActivity(`City set to ${city}. Berlin-only links are removed when the city is not Berlin.`)],
  }));
  next = {
    ...next,
    cases: next.cases.map((item) =>
      item.parentCaseId === id
        ? {
            ...item,
            status: "action" as const,
            stale: true,
            staleReason: `Parent location changed to ${city}. Previous local steps must be rechecked.`,
            date: undefined,
            completedStepIds: [],
            approval: null,
            revision: item.revision + 1,
            updatedAt: stamp(),
            nextAction: "Review this case against the changed parent facts",
          }
        : item,
    ),
  };
  return next;
}

export function attachFile(snapshot: Snapshot, id: string, file: CaseFile): { snapshot: Snapshot; error?: string } {
  const record = snapshot.cases.find((item) => item.id === id);
  if (!record) return { snapshot, error: "Case not found." };
  const verdict = plateVerdict(file.text, record.plate);
  if (verdict === "mismatch") {
    return { snapshot, error: `${file.name} does not match ${record.plate}. It was not attached.` };
  }
  return {
    snapshot: update(snapshot, id, (current) => ({
      ...clearApproval(current),
      files: [...current.files.filter((item) => item.id !== file.id), file],
    })),
  };
}

export function setReply(snapshot: Snapshot, id: string, reply: string, contact?: ContactPreference): Snapshot {
  return update(snapshot, id, (record) => ({
    ...clearApproval(record),
    reply,
    contact: contact ?? record.contact,
  }));
}

export function approveExport(snapshot: Snapshot, id: string, name: string): Snapshot {
  return update(snapshot, id, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    approval: {
      revision: record.revision + 1,
      at: stamp(),
      name,
      sample: record.files.some((file) => file.sample) || record.entryType === "sample",
    },
  }));
}

export function confirmReceipt(snapshot: Snapshot, id: string, receipt: Receipt): Snapshot {
  return update(snapshot, id, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    receipts: [...record.receipts.filter((item) => item.id !== receipt.id), receipt],
    status: receipt.confirmation === "confirmed" ? "submitted" : record.status,
  }));
}

export function setStatus(snapshot: Snapshot, id: string, status: CaseStatus): Snapshot {
  return update(snapshot, id, (record) => ({ ...record, status, revision: record.revision + 1, updatedAt: stamp() }));
}

export function linkChild(snapshot: Snapshot, parentId: string, child: CaseRecord): Snapshot {
  return upsert(snapshot, child);
}

export function copyFile(snapshot: Snapshot, fromId: string, toId: string, fileId: string): Snapshot {
  const file = snapshot.cases.find((item) => item.id === fromId)?.files.find((item) => item.id === fileId);
  if (!file) return snapshot;
  return attachFile(snapshot, toId, { ...file, id: makeId("file"), copiedFrom: file.id, reviewed: false, createdAt: stamp() }).snapshot;
}

export function applyEvent(
  snapshot: Snapshot,
  event: { id: string; caseId: string; baseRevision: number; type: string; actor: "user" | "system" | "provider"; result: string },
): { snapshot: Snapshot; ok: boolean; reason?: "duplicate" | "stale" | "missing" | "malformed" } {
  if (!event.id || !event.caseId) return { snapshot, ok: false, reason: "malformed" };
  if (snapshot.appliedEventIds.includes(event.id)) return { snapshot, ok: false, reason: "duplicate" };
  const current = snapshot.cases.find((item) => item.id === event.caseId);
  if (!current) return { snapshot, ok: false, reason: "missing" };
  if (current.revision !== event.baseRevision) return { snapshot, ok: false, reason: "stale" };
  const next = upsert(snapshot, {
    ...current,
    revision: current.revision + 1,
    updatedAt: stamp(),
    events: [...current.events, { ...event, at: stamp() }],
  });
  return { ok: true, snapshot: { ...next, appliedEventIds: [...snapshot.appliedEventIds, event.id] } };
}

export function restoreSeed(snapshot: Snapshot): Snapshot {
  const seeded = seedCases();
  const ids = new Set(seeded.map((item) => item.id));
  return { ...snapshot, cases: [...seeded, ...snapshot.cases.filter((item) => !ids.has(item.id))] };
}

export function caseFromReviewedText(text: string, entry: string): CaseRecord {
  const read = readReviewedText(text);
  const shield = fixtureFindings(text);
  const now = stamp();
  const formation = read.kind === "formation";
  const activity = /consult/.test(text.toLowerCase()) ? "consulting" : "cafe";
  return {
    id: makeId("case"),
    revision: 1,
    title: read.title,
    office: read.office,
    kind: read.kind,
    status: "action",
    nextAction: shield.paused ? "Verify the sender before preparing a reply" : "Review the next step",
    sourceText: text,
    checklist:
      read.kind === "move"
        ? MOVE_SECTIONS.map((item) => ({ id: item.id, label: item.label }))
        : read.kind === "permit"
          ? [
              { id: "permit-part-i", label: "Attach Zulassungsbescheinigung Teil I" },
              { id: "permit-contact", label: "Choose Post or Telefon" },
              { id: "permit-reply", label: "Review and export the reply" },
            ]
          : [{ id: "review", label: "Review the extracted text" }],
    completedStepIds: [],
    files: [],
    date: read.date,
    entryType: entry,
    procedureId: read.kind === "move" ? "99115005104001" : read.kind === "passport" ? "99085001012004" : undefined,
    city: read.city,
    reference: read.reference,
    plate: text.match(/MS-AB\s*123/i) ? "MS-AB 123" : undefined,
    pageEvidence: [{ page: 1, text, source: "manual", marker: "— page 1 —" }],
    explanation: FIXTURE_NOTE,
    findings: shield.findings,
    shieldPaused: shield.paused,
    verificationDraft: shield.draft,
    steps: read.kind === "move" ? fixtureMoveSteps(read.city) : formation ? fixtureFormationSteps({ city: read.city, activity, alcohol: "unknown" }) : [],
    formation: formation ? { municipality: read.city, activity, alcohol: "unknown", premises: activity === "cafe" ? "yes" : "no" } : undefined,
    facts: [],
    evidence: read.reference
      ? [{ id: makeId("ev"), quote: read.reference, page: 1, jurisdiction: "DE", retrievedAt: now, sourceId: "letter:page-1" }]
      : [],
    receipts: [],
    events: [],
    activity: [fixtureActivity(FIXTURE_NOTE)],
    createdAt: now,
    updatedAt: now,
  };
}

const FIXTURE_NOTE = "Fixture reading of text you reviewed. Letter analysis on feature/intelligence should replace this.";

export function childCase(parent: CaseRecord, kind: "vehicle" | "wohngeld"): CaseRecord {
  const now = stamp();
  return {
    id: makeId("case"),
    revision: 1,
    title: kind === "vehicle" ? "Vehicle records after the move" : "Housing benefit change",
    office: kind === "vehicle" ? "Vehicle register" : "Wohngeldstelle",
    kind,
    status: "progress",
    nextAction: "Recheck this follow-up for the new address",
    sourceText: `Follow-up from ${parent.title}.`,
    checklist: [{ id: "follow-review", label: "Review whether this follow-up still applies" }],
    completedStepIds: [],
    files: [],
    parentCaseId: parent.id,
    procedureId: kind === "vehicle" ? "99900900906952" : "99107023011003",
    city: parent.city,
    facts: [],
    evidence: [],
    steps: [],
    findings: [],
    receipts: [],
    events: [],
    activity: [fixtureActivity("Linked as a child case")],
    createdAt: now,
    updatedAt: now,
  };
}

export function setAlcohol(snapshot: Snapshot, id: string, alcohol: "yes" | "no"): Snapshot {
  return update(snapshot, id, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    formation: { ...record.formation, alcohol },
    steps: fixtureFormationSteps({ city: record.city, alcohol, activity: record.formation?.activity }),
    activity: [...record.activity, fixtureActivity(`Alcohol answer set to ${alcohol}. Fixture plan only.`)],
  }));
}
