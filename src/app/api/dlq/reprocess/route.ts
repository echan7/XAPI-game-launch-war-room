import { NextResponse } from "next/server";
import { reprocessDlq } from "@/lib/pipeline/ingest";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json()) as { id?: string };
  if (!body.id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }
  const result = await reprocessDlq(body.id);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
