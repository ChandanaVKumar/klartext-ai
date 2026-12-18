import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../app/api/cursor/route";
import { providerStatus } from "../../lib/server/grok-build";
import { caseFromReviewedText } from "../../lib/app/state";
import { preparePrivateAnalysis } from "../../lib/app/private-analysis";
import { privateAnalysisText } from "../../lib/workflows/demo-input";

const endpoint = "http://localhost:3271/api/cursor";
const categories = {
  sender: "municipality", intent: "document request", documents: ["form"],
  deadline: "stated date", verifySender: false,
} as const;

function request(body: unknown) {
  return new Request(endpoint, {
    method: "POST",
    headers: { host: "localhost:3271", origin: "http://localhost:3271", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => vi.unstubAllEnvs());

describe("model input boundary", () => {
  it("keeps live mode off when only a key is present", () => {
    vi.stubEnv("GROK_BUILD_API_KEY", "fake-test-key");
    vi.stubEnv("AMTLY_ENABLE_PRIVATE_GROK", "0");
    expect(providerStatus().mode).toBe("fixture");
  });

  it("rejects personal text, file data and arbitrary ids before reaching a configured provider", async () => {
    vi.stubEnv("GROK_BUILD_API_KEY", "fake-test-key");
    vi.stubEnv("AMTLY_ENABLE_PRIVATE_GROK", "1");
    for (const extra of [
      { excerpt: "private-name@example.invalid" },
      { goal: "private address" },
      { image: "data:image/png;base64,abc" },
      { caseId: "private-case" },
      { sender: "Frau Demo" },
    ]) {
      const response = await POST(request({ ...categories, ...extra }));
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain(Object.values(extra)[0]);
    }
  });

  it("runs a preview of approved categories locally", async () => {
    vi.stubEnv("AMTLY_ENABLE_PRIVATE_GROK", "0");
    const response = await POST(request(categories));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ mode: "fixture" });
  });

  it("projects a letter into categories without copying a name, location, quote, URL or date", () => {
    const letter = caseFromReviewedText(
      "Bürgeramt Berlin\nFrau Mari Test\nBirkenweg 14\nAktenzeichen AB-9876\nKennzeichen B-XY 152\nBitte senden Sie das Antwortblatt.\nFrist: 18.01.2027\nhttps://unsafe.example/path", "scan",
    );
    const profile = preparePrivateAnalysis(letter);
    expect(profile).toMatchObject({ sender: "municipality", deadline: "stated date", documents: ["form"] });
    const text = privateAnalysisText(profile);
    for (const privateValue of ["Berlin", "Mari", "Birkenweg", "AB-9876", "B-XY", "18.01.2027", "unsafe.example", "Bitte senden"]) {
      expect(text).not.toContain(privateValue);
    }
  });

  it("does not mistake issue dates or conflicting deadlines for a confirmed reminder", () => {
    expect(caseFromReviewedText("Ausgestellt am 18.12.2026\nNur zur Kenntnis.", "scan").date).toBeUndefined();
    expect(caseFromReviewedText("Frist: 18.12.2026. Zweite Frist: 20.12.2026.", "scan").date).toBeUndefined();
  });
});
