import type { WorkflowProposal, WorkflowRequest } from "./contracts";
import { WorkflowError } from "./contracts";
import { quoteExists } from "../letter";

export interface FixtureOptions {
  invalidSourceId?: boolean;
  stale?: boolean;
  unapproved?: boolean;
  currentRevision?: number;
  knownSourceIds?: string[];
  seenEventIds?: string[];
  eventId?: string;
}

export function runFixture(request: WorkflowRequest, sourceText: string, options: FixtureOptions = {}): WorkflowProposal {
  if (options.unapproved) throw new WorkflowError("Provider configuration is not approved.", "unapproved");
  if (options.eventId && options.seenEventIds?.includes(options.eventId)) {
    throw new WorkflowError("Duplicate provider event.", "duplicate");
  }
  if (options.stale || (options.currentRevision !== undefined && request.revision !== options.currentRevision)) {
    throw new WorkflowError("Revision is stale.", "stale");
  }
  const sourceId = options.invalidSourceId ? "source-does-not-exist" : "letter:page-1";
  const known = new Set(options.knownSourceIds ?? ["letter:page-1", "user-goal", "99115005104001"]);
  if (!known.has(sourceId)) throw new WorkflowError(`Unknown source ${sourceId}.`, "ungrounded");

  const quote = sourceText.split("\n").map((line) => line.trim()).find((line) => line.length > 12) ?? "";
  if (quote && !quoteExists(sourceText, quote)) throw new WorkflowError("Quote is not in the source.", "ungrounded");

  const role = request.role ?? (request.operation === "plan" ? "planner" : request.operation === "review" ? "reviewer" : "analyst");
  const goal = request.goal ?? "";
  const missingFacts =
    request.operation === "plan" && /caf[eé]/i.test(goal) && !/alcohol|alkohol/i.test(goal) ? ["alcohol"] : [];

  const summary =
    role === "planner"
      ? "Planner can only propose procedure questions. The application decides which steps apply."
      : role === "reviewer"
        ? "Reviewer found no extra grounded fact beyond the supplied excerpt."
        : "Analyst read only the confirmed excerpt.";

  return {
    sourceIds: [sourceId],
    quotes: quote ? [{ quote, sourceId }] : [],
    tasks: [],
    missingFacts,
    warnings: ["Fixture runtime. This is not live model output."],
    elapsedMs: 1,
    mode: "fixture",
    summary,
  };
}
