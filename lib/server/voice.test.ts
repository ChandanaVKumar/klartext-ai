import { afterEach, describe, expect, it } from "vitest";
import { POST as callback } from "../../app/api/voice/callback/route";
import { GET, POST } from "../../app/api/voice/route";
import {
  acceptWorkerAnswer,
  readWorkerContext,
  resetPairings,
  setVoiceClock,
  startPairing,
  voiceStatus,
} from "./voice";

const TOKEN_HEADER = "x-amtly-voice-token";

afterEach(() => {
  resetPairings();
  delete process.env.MAZED_CALLBACK_TOKEN;
  delete process.env.MAZED_API_KEY;
  delete process.env.MAZED_CALL_URL;
  delete process.env.LIVEKIT_URL;
  delete process.env.LIVEKIT_API_KEY;
  delete process.env.LIVEKIT_API_SECRET;
});

function browser(body: unknown) {
  return new Request("http://127.0.0.1:3271/api/voice", {
    method: "POST",
    headers: { origin: "http://127.0.0.1:3271", host: "127.0.0.1:3271", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function pair(revision = 3) {
  const response = await POST(browser({
    action: "start",
    caseId: "case-berlin",
    revision,
    goal: "Register a move",
    municipality: "Berlin",
    fieldKey: "municipality",
    choices: ["Berlin", "Hamburg"],
  }));
  return response.json() as Promise<{ code: string; token: string; revision: number; caseId: string; handoff: { callUrl: null } }>;
}

describe("voice pairing", () => {
  it("keeps the browser token private and reports simulated availability", async () => {
    process.env.MAZED_API_KEY = "sentinel-mazed";
    process.env.MAZED_CALL_URL = "https://sentinel.example/call";
    process.env.LIVEKIT_URL = "wss://sentinel.example";
    process.env.LIVEKIT_API_KEY = "sentinel-lk";
    process.env.LIVEKIT_API_SECRET = "sentinel-secret";
    const status = voiceStatus();
    expect(status.live).toBe(false);
    expect(status.mode).toBe("simulated");
    expect(status.configured).toBe(true);
    expect(status.verified).toBe(false);
    expect(JSON.stringify(status)).not.toContain("sentinel");
    const http = await GET();
    expect(JSON.stringify(await http.json())).not.toContain("sentinel");

    const started = await pair();
    expect(started.code).toMatch(/^\d{8}$/);
    expect(started.token).not.toBe(started.code);
    expect(started.handoff.callUrl).toBeNull();
    expect(started.revision).toBe(3);
    expect(started.caseId).toBe("case-berlin");
  });

  it("accepts one worker answer for the bound case and revision", async () => {
    process.env.MAZED_CALLBACK_TOKEN = "callback-secret";
    const started = await pair();
    const context = await callback(new Request("http://127.0.0.1:3271/api/voice/callback", {
      method: "POST",
      headers: { [TOKEN_HEADER]: "callback-secret", "content-type": "application/json" },
      body: JSON.stringify({ action: "context", code: started.code, token: started.token }),
    }));
    const question = await context.json();
    expect(question).toMatchObject({ fieldKey: "municipality", choices: ["Berlin", "Hamburg"], caseId: "case-berlin", revision: 3 });
    expect(question.token).toBeUndefined();

    const saved = await callback(new Request("http://127.0.0.1:3271/api/voice/callback", {
      method: "POST",
      headers: { [TOKEN_HEADER]: "callback-secret", "content-type": "application/json" },
      body: JSON.stringify({ action: "answer", code: started.code, answer: "Hamburg" }),
    }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ ok: true, answer: "Hamburg", caseId: "case-berlin", revision: 3 });

    const again = await callback(new Request("http://127.0.0.1:3271/api/voice/callback", {
      method: "POST",
      headers: { [TOKEN_HEADER]: "callback-secret", "content-type": "application/json" },
      body: JSON.stringify({ action: "answer", code: started.code, answer: "Berlin" }),
    }));
    expect(again.status).toBe(409);
    const poll = await POST(browser({ action: "poll", code: started.code, token: started.token, revision: 3 }));
    const body = await poll.json();
    expect(body.pairing.answer).toBe("Hamburg");

    const ack = await POST(browser({ action: "ack", code: started.code, token: started.token, revision: 3 }));
    expect((await ack.json()).ok).toBe(true);
    const after = await POST(browser({ action: "poll", code: started.code, token: started.token, revision: 3 }));
    expect((await after.json()).pairing.answer).toBeUndefined();
    const secondAck = await POST(browser({ action: "ack", code: started.code, token: started.token, revision: 3 }));
    expect((await secondAck.json()).error).toBe("duplicate");
  });

  it("rejects a bad callback header, expiry, cancellation, the wrong case, and a stale revision", async () => {
    process.env.MAZED_CALLBACK_TOKEN = "callback-secret";
    const started = await pair(4);
    const wrong = await callback(new Request("http://127.0.0.1:3271/api/voice/callback", {
      method: "POST",
      headers: { [TOKEN_HEADER]: "nope", "content-type": "application/json" },
      body: JSON.stringify({ code: started.code, answer: "Hamburg", token: started.token }),
    }));
    expect(wrong.status).toBe(401);

    const wrongBrowser = await POST(browser({ action: "poll", code: started.code, token: "other-token" }));
    expect((await wrongBrowser.json()).error).toBe("wrong-token");

    const provider = await POST(browser({ action: "provider-end", code: started.code, token: started.token }));
    expect((await provider.json()).providerEnded).toBe(true);
    const stillWaiting = acceptWorkerAnswer({ code: started.code, answer: "Berlin" });
    expect(stillWaiting).toMatchObject({ ok: true, answer: "Berlin" });

    const next = await pair(7);
    const ended = await POST(browser({ action: "end", code: next.code, token: next.token }));
    expect((await ended.json()).ok).toBe(true);
    expect(acceptWorkerAnswer({ code: next.code, answer: "Hamburg" })).toMatchObject({ error: "cancelled" });

    const late = await pair(2);
    expect(acceptWorkerAnswer({ code: late.code, answer: "Hamburg", caseId: "other-case" })).toMatchObject({ error: "case" });
    const typed = await pair(5);
    const stalePoll = await POST(browser({ action: "poll", code: typed.code, token: typed.token, revision: 6 }));
    expect((await stalePoll.json()).error).toBe("stale");
    expect(acceptWorkerAnswer({ code: typed.code, answer: "Hamburg" })).toMatchObject({ error: "stale" });

    const clock = await pair(1);
    setVoiceClock(() => Date.now() + 11 * 60_000);
    expect(readWorkerContext(clock.code)).toMatchObject({ error: "expired" });
    expect(acceptWorkerAnswer({ code: clock.code, answer: "Berlin" })).toMatchObject({ error: "expired" });
  });

  it("does not replace a stored answer when a later callback disagrees", async () => {
    const started = startPairing({ caseId: "case-1", revision: 1, fieldKey: "city", choices: ["Berlin", "Hamburg"] });
    if (!("code" in started) || started.code === undefined) throw new Error("start failed");
    const code = started.code;
    expect(acceptWorkerAnswer({ code, answer: "not-a-choice" })).toMatchObject({ error: "malformed" });
    expect(acceptWorkerAnswer({ code, answer: "Berlin", revision: 1 })).toMatchObject({ answer: "Berlin" });
    expect(acceptWorkerAnswer({ code, answer: "Hamburg", revision: 2 })).toMatchObject({ error: "duplicate" });
  });
});
