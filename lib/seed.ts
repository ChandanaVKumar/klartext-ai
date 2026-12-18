import type { CaseRecord, Settings, Snapshot } from "./domain";

export const DEFAULT_SETTINGS: Settings = {
  displayName: "Sujay",
  profileReuse: false,
  privacyAccepted: false,
  reminderOptIn: false,
};

const taxLetter = `Finanzamt Mitte
Betreff: Einkommensteuer 2025

Bitte reichen Sie die Belege für Ihre Werbungskosten 2025 ein.
Ohne diese Unterlagen können wir den Bescheid nicht abschließen.
Eine Frist ist im Schreiben nicht genannt.`;

const permitLetter = `Bürgeramt Musterstadt
Aktenzeichen P-1042

Bitte senden Sie die Zulassungsbescheinigung Teil I und das ausgefüllte Antwortblatt über das Stadtportal.
Kennzeichen: MS-AB 123
Frist: 28.12.2026
Bitte teilen Sie uns mit, ob wir Sie per Post oder Telefon erreichen sollen.`;

const healthLetter = `Beispiel Krankenkasse
Ihre Versicherungsunterlagen sind bei uns eingegangen.
Eine Entscheidung steht noch aus.
Es gibt derzeit kein Frist- oder Termindatum.`;

function base(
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
        kind: "deterministic",
        label: "Loaded synthetic seed record",
        at: "2026-12-18T08:00:00.000Z",
        ok: true,
      },
    ],
    createdAt: "2026-12-18T08:00:00.000Z",
    updatedAt: "2026-12-18T08:00:00.000Z",
    ...partial,
  };
}

export function seedCases(): CaseRecord[] {
  return [
    base({
      id: "tax",
      title: "Income tax return",
      office: "Finanzamt Mitte",
      kind: "tax",
      status: "action",
      nextAction: "Submit expense receipts",
      sourceText: taxLetter,
      date: "2026-12-22",
      explanation:
        "The office asks for 2025 work-expense receipts. No extra requirements are stated in the letter.",
      checklist: [
        { id: "tax-receipts", label: "Gather 2025 work-expense receipts" },
        { id: "tax-send", label: "Submit the receipts to Finanzamt Mitte" },
      ],
      reference: undefined,
    }),
    base({
      id: "permit",
      title: "Resident parking permit",
      office: "Bürgeramt Musterstadt",
      kind: "permit",
      status: "progress",
      nextAction: "Send vehicle documents",
      sourceText: permitLetter,
      date: "2026-12-28",
      reference: "P-1042",
      plate: "MS-AB 123",
      explanation:
        "The office asks for registration certificate Part I, a completed answer sheet, and a contact preference.",
      checklist: [
        { id: "permit-part-i", label: "Attach Zulassungsbescheinigung Teil I for MS-AB 123" },
        { id: "permit-contact", label: "Choose Post or Telefon" },
        { id: "permit-reply", label: "Review and export the reply" },
      ],
      pageEvidence: [
        {
          page: 1,
          text: permitLetter,
          source: "selectable",
          marker: "— page 1 —",
        },
      ],
    }),
    base({
      id: "health",
      title: "Health insurance confirmation",
      office: "Beispiel Krankenkasse",
      kind: "health",
      status: "waiting",
      nextAction: "Check for an update",
      sourceText: healthLetter,
      explanation: "Insurance papers arrived and a decision is pending. There is no due date in the letter.",
      checklist: [{ id: "health-wait", label: "Check for an update from the insurer" }],
    }),
  ];
}

export function emptySnapshot(): Snapshot {
  return {
    version: 1,
    cases: seedCases(),
    settings: { ...DEFAULT_SETTINGS },
    appliedEventIds: [],
  };
}

export const SAMPLE_PERMIT_TEXT = permitLetter;

export const WRONG_PLATE_TEXT =
  "Zulassungsbescheinigung Teil I\nKennzeichen MS-AB 132\nHalter: A. Beispiel\nDieses Dokument gehört nicht zum Schreiben P-1042.";

export const RIGHT_PLATE_TEXT =
  "Zulassungsbescheinigung Teil I\nKennzeichen MS-AB 123\nHalter: S. Beispiel\nFahrzeugschein für das im Schreiben genannte Fahrzeug.";

export const MIXED_PDF_PAGE_1 = "Finanzamt Muster\nBetreff: Eingang Ihres Schreibens";
export const MIXED_PDF_PAGE_2 =
  "Bitte reichen Sie die fehlenden Belege bis zum 15.01.2027 ein.\nGefordert: Kontoauszüge für März 2026.";
