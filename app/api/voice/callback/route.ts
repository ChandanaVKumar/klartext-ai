export const runtime = "nodejs";

export function POST() {
  return Response.json({ error: "External voice callbacks are disabled in the private workspace." }, { status: 403 });
}
