import http from "node:http";
import { assertSameOrigin } from "@/lib/server/origin";
import { maskLetter } from "@/lib/mask";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Percept-1 companion (voice/companion.py) owns the provider keys, the durable
// call budget and the two-minute cutoff. The app only relays start/stop/status to it
// over loopback, so no provider secret ever reaches the browser or this process.
const COMPANION = "http://127.0.0.1:4190";
const CONTEXTS = new Set(["letter", "move", "formation", "vehicle"]);

// node:http instead of fetch: 4190 is on the WHATWG fetch "bad ports" list, so
// undici refuses it with "bad port" before any connection is made.
function relay(path: string, method: "GET" | "POST" = "GET", body?: string): Promise<Response> {
  const fail = () => Response.json(
    { error: "The local voice companion is not running. Start it with `pnpm voice`.", offline: true },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
  return new Promise((resolve) => {
    const req = http.request(`${COMPANION}${path}`, {
      method,
      timeout: 20_000,
      headers: { Origin: COMPANION, ...(body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {}) },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        let data: unknown = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { /* non-JSON reply */ }
        resolve(Response.json(data, { status: res.statusCode ?? 502, headers: { "Cache-Control": "no-store" } }));
      });
      res.on("error", () => resolve(fail()));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(fail()));
    if (body) req.write(body);
    req.end();
  });
}

export async function GET() {
  return relay("/status");
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const body = (await request.json().catch(() => null)) as { action?: string; context?: string; token?: string; brief?: string } | null;
  if (body?.action === "start") {
    const context = body.context ?? "letter";
    if (!CONTEXTS.has(context)) return Response.json({ error: "Unsupported context." }, { status: 400 });
    if (body.brief !== undefined && (typeof body.brief !== "string" || body.brief.length > 2500)) return Response.json({ error: "Brief too long." }, { status: 400 });
    // Defence in depth: the brief is masked again here before it can reach Mazed.
    const brief = body.brief ? maskLetter(body.brief).masked : "";
    return relay(`/start?context=${encodeURIComponent(context)}`, "POST", brief ? JSON.stringify({ brief }) : undefined);
  }
  if (body?.action === "stop") {
    if (typeof body.token !== "string" || body.token.length > 128) return Response.json({ error: "Malformed request." }, { status: 400 });
    return relay("/stop", "POST", JSON.stringify({ token: body.token }));
  }
  return Response.json({ error: "Unknown action." }, { status: 400 });
}
