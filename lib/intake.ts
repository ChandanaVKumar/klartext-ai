import type { CaseRecord } from "./domain";
import { makeId, stamp } from "./ids";
import { moveSteps } from "./state";
import { MOVE_LINKS, MOVE_SECTIONS, federalFallback, type GoalMatch } from "./service";

export function makeGuidedCase(match: GoalMatch, text: string): CaseRecord {
  const now = stamp();
  const city = match.city;
  const id = makeId("case");
  if (match.kind === "move") {
    const links = city ? MOVE_LINKS[city] : undefined;
    return {
      id,
      revision: 1,
      title: city ? `Move to ${city}` : "Residence registration",
      office: city && links ? `${city} Bürgeramt` : "Federal portal",
      kind: "move",
      status: "action",
      nextAction: "Prepare identity, housing confirmation and the registration form",
      sourceText: text,
      checklist: MOVE_SECTIONS.map((item) => ({ id: item.id, label: item.label })),
      completedStepIds: [],
      files: [],
      entryType: "describe",
      procedureId: match.procedureId,
      city,
      region: city,
      facts: city
        ? [{ key: "city", value: city, sourceId: "user-goal", confirmation: "proposed", revision: 1 }]
        : [],
      evidence: [],
      steps: moveSteps(city ?? ""),
      findings: [],
      receipts: [],
      events: [],
      activity: [
        {
          id: makeId("act"),
          kind: "deterministic",
          label: "Residence roadmap prepared from reviewed links",
          at: now,
          ok: true,
        },
      ],
      explanation: links
        ? "These are official starting points. Nothing here books an appointment."
        : "This city is not in the reviewed municipal set. Use the federal service and choose the region there.",
      coverageNote: links ? undefined : "Municipal coverage is limited to Berlin, Hamburg, Munich, Cologne and Frankfurt.",
      createdAt: now,
      updatedAt: now,
    };
  }
  if (match.kind === "passport") {
    return {
      id,
      revision: 1,
      title: "German passport renewal",
      office: city ? `${city} citizen office` : "Local citizen office",
      kind: "passport",
      status: "action",
      nextAction: "Check the federal passport service, then the regional route",
      sourceText: text,
      checklist: [
        { id: "passport-id", label: "Current passport or identity card" },
        { id: "passport-photo", label: "Biometric photo meeting the federal rules" },
      ],
      completedStepIds: [],
      files: [],
      entryType: "describe",
      procedureId: "99085001012004",
      city,
      region: city,
      facts: [],
      evidence: [
        {
          id: makeId("ev"),
          quote: "99085001012004",
          officialUrl: federalFallback("99085001012004"),
          jurisdiction: "federal",
          retrievedAt: now,
          sourceId: "99085001012004",
        },
      ],
      steps: [
        {
          id: "passport-federal",
          title: "Read the federal passport service",
          reason: "Passport rules are federal. The local office only handles the appointment and identity check.",
          bucket: "ready",
          conditions: ["passport"],
          prerequisites: [],
          sourceIds: ["99085001012004"],
          officialUrl: federalFallback("99085001012004"),
          authority: "Federal Ministry of the Interior service description",
          documents: ["Identity document", "Biometric photo"],
        },
        {
          id: "passport-region",
          title: city ? `Regional route for ${city}` : "Choose a region",
          reason: "The federal page does not by itself book a local appointment.",
          bucket: city ? "ready" : "needs-answer",
          conditions: ["region"],
          prerequisites: ["passport-federal"],
          sourceIds: ["99085001012004"],
          officialUrl: city && MOVE_LINKS[city] ? MOVE_LINKS[city][0].url : "https://verwaltung.bund.de/",
          authority: city ? `${city} Bürgeramt` : "Region selector on the federal portal",
          documents: [],
        },
      ],
      findings: [],
      receipts: [],
      events: [],
      activity: [
        {
          id: makeId("act"),
          kind: "deterministic",
          label: "Passport service id attached from the local directory",
          at: now,
          ok: true,
        },
      ],
      explanation: "Federal evidence is the service record. Regional steps change when the city changes.",
      createdAt: now,
      updatedAt: now,
    };
  }
  if (match.kind === "birth") {
    return {
      id,
      revision: 1,
      title: "Birth certificate",
      office: "Standesamt",
      kind: "birth",
      status: "action",
      nextAction: "Search the federal catalogue and pick the registry office",
      sourceText: text,
      checklist: [{ id: "birth-search", label: "Confirm the Standesamt that holds the register" }],
      completedStepIds: [],
      files: [],
      entryType: "describe",
      city,
      facts: [],
      evidence: [],
      steps: [],
      findings: [],
      receipts: [],
      events: [],
      activity: [],
      coverageNote: "No single service id is asserted for a birth certificate. Use search and the region selector.",
      explanation: "Coverage for this request is unclear until the registry office is known.",
      createdAt: now,
      updatedAt: now,
    };
  }
  return {
    id,
    revision: 1,
    title: match.title,
    office: city ?? "Unassigned office",
    kind: match.kind === "wohngeld" ? "wohngeld" : match.kind === "vehicle" ? "vehicle" : "other",
    status: "action",
    nextAction: "Confirm the federal service before collecting documents",
    sourceText: text,
    checklist: [],
    completedStepIds: [],
    files: [],
    procedureId: match.procedureId,
    city,
    facts: [],
    evidence: [],
    steps: [],
    findings: [],
    receipts: [],
    events: [],
    activity: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function makeLinkedCase(parent: CaseRecord, kind: "vehicle" | "wohngeld"): CaseRecord {
  const now = stamp();
  const procedureId = kind === "vehicle" ? "99900900906952" : "99107023011003";
  return {
    id: makeId("case"),
    revision: 1,
    title: kind === "vehicle" ? "Vehicle records after the move" : "Housing benefit change",
    office: kind === "vehicle" ? "Vehicle register" : "Wohngeldstelle",
    kind,
    status: "progress",
    nextAction: kind === "vehicle" ? "Recheck vehicle documents for the new address" : "Tell the housing-benefit office about the move",
    sourceText: `Follow-up from ${parent.title}.`,
    checklist: [
      { id: "follow-review", label: "Review whether this follow-up still applies" },
      { id: "follow-evidence", label: "Attach only evidence that matches the new route" },
    ],
    completedStepIds: [],
    files: [],
    parentCaseId: parent.id,
    procedureId,
    city: parent.city,
    facts: [],
    evidence: [],
    steps: [],
    findings: [],
    receipts: [],
    events: [],
    activity: [
      {
        id: makeId("act"),
        kind: "deterministic",
        label: "Linked as a child case",
        at: now,
        ok: true,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}
