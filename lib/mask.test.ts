import { describe, expect, it } from "vitest";
import { looksUnmasked, maskLetter, unmask } from "./mask";

const TK = `Techniker Krankenkasse
Alex Beispiel
Musterweg 12
12345 Musterstadt
Aktenzeichen
DEMO-TK-2026-042
Versichertennummer
DEMO-000042
Guten Tag Alex Beispiel,
für die Prüfung Ihrer Beitragshöhe benötigen wir aktuelle Angaben zu Ihren Einnahmen. Bitte
reichen Sie die folgenden Unterlagen bis zum 15.01.2027 ein:
• den ausgefüllten Fragebogen zu Ihren Einnahmen und
• eine Kopie aller Seiten Ihres zuletzt vorliegenden Einkommensteuerbescheids.`;

describe("maskLetter", () => {
  it("removes name, address and identifiers but keeps the request and deadline", () => {
    const { masked, map } = maskLetter(TK);
    for (const secret of ["Alex Beispiel", "Musterweg 12", "12345 Musterstadt", "DEMO-TK-2026-042", "DEMO-000042"]) {
      expect(masked).not.toContain(secret);
      expect(Object.values(map)).toContain(secret);
    }
    expect(masked).toContain("Techniker Krankenkasse");
    expect(masked).toContain("15.01.2027");
    expect(masked).toContain("Fragebogen");
    expect(masked).toContain("Einkommensteuerbescheids");
    expect(masked).toMatch(/Guten Tag \[NAME_1\]/);
  });

  it("masks IBAN, email, phone, tax ID, insurance number and birth date", () => {
    const text = "Sehr geehrte Frau Dr. Maria Muster,\nIBAN DE89 3704 0044 0532 0130 00\nmail: maria@example.org\nTel. 030 1234567\nSteuer-ID: 12 345 678 901\nVersicherten-Nr. A123456789\ngeboren am 01.02.1990\nZahlen Sie 120,00 EUR bis 01.03.2027.";
    const { masked } = maskLetter(text);
    expect(masked).not.toMatch(/Maria Muster|DE89|maria@|1234567|345 678|A123456789|01\.02\.1990/);
    expect(masked).toContain("120,00 EUR");
    expect(masked).toContain("01.03.2027");
    expect(looksUnmasked(masked)).toEqual([]);
  });

  it("round-trips a drafted reply back to real details on the device", () => {
    const { masked, map } = maskLetter(TK);
    const draft = `Sehr geehrte Damen und Herren,\nanbei erhalten Sie die Unterlagen.\nMit freundlichen Grüßen\n[NAME_1]\n${masked.includes("[ID_1]") ? "Aktenzeichen [ID_1]" : ""}`;
    const real = unmask(draft, map);
    expect(real).toContain("Alex Beispiel");
    expect(real).toContain("DEMO-TK-2026-042");
  });

  it("flags raw identifiers the server must refuse", () => {
    expect(looksUnmasked("IBAN DE89370400440532013000")).toContain("IBAN");
    expect(looksUnmasked("a@b.de")).toContain("email");
  });
});

import { buildShield } from "./shield/findings";
import { readFileSync } from "node:fs";
describe("phishing demo letter", () => {
  it("is paused by Shield for the look-alike domain and the PIN/TAN request", () => {
    const text = readFileSync("public/samples/tk-phishing-demo.txt", "utf8");
    const shield = buildShield({ text, office: "Techniker Krankenkasse" });
    expect(shield.paused).toBe(true);
    expect(shield.judgements.some((j) => j.status === "lookalike")).toBe(true);
    expect(shield.findings.some((f) => f.necessity === "unsafe" && /password|PIN|TAN|credential|Zugangsdaten/i.test(`${f.observation} ${f.evidence}`))).toBe(true);
  });
});
