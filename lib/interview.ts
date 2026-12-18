import type { CaseRecord, Snapshot } from "./domain";
import { makeId, stamp } from "./ids";
import { recomputeFormation } from "./procedures/graph";

export type Context = "move" | "formation" | "vehicle";
export interface Question {
  key: string; prompt: string; why: string;
  options: { value: string; label: string }[];
  reusable?: boolean;
}
const choices = (...values: string[]) => values.map(value => ({ value, label: value }));
const yn = [{value:"yes",label:"Yes"},{value:"no",label:"No"},{value:"unsure",label:"Not sure"}];
const q = (key: string, prompt: string, why: string, options = yn, reusable = false): Question => ({ key, prompt, why, options, reusable });
const citizenship = q("citizenship", "Which broad citizenship group applies?", "Only needed for the online identity route or a self-employment permission check. No passport number is needed.", choices("German or EU/EEA/Swiss", "other", "prefer not to say"), true);
const QUESTIONS: Record<Context, Question[]> = {
  move: [
    q("registered", "Are you currently registered at a home in Germany?", "An existing registration can change the temporary-stay rules.", yn, true),
    q("stay", "Is this a permanent move or a temporary stay?", "A temporary stay can follow different registration rules.", choices("permanent", "temporary", "unsure")),
    q("abroad", "Do you normally live outside Germany?", "The three-month rule concerns people who normally live abroad and are not registered in Germany.", yn, true),
    q("duration", "How long will you stay?", "We check the three- and six-month thresholds before suggesting an exception.", choices("up to 3 months", "over 3 and up to 6 months", "over 6 months", "unsure")),
    q("assigned", "Is this assigned reception accommodation or another special official accommodation?", "Section 27 BMG has exceptions to the temporary-stay exception; an ordinary rental is different.", yn),
    q("household", "Who is moving?", "Moving with children can require additional family documents.", choices("adults only", "with children", "unsure")),
    q("channel", "How would you like to register?", "We only check digital identity eligibility if you want to use the online route.", choices("in person", "online", "unsure")),
    citizenship,
    q("eid", "Do you have a supported online identity document and its PIN?", "Online registration has its own identity requirements; the city portal must confirm eligibility.", yn, true),
  ],
  formation: [
    q("activity", "What kind of business are you starting?", "Food service, professional work and other trades have different permission paths.", choices("cafe", "consulting", "other regulated activity", "other", "unsure")),
    q("alcohol", "Will you serve alcohol?", "Alcohol licensing depends on the state and operating model."),
    q("premises", "Will you use premises open to customers?", "Premises, food hygiene and building-use requirements may need separate checks."),
    q("hiring", "Will you employ anyone at the start?", "Hiring adds employer registration and social-insurance tasks."),
    q("legalForm", "Which legal form are you considering?", "A company such as a GmbH has different formation steps from a sole trader.", choices("sole trader", "GmbH", "UG", "undecided")),
    citizenship,
    q("selfEmployment", "Does your residence status allow this self-employed activity?", "This is relevant to your business, not a request for your permit or its number.", choices("yes", "needs checking", "prefer not to say")),
  ],
  vehicle: [
    q("vehicleTask", "What are you doing with the vehicle?", "Buying, importing and updating your own address need different documents.", choices("buying a used German vehicle", "buying a new vehicle", "importing a vehicle", "changing my own address", "unsure")),
    q("papers", "Do you have the vehicle registration papers?", "Ownership and registration papers are checked locally; never send their identifiers to the search service."),
    q("insurance", "Do you have the insurance confirmation (eVB)?", "This is generally part of a registration or keeper-change application. We only need yes or no."),
    q("inspection", "Is a valid main inspection (HU) documented?", "Used-vehicle registration normally needs a valid HU if one is due."),
    q("import", "Where is the vehicle coming from?", "Imports need a separate check for approval, customs and tax documents.", choices("EU", "outside EU", "unsure")),
  ],
};
export function contextFor(record: CaseRecord): Context | undefined {
  return record.kind === "move" || record.kind === "formation" || record.kind === "vehicle" ? record.kind : undefined;
}
export function answersFor(record: CaseRecord): Record<string, string> {
  // Only an explicit activity inferred from the goal is carried into a new interview.
  return record.interview?.answers ?? (record.kind === "formation" && record.formation?.activity && record.formation.activity !== "other" ? { activity: record.formation.activity } : {});
}
export function questionsFor(record: CaseRecord, answers = answersFor(record)): Question[] {
  const context = contextFor(record);
  if (!context) return [];
  return QUESTIONS[context].filter(question => {
    const key = question.key;
    if (context === "move") {
      if (key === "abroad") return answers.registered !== "yes";
      if (key === "duration" || key === "assigned") return answers.stay === "temporary";
      if (key === "citizenship" || key === "eid") return answers.channel === "online";
    }
    if (context === "formation") {
      if (key === "alcohol") return answers.activity === "cafe";
      if (key === "selfEmployment") return answers.citizenship !== undefined && answers.citizenship !== "German or EU/EEA/Swiss";
    }
    if (context === "vehicle") {
      if (key === "insurance") return answers.vehicleTask !== "changing my own address";
      if (key === "inspection") return answers.vehicleTask === "buying a used German vehicle";
      if (key === "import") return answers.vehicleTask === "importing a vehicle";
    }
    return true;
  });
}
export function nextInterviewQuestion(record: CaseRecord): Question | undefined {
  const answers = answersFor(record);
  return questionsFor(record, answers).find(question => !answers[question.key]);
}
export function savedSuggestion(snapshot: Snapshot, question: Question) {
  if (!snapshot.settings.profileReuse || !question.reusable) return undefined;
  const fact = snapshot.profile?.facts.find(f => f.key === question.key);
  if (!fact || !question.options.some(option => option.value === fact.value)) return undefined;
  // A saved status is a suggestion, never silent proof of current eligibility.
  return fact;
}
export function answerInterview(snapshot: Snapshot, id: string, key: string, value: string, remember = false, revision?: number): Snapshot {
  const record = snapshot.cases.find(item => item.id === id);
  const context = record && contextFor(record);
  if (!record || !context || (revision !== undefined && revision !== record.revision)) return snapshot;
  const question = questionsFor(record).find(item => item.key === key);
  if (!question?.options.some(option => option.value === value)) return snapshot;
  const order = QUESTIONS[context].map(item => item.key);
  const cutoff = order.indexOf(key);
  const previous = answersFor(record);
  const changed = previous[key] !== value;
  const answers = Object.fromEntries(Object.entries(previous).filter(([k]) => !changed || order.indexOf(k) < cutoff));
  answers[key] = value;
  let next: CaseRecord = { ...record, interview: { answers }, approval: null, completedStepIds: changed ? [] : record.completedStepIds };
  if (context === "formation") {
    const bool = (k: string) => answers[k] === "yes" || answers[k] === "no" ? answers[k] as "yes" | "no" : "unknown";
    next = recomputeFormation(next, {
      activity: answers.activity === "cafe" || answers.activity === "consulting" ? answers.activity : "other",
      premises: bool("premises"), customersOnPremises: bool("premises"), alcohol: bool("alcohol"), hiring: bool("hiring"), legalForm: answers.legalForm,
    });
  }
  if (context === "vehicle" && answers.vehicleTask) {
    const task = answers.vehicleTask;
    const labels = task === "changing my own address"
      ? ["Check the local address-update route", "Identity document and Zulassungsbescheinigung Teil I", "Check whether any additional registration document is needed"]
      : task === "importing a vehicle"
        ? ["Check the country-specific import route with the registration authority", "Check approval / conformity and original foreign documents", "Check customs and vehicle tax documents where applicable", "Prepare identity, insurance confirmation and any tax mandate locally"]
        : ["Identity and original vehicle papers", "Insurance confirmation (eVB), where required", "Prepare the vehicle-tax SEPA mandate locally", task === "buying a new vehicle" ? "Conformity certificate (CoC) or applicable approval evidence" : "Check HU validity and whether the inspection report is needed", "Review the local appointment and application route"];
    const url = record.city === "Berlin" && task === "buying a new vehicle" ? "https://service.berlin.de/dienstleistung/120882/" : record.city === "Berlin" && task === "buying a used German vehicle" ? "https://service.berlin.de/dienstleistung/329036/" : "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=Kraftfahrzeug%20Zulassung";
    next.checklist = labels.map((label, index) => ({id:`vehicle-context-${index}`,label}));
    next.steps = [{id:"vehicle-context-route",title:"Review the appropriate vehicle route",reason:task,bucket:"needs-answer",conditions:[task],prerequisites:[],sourceIds:["vehicle-route"],officialUrl:url,documents:labels}];
    next.coverageNote = record.city === "Berlin" && task !== "importing a vehicle" && task !== "changing my own address" ? "Reviewed Berlin starting point; confirm the exact registration scenario on the authority page." : "This is a preparation checklist. The municipality and import/registration scenario must confirm the complete requirements.";
  }
  const now = stamp();
  next = {
    ...next, revision: record.revision + 1, updatedAt: now,
    facts: [...next.facts.filter(fact => !fact.key.startsWith("interview:")), ...Object.entries(answers).map(([k, v]) => ({ key: `interview:${k}`, value: v, sourceId: "user-confirmed", confirmation: "confirmed" as const, revision: record.revision + 1 }))],
    activity: [...next.activity, { id: makeId("act"), kind: "deterministic", label: "Context answer confirmed locally; dependent approvals and checks reset.", at: now, ok: true }],
  };
  next.nextAction = nextInterviewQuestion(next)?.prompt ?? "Review the tailored recommendations and their official sources.";
  const profile = remember && question.reusable && value !== "unsure" && value !== "prefer not to say"
    ? { facts: [...(snapshot.profile?.facts ?? []).filter(f => f.key !== key), { key, value, confirmedAt: now, sourceCaseId: id }] }
    : snapshot.profile;
  return { ...snapshot, profile, cases: snapshot.cases.map(item => item.id === id ? next : item) };
}
export function forgetProfile(snapshot: Snapshot, key?: string): Snapshot {
  return { ...snapshot, profile: { facts: key ? (snapshot.profile?.facts ?? []).filter(f => f.key !== key) : [] } };
}
export interface Recommendation { title: string; detail: string; url: string }
export function recommendationsFor(record: CaseRecord): Recommendation[] {
  const a = answersFor(record);
  const pending = Boolean(nextInterviewQuestion(record));
  const items: Recommendation[] = [];
  if (record.kind === "move") {
    const exception = a.stay === "temporary" && a.assigned === "no" && (a.registered === "yes" && ["up to 3 months", "over 3 and up to 6 months"].includes(a.duration) || a.registered === "no" && a.abroad === "yes" && a.duration === "up to 3 months");
    items.push({ title: pending ? "Registration eligibility is still being checked" : exception ? "A temporary-stay exception may apply" : "Check registration with the local authority", detail: pending ? "The roadmap is provisional until the relevant answers are confirmed." : exception ? "Section 27 BMG may exempt this temporary home. Verify the circumstances with the authority; the exception does not cover every accommodation or status." : "For a normal main-home move, registration is generally due within two weeks of moving in. Unknown answers and special accommodation require an individual check.", url: "https://www.gesetze-im-internet.de/bmg/__27.html" });
    if (a.household === "with children") items.push({ title: "Check family documents", detail: "The authority may need birth certificates and consent or custody evidence depending on who moves. Check your city's document list.", url: "https://verwaltung.bund.de/leistungsverzeichnis/de/leistung/99115005104001" });
    if (a.channel === "online") items.push({ title: a.eid === "yes" && a.citizenship === "German or EU/EEA/Swiss" ? "Check the online registration route" : "Keep the appointment route available", detail: "A supported identity document, PIN, household circumstances and the local service determine eligibility. An electronic residence permit alone does not establish support for this online service.", url: "https://wohnsitzanmeldung.gov.de/" });
  }
  if (record.kind === "formation") {
    items.push({ title: "Opening tomorrow needs a permission check", detail: "Registration alone is not permission to operate. Confirm activity classification, premises and any sector or state-specific permissions before trading.", url: "https://verwaltung.bund.de/" });
    if (["other", "other regulated activity", "unsure"].includes(a.activity)) items.push({ title: "A sector-specific review is needed", detail: "This planner has detailed café and consulting paths. Other activities need the municipality and relevant chamber to confirm their permit list; the current roadmap is incomplete.", url: "https://verwaltung.bund.de/" });
    if (a.selfEmployment && a.selfEmployment !== "yes") items.push({ title: "Check the right to self-employment first", detail: "Ask the immigration authority about the proposed activity. Do not send your permit number to a search service.", url: "https://www.make-it-in-germany.com/en/working-in-germany/setting-up-business/visa/self-employed" });
  }
  if (record.kind === "vehicle") {
    items.push({ title: a.vehicleTask === "changing my own address" ? "Update the existing registration" : "Prepare the relevant registration route", detail: a.vehicleTask === "importing a vehicle" ? "An imported vehicle needs a country-specific approval and customs/tax review. The standard domestic checklist is not sufficient." : "Check the local vehicle registration authority for the exact route, original documents and appointment. Insurance and inspection details remain on your device.", url: "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=Kraftfahrzeug%20Zulassung" });
    if (a.insurance === "no") items.push({ title: "Request an eVB from your insurer", detail: "Obtain the electronic insurance confirmation before applying where required. Keep its actual code private.", url: "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=Kraftfahrzeug%20Zulassung" });
    if (a.inspection === "no") items.push({ title: "Resolve the main inspection requirement", detail: "Check HU validity and arrange an inspection if needed before applying.", url: "https://verwaltung.bund.de/leistungsverzeichnis/DE/suche?query=Kraftfahrzeug%20Zulassung" });
  }
  return items;
}
