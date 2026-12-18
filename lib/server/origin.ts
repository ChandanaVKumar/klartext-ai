export function assertSameOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return Response.json({ error: "Same-origin requests only." }, { status: 403 });
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return Response.json({ error: "Origin is invalid." }, { status: 403 });
  }
  if (parsed.host !== host) return Response.json({ error: "Cross-origin request blocked." }, { status: 403 });
  return null;
}
