import { NextResponse } from "next/server";
import { listDlq } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const includeResolved = searchParams.get("all") === "1";
  return NextResponse.json({ dlq: listDlq(includeResolved) });
}
