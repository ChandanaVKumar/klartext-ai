import type { CaseRecord, FormationAnswers, PlanStep, StepBucket } from "../domain";
import { makeId, stamp } from "../ids";
import { LOCAL_FORMATION_URLS, PROCEDURES, SUPPORTED_CITIES, type ProcedureRecord } from "./records";

export interface GraphIssue {
  ok: boolean;
  reason?: string;
}

export function assertAcyclic(records: ProcedureRecord[]): GraphIssue {
  const byId = new Map(records.map((record) => [record.id, record]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function walk(id: string): boolean {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    visiting.add(id);
    for (const dep of byId.get(id)?.dependencies ?? []) {
      if (!walk(dep)) return false;
    }
    visiting.delete(id);
    visited.add(id);
    return true;
  }
  for (const record of records) {
    if (!walk(record.id)) return { ok: false, reason: `Cycle at ${record.id}` };
  }
  return { ok: true };
}

function known(value: string | undefined): value is string {
  return Boolean(value) && value !== "unknown";
}

function applies(record: ProcedureRecord, answers: FormationAnswers): boolean | "unknown" {
  if (record.appliesWhen.includes("always")) {
    if (record.id === "legal-form" && !answers.legalForm) return "unknown";
    return true;
  }
  // Same fact with several values is a choice (café or other). Different facts must all hold.
  const groups = new Map<string, string[]>();
  for (const rule of record.appliesWhen) {
    const [key, expected] = rule.split(":");
    if (!key || expected === undefined) continue;
    const list = groups.get(key) ?? [];
    list.push(expected);
    groups.set(key, list);
  }
  let sawUnknown = false;
  for (const [key, expectedValues] of groups) {
    const actual = answers[key as keyof FormationAnswers];
    if (!known(actual)) {
      sawUnknown = true;
      continue;
    }
    if (!expectedValues.includes(String(actual))) return false;
  }
  if (sawUnknown) return "unknown";
  return true;
}

function blocks(depId: string, applicable: Map<string, boolean | "unknown">, completed: ReadonlySet<string>): boolean {
  const state = applicable.get(depId);
  if (state === "unknown") return true;
  if (state !== true) return false;
  return !completed.has(depId);
}

function localUrl(record: ProcedureRecord, city?: string): { url?: string; note?: string } {
  if (record.jurisdiction !== "municipal") return { url: record.officialUrl };
  if (!city) return { url: record.officialUrl, note: "City is missing." };
  const pack = LOCAL_FORMATION_URLS[city];
  if (!pack) {
    return {
      url: "https://verwaltung.bund.de/",
      note: `${city} is outside the reviewed municipal set. Use the federal portal and the region selector.`,
    };
  }
  if (record.id === "alcohol-licence") return { url: pack.alcohol };
  if (record.id === "food-premises") return { url: pack.food };
  if (record.id === "trade-registration") return { url: pack.trade };
  return { url: record.officialUrl };
}

export function stepsFor(
  answers: FormationAnswers,
  completed: readonly string[] = [],
): { steps: PlanStep[]; coverageNote?: string } {
  const cycle = assertAcyclic(PROCEDURES);
  if (!cycle.ok) throw new Error(cycle.reason);
  const coverageNote = answers.municipality && !SUPPORTED_CITIES.includes(answers.municipality)
    ? `${answers.municipality} has no reviewed municipal formation pack. Federal lookup stays available.`
    : undefined;
  const applicable = new Map<string, boolean | "unknown">();
  for (const record of PROCEDURES) applicable.set(record.id, applies(record, answers));
  const done = new Set(completed);

  const steps: PlanStep[] = PROCEDURES.map((record) => {
    const state = applicable.get(record.id);
    const local = localUrl(record, answers.municipality);
    let bucket: StepBucket = "ready";
    if (state === false) bucket = "not-applicable";
    else if (state === "unknown") bucket = "needs-answer";
    else if (record.dependencies.some((dep) => blocks(dep, applicable, done))) bucket = "waiting";
    else if (record.id === "consulting-classification") bucket = "needs-answer";
    else if (record.id === "legal-form" && !answers.legalForm) bucket = "needs-answer";

    const documents = [
      ...record.requiredEvidence,
      ...record.conditionalEvidence
        .filter((item) => {
          const [key, expected] = item.when.split(":") as [keyof FormationAnswers, string];
          return answers[key] === expected;
        })
        .map((item) => item.evidence),
    ];

    return {
      id: record.id,
      title: record.title,
      reason:
        state === false
          ? "The current answers make this step inapplicable."
          : state === "unknown"
            ? "A required fact is still unknown."
            : "This step matches the activity and operating details provided so far. Review the authority’s exact requirements.",
      bucket,
      conditions: record.appliesWhen,
      prerequisites: record.dependencies,
      sourceIds: [record.serviceId ?? record.id],
      officialUrl: bucket === "not-applicable" ? undefined : local.url ?? record.officialUrl,
      authority: record.authority,
      documents,
      fee: record.fee === "unknown" ? undefined : record.fee,
      timing: record.timing === "unknown" ? undefined : record.timing,
    };
  });
  return { steps, coverageNote };
}

export function nextQuestion(answers: FormationAnswers): { key: keyof FormationAnswers; prompt: string; choices: string[] } | null {
  if (!answers.municipality) {
    return { key: "municipality", prompt: "In which municipality would you register?", choices: [...SUPPORTED_CITIES, "Other"] };
  }
  if (!answers.activity) {
    return { key: "activity", prompt: "What is the activity?", choices: ["cafe", "consulting", "other"] };
  }
  if (answers.activity === "cafe" && !known(answers.alcohol)) {
    return { key: "alcohol", prompt: "Will you serve alcohol?", choices: ["yes", "no"] };
  }
  if (answers.activity === "cafe" && !known(answers.premises)) {
    return { key: "premises", prompt: "Will customers be served on premises?", choices: ["yes", "no"] };
  }
  if (answers.activity === "cafe" && !known(answers.hiring)) {
    return { key: "hiring", prompt: "Will you employ anyone at the start?", choices: ["yes", "no"] };
  }
  if (!answers.legalForm) {
    return { key: "legalForm", prompt: "Which legal form are you considering?", choices: ["sole trader", "GmbH", "UG", "undecided"] };
  }
  if (!known(answers.hiring)) {
    return { key: "hiring", prompt: "Will you employ anyone at the start?", choices: ["yes", "no"] };
  }
  return null;
}

const CITY = /\b(Berlin|Hamburg|Munich|München|Cologne|Köln|Frankfurt|Dresden|Leipzig)\b/i;

export function planFromText(text: string): { record: CaseRecord; question: ReturnType<typeof nextQuestion> } | null {
  const lower = text.toLowerCase();
  const formation = /start.*business|start.*company|open.*business|open.*company|café|cafe|gewerbe|consulting|freelancer|softwareberatung|unternehmen|gründ/.test(lower);
  if (!formation) return null;
  const cityMatch = text.match(CITY);
  const cityRaw = cityMatch?.[1];
  const city =
    cityRaw && /münchen/i.test(cityRaw) ? "Munich" : cityRaw && /köln/i.test(cityRaw) ? "Cologne" : cityRaw;
  const activity: FormationAnswers["activity"] = /consult|software|freiberuf|solo/.test(lower)
    ? "consulting"
    : /café|cafe|gastronom/.test(lower)
      ? "cafe"
      : "other";
  const answers: FormationAnswers = {
    municipality: city,
    activity,
    premises: activity === "cafe" ? "yes" : activity === "consulting" ? "no" : "unknown",
    customersOnPremises: activity === "cafe" ? "yes" : "no",
    alcohol: /alcohol|alkohol/.test(lower) ? (/\bno\b|ohne|without/.test(lower) ? "no" : "yes") : "unknown",
    hiring: /hir(e|ing)|mitarbeiter|personal/.test(lower) ? "yes" : /\bsolo\b|allein/.test(lower) ? "no" : "unknown",
    legalForm: /gmbh/.test(lower) ? "GmbH" : /sole|einzel/.test(lower) ? "sole trader" : undefined,
  };
  if (activity === "consulting") {
    answers.alcohol = "no";
    answers.premises = "no";
  }
  const planned = stepsFor(answers);
  const now = stamp();
  const id = makeId("case");
  const record: CaseRecord = {
    id,
    revision: 1,
    title: activity === "cafe" ? `Café formation in ${city ?? "an unstated city"}` : activity === "consulting" ? "Consulting formation" : "Business formation",
    office: city ? `Municipality of ${city}` : "Municipality not chosen",
    kind: "formation",
    status: "action",
    nextAction: "Answer the open formation question",
    sourceText: text,
    checklist: planned.steps.filter((step) => step.bucket !== "not-applicable").map((step) => ({ id: step.id, label: step.title })),
    completedStepIds: [],
    files: [],
    entryType: "describe",
    city,
    facts: Object.entries(answers)
      .filter(([, value]) => value)
      .map(([key, value]) => ({
        key,
        value: String(value),
        sourceId: "user-goal",
        confirmation: "proposed" as const,
        revision: 1,
      })),
    evidence: [],
    steps: planned.steps,
    findings: [],
    receipts: [],
    events: [],
    activity: [
      {
        id: makeId("act"),
        kind: "deterministic",
        label: "Formation graph evaluated",
        at: now,
        ok: true,
      },
    ],
    formation: answers,
    explanation: "Filing a registration is not permission to open tomorrow. Fees and timing are shown only where a reviewed source publishes them.",
    coverageNote: planned.coverageNote,
    createdAt: now,
    updatedAt: now,
  };
  return { record, question: nextQuestion(answers) };
}

export function recomputeFormation(record: CaseRecord, patch: Partial<FormationAnswers>): CaseRecord {
  const formation = { ...record.formation, ...patch };
  const planned = stepsFor(formation, record.completedStepIds);
  const previousDone = new Set(record.completedStepIds);
  const stillRelevant = planned.steps.filter((step) => step.bucket !== "not-applicable").map((step) => step.id);
  return {
    ...record,
    formation,
    city: formation.municipality ?? record.city,
    office: formation.municipality ? `Municipality of ${formation.municipality}` : record.office,
    steps: planned.steps,
    checklist: planned.steps
      .filter((step) => step.bucket !== "not-applicable")
      .map((step) => ({ id: step.id, label: step.title })),
    completedStepIds: record.completedStepIds.filter((id) => stillRelevant.includes(id) && previousDone.has(id) && planned.steps.find((step) => step.id === id)?.bucket !== "not-applicable"),
    coverageNote: planned.coverageNote,
    title:
      formation.activity === "consulting"
        ? `Consulting formation in ${formation.municipality ?? "an unstated city"}`
        : `${formation.activity === "cafe" ? "Café" : "Business"} formation in ${formation.municipality ?? "an unstated city"}`,
  };
}

export interface PlanUpdateOptions {
  eventId?: string;
  expectedRevision?: number;
}

export function applySourcedPlanUpdate(
  record: CaseRecord,
  patch: Partial<FormationAnswers>,
  options: PlanUpdateOptions = {},
): CaseRecord {
  const answers = Object.entries(patch).filter(([, value]) => value !== undefined);
  if (answers.length === 0) throw new Error("Plan update needs an answer.");
  if (options.expectedRevision !== undefined && options.expectedRevision !== record.revision) {
    throw new Error("Revision is stale.");
  }
  const eventId = options.eventId ?? makeId("evt");
  if (record.events.some((event) => event.id === eventId)) throw new Error("Duplicate plan event.");

  const baseRevision = record.revision;
  const next = recomputeFormation(record, patch);
  const now = stamp();
  const procedureEvidence = next.steps
    .filter((step) => step.bucket !== "not-applicable" && step.officialUrl)
    .map((step) => {
      const source = PROCEDURES.find((item) => item.id === step.id);
      return {
        id: `procedure:${step.id}`,
        quote: step.title,
        officialUrl: step.officialUrl,
        jurisdiction: source?.jurisdiction === "municipal" ? (next.formation?.municipality ?? "DE") : "DE",
        retrievedAt: source ? `${source.lastChecked}T00:00:00.000Z` : now,
        sourceId: `procedure:${step.id}`,
      };
    });
  const formation = next.formation ?? {};
  const formationKeys = new Set(Object.keys(formation));
  const formationFacts = (Object.keys(formation) as (keyof FormationAnswers)[])
    .filter((key) => formation[key] !== undefined)
    .map((key) => {
      const previous = record.facts.find((fact) => fact.key === key);
      return {
        key,
        value: String(formation[key]),
        sourceId: previous?.sourceId ?? "user-goal",
        confirmation: patch[key] !== undefined ? ("confirmed" as const) : (previous?.confirmation ?? "proposed"),
        revision: baseRevision + 1,
      };
    });
  const facts = [...record.facts.filter((fact) => !formationKeys.has(fact.key)), ...formationFacts];
  const question = nextQuestion(formation);

  return {
    ...next,
    revision: baseRevision + 1,
    updatedAt: now,
    facts,
    evidence: [...record.evidence.filter((item) => !item.sourceId.startsWith("procedure:")), ...procedureEvidence],
    nextAction: question?.prompt ?? "Review the steps that can start. A filing is not permission to open.",
    events: [
      ...record.events,
      {
        id: eventId,
        caseId: record.id,
        baseRevision,
        type: "formation-update",
        actor: "user",
        result: answers.map(([key, value]) => `${key}=${String(value)}`).join(", "),
        at: now,
      },
    ],
    activity: [
      ...next.activity,
      {
        id: makeId("act"),
        kind: "deterministic",
        label: "Sourced formation update applied",
        at: now,
        ok: true,
      },
    ],
  };
}
