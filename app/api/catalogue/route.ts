import { searchServices } from "@/lib/service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json({ services: searchServices(query), source: "local-index" });
}
