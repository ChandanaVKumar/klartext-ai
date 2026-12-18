import { assertSameOrigin } from "@/lib/server/origin";
import {
  ackPairing,
  answerPairing,
  endPairing,
  endProviderCall,
  readPairing,
  startPairing,
  voiceStatus,
} from "@/lib/server/voice";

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
    revision?: number;
  } | null;
  if (!body?.action) return Response.json({ error: "Malformed request." }, { status: 400 });
  if (body.action === "start") {
    const started = startPairing(body);
    if ("error" in started) return Response.json(started, { status: 400 });
    return Response.json(started);
  }
  if (!body.code || !body.token) return Response.json({ error: "Code and token are required." }, { status: 400 });
  if (body.action === "poll") return Response.json(readPairing(body.code, body.token, body.revision));
  if (body.action === "end") return Response.json(endPairing(body.code, body.token));
  if (body.action === "provider-end") return Response.json(endProviderCall(body.code, body.token));
  if (body.action === "ack") return Response.json(ackPairing(body.code, body.token));
  if (body.action === "answer") {
    if (!body.answer) return Response.json({ error: "Answer is required." }, { status: 400 });
    return Response.json(answerPairing({
      code: body.code,
      token: body.token,
      answer: body.answer,
      revision: body.revision,
      caseId: body.caseId,
    }));
  }
  return Response.json({ error: "Unknown action." }, { status: 400 });
}
