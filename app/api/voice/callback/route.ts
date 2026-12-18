import { answerPairing } from "@/lib/server/voice";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const header = request.headers.get("x-amtly-voice-token") ?? "";
  const expected = process.env.MAZED_CALLBACK_TOKEN;
  if (!expected || header !== expected) {
    return Response.json({ error: "wrong-token" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { code?: string; token?: string; answer?: string } | null;
  if (!body?.code || !body.token || !body.answer) return Response.json({ error: "malformed" }, { status: 400 });
  const result = answerPairing(body as { code: string; token: string; answer: string });
  if ("error" in result && result.error) return Response.json(result, { status: result.error === "duplicate" ? 409 : 400 });
  return Response.json(result);
}
