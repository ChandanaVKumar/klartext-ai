import { assertSameOrigin } from "@/lib/server/origin";
import { refreshSource, sourceRequest } from "@/lib/server/sponsor-sources";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const forbidden = assertSameOrigin(request); if (forbidden) return forbidden;
  try {
    const reader = request.body?.getReader();
    if (!reader) return Response.json({ error: "Request required." }, { status: 400 });
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 512) { await reader.cancel(); return Response.json({ error: "Request too large." }, { status: 413 }); } chunks.push(value); }
    const parsed = sourceRequest.safeParse(JSON.parse(Buffer.concat(chunks).toString()));
    if (!parsed.success) return Response.json({ error: "Only known source selectors are accepted." }, { status: 400 });
    return Response.json(await refreshSource(parsed.data));
  } catch { return Response.json({ error: "Source refresh unavailable or blocked by budget controls. Open the reviewed official link instead." }, { status: 503 }); }
}
