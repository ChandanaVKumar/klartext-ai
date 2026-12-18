import type {
  ApplyResult,
  CaseFile,
  CaseRecord,
  CaseStatus,
  ContactPreference,
  Receipt,
  Snapshot,
} from "./domain";
import { makeId, stamp } from "./ids";
import { recomputeFormation } from "./procedures/graph";
import { emptySnapshot, seedCases } from "./seed";
import { MOVE_LINKS, MOVE_SECTIONS } from "./service";

export function migrateCase(record: CaseRecord): CaseRecord {
  const legacy = record as CaseRecord & { completedStepIndices?: number[] };
  let completedStepIds = record.completedStepIds ?? [];
  if (!completedStepIds.length && Array.isArray(legacy.completedStepIndices) && record.checklist?.length) {
    completedStepIds = legacy.completedStepIndices
      .map((index) => record.checklist[index]?.id)
      .filter((id): id is string => Boolean(id));
  }
  return {
    ...record,
    completedStepIds,
    facts: record.facts ?? [],
    evidence: record.evidence ?? [],
    steps: record.steps ?? [],
    findings: record.findings ?? [],
    receipts: record.receipts ?? [],
    events: record.events ?? [],
    activity: record.activity ?? [],
    files: record.files ?? [],
    checklist: record.checklist ?? [],
    revision: record.revision ?? 1,
  };
}

export function migrateSnapshot(input: Snapshot): Snapshot {
  return {
    ...input,
    version: 1,
    cases: input.cases.map(migrateCase),
    appliedEventIds: input.appliedEventIds ?? [],
    settings: {
      displayName: input.settings?.displayName || "Sujay",
      profileReuse: Boolean(input.settings?.profileReuse),
      privacyAccepted: Boolean(input.settings?.privacyAccepted),
      reminderOptIn: Boolean(input.settings?.reminderOptIn),
      outcomeFeedback: input.settings?.outcomeFeedback,
    },
  };
}

function touch(record: CaseRecord, revisionBump = true): CaseRecord {
  return {
    ...record,
    revision: revisionBump ? record.revision + 1 : record.revision,
    updatedAt: stamp(),
    approval: null,
  };
}

function withoutApproval(record: CaseRecord): CaseRecord {
  return { ...record, approval: null };
}

export function createSnapshot(): Snapshot {
  return emptySnapshot();
}

export function upsertCase(snapshot: Snapshot, record: CaseRecord): Snapshot {
  const next = migrateCase(record);
  const index = snapshot.cases.findIndex((item) => item.id === next.id);
  const cases = snapshot.cases.slice();
  if (index === -1) cases.unshift(next);
  else cases[index] = next;
  return { ...snapshot, cases };
}

export function deleteCase(snapshot: Snapshot, id: string): Snapshot {
  const target = snapshot.cases.find((item) => item.id === id);
  if (!target) return snapshot;
  const cases = snapshot.cases
    .filter((item) => item.id !== id)
    .map((item) => {
      if (item.parentCaseId !== id) return item;
      return {
        ...item,
        parentCaseId: undefined,
        revision: item.revision + 1,
        updatedAt: stamp(),
        activity: [
          ...item.activity,
          {
            id: makeId("act"),
            kind: "deterministic" as const,
            label: "Detached because the parent case was deleted. Reused copies stay on this case.",
            at: stamp(),
            ok: true,
          },
        ],
      };
    });
  return { ...snapshot, cases };
}

export function updateCase(
  snapshot: Snapshot,
  id: string,
  recipe: (record: CaseRecord) => CaseRecord,
): Snapshot {
  const current = snapshot.cases.find((item) => item.id === id);
  if (!current) return snapshot;
  return upsertCase(snapshot, recipe(migrateCase(current)));
}

export function setStatus(snapshot: Snapshot, id: string, status: CaseStatus): Snapshot {
  return updateCase(snapshot, id, (record) => ({
    ...touch(record),
    status,
    approval: record.approval,
  }));
}

export function toggleStep(snapshot: Snapshot, id: string, stepId: string): Snapshot {
  return updateCase(snapshot, id, (record) => {
    const has = record.completedStepIds.includes(stepId);
    return {
      ...record,
      revision: record.revision + 1,
      updatedAt: stamp(),
      completedStepIds: has
        ? record.completedStepIds.filter((item) => item !== stepId)
        : [...record.completedStepIds, stepId],
    };
  });
}

export function invalidateChildren(snapshot: Snapshot, parentId: string, reason: string): Snapshot {
  const cases = snapshot.cases.map((item) => {
    if (item.parentCaseId !== parentId) return item;
    return {
      ...item,
      status: "action" as const,
      stale: true,
      staleReason: reason,
      date: undefined,
      completedStepIds: [],
      approval: null,
      revision: item.revision + 1,
      updatedAt: stamp(),
      nextAction: "Review this case against the changed parent facts",
    };
  });
  return { ...snapshot, cases };
}

export function changeCity(snapshot: Snapshot, id: string, city: string): Snapshot {
  const current = snapshot.cases.find((item) => item.id === id);
  if (!current || current.city === city) return snapshot;
  let next = updateCase(snapshot, id, (record) => {
    const formation = record.formation ? recomputeFormation(record, { municipality: city }) : record;
    const links = MOVE_LINKS[city];
    return {
      ...formation,
      city,
      region: city,
      approval: null,
      stale: false,
      staleReason: undefined,
      files: record.files.filter((file) => !file.boundToCity || file.boundToCity === city),
      steps: record.kind === "move" ? moveSteps(city) : formation.steps,
      checklist: record.kind === "move" ? MOVE_SECTIONS.map((item) => ({ id: item.id, label: item.label })) : formation.checklist,
      completedStepIds: record.kind === "move" ? [] : formation.completedStepIds,
      coverageNote: links ? undefined : `${city} uses the federal service page and the region selector.`,
      explanation: links
        ? `Local ${city} links replace the previous city pack.`
        : `No reviewed municipal pack for ${city}. Federal guidance remains.`,
      revision: record.revision + 1,
      updatedAt: stamp(),
    };
  });
  next = invalidateChildren(
    next,
    id,
    `Parent location changed to ${city}. Previous local steps are out of date and must be rechecked.`,
  );
  return next;
}

export function moveSteps(city: string) {
  const links = MOVE_LINKS[city] ?? [];
  return [
    ...MOVE_SECTIONS.map((section) => ({
      id: section.id,
      title: section.label,
      reason: "Required for a residence registration unless an official exception applies.",
      bucket: "ready" as const,
      conditions: [`city:${city}`],
      prerequisites: [],
      sourceIds: ["99115005104001"],
      documents: [section.label],
      authority: links.length ? `${city} Bürgeramt` : "Federal portal with region selector",
      officialUrl: links[0]?.url ?? "https://verwaltung.bund.de/leistungsverzeichnis/de/leistung/99115005104001",
    })),
    ...links.map((link) => ({
      id: `link-${link.label.toLowerCase().replace(/\s+/g, "-")}`,
      title: link.label,
      reason: `Reviewed ${city} link. A slot is not booked.`,
      bucket: "ready" as const,
      conditions: [`city:${city}`],
      prerequisites: [],
      sourceIds: ["99115005104001"],
      documents: [],
      officialUrl: link.url,
      authority: city,
    })),
  ];
}

export function attachFile(snapshot: Snapshot, id: string, file: CaseFile): Snapshot {
  return updateCase(snapshot, id, (record) => ({
    ...withoutApproval({ ...record, revision: record.revision + 1, updatedAt: stamp() }),
    files: [...record.files.filter((item) => item.id !== file.id), file],
  }));
}

export function removeFile(snapshot: Snapshot, id: string, fileId: string): Snapshot {
  return updateCase(snapshot, id, (record) => ({
    ...withoutApproval({ ...record, revision: record.revision + 1, updatedAt: stamp() }),
    files: record.files.filter((item) => item.id !== fileId),
  }));
}

export function copyFile(snapshot: Snapshot, fromId: string, toId: string, fileId: string): Snapshot {
  const source = snapshot.cases.find((item) => item.id === fromId);
  const file = source?.files.find((item) => item.id === fileId);
  if (!file) return snapshot;
  const copy: CaseFile = {
    ...file,
    id: makeId("file"),
    copiedFrom: file.id,
    reviewed: false,
    createdAt: stamp(),
  };
  return attachFile(snapshot, toId, copy);
}

export function confirmCopiedFile(snapshot: Snapshot, caseId: string, fileId: string): Snapshot {
  return updateCase(snapshot, caseId, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    files: record.files.map((file) => (file.id === fileId ? { ...file, reviewed: true } : file)),
    stale: record.files.filter((file) => file.id !== fileId).every((file) => file.reviewed !== false) ? false : record.stale,
  }));
}

export function setReply(snapshot: Snapshot, id: string, reply: string, contact?: ContactPreference): Snapshot {
  return updateCase(snapshot, id, (record) => ({
    ...withoutApproval({ ...record, revision: record.revision + 1, updatedAt: stamp() }),
    reply,
    contact: contact ?? record.contact,
  }));
}

export function approveExport(snapshot: Snapshot, id: string, name: string): Snapshot {
  return updateCase(snapshot, id, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    approval: { revision: record.revision + 1, at: stamp(), name, sample: record.entryType === "sample" || record.files.some((file) => file.sample) },
  }));
}

export function addReceipt(snapshot: Snapshot, id: string, receipt: Receipt): Snapshot {
  return updateCase(snapshot, id, (record) => ({
    ...record,
    revision: record.revision + 1,
    updatedAt: stamp(),
    receipts: [...record.receipts.filter((item) => item.id !== receipt.id), receipt],
    status: receipt.confirmation === "confirmed" ? "submitted" : record.status,
  }));
}

export function applyEvent(
  snapshot: Snapshot,
  event: { id: string; caseId: string; baseRevision: number; type: string; actor: "user" | "system" | "provider"; result: string },
  mutate?: (record: CaseRecord) => CaseRecord,
): ApplyResult {
  if (!event.id || !event.caseId || !event.type) {
    return { snapshot, ok: false, reason: "malformed" };
  }
  if (snapshot.appliedEventIds.includes(event.id)) {
    return { snapshot, ok: false, reason: "duplicate", caseId: event.caseId };
  }
  const current = snapshot.cases.find((item) => item.id === event.caseId);
  if (!current) return { snapshot, ok: false, reason: "missing" };
  if (current.revision !== event.baseRevision) {
    return { snapshot, ok: false, reason: "stale", caseId: event.caseId };
  }
  const stamped = { ...event, at: stamp() };
  let nextRecord: CaseRecord = {
    ...current,
    events: [...current.events, stamped],
    revision: current.revision + 1,
    updatedAt: stamp(),
  };
  if (mutate) nextRecord = { ...mutate(nextRecord), revision: nextRecord.revision };
  return {
    ok: true,
    caseId: event.caseId,
    snapshot: {
      ...upsertCase(snapshot, nextRecord),
      appliedEventIds: [...snapshot.appliedEventIds, event.id],
    },
  };
}

export function wipePersonal(snapshot: Snapshot): Snapshot {
  return {
    version: 1,
    cases: seedCases(),
    settings: {
      displayName: "Sujay",
      profileReuse: false,
      privacyAccepted: false,
      reminderOptIn: false,
    },
    appliedEventIds: [],
    deletedAccountAt: stamp(),
  };
}

export function restoreSeed(snapshot: Snapshot): Snapshot {
  const seeded = new Map(seedCases().map((item) => [item.id, item]));
  const others = snapshot.cases.filter((item) => !seeded.has(item.id));
  return { ...snapshot, cases: [...seeded.values(), ...others] };
}

export function searchCases(cases: CaseRecord[], query: string, status?: string): CaseRecord[] {
  const q = query.trim().toLowerCase();
  return cases.filter((item) => {
    if (status && status !== "all" && item.status !== status) return false;
    if (!q) return true;
    return `${item.title} ${item.office} ${item.nextAction} ${item.reference ?? ""} ${item.city ?? ""}`
      .toLowerCase()
      .includes(q);
  });
}

export function childCases(snapshot: Snapshot, id: string): CaseRecord[] {
  return snapshot.cases.filter((item) => item.parentCaseId === id);
}
