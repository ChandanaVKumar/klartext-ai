import { assertSameOrigin } from "@/lib/server/origin";
import { answerPairing, endPairing, readPairing, startPairing, voiceStatus } from "@/lib/server/voice";

export const runtime = "nodejs";

export async function GET() {
  return Response.json(voiceStatus());
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    code?: string;
    token?: string;
    answer?: string;
    caseId?: string;
    goal?: string;
    municipality?: string;
    fieldKey?: string;
    choices?: string[];
  } | null;
  if (!body?.action) return Response.json({ error: "Malformed request." }, { status: 400 });
  if (body.action === "start") {
    return Response.json(startPairing(body));
  }
  if (!body.code || !body.token) return Response.json({ error: "Code and token are required." }, { status: 400 });
  if (body.action === "poll") return Response.json(readPairing(body.code, body.token));
  if (body.action === "end") return Response.json(endPairing(body.code, body.token));
  if (body.action === "answer") {
    if (!body.answer) return Response.json({ error: "Answer is required." }, { status: 400 });
    return Response.json(answerPairing({ code: body.code, token: body.token, answer: body.answer }));
  }
  return Response.json({ error: "Unknown action." }, { status: 400 });
}
