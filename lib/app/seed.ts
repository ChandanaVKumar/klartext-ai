import type { CaseRecord, Snapshot } from "../domain";

const at = "2026-12-18T08:00:00.000Z";

function record(
  partial: Pick<CaseRecord, "id" | "title" | "office" | "kind" | "status" | "nextAction" | "sourceText"> &
    Partial<CaseRecord>,
): CaseRecord {
  return {
    revision: 1,
    checklist: [],
    completedStepIds: [],
    files: [],
    facts: [],
    evidence: [],
    steps: [],
    findings: [],
    receipts: [],
    events: [],
    activity: [
      {
        id: `${partial.id}-seed`,
        kind: "fixture",
        label: "Synthetic seed record",
        at,
        ok: true,
      },
    ],
    createdAt: at,
    updatedAt: at,
    ...partial,
  };
}

export const PERMIT_LETTER = `Bürgeramt Musterstadt
Aktenzeichen P-1042

Bitte senden Sie die Zulassungsbescheinigung Teil I und das ausgefüllte Antwortblatt über das Stadtportal.
Kennzeichen: MS-AB 123
Frist: 28.12.2026
Bitte teilen Sie uns mit, ob wir Sie per Post oder Telefon erreichen sollen.`;

export const WRONG_PLATE_TEXT =
  "Zulassungsbescheinigung Teil I\nKennzeichen MS-AB 132\nDieses Dokument gehört nicht zum Schreiben P-1042.";

export const RIGHT_PLATE_TEXT =
  "Zulassungsbescheinigung Teil I\nKennzeichen MS-AB 123\nFahrzeugschein für das im Schreiben genannte Fahrzeug.";

export function seedCases(): CaseRecord[] {
  return [
    record({
      id: "tax",
      title: "Income tax return",
      office: "Finanzamt Mitte",
      kind: "tax",
      status: "action",
      nextAction: "Submit expense receipts",
      date: "2026-12-22",
      sourceText:
        "Finanzamt Mitte\nBetreff: Einkommensteuer 2025\n\nBitte reichen Sie die Belege für Ihre Werbungskosten 2025 ein.\nEine Frist ist im Schreiben nicht genannt.",
      explanation: "The office asks for 2025 work-expense receipts. The letter states no further requirement.",
      checklist: [
        { id: "tax-receipts", label: "Gather 2025 work-expense receipts" },
        { id: "tax-send", label: "Submit the receipts to Finanzamt Mitte" },
      ],
    }),
    record({
      id: "permit",
      title: "Resident parking permit",
      office: "Bürgeramt Musterstadt",
      kind: "permit",
      status: "progress",
      nextAction: "Send vehicle documents",
      date: "2026-12-28",
      reference: "P-1042",
      plate: "MS-AB 123",
      sourceText: PERMIT_LETTER,
      explanation: "The office asks for registration certificate Part I, an answer sheet, and a contact preference.",
      checklist: [
        { id: "permit-part-i", label: "Attach Zulassungsbescheinigung Teil I for MS-AB 123" },
        { id: "permit-contact", label: "Choose Post or Telefon" },
        { id: "permit-reply", label: "Review and export the reply" },
      ],
      pageEvidence: [{ page: 1, text: PERMIT_LETTER, source: "selectable", marker: "— page 1 —" }],
    }),
    record({
      id: "health",
      title: "Health insurance confirmation",
      office: "Beispiel Krankenkasse",
      kind: "health",
      status: "waiting",
      nextAction: "Check for an update",
      sourceText:
        "Beispiel Krankenkasse\nIhre Versicherungsunterlagen sind bei uns eingegangen.\nEine Entscheidung steht noch aus.\nEs gibt derzeit kein Frist- oder Termindatum.",
      explanation: "Insurance papers arrived and a decision is pending. The letter has no due date.",
      checklist: [{ id: "health-wait", label: "Check for an update from the insurer" }],
    }),
  ];
}

export function seedSnapshot(): Snapshot {
  return {
    version: 1,
    cases: seedCases(),
    settings: {
      displayName: "Sujay",
      profileReuse: false,
      privacyAccepted: false,
      reminderOptIn: false,
    },
    appliedEventIds: [],
  };
}
