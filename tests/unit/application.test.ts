import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildAnswerSheet, buildCalendar, buildReplyPdf } from "../../lib/app/exports";
import { plateVerdict } from "../../lib/app/plates";
import { WRONG_PLATE_TEXT } from "../../lib/app/seed";
import { SHIELD_SAMPLES } from "../../lib/shield/findings";
import { applyEvent, approveExport, attachFile, caseFromReviewedText, changeCity, childCase, createSnapshot, linkChild, setAlcohol, setReply } from "../../lib/app/state";

describe("application case flows", () => {
  it("keeps a saved case across a snapshot reload", () => {
    const created = caseFromReviewedText("Finanzamt Mitte\nBitte reichen Sie die Belege ein.", "scan");
    const saved = JSON.parse(JSON.stringify({ ...createSnapshot(), cases: [created] }));
    expect(saved.cases[0].id).toBe(created.id);
    expect(saved.cases[0].sourceText).toContain("Belege");
  });

  it("rejects a mismatched plate and keeps it out of the files", () => {
    const permit = createSnapshot().cases.find((item) => item.id === "permit");
    expect(permit?.plate).toBe("MS-AB 123");
    expect(plateVerdict(WRONG_PLATE_TEXT, "MS-AB 123")).toBe("mismatch");
    const result = attachFile(createSnapshot(), "permit", {
      id: "bad",
      name: "wrong.txt",
      mime: "text/plain",
      size: 10,
      text: WRONG_PLATE_TEXT,
      role: "attachment",
      createdAt: "2026-12-18T00:00:00.000Z",
    });
    expect(result.error).toMatch(/not attached/);
    expect(result.snapshot.cases.find((item) => item.id === "permit")?.files).toHaveLength(0);
  });

  it("resets a linked vehicle case when the city changes", () => {
    const move = caseFromReviewedText("I am moving to Berlin", "describe");
    const checked = { ...move, completedStepIds: ["identity"] };
    const vehicle = { ...childCase(move, "vehicle"), completedStepIds: ["follow-review"], date: "2026-12-28" };
    let snapshot = linkChild({ ...createSnapshot(), cases: [checked, vehicle] }, move.id, vehicle);
    snapshot = changeCity(snapshot, move.id, "Hamburg");
    const parent = snapshot.cases.find((item) => item.id === move.id);
    const child = snapshot.cases.find((item) => item.id === vehicle.id);
    expect(parent?.steps.some((step) => step.officialUrl?.includes("service.berlin.de"))).toBe(false);
    expect(child?.status).toBe("action");
    expect(child?.stale).toBe(true);
    expect(child?.completedStepIds).toEqual([]);
    expect(child?.date).toBeUndefined();
    expect(child?.approval).toBeNull();
  });

  it("exports an approved reply and drops approval after an edit", async () => {
    let snapshot = setReply(createSnapshot(), "permit", "Sehr geehrte Damen und Herren,\nAktenzeichen P-1042", "Post");
    snapshot = approveExport(snapshot, "permit", "Sujay");
    const approved = snapshot.cases.find((item) => item.id === "permit");
    expect(approved?.approval?.name).toBe("Sujay");
    const pdf = await buildReplyPdf(approved!.reply!, "Sujay", true);
    const form = await buildAnswerSheet({ reference: "P-1042", plate: "MS-AB 123", contact: "Post", sample: true });
    const opened = await PDFDocument.load(form);
    expect(opened.getForm().getTextField("Kennzeichen").getText()).toBe("MS-AB 123");
    expect(pdf.byteLength).toBeGreaterThan(100);
    const calendar = buildCalendar("2026-12-28", "permit");
    expect(calendar.value).toContain("Document deadline");
    expect(calendar.value).not.toContain("P-1042");
    const edited = setReply(snapshot, "permit", "Changed", "Telefon");
    expect(edited.cases.find((item) => item.id === "permit")?.approval).toBeNull();
  });

  it("pauses a lookalike letter through Shield and keeps the deadline", () => {
    const created = caseFromReviewedText(SHIELD_SAMPLES.lookalike, "scan");
    expect(created.shieldPaused).toBe(true);
    expect(created.date).toBe("2027-01-20");
    expect(created.findings.some((finding) => finding.necessity === "unsafe")).toBe(true);
    expect(created.verificationDraft ?? "").not.toContain("tk-secure-login.example");
    expect(created.activity.some((item) => item.kind === "fixture" && item.label.includes("Fixture — not live model output"))).toBe(false);
  });

  it("recomputes the company plan when alcohol is answered no", () => {
    const created = caseFromReviewedText("I want to open a café in Berlin", "describe");
    expect(created.kind).toBe("formation");
    expect(created.steps.some((step) => step.id === "alcohol-licence" && step.bucket !== "not-applicable")).toBe(true);
    const updated = setAlcohol({ ...createSnapshot(), cases: [created] }, created.id, "no");
    expect(updated.cases.find((item) => item.id === created.id)?.steps.find((step) => step.id === "alcohol-licence")?.bucket).toBe("not-applicable");
  });

  it("does not apply the same event twice", () => {
    const first = applyEvent(createSnapshot(), { id: "evt-1", caseId: "tax", baseRevision: 1, type: "note", actor: "user", result: "once" });
    expect(first.ok).toBe(true);
    const second = applyEvent(first.snapshot, { id: "evt-1", caseId: "tax", baseRevision: 2, type: "note", actor: "user", result: "again" });
    expect(second.reason).toBe("duplicate");
  });
});
