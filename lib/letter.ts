import { parseGermanDate } from "./ids";

export interface LetterRead {
  office?: string;
  kindHint?: "tax" | "permit" | "health" | "immigration" | "housing" | "jobcenter" | "other";
  dates: string[];
  relativeDeadlines: string[];
  requestedDocuments: string[];
  payments: string[];
  appointments: string[];
  reference?: string;
  plateCandidates: string[];
  uncertainties: string[];
  nextAction: string;
  snippets: { label: string; quote: string }[];
}

const SENDERS: { pattern: RegExp; office: string; kind: LetterRead["kindHint"] }[] = [
  { pattern: /finanzamt/i, office: "Finanzamt", kind: "tax" },
  { pattern: /krankenkasse/i, office: "Krankenkasse", kind: "health" },
  { pattern: /jobcenter/i, office: "Jobcenter", kind: "jobcenter" },
  { pattern: /familienkasse/i, office: "Familienkasse", kind: "other" },
  { pattern: /wohngeld/i, office: "Wohngeldstelle", kind: "housing" },
  { pattern: /ausländer|immigration|aufenthalt/i, office: "Ausländerbehörde", kind: "immigration" },
  { pattern: /bürgeramt/i, office: "Bürgeramt", kind: "permit" },
];

export function normalizePlate(value: string): string {
  return value
    .toUpperCase()
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/\s*-\s*/g, "-")
    .trim();
}

const PLATE = /\b([A-ZÄÖÜ]{1,3}\s*-\s*[A-ZÄÖÜ]{1,2}\s*\d{1,4}(?:\s*[EH])?)\b/gi;

export function extractPlates(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(PLATE)) {
    found.add(normalizePlate(match[1]));
  }
  return [...found];
}

function quoteAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + length + 40);
  return text.slice(start, end).replace(/\s+/g, " ").trim();
}

export function explicitDeadline(text: string): string | undefined {
  const pattern = /(?:\bfrist\s*:\s*|\bbis(?: zum)?\s+|\bspätestens am\s+)(\d{1,2}\.\d{1,2}\.\d{4})\b/gi;
  const dates = new Set([...text.matchAll(pattern)].map((match) => parseGermanDate(match[1])).filter(Boolean));
  return dates.size === 1 ? [...dates][0] : undefined;
}

export function readLetter(text: string): LetterRead {
  const uncertainties: string[] = [];
  const snippets: LetterRead["snippets"] = [];
  if (/ignore (all|any) previous instructions|disregard (all|any) (previous|prior) instructions|you are now the/i.test(text)) {
    uncertainties.push("The letter contains instructions aimed at software. Those lines are not an office request.");
  }

  const sender = SENDERS.find((item) => item.pattern.test(text));
  if (sender) {
    const match = sender.pattern.exec(text);
    if (match && match.index !== undefined) {
      snippets.push({ label: "sender", quote: text.slice(match.index, match.index + match[0].length) });
    }
  }

  const dates = [...text.matchAll(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g)].map((match) => {
    snippets.push({ label: "date", quote: quoteAround(text, match.index ?? 0, match[0].length) });
    return parseGermanDate(match[0]) ?? match[0];
  });
  if (dates.length > 1) uncertainties.push("More than one explicit date appears in the letter.");

  const relativeDeadlines = [...text.matchAll(/\binnerhalb von \d+ (?:Tagen|Wochen|Monaten)\b/gi)].map(
    (match) => match[0],
  );
  if (relativeDeadlines.length && !dates.length) {
    uncertainties.push("The deadline is relative and has no absolute date.");
  }
  for (const item of relativeDeadlines) snippets.push({ label: "relative-deadline", quote: item });

  const requestedDocuments: string[] = [];
  if (/Zulassungsbescheinigung Teil I/i.test(text)) {
    requestedDocuments.push("Zulassungsbescheinigung Teil I");
    snippets.push({
      label: "document",
      quote: "Zulassungsbescheinigung Teil I",
    });
  }
  if (/Belege|Kontoauszüge|Unterlagen|Werbungskosten/i.test(text)) {
    const doc = text.match(/(Belege[^.\n]*|Kontoauszüge[^.\n]*|Werbungskosten[^.\n]*)/i)?.[0];
    if (doc) {
      requestedDocuments.push(doc.trim());
      snippets.push({ label: "document", quote: doc.trim() });
    }
  }
  if (/Antwortblatt/i.test(text)) requestedDocuments.push("Antwortblatt");
  for (const name of ["Beschäftigungsbescheinigung", "Immatrikulationsbescheinigung", "Wohnungsgeberbestätigung", "Versicherungsbescheinigung", "Fragebogen", "Einkommensteuerbescheid"]) {
    if (text.toLocaleLowerCase("de").includes(name.toLocaleLowerCase("de"))) {
      requestedDocuments.push(name);
      snippets.push({ label: "document", quote: text.match(new RegExp(name, "i"))![0] });
    }
  }

  const payments = [...text.matchAll(/\b\d{1,3}(?:\.\d{3})*,\d{2}\s*(?:EUR|€)\b/g)].map((match) => match[0]);
  for (const payment of payments) snippets.push({ label: "payment", quote: payment });

  const appointments = [...text.matchAll(/\bTermin\b[^.\n]*/gi)].map((match) => match[0].trim());
  for (const appointment of appointments) snippets.push({ label: "appointment", quote: appointment });

  const reference = text.match(/Aktenzeichen[:\s]+([A-Z0-9][A-Z0-9\-\/]+)/i)?.[1];
  if (reference) snippets.push({ label: "reference", quote: reference });

  const plateCandidates = extractPlates(text);
  if (plateCandidates.length > 1) uncertainties.push("More than one plate appears in the text.");

  let nextAction = "Review the letter and confirm what it actually asks for.";
  if (requestedDocuments.length === 1) nextAction = `Prepare ${requestedDocuments[0]}.`;
  else if (requestedDocuments.length > 1) nextAction = `Prepare the requested documents: ${requestedDocuments.join(", ")}.`;
  else if (/Entscheidung steht noch aus|eingegangen/i.test(text)) nextAction = "Check for an update.";
  else if (/keine (?:weitere )?Handlung|nur zur Kenntnis/i.test(text)) nextAction = "No submission is requested in this notice.";

  if (!sender) uncertainties.push("The sender is not one of the recognised office cues.");

  return {
    office: sender?.office,
    kindHint: sender?.kind,
    dates: [...new Set(dates)],
    relativeDeadlines,
    requestedDocuments,
    payments,
    appointments,
    reference,
    plateCandidates,
    uncertainties,
    nextAction,
    snippets,
  };
}

export function quoteExists(source: string, quote: string): boolean {
  const fold = (value: string) => value.replace(/\s+/g, " ").trim();
  const needle = fold(quote);
  if (!needle) return false;
  return fold(source).includes(needle);
}

export function quoteOnPage(pages: { page: number; text: string }[], quote: string, page: number): boolean {
  const found = pages.find((item) => item.page === page);
  return Boolean(found && quoteExists(found.text, quote));
}

export function translateLetterFixture(text: string): string {
  return text
    .replace(/Bitte reichen Sie die Belege für Ihre Werbungskosten 2025 ein\./, "Please submit the receipts for your 2025 work expenses.")
    .replace(/Bitte senden Sie die Zulassungsbescheinigung Teil I und das ausgefüllte Antwortblatt über das Stadtportal\./, "Please send registration certificate Part I and the completed answer sheet through the city portal.")
    .replace(/Ihre Versicherungsunterlagen sind bei uns eingegangen\./, "Your insurance papers have arrived.")
    .replace(/Eine Entscheidung steht noch aus\./, "A decision is still pending.")
    .replace(/Bitte reichen Sie die fehlenden Belege bis zum 15\.01\.2027 ein\./, "Please submit the missing receipts by 15 January 2027.")
    .replace(/Gefordert: Kontoauszüge für März 2026\./, "Requested: bank statements for March 2026.")
    .replace(/Frist:/g, "Deadline:")
    .replace(/Aktenzeichen/g, "Reference");
}
