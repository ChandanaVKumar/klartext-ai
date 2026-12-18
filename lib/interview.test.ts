import { describe, expect, it } from "vitest";
import { caseFromReviewedText, createSnapshot } from "./app/state";
import { answerInterview, answersFor, forgetProfile, nextInterviewQuestion, recommendationsFor, savedSuggestion } from "./interview";
function start(text: string) { const record = caseFromReviewedText(text, "describe"); return { ...createSnapshot(), cases: [record] }; }
function answer(s: ReturnType<typeof start>, key: string, value: string, remember = false) { return answerInterview(s, s.cases[0].id, key, value, remember); }
describe("context-aware interview", () => {
  it("routes a generic business, a move and a car purchase to distinct questions", () => {
    expect(nextInterviewQuestion(start("I want to start a company tomorrow in Germany").cases[0])?.key).toBe("activity");
    expect(nextInterviewQuestion(start("I am moving to Hamburg").cases[0])?.key).toBe("registered");
    expect(nextInterviewQuestion(start("I am buying a car in Berlin").cases[0])?.key).toBe("vehicleTask");
  });
  it("checks temporary-stay exceptions without asking blanket nationality questions", () => {
    let s = start("I am moving to Hamburg");
    for (const [k,v] of [["registered","yes"],["stay","temporary"],["duration","over 3 and up to 6 months"],["assigned","no"],["household","adults only"],["channel","in person"]]) s = answer(s,k,v);
    expect(nextInterviewQuestion(s.cases[0])).toBeUndefined();
    expect(recommendationsFor(s.cases[0])[0].title).toContain("exception may apply");
    s = answer(s,"assigned","yes");
    expect(recommendationsFor(s.cases[0])[0].title).not.toContain("exception may apply");
  });
  it("never silently reuses a saved personal fact and supports forgetting", () => {
    let s = start("I am moving to Berlin"); s.settings.profileReuse = true;
    s = answer(s,"registered","yes",true);
    const second = caseFromReviewedText("I am moving to Munich", "describe"); s = { ...s, cases: [second, ...s.cases] };
    const q = nextInterviewQuestion(second)!;
    expect(savedSuggestion(s,q)?.value).toBe("yes");
    expect(answersFor(second).registered).toBeUndefined();
    expect(savedSuggestion(forgetProfile(s),q)).toBeUndefined();
  });
  it("clears dependent answers and approvals and rejects stale or unsupported answers", () => {
    let s = start("I am buying a car in Berlin"); s = answer(s,"vehicleTask","buying a used German vehicle"); s = answer(s,"papers","yes"); s = answer(s,"insurance","yes");
    s.cases[0].approval = {revision: 2, at: "test", name: "fictional"}; s.cases[0].completedStepIds = ["old"];
    const rejected = answerInterview(s,s.cases[0].id,"vehicleTask","importing a vehicle",false,0);
    expect(rejected).toBe(s);
    expect(answer(s,"vehicleTask","private free text")).toBe(s);
    s = answer(s,"vehicleTask","importing a vehicle");
    expect(answersFor(s.cases[0])).toEqual({vehicleTask:"importing a vehicle"});
    expect(s.cases[0].approval).toBeNull(); expect(s.cases[0].completedStepIds).toEqual([]);
  });
});

it("clears old municipal vehicle links when the city changes", async () => {
  const { changeCity } = await import("./app/state");
  let s = start("I am buying a car in Berlin");
  s = answer(s,"vehicleTask","buying a used German vehicle");
  expect(s.cases[0].steps[0].officialUrl).toContain("service.berlin.de");
  s = changeCity(s,s.cases[0].id,"Hamburg");
  expect(s.cases[0].steps.some(step=>step.officialUrl?.includes("service.berlin.de"))).toBe(false);
  expect(s.cases[0].completedStepIds).toEqual([]);
});
