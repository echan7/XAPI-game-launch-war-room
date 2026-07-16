import { NextResponse } from "next/server";
import { loadPalworldFixtures } from "@/lib/fixtures";
import { ingestTweets } from "@/lib/pipeline/ingest";
import { resetDb } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    reset?: boolean;
    /** Re-run same fixtures to demo idempotency (duplicates). */
    again?: boolean;
  };

  if (body.reset) {
    resetDb();
  }

  const tweets = loadPalworldFixtures();
  const result = await ingestTweets(tweets, "fixture");

  return NextResponse.json({
    ok: true,
    message: body.again
      ? "Re-ingested fixtures (duplicates expected on second run)"
      : "Ingested Palworld 1.0 fixtures",
    result,
  });
}
