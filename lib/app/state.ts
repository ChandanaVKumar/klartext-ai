import type { CaseFile, CaseRecord, CaseStatus, ContactPreference, Receipt, Snapshot } from "../domain";
import { contextFor, nextInterviewQuestion } from "../interview";
import { CaseAgent, type AgentStartInput } from "../agent";
import { makeId, stamp } from "../ids";
import { makeGuidedCase } from "../intake";
import { recomputeFormation } from "../procedures/graph";
import { matchGoal, type GoalMatch } from "../service";
import { moveSteps } from "../state";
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
  const nextPlan = planForCity(current, city);
  let next = update(snapshot, id, (record) => ({
    ...clearApproval(record),
    city,
    region: city,
    office: record.kind === "move" ? (links ? `${city} Bürgeramt` : "Federal portal") : nextPlan.office,
    title: nextPlan.title,
    formation: nextPlan.formation,
    steps: nextPlan.steps,
    checklist: nextPlan.checklist,
    completedStepIds: [],
    files: record.files.filter((file) => !file.boundToCity || file.boundToCity === city),
    coverageNote: links ? undefined : `${city} uses the federal service page and the region selector.`,
    explanation: links ? `Local ${city} links replace the previous city pack.` : `No reviewed municipal pack for ${city}.`,
    activity: [
      ...record.activity,
      {
        id: makeId("act"),
        kind: nextPlan.fixture ? "fixture" : "deterministic",
        label: nextPlan.fixture
          ? `City set to ${city}. Fixture plan used because the resolver did not run.`
          : `City set to ${city}. Local links follow the reviewed municipal pack.`,
        at: stamp(),
        ok: true,
      },
    ],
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
  if (record.plate && verdict === "unknown") {
    return { snapshot, error: "The attachment needs a readable, matching vehicle plate before it can be added." };
  }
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
  return update(snapshot, id, (record) => nextInterviewQuestion(record) || (contextFor(record) && !record.city) || record.shieldPaused || record.stale || !name.trim() ? record : ({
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

const GUIDED_KINDS = new Set<GoalMatch["kind"]>(["move", "passport", "birth", "vehicle", "wohngeld"]);

export function caseFromReviewedText(text: string, entry: string, pages?: AgentStartInput["pages"]): CaseRecord {
  const normalized = entry === "scan" || entry === "describe" || entry === "call" || entry === "sample" ? entry : "describe";
  try {
    const goal = matchGoal(text);
    if ((normalized === "describe" || normalized === "call") && GUIDED_KINDS.has(goal.kind)) {
      return { ...makeGuidedCase(goal, text), entryType: normalized };
    }
    return CaseAgent.start({ text, entry: normalized, pages });
  } catch {
    return fixtureCase(text, normalized);
  }
}

function fixtureCase(text: string, entry: string): CaseRecord {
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

function formationPlan(record: CaseRecord, patch: { municipality?: string; alcohol?: "yes" | "no" | "unknown" }) {
  try {
    const next = recomputeFormation(record, patch);
    return { ...next, fixture: false as const };
  } catch {
    const alcohol = patch.alcohol ?? record.formation?.alcohol;
    const city = patch.municipality ?? record.city;
    return {
      steps: fixtureFormationSteps({ city, alcohol, activity: record.formation?.activity }),
      checklist: record.checklist,
      completedStepIds: record.completedStepIds,
      coverageNote: "Fixture formation plan.",
      title: record.title,
      office: record.office,
      formation: { ...record.formation, ...patch },
      fixture: true as const,
    };
  }
}

function planForCity(record: CaseRecord, city: string) {
  if (record.kind === "formation" || record.formation) return formationPlan(record, { municipality: city });
  if (record.kind === "vehicle") return {
    steps: [], checklist: [{id:"vehicle-city-review",label:"Recheck the vehicle route and documents with the new municipality"}], completedStepIds: [],
    office: `${city} vehicle registration authority`, title: record.title, formation: undefined,
    coverageNote: "Previous municipal vehicle steps were cleared. Reconfirm the task answers against the new authority before applying.", fixture: false as const,
  };
  if (record.kind === "move" || record.kind === "passport") {
    try {
      const goal = matchGoal(record.sourceText);
      const rebuilt = makeGuidedCase(
        {
          ...goal,
          city,
          kind: record.kind === "passport" ? "passport" : "move",
          confidence: "exact",
          title: goal.title,
        },
        record.sourceText,
      );
      const links = MOVE_LINKS[city];
      return {
        steps: record.kind === "move" ? moveSteps(city) : rebuilt.steps,
        checklist: record.kind === "move" ? MOVE_SECTIONS.map((item) => ({ id: item.id, label: item.label })) : rebuilt.checklist,
        completedStepIds: record.kind === "move" ? [] : record.completedStepIds.filter((id) => rebuilt.checklist.some((item) => item.id === id)),
        office: record.kind === "move" ? (links ? `${city} Bürgeramt` : "Federal portal") : rebuilt.office,
        title: record.title,
        formation: record.formation,
        coverageNote: rebuilt.coverageNote,
        fixture: false as const,
      };
    } catch {
      return {
        steps: fixtureMoveSteps(city),
        checklist: MOVE_SECTIONS.map((item) => ({ id: item.id, label: item.label })),
        completedStepIds: [] as string[],
        office: MOVE_LINKS[city] ? `${city} Bürgeramt` : "Federal portal",
        title: record.title,
        formation: record.formation,
        coverageNote: "Fixture residence plan.",
        fixture: true as const,
      };
    }
  }
  return {
    steps: record.steps,
    checklist: record.checklist,
    completedStepIds: record.completedStepIds,
    office: record.office,
    title: record.title,
    formation: record.formation,
    coverageNote: record.coverageNote,
    fixture: false as const,
  };
}

export function setAlcohol(snapshot: Snapshot, id: string, alcohol: "yes" | "no"): Snapshot {
  return update(snapshot, id, (record) => {
    const planned = formationPlan(record, { alcohol });
    return {
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    formation: planned.formation,
    steps: planned.steps,
    checklist: planned.checklist,
    completedStepIds: planned.completedStepIds,
    coverageNote: planned.coverageNote,
    title: planned.title,
    office: planned.office,
    activity: [
      ...record.activity,
      {
        id: makeId("act"),
        kind: planned.fixture ? "fixture" : "deterministic",
        label: planned.fixture
          ? `Alcohol answer set to ${alcohol}. Fixture plan used because the planner did not run.`
          : `Alcohol answer set to ${alcohol}. Formation graph recomputed.`,
        at: stamp(),
        ok: true,
      },
    ],
    };
  });
}
