import { describe, expect, it } from "vitest";
import { LOCAL_FORMATION_URLS, PROCEDURES } from "./records";
import { applySourcedPlanUpdate, assertAcyclic, planFromText, stepsFor } from "./graph";

const CAFE = "I want to open a café in Munich tomorrow.";

describe("formation graph", () => {
  it("asks about alcohol and keeps trade registration ready for a Munich café", () => {
    const planned = planFromText(CAFE);
    expect(planned?.question?.key).toBe("alcohol");
    const steps = planned?.record.steps ?? [];
    expect(steps.find((step) => step.id === "trade-registration")?.bucket).toBe("ready");
    expect(steps.find((step) => step.id === "trade-registration")?.officialUrl).toBe(LOCAL_FORMATION_URLS.Munich.trade);
    expect(steps.find((step) => step.id === "food-premises")?.bucket).toBe("waiting");
    expect(steps.find((step) => step.id === "alcohol-licence")?.bucket).toBe("needs-answer");
    expect(steps.find((step) => step.id === "tax-registration")?.officialUrl).toBe("https://www.elster.de/");
    expect(planned?.record.explanation).toMatch(/not permission to open tomorrow/i);
  });

  it("drops only the alcohol step when the answer is no and cites the remaining official pages", () => {
    const started = planFromText(CAFE)?.record;
    if (!started) throw new Error("missing plan");
    const withTrade = { ...started, completedStepIds: ["trade-registration"] };
    const updated = applySourcedPlanUpdate(withTrade, { alcohol: "no" }, { eventId: "evt-alcohol", expectedRevision: 1 });
    expect(updated.revision).toBe(2);
    expect(updated.events[0]).toMatchObject({ id: "evt-alcohol", baseRevision: 1, caseId: started.id, type: "formation-update" });
    expect(updated.completedStepIds).toContain("trade-registration");
    expect(updated.checklist.map((item) => item.id)).not.toContain("alcohol-licence");
    expect(updated.steps.find((step) => step.id === "alcohol-licence")?.bucket).toBe("not-applicable");
    expect(updated.steps.find((step) => step.id === "alcohol-licence")?.officialUrl).toBeUndefined();
    expect(updated.steps.find((step) => step.id === "food-premises")?.bucket).toBe("ready");
    expect(updated.steps.find((step) => step.id === "food-premises")?.officialUrl).toBe(LOCAL_FORMATION_URLS.Munich.food);
    const trade = updated.evidence.find((item) => item.sourceId === "procedure:trade-registration");
    expect(trade?.quote).toBe("Gewerbeanmeldung");
    expect(trade?.officialUrl).toBe(LOCAL_FORMATION_URLS.Munich.trade);
    expect(trade?.retrievedAt).toBe("2026-12-18T00:00:00.000Z");
    expect(updated.evidence.some((item) => item.officialUrl?.includes("gaststaettenerlaubnis"))).toBe(false);
    expect(updated.facts.find((fact) => fact.key === "alcohol")).toMatchObject({ value: "no", confirmation: "confirmed" });
    expect(updated.receipts).toEqual(started.receipts);
    expect(updated.files).toEqual(started.files);
    const withNote = applySourcedPlanUpdate(
      { ...withTrade, facts: [...withTrade.facts, { key: "note", value: "keep", sourceId: "user-goal", confirmation: "confirmed", revision: 1 }] },
      { alcohol: "no" },
      { eventId: "evt-note" },
    );
    expect(withNote.facts.find((fact) => fact.key === "note")?.value).toBe("keep");
  });

  it("keeps the alcohol permission when the answer is yes", () => {
    const started = planFromText(CAFE)?.record;
    if (!started) throw new Error("missing plan");
    const updated = applySourcedPlanUpdate(started, { alcohol: "yes" }, { eventId: "evt-yes" });
    const alcohol = updated.steps.find((step) => step.id === "alcohol-licence");
    expect(alcohol?.bucket).toBe("waiting");
    expect(alcohol?.officialUrl).toBe(LOCAL_FORMATION_URLS.Munich.alcohol);
    expect(updated.evidence.some((item) => item.officialUrl === LOCAL_FORMATION_URLS.Munich.alcohol)).toBe(true);
  });

  it("replaces Munich links on a city change and keeps the federal tax page", () => {
    const started = planFromText(CAFE)?.record;
    if (!started) throw new Error("missing plan");
    const updated = applySourcedPlanUpdate(started, { municipality: "Hamburg" }, { eventId: "evt-city" });
    expect(updated.steps.every((step) => !step.officialUrl?.includes("muenchen"))).toBe(true);
    expect(updated.evidence.every((item) => !item.officialUrl?.includes("muenchen"))).toBe(true);
    expect(updated.steps.find((step) => step.id === "trade-registration")?.officialUrl).toBe(LOCAL_FORMATION_URLS.Hamburg.trade);
    expect(updated.steps.find((step) => step.id === "tax-registration")?.officialUrl).toBe("https://www.elster.de/");
  });

  it("sends an unsupported city to the federal portal without dropping federal pages", () => {
    const planned = planFromText("I want to open a café in Dresden tomorrow.");
    expect(planned?.record.coverageNote).toMatch(/Dresden/);
    expect(planned?.record.steps.find((step) => step.id === "trade-registration")?.officialUrl).toBe("https://verwaltung.bund.de/");
    expect(planned?.record.steps.find((step) => step.id === "tax-registration")?.officialUrl).toBe("https://www.elster.de/");
  });

  it("switches a café to solo consulting and drops premises and alcohol obligations", () => {
    const started = planFromText(CAFE)?.record;
    if (!started) throw new Error("missing plan");
    const updated = applySourcedPlanUpdate(
      started,
      { activity: "consulting", premises: "no", alcohol: "no", hiring: "no", customersOnPremises: "no" },
      { eventId: "evt-consult" },
    );
    const ids = updated.checklist.map((item) => item.id);
    expect(ids).not.toContain("alcohol-licence");
    expect(ids).not.toContain("food-premises");
    expect(ids).not.toContain("trade-registration");
    expect(ids).toContain("tax-registration");
    expect(updated.steps.find((step) => step.id === "tax-registration")?.bucket).toBe("ready");
    expect(updated.steps.find((step) => step.id === "consulting-classification")?.bucket).toBe("needs-answer");
    expect(updated.steps.every((step) => !step.officialUrl?.includes("muenchen"))).toBe(true);
  });

  it("rejects a stale revision and a repeated event without changing the case", () => {
    const started = planFromText(CAFE)?.record;
    if (!started) throw new Error("missing plan");
    expect(() => applySourcedPlanUpdate(started, { alcohol: "no" }, { expectedRevision: 4 })).toThrow(/stale/);
    expect(() => applySourcedPlanUpdate(started, {}, { eventId: "evt-empty" })).toThrow(/needs an answer/);
    const once = applySourcedPlanUpdate(started, { alcohol: "no" }, { eventId: "evt-once" });
    expect(() => applySourcedPlanUpdate(once, { hiring: "no" }, { eventId: "evt-once" })).toThrow(/Duplicate plan event/);
    expect(started.revision).toBe(1);
    expect(once.revision).toBe(2);
  });

  it("unblocks a dependent step only after its applicable dependency is done", () => {
    const answers = planFromText(CAFE)?.record.formation;
    if (!answers) throw new Error("missing answers");
    const waiting = stepsFor({ ...answers, alcohol: "yes" });
    expect(waiting.steps.find((step) => step.id === "food-premises")?.bucket).toBe("waiting");
    const ready = stepsFor({ ...answers, alcohol: "yes" }, ["trade-registration"]);
    expect(ready.steps.find((step) => step.id === "food-premises")?.bucket).toBe("ready");
    expect(ready.steps.find((step) => step.id === "alcohol-licence")?.bucket).toBe("waiting");
  });

  it("rejects a dependency cycle in a caller-supplied graph", () => {
    const cyclic = [
      { ...PROCEDURES[0], id: "a", dependencies: ["b"] },
      { ...PROCEDURES[0], id: "b", dependencies: ["a"] },
    ];
    expect(assertAcyclic(cyclic).ok).toBe(false);
  });
});
