import type { ActivityTrace, CaseRecord, Finding, PlanStep } from "../domain";
import { makeId, parseGermanDate, stamp } from "../ids";
import { MOVE_LINKS, MOVE_SECTIONS, portalUrl } from "./places";

export const FIXTURE_LABEL = "Fixture — not live model output";

export function fixtureActivity(label: string): ActivityTrace {
  return { id: makeId("act"), kind: "fixture", label, at: stamp(), ok: true };
}

export function readReviewedText(text: string) {
  const reference = text.match(/Aktenzeichen[:\s]+([A-Z0-9][A-Z0-9\-/]+)/i)?.[1];
  const date = [...text.matchAll(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g)].map((match) => parseGermanDate(match[0])).find(Boolean);
  const lower = text.toLowerCase();
  const city = ["Berlin", "Hamburg", "Munich", "Cologne", "Frankfurt", "Dresden"].find((item) =>
    lower.includes(item.toLowerCase()),
  );
  let kind: CaseRecord["kind"] = "letter";
  let office = "Unrecognised sender";
  let title = "Incoming letter";
  if (/finanzamt/.test(lower)) {
    kind = "tax";
    office = "Finanzamt";
    title = "Letter from the tax office";
  } else if (/krankenkasse/.test(lower)) {
    kind = "health";
    office = "Krankenkasse";
    title = "Health insurance letter";
  } else if (/bürgeramt|burgeramt|kennzeichen/.test(lower)) {
    kind = "permit";
    office = "Bürgeramt";
    title = "Parking permit letter";
  } else if (/moving|move to|umzug|wohnsitz|anmeld/.test(lower)) {
    kind = "move";
    office = city ? `${city} Bürgeramt` : "Federal portal";
    title = city ? `Move to ${city}` : "Residence registration";
  } else if (/reisepass|passport/.test(lower)) {
    kind = "passport";
    office = city ? `${city} citizen office` : "Local citizen office";
    title = "German passport renewal";
  } else if (/café|cafe|consulting|gewerbe|gründ/.test(lower)) {
    kind = "formation";
    office = city ? `Municipality of ${city}` : "Municipality not chosen";
    title = /consult/.test(lower) ? "Consulting formation" : `Café formation in ${city ?? "an unstated city"}`;
  } else if (/wohngeld|housing benefit/.test(lower)) {
    kind = "wohngeld";
    office = "Wohngeldstelle";
    title = "Housing benefit letter";
  }
  return { reference, date, city, kind, office, title };
}

export function fixtureFindings(text: string): { findings: Finding[]; paused: boolean; draft?: string } {
  const urls = [...text.matchAll(/https?:\/\/[^\s]+/gi)].map((match) => match[0]);
  const suspicious = urls.some((url) => /example|login|secure-/i.test(url));
  const credentials = /passwort|password|tan\b/i.test(text);
  const paused = suspicious || credentials;
  const findings: Finding[] = [
    {
      id: "fixture-channel",
      field: "channel",
      observation: suspicious ? "A destination in the letter is not on a reviewed host." : "No suspicious destination was found by the fixture checker.",
      evidence: urls.join(" | ") || "No URL in the reviewed text.",
      uncertainty: FIXTURE_LABEL,
      expected: "An official portal or post",
      necessity: paused ? "unsafe" : "unconfirmed",
      paused,
      affectedAction: paused ? "reply-export" : undefined,
      safeNextStep: "https://verwaltung.bund.de/",
    },
    {
      id: "fixture-information",
      field: "information",
      observation: credentials ? "The text asks for a credential." : "The fixture checker found no credential request.",
      evidence: credentials ? "Credential wording is in the reviewed text." : "No credential wording.",
      uncertainty: FIXTURE_LABEL,
      expected: "Documents named by the procedure",
      necessity: credentials ? "unsafe" : "conditional",
      paused: credentials,
      safeNextStep: "Do not send passwords from this screen.",
    },
  ];
  const draft = paused
    ? "Sehr geehrte Damen und Herren,\n\nich kann den Antwortweg in diesem Schreiben nicht bestätigen und übersende daher keine Unterlagen.\n\nMit freundlichen Grüßen"
    : undefined;
  return { findings, paused, draft };
}

export function fixtureMoveSteps(city?: string): PlanStep[] {
  const links = city ? MOVE_LINKS[city] : undefined;
  const federal = portalUrl("99115005104001");
  return [
    ...MOVE_SECTIONS.map((section) => ({
      id: section.id,
      title: section.label,
      reason: "Shown from the application fixture until the official resolver is wired.",
      bucket: "ready" as const,
      conditions: [`city:${city ?? "unset"}`],
      prerequisites: [],
      sourceIds: ["99115005104001"],
      documents: [section.label],
      authority: links ? `${city} Bürgeramt` : "Federal portal",
      officialUrl: links?.[0]?.url ?? federal,
    })),
    ...(links ?? [{ label: "Federal service", url: federal }]).map((link) => ({
      id: `link-${link.label.toLowerCase().replace(/\s+/g, "-")}`,
      title: link.label,
      reason: "A slot is not booked.",
      bucket: "ready" as const,
      conditions: [`city:${city ?? "unset"}`],
      prerequisites: [],
      sourceIds: ["99115005104001"],
      documents: [],
      officialUrl: link.url,
      authority: city ?? "Federal portal",
    })),
  ];
}

export function fixtureFormationSteps(answers: { city?: string; alcohol?: string; activity?: string }): PlanStep[] {
  const cafe = answers.activity !== "consulting";
  const alcohol = answers.alcohol;
  return [
    {
      id: "trade-registration",
      title: cafe ? "Gewerbeanmeldung" : "Classify the consulting activity",
      reason: cafe ? "Fixture step for a café registration." : "Fixture step. Classification stays open until a source establishes it.",
      bucket: cafe ? "ready" : "needs-answer",
      conditions: [cafe ? "activity:cafe" : "activity:consulting"],
      prerequisites: [],
      sourceIds: ["fixture-formation"],
      documents: ["Identity document"],
      authority: answers.city ? `Municipality of ${answers.city}` : "Municipality",
      officialUrl: "https://www.existenzgruendungsportal.de/",
    },
    {
      id: "alcohol-licence",
      title: "Alcohol service permission",
      reason: alcohol === "yes" ? "Alcohol was answered yes." : alcohol === "no" ? "Alcohol was answered no." : "Alcohol is still unknown.",
      bucket: !cafe || alcohol === "no" ? "not-applicable" : alcohol === "yes" ? "waiting" : "needs-answer",
      conditions: ["alcohol:yes"],
      prerequisites: ["trade-registration"],
      sourceIds: ["fixture-formation"],
      documents: alcohol === "yes" ? ["Premises details"] : [],
      authority: "Gaststättenbehörde",
      officialUrl: answers.city === "Munich" ? "https://stadt.muenchen.de/" : "https://service.berlin.de/dienstleistung/327483/",
    },
  ];
}

export function fixtureGuidance(id: string) {
  return {
    mode: "fixture" as const,
    id,
    fallback: true,
    source: /^\d{11,14}$/.test(id) ? portalUrl(id) : "https://verwaltung.bund.de/",
    fields: { overview: `${FIXTURE_LABEL}. Service ${id} is not loaded from the federal API on this branch.` },
    error: "GET /api/guidance is owned by feature/intelligence and is not mounted here.",
  };
}
