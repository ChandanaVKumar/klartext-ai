import type { WorkflowRequest } from "./contracts";

export function rolesFor(operation: WorkflowRequest["operation"]): Array<"planner" | "analyst" | "reviewer"> {
  if (operation === "plan") return ["planner", "reviewer"];
  if (operation === "review") return ["reviewer"];
  return ["analyst", "reviewer"];
}

export const ROLE_INSTRUCTIONS = {
  planner: `You are Klartext's Planner. Propose questions and federal procedure IDs only. Do not claim a filing is approved. Return JSON with summary, sourceIds, quotes, tasks, missingFacts and warnings. Quotes must be copied from the user goal.`,
  analyst: `You are Klartext's Letter Analyst. Interpret the confirmed excerpt. Return purpose, required action, uncertainty and, when the excerpt is German, a translation. Every exact quote must appear in the excerpt. Do not invent requirements.`,
  reviewer: `You are Klartext's Reviewer. Check every cited fact against the retrieved evidence. Explain unresolved findings. Drop any quote that is not verbatim. Do not approve exports.`,
} as const;

export const LIMITS = {
  maxCallsPerCase: 8,
  timeoutMs: 25000,
  maxExcerpt: 12000,
  maxOutputChars: 6000,
};
