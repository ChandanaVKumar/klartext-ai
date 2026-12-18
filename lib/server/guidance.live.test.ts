import { describe, expect, it } from "vitest";
import { clearGuidanceCache, loadGuidance } from "./guidance";

const live = process.env.AMTLY_LIVE_GUIDANCE === "1";

describe.skipIf(!live)("live federal guidance", () => {
  it("reads the main-residence steckbrief without treating a title as complete detail", async () => {
    clearGuidanceCache();
    const payload = await loadGuidance("99115005104001");
    expect(payload.id).toBe("99115005104001");
    expect(payload.source).toContain("99115005104001");
    expect(payload.fields.overview?.length).toBeGreaterThan(0);
    expect(payload.fallback).toBe(true);
    expect(payload.fields.documents).toBeUndefined();
    expect(payload.fields.office).toBeUndefined();
  });
});
