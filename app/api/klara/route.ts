import { assertSameOrigin } from "@/lib/server/origin";
import { klaraInput, klaraStatus, runKlara, type KlaraEvent } from "@/lib/server/klara-agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

let running = false; // one agent run at a time keeps spending predictable

export async function GET() {
  return Response.json(klaraStatus(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const host = request.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return Response.json({ error: "Klara runs on localhost only." }, { status: 403 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 6_000_000) return Response.json({ error: "Request too large." }, { status: 413 });
  const parsed = klaraInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Only masked letter text (and an optional consented photo) is accepted." }, { status: 400 });
  if (running) return Response.json({ error: "Klara is already working on a letter. Wait for it to finish." }, { status: 409 });

  running = true;
  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());
  const timer = setTimeout(() => abort.abort(), 240_000);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: KlaraEvent) => {
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); } catch { /* client gone */ }
      };
      try {
        await runKlara(parsed.data, emit, abort.signal);
      } catch (error) {
        emit({ type: "error", message: error instanceof Error ? error.message : "Klara failed. No automatic retry." });
      } finally {
        clearTimeout(timer);
        running = false;
        try { controller.close(); } catch { /* already closed */ }
      }
    },
    cancel() { abort.abort(); },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
