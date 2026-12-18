import type { ActivityTrace, Finding } from "../domain";
import { makeId, stamp } from "../ids";
import { explicitDeadline, readLetter } from "../letter";
import { ISSUERS, extractDestinations, issuerForText, judgeHost, type HostJudgement } from "./issuers";

export interface ShieldResult {
  findings: Finding[];
  paused: boolean;
  draft?: string;
  activity: ActivityTrace[];
  destinations: ReturnType<typeof extractDestinations>;
  judgements: HostJudgement[];
}

const CREDENTIAL =
  /(?:senden|schicken|nennen|eingeben|mitteilen|übersenden|uebersenden|reply with|send)[\s\S]{0,80}(passwor[td]|kennwort|\bpin\b|\btan\b|zugangsdaten|seed phrase|one-time code)|(?:passwor[td]|kennwort|\bpin\b|\btan\b|zugangsdaten|seed phrase|one-time code)[\s\S]{0,80}(?:senden|schicken|nennen|eingeben|mitteilen|übersenden|uebersenden)|(?:geben|tragen)\s+sie[\s\S]{0,160}?(?:passwor[td]|kennwort|\bpin\b|\btan\b|zugangsdaten)/i;
const EXTRA_DOCUMENT = /benötigen wir zusätzlich|über den üblichen Nachweis|Impfbescheinigung/i;

function lineAt(text: string, index: number): string {
  const start = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  const end = text.indexOf("\n", index);
  return text.slice(start, end === -1 ? text.length : end).trim();
}

function snippet(text: string, pattern: RegExp): string | undefined {
  const match = pattern.exec(text);
  if (!match || match.index === undefined) return undefined;
  return lineAt(text, match.index);
}

function firstLine(text: string): string {
  return text.split("\n").map((line) => line.trim()).find(Boolean) ?? text.trim();
}

export function buildShield(input: { text: string; office?: string }): ShieldResult {
  const destinations = extractDestinations(input.text);
  const judgements = destinations.map((item) => judgeHost(item.host));
  const suspicious = judgements.filter((item) => item.status !== "listed");
  const credentialAsk = CREDENTIAL.test(input.text);
  const unusualDocument = EXTRA_DOCUMENT.test(input.text);
  const findings: Finding[] = [];
  const now = stamp();

  const claimed = input.office ?? "Unstated sender";
  const issuer = issuerForText(input.text, input.office) ?? ISSUERS.find((item) => input.office && item.name.toLowerCase().includes(input.office.toLowerCase().slice(0, 6)));
  const senderEvidence = issuer ? snippet(input.text, new RegExp(issuer.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")) : firstLine(input.text);

  findings.push({
    id: "shield-sender",
    field: "sender",
    observation: `The letter claims to come from ${claimed}.`,
    evidence: senderEvidence || firstLine(input.text),
    uncertainty: issuer
      ? "The name matches a reviewed issuer label. The file itself is not authenticated. A scan or photo is not a signature check."
      : "The claimed sender is not tied to a reviewed issuer record. A scan or photo is not a signature check.",
    expected: issuer ? issuer.name : "A sender whose domain and channel are in the registry",
    necessity: issuer ? "conditional" : "unconfirmed",
    safeNextStep: issuer ? `Use the reviewed contact route for ${issuer.name}.` : "Ask the organisation through a channel you already use.",
  });

  const destinationEvidence = destinations.map((item) => item.raw).filter((raw) => input.text.includes(raw));
  findings.push({
    id: "shield-origin",
    field: "origin",
    observation: destinations.length
      ? "Destinations were read from the letter and kept as inert text."
      : "The letter text contains no URL, email address or QR payload.",
    evidence: destinationEvidence[0] ?? firstLine(input.text),
    uncertainty: "Reading a destination does not fetch it and does not prove who created the file. A scan or photo is not a signature check.",
    expected: issuer ? issuer.domains.join(", ") : "No unexpected host",
    necessity: "unconfirmed",
    safeNextStep: "Compare the host with the registry. Do not open the destination from the document.",
  });

  const badChannel = suspicious.find((item) => item.status === "lookalike" || item.status === "misleading-subdomain" || item.status === "third-party" || item.status === "unknown");
  const channelRaw = badChannel
    ? destinations.find((item) => item.host === badChannel.host)?.raw
    : destinationEvidence[0];
  findings.push({
    id: "shield-channel",
    field: "channel",
    observation: badChannel
      ? badChannel.note
      : judgements.length
        ? "Every extracted host is on a reviewed issuer list."
        : "No reply channel is embedded in the letter.",
    evidence: channelRaw && input.text.includes(channelRaw) ? channelRaw : firstLine(input.text),
    uncertainty: badChannel ? "The channel should be treated as unverified." : "A listed host still does not prove this particular file was issued by them.",
    expected: issuer?.channels.join(", ") ?? "An official portal or post",
    necessity: badChannel ? "unsafe" : "conditional",
    affectedAction: badChannel ? "reply-export" : undefined,
    paused: Boolean(badChannel),
    safeNextStep: issuer?.contactRoute ?? "https://verwaltung.bund.de/",
  });

  const informationEvidence = credentialAsk
    ? snippet(input.text, CREDENTIAL) ?? firstLine(input.text)
    : unusualDocument
      ? snippet(input.text, EXTRA_DOCUMENT) ?? firstLine(input.text)
      : destinationEvidence[0] ?? firstLine(input.text);
  findings.push({
    id: "shield-information",
    field: "information",
    observation: credentialAsk
      ? "The letter asks for a credential or access secret."
      : unusualDocument
        ? "The letter asks for a document outside the reviewed request types."
        : "The letter asks for case information or documents, not a password.",
    evidence: informationEvidence,
    uncertainty: credentialAsk
      ? "A genuine office does not need a password to identify a case."
      : unusualDocument
        ? "Whether this extra document is necessary is unconfirmed. Ask through the official route."
        : "Whether each requested document is necessary still depends on the procedure.",
    expected: credentialAsk ? "Never send passwords, PINs or one-time codes by reply" : "Only documents the procedure actually names",
    necessity: credentialAsk ? "unsafe" : unusualDocument ? "unconfirmed" : "conditional",
    affectedAction: credentialAsk ? "reply-export" : undefined,
    paused: credentialAsk,
    safeNextStep: credentialAsk
      ? "Do not put the secret in a reply. Contact the organisation through its own portal."
      : "Match each requested document to the procedure before sending it.",
  });

  const paused = findings.some((item) => item.paused);
  const draft = paused
    ? [
        "Sehr geehrte Damen und Herren,",
        "",
        "ich habe ein Schreiben erhalten, dessen Antwortweg ich nicht bestätigen kann.",
        "Ich übersende daher auf diesem Weg keine Unterlagen und keine Zugangsdaten.",
        "Bitte bestätigen Sie den Vorgang über den von mir unabhängig geöffneten Behörden- oder Versichererzugang.",
        "",
        "Mit freundlichen Grüßen",
      ].join("\n")
    : undefined;

  return {
    findings,
    paused,
    draft,
    destinations,
    judgements,
    activity: [
      {
        id: makeId("act"),
        kind: "deterministic",
        label: paused ? "Shield paused the affected reply" : "Shield compared destinations locally",
        at: now,
        ok: true,
      },
    ],
  };
}

export interface LetterIntervention extends ShieldResult {
  deadline?: string;
  contactRoute: string;
  replyAllowed: boolean;
  uncertainties: string[];
}

export function interveneLetter(text: string, office?: string): LetterIntervention {
  const reading = readLetter(text);
  const shield = buildShield({ text, office: office ?? reading.office });
  const issuer = issuerForText(text, office ?? reading.office);
  return {
    ...shield,
    deadline: explicitDeadline(text),
    contactRoute: issuer?.contactRoute ?? "https://verwaltung.bund.de/",
    replyAllowed: !shield.paused,
    uncertainties: reading.uncertainties,
  };
}

export const SHIELD_SAMPLES = {
  benign: `Techniker Krankenkasse
Ihre Mitgliedsbestätigung ist in Arbeit.
Bitte antworten Sie über https://www.tk.de/ wenn Sie eine Frage haben.
Es werden keine Zugangsdaten benötigt.`,
  lookalike: `Techniker Krankenkasse
Bitte laden Sie die Unterlagen hier hoch: https://tk-secure-login.example/upload
QR: https://tk-secure-login.example/qr
Frist: 20.01.2027`,
  password: `Techniker Krankenkasse
Bitte senden Sie uns Ihr Passwort und die aktuelle TAN, damit wir das Konto prüfen können.
Antwort an hilfe@tk-support.example`,
  unusual: `Techniker Krankenkasse
Für den Leistungsfall benötigen wir zusätzlich das Original der Impfbescheinigung von 2019.
Antworten Sie per Post an die Ihnen bekannte Mitgliedsadresse.
Eine Notwendigkeit über den üblichen Nachweis hinaus ist im Schreiben nicht begründet.`,
};
