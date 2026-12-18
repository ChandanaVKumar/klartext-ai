import { describe, expect, it } from "vitest";
import { clearGuidanceCache, fieldsFromFederalText, germanModules, loadGuidance } from "./guidance";

const ID = "99115005104001";

const XML = `
<ns0:modulText><ns0:leikaTextmodul><code>02</code></ns0:leikaTextmodul><ns0:inhalt languageCode="de-DE">Wohnsitz Anmeldung</ns0:inhalt></ns0:modulText>
<ns0:modulText><ns0:leikaTextmodul><code>09</code></ns0:leikaTextmodul><ns0:inhalt languageCode="de-DE">&lt;p&gt;Anmeldung innerhalb von 14 Tagen.&lt;/p&gt;</ns0:inhalt></ns0:modulText>
<ns0:modulText><ns0:leikaTextmodul><code>14</code></ns0:leikaTextmodul><ns0:inhalt languageCode="de-DE">Personalausweis</ns0:inhalt></ns0:modulText>
`;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("federal guidance", () => {
  it("reads LeiKa modules and strips markup", () => {
    const modules = germanModules(XML);
    expect(modules.map((item) => item.code)).toEqual(["02", "09", "14"]);
    const fields = fieldsFromFederalText({}, XML);
    expect(fields.overview).toBe("Wohnsitz Anmeldung");
    expect(fields.requirements).toBe("Anmeldung innerhalb von 14 Tagen.");
    expect(fields.documents).toBe("Personalausweis");
    expect(fields.office).toBeUndefined();
  });

  it("keeps a title-only federal record as a portal fallback and does not cache it", async () => {
    clearGuidanceCache();
    let calls = 0;
    const fetchImpl = async (input: RequestInfo | URL) => {
      calls += 1;
      const url = String(input);
      if (url.endsWith("/xzufi")) return new Response("<xml/>", { status: 200 });
      return jsonResponse({ title: "Wohnsitz Anmeldung als Hauptwohnsitz" });
    };
    const first = await loadGuidance(ID, fetchImpl as typeof fetch);
    expect(first.fallback).toBe(true);
    expect(first.fields.overview).toMatch(/Wohnsitz/);
    expect(first.error).toMatch(/documents, requirements, office/);
    expect(first.source).toContain(ID);
    const second = await loadGuidance(ID, fetchImpl as typeof fetch);
    expect(second.fallback).toBe(true);
    expect(calls).toBe(4);
  });

  it("caches a complete record and falls back when the directory id is unknown", async () => {
    clearGuidanceCache();
    let calls = 0;
    const fetchImpl = async (input: RequestInfo | URL) => {
      calls += 1;
      const url = String(input);
      if (url.endsWith("/xzufi")) return new Response(XML, { status: 200 });
      return jsonResponse({ title: "Wohnsitz", behoerde: "Meldebehörde" });
    };
    const payload = await loadGuidance(ID, fetchImpl as typeof fetch);
    expect(payload.fallback).toBe(false);
    expect(payload.fields.office).toBe("Meldebehörde");
    expect(payload.fields.documents).toBe("Personalausweis");
    expect(payload.error).toBeUndefined();
    await loadGuidance(ID, fetchImpl as typeof fetch);
    expect(calls).toBe(2);

    let fetched = false;
    const unknown = await loadGuidance("000", (async () => {
      fetched = true;
      return jsonResponse({});
    }) as typeof fetch);
    expect(fetched).toBe(false);
    expect(unknown.fallback).toBe(true);
    expect(unknown.source).toBe("https://verwaltung.bund.de/");
  });

  it("keeps the catalogue title when FIM fails", async () => {
    clearGuidanceCache();
    const payload = await loadGuidance(ID, (async () => {
      throw new Error("offline");
    }) as typeof fetch);
    expect(payload.fallback).toBe(true);
    expect(payload.fields.overview).toMatch(/Anmeldung einer Wohnung/);
    expect(payload.error).toMatch(/offline/);
  });
});
