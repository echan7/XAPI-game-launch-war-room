import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { reprocessDlq } from "@/lib/pipeline/ingest";
import { listDlq } from "@/lib/pipeline/queries";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Reprocess all open DLQ items (uses classifyWithRetry, which falls back to mock on LLM 429).
 */
export async function POST() {
  const items = listDlq(false);
  let ok = 0;
  let failed = 0;
  const errors: string[] = [];

  // Prefer mock while recovering from LLM rate limits
  const prev = process.env.CLASSIFIER_MODE;
  process.env.CLASSIFIER_MODE = "mock";

  try {
    for (const item of items) {
      const result = await reprocessDlq(item.id);
      if (result.ok && result.status === "classified") ok += 1;
      else {
        failed += 1;
        if (result.error) errors.push(`${item.tweet_id}: ${result.error}`);
      }
    }
  } finally {
    if (prev === undefined) delete process.env.CLASSIFIER_MODE;
    else process.env.CLASSIFIER_MODE = prev;
  }

  const remaining = (
    getDb()
      .prepare("SELECT COUNT(*) AS c FROM dlq WHERE resolved_at IS NULL")
      .get() as { c: number }
  ).c;

  return NextResponse.json({
    ok: true,
    processed: items.length,
    classified: ok,
    failed,
    remaining_open_dlq: remaining,
    errors: errors.slice(0, 10),
  });
}
