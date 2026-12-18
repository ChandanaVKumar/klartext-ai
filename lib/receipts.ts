import type { CaseRecord, Receipt } from "./domain";
import { readLetter } from "./letter";

export interface ReceiptDraft {
  issuer?: string;
  caseReference?: string;
  timestamp?: string;
  listedFiles: string[];
  period?: string;
}

export function readReceipt(text: string): ReceiptDraft {
  const reading = readLetter(text);
  const listed = [...text.matchAll(/(?:Datei|Anlage|Dokument):\s*([^\n]+)/gi)].map((match) => match[1].trim());
  const period = text.match(/Zeitraum:\s*([^\n]+)/i)?.[1]?.trim();
  const timestamp = text.match(/(?:Eingang|Zeitpunkt):\s*([0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9:]+Z)?)/)?.[1];
  return {
    issuer: reading.office,
    caseReference: reading.reference,
    timestamp,
    listedFiles: listed,
    period,
  };
}

export interface FollowUpComparison {
  matched: boolean;
  reasons: string[];
  reusable: string[];
  draft?: string;
}

export function compareFollowUp(record: CaseRecord, followUpText: string): FollowUpComparison {
  const follow = readLetter(followUpText);
  const confirmed = record.receipts.filter((item) => item.confirmation === "confirmed");
  const reasons: string[] = [];
  if (!confirmed.length) reasons.push("No confirmed receipt is linked.");
  const referenceOk = follow.reference && confirmed.some((item) => item.caseReference === follow.reference);
  if (follow.reference && !referenceOk) reasons.push("The follow-up reference does not match a confirmed receipt.");
  if (!follow.reference) reasons.push("The follow-up has no reference to compare.");
  const requestedPeriod = followUpText.match(/Zeitraum:\s*([^\n]+)/i)?.[1]?.trim();
  const periodMismatch = confirmed.filter((item) => requestedPeriod && item.period && item.period !== requestedPeriod);
  if (periodMismatch.length) reasons.push("An attachment period does not match the follow-up.");
  const names = new Set(confirmed.flatMap((item) => item.listedFiles));
  const reusable = record.files.filter((file) => names.has(file.name) && file.reviewed !== false).map((file) => file.name);
  const matched = referenceOk && reasons.length === 0;
  const explicitClose = /hiermit abgeschlossen|vorgang abgeschlossen|keine weiteren unterlagen/i.test(followUpText);
  const draft = matched
    ? [
        "Sehr geehrte Damen und Herren,",
        "",
        `zu dem bestätigten Eingang ${confirmed[0]?.caseReference ?? ""} vom ${confirmed[0]?.timestamp ?? "dem gespeicherten Zeitpunkt"} liegen die dort genannten Unterlagen bereits vor.`,
        reusable.length ? `Erneut beziehe ich mich auf: ${reusable.join(", ")}.` : "Weitere Anlagen füge ich erst nach Prüfung bei.",
        "",
        "Mit freundlichen Grüßen",
      ].join("\n")
    : undefined;
  if (explicitClose) reasons.push("The follow-up says the matter is closed. Confirm before marking the case complete.");
  return { matched: Boolean(matched), reasons, reusable, draft };
}

export function receiptFromDraft(draft: ReceiptDraft, id: string): Receipt {
  return {
    id,
    issuer: draft.issuer ?? "Unknown issuer",
    caseReference: draft.caseReference ?? "",
    timestamp: draft.timestamp ?? "",
    listedFiles: draft.listedFiles,
    confirmation: "proposed",
    source: "follow-up-text",
    period: draft.period,
  };
}
