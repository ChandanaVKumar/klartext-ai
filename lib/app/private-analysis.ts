import type { CaseRecord } from "../domain";
import { readLetter } from "../letter";
import { privateAnalysisInput, type PrivateAnalysisInput } from "../workflows/demo-input";

/** Project private text onto a closed vocabulary. Never insert a match or source fragment in the result. */
export function preparePrivateAnalysis(record: CaseRecord): PrivateAnalysisInput {
  const reading = readLetter(record.sourceText);
  const requested = reading.requestedDocuments.join(" ");
  const categories: [RegExp, PrivateAnalysisInput["documents"][number]][] = [
    [/zulassungsbescheinigung|fahrzeugpapier/i, "vehicle registration"],
    [/antwortblatt|fragebogen|formular/i, "form"],
    [/belege|quittung|werbungskosten/i, "receipts"],
    [/einkommen|gehalt|lohn|kontoausz/i, "income proof"],
    [/reisepass|personalausweis|identitätsnachweis/i, "identity proof"],
    [/mietvertrag|wohnungsgeber/i, "housing proof"],
    [/immatrikulation|studienbescheinigung/i, "enrolment proof"],
  ];
  const sender = ({
    tax: "tax office", health: "health insurer", permit: "municipality",
    immigration: "immigration office", housing: "benefits office", jobcenter: "benefits office",
  } as const)[reading.kindHint as "tax" | "health" | "permit" | "immigration" | "housing" | "jobcenter"] ?? "unknown";
  const documents = categories.filter(([pattern]) => pattern.test(requested)).map(([, category]) => category);
  if (!documents.length && requested) documents.push("other");
  const intent = documents.length ? "document request"
    : /überweisen sie|zahlen sie|zahlungserinnerung/i.test(record.sourceText) ? "payment request"
    : reading.appointments.length ? "appointment"
    : /nur zur kenntnis|keine weiteren unterlagen/i.test(record.sourceText) ? "information notice"
    : "unclear";
  const deadline = reading.dates.length > 1 ? "multiple dates"
    : reading.relativeDeadlines.length ? "relative period"
    : record.date ? "stated date" : "none found";
  return privateAnalysisInput.parse({ sender, intent, documents, deadline, verifySender: Boolean(record.shieldPaused) });
}
