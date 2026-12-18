import type { CaseFile, CaseRecord, ContactPreference } from "./domain";
import { explicitDeadline, extractPlates, normalizePlate, quoteExists, readLetter, translateLetterFixture } from "./letter";
import { makeId, stamp } from "./ids";
import { buildShield } from "./shield/findings";
import { planFromText } from "./procedures/graph";

export type PlateVerdict = "match" | "mismatch" | "unknown";

export interface AgentStartInput {
  text: string;
  entry: "scan" | "describe" | "call" | "sample";
  demo?: boolean;
  pages?: { page: number; text: string; source: "selectable" | "ocr" | "manual" | "pending" }[];
  translation?: string;
}

export const CaseAgent = {
  start(input: AgentStartInput): CaseRecord {
    const text = input.text.trim();
    const reading = readLetter(text);
    const formation = input.entry === "describe" || input.entry === "call" ? planFromText(text) : undefined;
    const now = stamp();
    const id = makeId(input.demo ? "demo" : "case");
    const shield = buildShield({ text, office: reading.office });

    if (formation) {
      const record = formation.record;
      record.id = id;
      record.entryType = input.entry;
      record.sourceText = text;
      record.activity.unshift({
        id: makeId("act"),
        kind: "deterministic",
        label: "Planner prepared a formation roadmap from the goal",
        at: now,
        ok: true,
      });
      return record;
    }

    const kind =
      reading.kindHint === "tax"
        ? "tax"
        : reading.kindHint === "health"
          ? "health"
          : reading.kindHint === "permit"
            ? "permit"
            : reading.kindHint === "housing"
              ? "wohngeld"
              : "letter";

    const title =
      kind === "tax"
        ? "Letter from the tax office"
        : kind === "permit"
          ? "Parking permit letter"
          : kind === "health"
            ? "Health insurance letter"
            : kind === "wohngeld"
              ? "Housing benefit letter"
              : "Incoming letter";

    return {
      id,
      revision: 1,
      title,
      office: reading.office ?? "Unrecognised sender",
      kind,
      status: shield.paused ? "action" : "action",
      nextAction: shield.paused ? "Verify the sender before preparing a reply" : reading.nextAction,
      sourceText: text,
      checklist: reading.requestedDocuments.map((label, index) => ({
        id: `req-${index + 1}`,
        label,
      })),
      completedStepIds: [],
      files: [],
      date: explicitDeadline(text),
      entryType: input.entry,
      reference: reading.reference,
      plate: reading.plateCandidates.length === 1 ? reading.plateCandidates[0] : undefined,
      pageEvidence: (input.pages ?? [{ page: 1, text, source: "manual" as const }]).map((page) => ({
        page: page.page,
        text: page.text,
        source: page.source,
        marker: `— page ${page.page} —`,
      })),
      translation: input.translation ?? translateLetterFixture(text),
      explanation: reading.nextAction,
      facts: [],
      evidence: reading.snippets.flatMap((snippet) => {
        const pages = input.pages ?? [{ page: 1, text }];
        const page = pages.find((item) => quoteExists(item.text, snippet.quote));
        if (!page) return [];
        return [
          {
            id: makeId("ev"),
            quote: snippet.quote,
            page: page.page,
            jurisdiction: "DE",
            retrievedAt: now,
            sourceId: `letter:${snippet.label}:page-${page.page}`,
          },
        ];
      }),
      steps: [],
      findings: shield.findings,
      receipts: [],
      events: [],
      activity: [
        {
          id: makeId("act"),
          kind: input.demo ? "fixture" : "deterministic",
          label: input.demo ? "Fixture letter intake" : "Deterministic letter reading",
          at: now,
          ok: true,
        },
        ...shield.activity,
        ...(input.translation
          ? []
          : [
              {
                id: makeId("act"),
                kind: "fixture" as const,
                label: "Translation fixture until a consented live review",
                at: now,
                ok: true,
              },
            ]),
      ],
      shieldPaused: shield.paused,
      verificationDraft: shield.draft,
      coverageNote: reading.uncertainties.join(" "),
      createdAt: now,
      updatedAt: now,
    };
  },

  verify(text: string, plate: string | undefined): PlateVerdict {
    const plates = extractPlates(text);
    if (!plate || plates.length !== 1) return "unknown";
    return normalizePlate(plates[0]) === normalizePlate(plate) ? "match" : "mismatch";
  },

  draft(item: {
    reference?: string;
    plate?: string;
    contact?: ContactPreference;
    evidenceName?: string;
    office?: string;
  }): string {
    const reference = item.reference ?? "ohne Aktenzeichen";
    const plate = item.plate ? normalizePlate(item.plate) : "ohne Kennzeichen";
    const contact = item.contact ?? "Post";
    const evidence = item.evidenceName ?? "die genannte Unterlage";
    return [
      `Sehr geehrte Damen und Herren,`,
      ``,
      `zu Ihrem Schreiben mit dem Aktenzeichen ${reference} übersende ich ${evidence}.`,
      `Das Kennzeichen lautet ${plate}.`,
      `Bitte kontaktieren Sie mich per ${contact}.`,
      ``,
      `Mit freundlichen Grüßen`,
    ].join("\n");
  },
};

export function fileMatchesPlate(file: Pick<CaseFile, "text" | "plate">, plate?: string): PlateVerdict {
  return CaseAgent.verify(file.text || file.plate || "", plate);
}
