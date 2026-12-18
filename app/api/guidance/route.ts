import { loadGuidance } from "@/lib/server/guidance";
import { serviceById } from "@/lib/service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{11,14}$/.test(id) || !serviceById(id)) {
    return Response.json(
      {
        id,
        fallback: true,
        source: "https://verwaltung.bund.de/",
        fields: {},
        error: "Unknown service id. Open the federal portal and search there.",
      },
      { status: 404 },
    );
  }
  const payload = await loadGuidance(id);
  return Response.json(payload);
}
