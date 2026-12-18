import { secretMatch, acceptWorkerAnswer, readWorkerContext } from "@/lib/server/voice";

export const runtime = "nodejs";

function statusFor(error: string) {
  if (error === "wrong-token") return 401;
  if (error === "duplicate") return 409;
  return 400;
}

export async function POST(request: Request) {
  const header = request.headers.get("x-amtly-voice-token") ?? "";
  const expected = process.env.MAZED_CALLBACK_TOKEN ?? "";
  if (!expected || !header || !secretMatch(header, expected)) {
    return Response.json({ error: "wrong-token" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    code?: string;
    answer?: string;
    caseId?: string;
    revision?: number;
  } | null;
  if (!body?.code) return Response.json({ error: "malformed" }, { status: 400 });
  const result = body.action === "context"
    ? readWorkerContext(body.code)
    : body.answer
      ? acceptWorkerAnswer({ code: body.code, answer: body.answer, caseId: body.caseId, revision: body.revision })
      : { error: "malformed" as const };
  if ("error" in result && result.error) return Response.json(result, { status: statusFor(result.error) });
  return Response.json(result);
}
