import type { CaseFile } from "./domain";

export interface EvidenceCheck {
  ok: boolean;
  failures: string[];
}

export function checkEvidence(
  file: Pick<CaseFile, "holder" | "period" | "reference" | "text" | "expires" | "requiredPages" | "page">,
  expected: { holder?: string; period?: string; reference?: string; requiredPages?: number[]; today?: string },
): EvidenceCheck {
  const failures: string[] = [];
  if (expected.holder && file.holder && file.holder !== expected.holder) failures.push("holder");
  if (expected.period && file.period && file.period !== expected.period) failures.push("period");
  if (expected.reference && file.reference && file.reference !== expected.reference) failures.push("reference");
  if (expected.requiredPages?.length) {
    const present = new Set(expected.requiredPages);
    if (file.page && !present.has(file.page)) failures.push("pages");
    if (!file.page && !file.text) failures.push("pages");
  }
  if (file.expires && expected.today && file.expires < expected.today) failures.push("expiry");
  return { ok: failures.length === 0, failures };
}
