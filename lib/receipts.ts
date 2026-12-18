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
  if (!follow.reference) reasons.push("The follow-up has no reference to compare.");
  const byReference = follow.reference
    ? confirmed.filter((item) => item.caseReference === follow.reference)
    : [];
  if (follow.reference && !byReference.length) reasons.push("The follow-up reference does not match a confirmed receipt.");
  const requestedPeriod = followUpText.match(/Zeitraum:\s*([^\n]+)/i)?.[1]?.trim();
  const receipt = byReference.find((item) => !requestedPeriod || item.period === requestedPeriod);
  if (byReference.length && !receipt) reasons.push("The requested period is not confirmed by the matching receipt.");
  const names = new Set(receipt?.listedFiles ?? []);
  const reusable = record.files.filter((file) => names.has(file.name) && file.reviewed !== false).map((file) => file.name);
  const matched = Boolean(receipt) && reasons.length === 0;
  const explicitClose = /hiermit abgeschlossen|vorgang abgeschlossen|keine weiteren unterlagen/i.test(followUpText);
  const draft = matched
    ? [
        "Sehr geehrte Damen und Herren,",
        "",
        `zu dem bestätigten Eingang ${receipt?.caseReference ?? ""} vom ${receipt?.timestamp ?? "dem gespeicherten Zeitpunkt"} liegen die dort genannten Unterlagen bereits vor.`,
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
