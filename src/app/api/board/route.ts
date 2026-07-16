import { NextResponse } from "next/server";
import { listDlq, listIncidents, listPosts, getStats } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/** Single payload for the war room UI poll. */
export async function GET() {
  return NextResponse.json({
    stats: getStats(),
    posts: listPosts(),
    incidents: listIncidents(),
    dlq: listDlq(false),
    fetched_at: new Date().toISOString(),
  });
}
