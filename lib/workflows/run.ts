import { proposalSchema, requestSchema, WorkflowError, type WorkflowProposal, type WorkflowRequest } from "./contracts";
import { runFixture } from "./fixture";
import { quoteExists } from "../letter";
import { LIMITS, rolesFor } from "./roles";

const calls = new Map<string, number>();

export function resetBudgets() {
  calls.clear();
}

export function assertBudget(caseId: string) {
  const used = calls.get(caseId) ?? 0;
  if (used >= LIMITS.maxCallsPerCase) throw new WorkflowError("Per-case call budget is exhausted.", "budget");
  calls.set(caseId, used + 1);
}

export function validateProposal(proposal: WorkflowProposal, sourceText: string, knownSourceIds: string[]): WorkflowProposal {
  const parsed = proposalSchema.parse(proposal);
  for (const sourceId of parsed.sourceIds) {
    if (!knownSourceIds.includes(sourceId)) throw new WorkflowError(`Ungrounded source ${sourceId}.`, "ungrounded");
  }
  for (const quote of parsed.quotes) {
    if (!quote.quote.trim() || !quoteExists(sourceText, quote.quote)) {
      throw new WorkflowError("A proposed quote is not in the source.", "ungrounded");
    }
    if (!parsed.sourceIds.includes(quote.sourceId) && !knownSourceIds.includes(quote.sourceId)) {
      throw new WorkflowError("Quote source is unknown.", "ungrounded");
    }
  }
  return parsed;
}

export async function runWorkflow(input: {
  request: unknown;
  sourceText: string;
  currentRevision: number;
  knownSourceIds: string[];
  live?: (request: WorkflowRequest, signal: AbortSignal) => Promise<WorkflowProposal>;
  signal?: AbortSignal;
  eventId?: string;
  seenEventIds?: string[];
}): Promise<WorkflowProposal> {
  const request = requestSchema.parse(input.request);
  if (request.revision !== input.currentRevision) throw new WorkflowError("Revision is stale.", "stale");
  if (input.eventId && input.seenEventIds?.includes(input.eventId)) throw new WorkflowError("Duplicate event.", "duplicate");
  assertBudget(request.caseId);
  if (input.signal?.aborted) throw new WorkflowError("Cancelled.", "cancelled");
  const sequence = rolesFor(request.operation);
  const routed: WorkflowRequest = { ...request, role: request.role ?? sequence[0] };
  const started = Date.now();
  let proposal: WorkflowProposal;
  if (input.live) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMITS.timeoutMs);
    const onAbort = () => controller.abort();
    input.signal?.addEventListener("abort", onAbort);
    try {
      proposal = await raceAbort(input.live(routed, controller.signal), controller.signal);
      proposal = { ...proposal, mode: "live", elapsedMs: Date.now() - started };
    } catch (error) {
      if (controller.signal.aborted || (error instanceof WorkflowError && error.code === "cancelled")) {
        throw new WorkflowError("Timed out or cancelled.", "cancelled");
      }
      throw error;
    } finally {
      clearTimeout(timer);
      input.signal?.removeEventListener("abort", onAbort);
    }
  } else {
    proposal = runFixture(routed, input.sourceText, {
      currentRevision: input.currentRevision,
      knownSourceIds: input.knownSourceIds,
      eventId: input.eventId,
      seenEventIds: input.seenEventIds,
    });
  }
  const reviewed = validateProposal(proposal, input.sourceText, input.knownSourceIds);
  const roleWarning = `Roles: ${sequence.join(" -> ")}`;
  return {
    ...reviewed,
    warnings: reviewed.warnings.includes(roleWarning) ? reviewed.warnings : [...reviewed.warnings, roleWarning],
  };
}

function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new WorkflowError("Timed out or cancelled.", "cancelled"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new WorkflowError("Timed out or cancelled.", "cancelled"));
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) reject(new WorkflowError("Timed out or cancelled.", "cancelled"));
        else resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}
