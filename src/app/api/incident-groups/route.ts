import { NextResponse } from "next/server";
import { hasLlmKey } from "@/lib/llm";
import { enrichGroupsWithPriority } from "@/lib/pipeline/enrich-groups";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/**
 * Grouped incidents with LLM (or mock) summary + sentiment + priority score.
 * Query: ?source=all|x_api|fixture&refresh=1&gameBreaking=1
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const source = searchParams.get("source") || "all";
  const refresh = searchParams.get("refresh") === "1";

  let incidents = listIncidentsWithBody(500);
  if (source === "x_api" || source === "fixture") {
    incidents = incidents.filter((i) => i.source === source);
  }
  if (searchParams.get("gameBreaking") === "1") {
    incidents = incidents.filter(
      (i) => i.is_game_breaking || (i.evidence_score ?? 0) >= 48 || i.has_video,
    );
  }

  if (refresh) {
    try {
      const { getDb } = await import("@/lib/db");
      getDb().exec("DELETE FROM group_insights");
    } catch {
      /* ignore */
    }
  }

  const base = await buildEnrichedGroups(incidents, {
    useLlm: true,
    maxLlmGroups: 12,
  });
  const groups = enrichGroupsWithPriority(base);

  return NextResponse.json({
    groups,
    source_filter: source,
    llm_available: hasLlmKey(),
    count: groups.length,
    report_count: incidents.length,
    fetched_at: new Date().toISOString(),
  });
}
