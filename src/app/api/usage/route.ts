import { NextResponse } from "next/server";
import { X_PRICING } from "@/lib/config";
import { fetchXUsage } from "@/lib/x-client";

export const runtime = "nodejs";

export async function GET() {
  const usage = await fetchXUsage();
  const used = Number(usage.project_usage || 0);
  const cap = Number(usage.project_cap || 0);
  const estPostsUsd = used * X_PRICING.postRead;

  return NextResponse.json({
    ...usage,
    estimated_post_read_usd: Number(estPostsUsd.toFixed(4)),
    utilization_pct:
      cap > 0 ? Number(((used / cap) * 100).toFixed(4)) : null,
    pricing: X_PRICING,
    fetched_at: new Date().toISOString(),
  });
}
