import { CaseAgent } from "../agent";

export type PlateVerdict = "match" | "mismatch" | "unknown";

export function normalizePlate(value: string): string {
  return value
    .toUpperCase()
    .replace(/[–—]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const PLATE = /\b([A-ZÄÖÜ]{1,3}\s*-\s*[A-ZÄÖÜ]{1,2}\s*\d{1,4}(?:\s*[EH])?)\b/gi;

export function platesIn(text: string): string[] {
  return [...new Set([...text.matchAll(PLATE)].map((match) => normalizePlate(match[1])))];
}

/** Attachment gate. CaseAgent.verify is the shared reader; the local pattern is the labeled fallback. */
export function plateVerdict(text: string, expected?: string): PlateVerdict {
  try {
    return CaseAgent.verify(text, expected);
  } catch {
    const found = platesIn(text);
    if (!expected || found.length !== 1) return "unknown";
    return found[0] === normalizePlate(expected) ? "match" : "mismatch";
  }
}
