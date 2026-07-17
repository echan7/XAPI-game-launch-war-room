import { NextResponse } from "next/server";
import { X_PRICING } from "@/lib/config";
import { getDb } from "@/lib/db";
import { computeCsatProxy } from "@/lib/pipeline/enrich-groups";
import { getStats } from "@/lib/pipeline/queries";
import { fetchXUsage } from "@/lib/x-client";

export const runtime = "nodejs";

/** Ops dashboard aggregate: usage, CSAT proxy, feedback, snapshots. */
export async function GET() {
  const usage = await fetchXUsage();
  const stats = getStats();
  const csat = computeCsatProxy();

  const snapshots = getDb()
    .prepare(
      `SELECT id, label, created_at FROM sentiment_snapshots
       ORDER BY created_at DESC LIMIT 10`,
    )
    .all();

  const feedback = getDb()
    .prepare(
      `SELECT kind, count(*) AS c FROM feedback GROUP BY kind`,
    )
    .all();

  const authors = getDb()
    .prepare(
      `SELECT count(*) AS c,
              sum(CASE WHEN is_creator = 1 THEN 1 ELSE 0 END) AS creators
       FROM authors`,
    )
    .get() as { c: number; creators: number };

  const used = Number(usage.project_usage || 0);

  return NextResponse.json({
    stats,
    usage: {
      ...usage,
      estimated_post_read_usd: Number((used * X_PRICING.postRead).toFixed(4)),
    },
    csat,
    snapshots,
    feedback,
    authors,
    pricing: X_PRICING,
    fetched_at: new Date().toISOString(),
  });
}
