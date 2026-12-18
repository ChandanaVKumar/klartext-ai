export const runtime = "nodejs";

export function GET() {
  return Response.json({ configured: false, mode: "browser-only" });
}

function browserOnly() {
  return Response.json({ error: "Workspace data is stored in this browser." }, { status: 409 });
}

export const PUT = browserOnly;
export const DELETE = browserOnly;
