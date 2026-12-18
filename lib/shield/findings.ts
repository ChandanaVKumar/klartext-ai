import type { ActivityTrace, Finding } from "../domain";
import { makeId, stamp } from "../ids";
import { ISSUERS, extractDestinations, judgeHost, type HostJudgement } from "./issuers";

export interface ShieldResult {
  findings: Finding[];
  paused: boolean;
  draft?: string;
  activity: ActivityTrace[];
  destinations: ReturnType<typeof extractDestinations>;
  judgements: HostJudgement[];
}

const CREDENTIAL = /passwor[td]|kennwort|pin\b|tan\b|zugangsdaten|seed phrase|one-time code/i;

export function buildShield(input: { text: string; office?: string }): ShieldResult {
  const destinations = extractDestinations(input.text);
  const judgements = destinations.map((item) => judgeHost(item.host));
  const suspicious = judgements.filter((item) => item.status !== "listed");
  const credentialAsk = CREDENTIAL.test(input.text);
  const findings: Finding[] = [];
  const now = stamp();

  const claimed = input.office ?? "Unstated sender";
  const issuer = ISSUERS.find((item) => input.text.toLowerCase().includes(item.name.toLowerCase().split(" ")[0]) || (input.office && item.name.toLowerCase().includes(input.office.toLowerCase().slice(0, 6))));

  findings.push({
    id: "shield-sender",
    field: "sender",
    observation: `The letter claims to come from ${claimed}.`,
    evidence: claimed,
    uncertainty: issuer ? "The name matches a reviewed issuer label. The file itself is not authenticated." : "The claimed sender is not tied to a reviewed issuer record.",
    expected: issuer ? issuer.name : "A sender whose domain and channel are in the registry",
    necessity: issuer ? "conditional" : "unconfirmed",
    safeNextStep: issuer ? `Use the reviewed contact route for ${issuer.name}.` : "Ask the organisation through a channel you already use.",
  });

  findings.push({
    id: "shield-origin",
    field: "origin",
    observation: destinations.length
      ? "Destinations were read from the letter and kept as inert text."
      : "The letter text contains no URL, email address or QR payload.",
    evidence: destinations.map((item) => `${item.kind}: ${item.raw}`).join(" | ") || "No embedded destination.",
    uncertainty: "Reading a destination does not fetch it and does not prove who created the file.",
    expected: issuer ? issuer.domains.join(", ") : "No unexpected host",
    necessity: "unconfirmed",
    safeNextStep: "Compare the host with the registry. Do not open the destination from the document.",
  });

  const badChannel = suspicious.find((item) => item.status === "lookalike" || item.status === "misleading-subdomain" || item.status === "third-party" || item.status === "unknown");
  findings.push({
    id: "shield-channel",
    field: "channel",
    observation: badChannel
      ? badChannel.note
      : judgements.length
        ? "Every extracted host is on a reviewed issuer list."
        : "No reply channel is embedded in the letter.",
    evidence: judgements.map((item) => `${item.host || "none"} (${item.status})`).join("; ") || "No channel host.",
    uncertainty: badChannel ? "The channel should be treated as unverified." : "A listed host still does not prove this particular file was issued by them.",
    expected: issuer?.channels.join(", ") ?? "An official portal or post",
    necessity: badChannel ? "unsafe" : "conditional",
    affectedAction: badChannel ? "reply-export" : undefined,
    paused: Boolean(badChannel),
    safeNextStep: issuer?.contactRoute ?? "https://verwaltung.bund.de/",
  });

  findings.push({
    id: "shield-information",
    field: "information",
    observation: credentialAsk
      ? "The letter asks for a credential or access secret."
      : "The letter asks for case information or documents, not a password.",
    evidence: credentialAsk ? "Credential wording is present in the source text." : "No credential wording was found by the local checker.",
    uncertainty: credentialAsk
      ? "A genuine office does not need a password to identify a case."
      : "Whether each requested document is necessary still depends on the procedure.",
    expected: credentialAsk ? "Never send passwords, PINs or one-time codes by reply" : "Only documents the procedure actually names",
    necessity: credentialAsk ? "unsafe" : "conditional",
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
