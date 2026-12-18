import { z } from "zod";

export const ALLOWED_MODELS = ["grok-4.7"] as const;

export const requestSchema = z
  .object({
    operation: z.enum(["analyze", "plan", "review", "ocr", "translate"]),
    caseId: z.string().min(1).max(80),
    revision: z.number().int().nonnegative(),
    consent: z.literal(true),
    excerpt: z.string().max(12000).optional(),
    goal: z.string().max(4000).optional(),
    role: z.enum(["planner", "analyst", "reviewer"]).optional(),
    image: z.string().max(1_500_000).optional(),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  })
  .strict();

export const proposalSchema = z
  .object({
    sourceIds: z.array(z.string()),
    quotes: z.array(z.object({ quote: z.string(), sourceId: z.string() }).strict()),
    tasks: z.array(z.object({ id: z.string(), title: z.string() }).strict()),
    missingFacts: z.array(z.string()),
    warnings: z.array(z.string()),
    elapsedMs: z.number(),
    mode: z.enum(["fixture", "live"]),
    summary: z.string(),
  })
  .strict();

export type WorkflowRequest = z.infer<typeof requestSchema>;
export type WorkflowProposal = z.infer<typeof proposalSchema>;

export class WorkflowError extends Error {
  constructor(
    message: string,
    readonly code: "stale" | "duplicate" | "malformed" | "ungrounded" | "unapproved" | "budget" | "cancelled",
  ) {
    super(message);
  }
}
