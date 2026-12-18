import { providerStatus, runGrokBuild } from "@/lib/server/grok-build";
import { assertSameOrigin } from "@/lib/server/origin";
import { privateAnalysisInput } from "@/lib/workflows/demo-input";
import type { WorkflowProposal } from "@/lib/workflows/contracts";

export const runtime = "nodejs";

export async function GET() {
  return Response.json(providerStatus());
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const host = request.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    return Response.json({ error: "Private AI analysis is limited to localhost." }, { status: 403 });
  }
  // Enforce a byte ceiling before decoding any body, including chunked requests.
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: "Missing analysis categories." }, { status: 400 });
  const decoder = new TextDecoder();
  let body = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) {
        await reader.cancel();
        return Response.json({ error: "Only a small set of categories is accepted." }, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return Response.json({ error: "Could not read the analysis categories." }, { status: 400 });
  }
  let json: unknown;
  try { json = JSON.parse(body); } catch { json = null; }
  const input = privateAnalysisInput.safeParse(json);
  if (!input.success) {
    return Response.json({ error: "Only approved categories are accepted. Personal text and files stay local." }, { status: 400 });
  }

  if (!providerStatus().configured) {
    const proposal: WorkflowProposal = {
      mode: "fixture",
      summary: input.data.verifySender
        ? "Pause and verify the sender using an independently sourced contact route."
        : "Check the original letter for the exact request, deadline and submission route.",
      sourceIds: [],
      quotes: [],
      tasks: [],
      warnings: ["Local preview. No AI request was sent."],
      missingFacts: [],
      elapsedMs: 0,
    };
    return Response.json({ mode: proposal.mode, proposal });
  }

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(35_000)]);
  try {
    const proposal = await runGrokBuild(input.data, signal);
    return Response.json({ mode: proposal.mode, proposal });
  } catch {
    return Response.json({ error: "AI analysis is unavailable or the single-call demo limit was reached." }, { status: 422 });
  }
}
