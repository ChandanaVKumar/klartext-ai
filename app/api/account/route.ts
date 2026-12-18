import { accountConfigured, deleteAccount, readAccount, writeAccount } from "@/lib/server/account";
import { assertSameOrigin } from "@/lib/server/origin";

export const runtime = "nodejs";

function userFrom(request: Request) {
  const header = request.headers.get("x-amtly-account");
  if (!header || !/^[a-z0-9-]{6,40}$/.test(header)) return null;
  return header;
}

export async function GET(request: Request) {
  if (!accountConfigured()) return Response.json({ configured: false, mode: "browser-only" });
  const user = userFrom(request);
  if (!user) return Response.json({ configured: true, error: "Missing account id." }, { status: 401 });
  try {
    const snapshot = await readAccount(user);
    return Response.json({ configured: true, snapshot });
  } catch {
    return Response.json({ configured: true, snapshot: null });
  }
}

export async function PUT(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  if (!accountConfigured()) return Response.json({ configured: false, error: "Durable storage is not configured." }, { status: 409 });
  const user = userFrom(request);
  if (!user) return Response.json({ error: "Missing account id." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { privacyAccepted?: boolean; snapshot?: unknown } | null;
  if (!body?.privacyAccepted) {
    return Response.json({ error: "Privacy review must be accepted before personal data is stored." }, { status: 403 });
  }
  await writeAccount(user, body.snapshot ?? {});
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  if (!accountConfigured()) return Response.json({ configured: false }, { status: 409 });
  const user = userFrom(request);
  if (!user) return Response.json({ error: "Missing account id." }, { status: 401 });
  await deleteAccount(user);
  return Response.json({ ok: true, deleted: true });
}
