import { describe, expect, it } from "vitest";
import { applySourcedPlanUpdate, planFromText } from "./procedures/graph";
import { LOCAL_FORMATION_URLS } from "./procedures/records";
import { SHIELD_SAMPLES, interveneLetter } from "./shield/findings";
import { resetBudgets, runWorkflow } from "./workflows/run";

describe("negative controls", () => {
  it("keeps alcohol permission for yes and removes it for no", () => {
    const started = planFromText("I want to open a café in Munich tomorrow.")?.record;
    if (!started) throw new Error("missing plan");
    const yes = applySourcedPlanUpdate(started, { alcohol: "yes" }, { eventId: "neg-yes" });
    const no = applySourcedPlanUpdate(started, { alcohol: "no" }, { eventId: "neg-no" });
    expect(yes.steps.find((step) => step.id === "alcohol-licence")?.officialUrl).toBe(LOCAL_FORMATION_URLS.Munich.alcohol);
    expect(no.checklist.map((item) => item.id)).not.toContain("alcohol-licence");
    expect(no.evidence.some((item) => item.officialUrl === LOCAL_FORMATION_URLS.Munich.alcohol)).toBe(false);
  });

  it("pauses the lookalike letter and leaves the listed portal letter open", () => {
    expect(interveneLetter(SHIELD_SAMPLES.lookalike).replyAllowed).toBe(false);
    expect(interveneLetter(SHIELD_SAMPLES.benign).replyAllowed).toBe(true);
    expect(interveneLetter(SHIELD_SAMPLES.benign).paused).toBe(false);
  });

  it("accepts a verbatim quote and rejects a fabricated one", async () => {
    resetBudgets();
    const excerpt = "Bitte reichen Sie die Belege für Ihre Werbungskosten 2025 ein.";
    const accepted = await runWorkflow({
      request: { operation: "analyze", caseId: "neg", revision: 1, consent: true, excerpt },
      sourceText: excerpt,
      currentRevision: 1,
      knownSourceIds: ["letter:page-1"],
      live: async () => ({
        sourceIds: ["letter:page-1"],
        quotes: [{ quote: excerpt, sourceId: "letter:page-1" }],
        tasks: [],
        missingFacts: [],
        warnings: [],
        elapsedMs: 1,
        mode: "live",
        summary: "Grounded.",
      }),
    });
    expect(accepted.quotes[0]?.quote).toBe(excerpt);
    await expect(
      runWorkflow({
        request: { operation: "analyze", caseId: "neg-2", revision: 1, consent: true, excerpt },
        sourceText: excerpt,
        currentRevision: 1,
        knownSourceIds: ["letter:page-1"],
        live: async () => ({
          sourceIds: ["letter:page-1"],
          quotes: [{ quote: "Send every document you have.", sourceId: "letter:page-1" }],
          tasks: [],
          missingFacts: [],
          warnings: [],
          elapsedMs: 1,
          mode: "live",
          summary: "Ungrounded.",
        }),
      }),
    ).rejects.toMatchObject({ code: "ungrounded" });
  });
});
