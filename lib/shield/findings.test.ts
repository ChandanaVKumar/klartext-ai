import { describe, expect, it } from "vitest";
import { quoteExists } from "../letter";
import { judgeHost } from "./issuers";
import { SHIELD_SAMPLES, interveneLetter } from "./findings";

describe("shield intervention", () => {
  it("pauses a lookalike destination, keeps the deadline, and cites the official route", () => {
    const result = interveneLetter(SHIELD_SAMPLES.lookalike);
    expect(result.paused).toBe(true);
    expect(result.replyAllowed).toBe(false);
    expect(result.deadline).toBe("2027-01-20");
    expect(result.contactRoute).toBe("https://www.tk.de/");
    expect(result.draft).toBeTruthy();
    expect(result.draft).not.toContain("tk-secure-login.example");
    expect(result.destinations.some((item) => item.kind === "qr" && item.raw.includes("tk-secure-login.example"))).toBe(true);
    const channel = result.findings.find((item) => item.field === "channel");
    expect(channel?.paused).toBe(true);
    expect(channel?.necessity).toBe("unsafe");
    expect(channel?.evidence).toContain("https://tk-secure-login.example/upload");
    expect(result.judgements.some((item) => item.status === "lookalike")).toBe(true);
    for (const finding of result.findings) {
      expect(quoteExists(SHIELD_SAMPLES.lookalike, finding.evidence)).toBe(true);
    }
  });

  it("leaves a listed TK portal letter open", () => {
    const result = interveneLetter(SHIELD_SAMPLES.benign);
    expect(result.paused).toBe(false);
    expect(result.replyAllowed).toBe(true);
    expect(result.draft).toBeUndefined();
    expect(result.contactRoute).toBe("https://www.tk.de/");
    expect(result.judgements.every((item) => item.status === "listed")).toBe(true);
    expect(result.findings.find((item) => item.field === "information")?.necessity).toBe("conditional");
  });

  it("pauses a password request and does not copy the secret into the draft", () => {
    const result = interveneLetter(SHIELD_SAMPLES.password);
    expect(result.paused).toBe(true);
    expect(result.findings.find((item) => item.field === "information")).toMatchObject({
      necessity: "unsafe",
      paused: true,
    });
    expect(quoteExists(SHIELD_SAMPLES.password, result.findings.find((item) => item.field === "information")?.evidence ?? "")).toBe(true);
    expect(result.draft).not.toContain("TAN");
    expect(result.draft).not.toContain("tk-support.example");
  });

  it("flags an unusual document request without pausing the letter", () => {
    const result = interveneLetter(SHIELD_SAMPLES.unusual);
    expect(result.paused).toBe(false);
    expect(result.replyAllowed).toBe(true);
    const information = result.findings.find((item) => item.field === "information");
    expect(information?.necessity).toBe("unconfirmed");
    expect(information?.evidence).toContain("Impfbescheinigung");
    expect(result.contactRoute).toBe("https://www.tk.de/");
  });

  it("classifies listed hosts, misleading labels, lookalikes, and third parties", () => {
    expect(judgeHost("www.tk.de").status).toBe("listed");
    expect(judgeHost("login.tk.de").status).toBe("misleading-subdomain");
    expect(judgeHost("tk-secure-login.example").status).toBe("lookalike");
    expect(judgeHost("forms.gle").status).toBe("third-party");
    expect(judgeHost(undefined).status).toBe("missing");
  });
});
