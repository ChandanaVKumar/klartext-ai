import { providerStatus, runGrokBuild } from "@/lib/server/grok-build";
import { assertSameOrigin } from "@/lib/server/origin";
import { requestSchema, WorkflowError } from "@/lib/workflows/contracts";
import { runWorkflow } from "@/lib/workflows/run";

export const runtime = "nodejs";

export async function GET() {
  return Response.json(providerStatus());
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const host = request.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    return Response.json({ error: "Analysis is limited to localhost." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Malformed JSON." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Request was rejected.", issues: parsed.error.issues }, { status: 400 });
  const status = providerStatus();
  try {
    const proposal = await runWorkflow({
      request: parsed.data,
      sourceText: parsed.data.excerpt || parsed.data.goal || "",
      currentRevision: parsed.data.revision,
      knownSourceIds: ["letter:page-1", "user-goal", "99115005104001", "99085001012004"],
      live: status.configured
        ? (workflowRequest, signal) => runGrokBuild(workflowRequest, signal)
        : undefined,
    });
    const grounded = {
      ...proposal,
      quotes: proposal.quotes.filter((item) => (parsed.data.excerpt || parsed.data.goal || "").includes(item.quote)),
    };
    return Response.json({
      mode: status.mode,
      proposal: grounded,
      trace: [
        {
          kind: status.mode === "live" ? "live" : "fixture",
          label: status.mode === "live" ? "Grok Build returned a proposal" : "Fixture runtime returned a proposal",
        },
      ],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Analysis failed.";
    const code = error instanceof WorkflowError ? error.code : "malformed";
    return Response.json({ error: message, code, mode: status.mode }, { status: 422 });
  }
}
