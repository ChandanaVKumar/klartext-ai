import { z } from "zod";

export const privateAnalysisInput = z.object({
  sender: z.enum(["tax office", "health insurer", "municipality", "immigration office", "benefits office", "unknown"]),
  intent: z.enum(["document request", "payment request", "appointment", "information notice", "unclear"]),
  documents: z.array(z.enum(["vehicle registration", "form", "receipts", "income proof", "identity proof", "housing proof", "enrolment proof", "other"])).max(8),
  deadline: z.enum(["stated date", "relative period", "multiple dates", "none found"]),
  verifySender: z.boolean(),
}).strict();

export type PrivateAnalysisInput = z.infer<typeof privateAnalysisInput>;

export function privateAnalysisText(input: PrivateAnalysisInput): string {
  const clean = privateAnalysisInput.parse(input);
  return [
    `Sender category: ${clean.sender}.`,
    `Likely purpose: ${clean.intent}.`,
    `Requested document categories: ${clean.documents.join(", ") || "none identified"}.`,
    `Timing: ${clean.deadline}.`,
    `Verify sender through an independently sourced channel before replying: ${clean.verifySender ? "yes" : "no known risk found"}.`,
  ].join("\n");
}
