import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providerStatus, runGrokBuild } from "../server/grok-build";
import { WorkflowError, type WorkflowProposal, type WorkflowRequest } from "./contracts";
import { runFixture } from "./fixture";
import { LIMITS } from "./roles";
import { resetBudgets, runWorkflow } from "./run";

const excerpt = "Bitte reichen Sie die Belege für Ihre Werbungskosten 2025 ein.";

function request(overrides: Partial<WorkflowRequest> = {}): WorkflowRequest {
  return {
    operation: "analyze",
    caseId: "case-1",
    revision: 1,
    consent: true,
    excerpt,
    ...overrides,
  };
}

function proposal(overrides: Partial<WorkflowProposal> = {}): WorkflowProposal {
  return {
    sourceIds: ["letter:page-1"],
    quotes: [{ quote: excerpt, sourceId: "letter:page-1" }],
    tasks: [],
    missingFacts: [],
    warnings: [],
    elapsedMs: 4,
    mode: "live",
    summary: "Read the excerpt.",
    ...overrides,
  };
}

describe("workflow boundary", () => {
  beforeEach(() => resetBudgets());
  afterEach(() => vi.useRealTimers());

  it("routes a goal to the planner and a letter to the analyst, then the reviewer", async () => {
    const plan = await runWorkflow({
      request: request({ operation: "plan", goal: "I want to open a café in Munich tomorrow.", excerpt: undefined }),
      sourceText: "I want to open a café in Munich tomorrow.",
      currentRevision: 1,
      knownSourceIds: ["letter:page-1", "user-goal"],
    });
    expect(plan.mode).toBe("fixture");
    expect(plan.missingFacts).toEqual(["alcohol"]);
    expect(plan.warnings.join(" ")).toMatch(/Fixture runtime/);
    expect(plan.warnings.join(" ")).toMatch(/Roles: planner -> reviewer/);
    expect(plan.summary).toMatch(/Planner/);

    const letter = await runWorkflow({
      request: request(),
      sourceText: excerpt,
      currentRevision: 1,
      knownSourceIds: ["letter:page-1"],
    });
    expect(letter.summary).toMatch(/Analyst/);
    expect(letter.warnings.join(" ")).toMatch(/Roles: analyst -> reviewer/);
    expect(letter.quotes[0]?.quote).toBe(excerpt);
  });

  it("fails closed on a stale revision, a duplicate event, an unknown source, and a fabricated quote", async () => {
    await expect(
      runWorkflow({
        request: request(),
        sourceText: excerpt,
        currentRevision: 2,
        knownSourceIds: ["letter:page-1"],
      }),
    ).rejects.toMatchObject({ code: "stale" });

    await expect(
      runWorkflow({
        request: request(),
        sourceText: excerpt,
        currentRevision: 1,
        knownSourceIds: ["letter:page-1"],
        eventId: "evt-1",
        seenEventIds: ["evt-1"],
      }),
    ).rejects.toMatchObject({ code: "duplicate" });

    await expect(
      runWorkflow({
        request: request(),
        sourceText: excerpt,
        currentRevision: 1,
        knownSourceIds: ["letter:page-1"],
        live: async () => proposal({ sourceIds: ["source-does-not-exist"], quotes: [] }),
      }),
    ).rejects.toMatchObject({ code: "ungrounded" });

    await expect(
      runWorkflow({
        request: request(),
        sourceText: excerpt,
        currentRevision: 1,
        knownSourceIds: ["letter:page-1"],
        live: async () => proposal({ quotes: [{ quote: "This sentence was not in the letter.", sourceId: "letter:page-1" }] }),
      }),
    ).rejects.toMatchObject({ code: "ungrounded" });

    await expect(
      runWorkflow({
        request: request(),
        sourceText: excerpt,
        currentRevision: 1,
        knownSourceIds: ["letter:page-1"],
        live: async () => proposal({ quotes: [{ quote: "   ", sourceId: "letter:page-1" }] }),
      }),
    ).rejects.toMatchObject({ code: "ungrounded" });
  });

  it("rejects an unapproved provider configuration", () => {
    expect(() => runFixture(request(), excerpt, { unapproved: true })).toThrow(WorkflowError);
    expect(() => runFixture(request(), excerpt, { unapproved: true })).toThrow(/not approved/);
  });

  it("cancels a live call that never returns", async () => {
    vi.useFakeTimers();
    const pending = runWorkflow({
      request: request(),
      sourceText: excerpt,
      currentRevision: 1,
      knownSourceIds: ["letter:page-1"],
      live: () => new Promise(() => {}),
    });
    const assertion = expect(pending).rejects.toMatchObject({ code: "cancelled" });
    await vi.advanceTimersByTimeAsync(LIMITS.timeoutMs);
    await assertion;
  });

  it("reports provider status without sending a live request", async () => {
    const status = providerStatus();
    expect(status.model).toBe("grok-4.7");
    expect(status.sdk).toBe("@cursor/sdk");
    if (status.configured) {
      expect(status.mode).toBe("live");
      return;
    }
    expect(status.mode).toBe("fixture");
    await expect(runGrokBuild({ sender: "unknown", intent: "unclear", documents: [], deadline: "none found", verifySender: false }, new AbortController().signal)).rejects.toMatchObject({ code: "unapproved" });
  });
});
