import { NextResponse } from "next/server";
import { hasLlmKey } from "@/lib/llm";
import { enrichGroupsWithPriority } from "@/lib/pipeline/enrich-groups";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/**
 * High-signal bug clusters for QA triage / repro lab.
 * Includes priority score (evidence × sentiment × creator × velocity).
 * Query: ?source=x_api|all|fixture&gameBreaking=1
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const source = searchParams.get("source") || "x_api";
  const gameBreaking = searchParams.get("gameBreaking") !== "0";

  let incidents = listIncidentsWithBody(500);
  if (source === "x_api" || source === "fixture") {
    incidents = incidents.filter((i) => i.source === source);
  }
  if (gameBreaking) {
    incidents = incidents.filter(
      (i) =>
        i.is_game_breaking ||
        (i.evidence_score ?? 0) >= 40 ||
        i.has_video ||
        i.severity === "critical" ||
        i.severity === "high",
    );
  }

  incidents.sort((a, b) => (b.rank_boost || 0) - (a.rank_boost || 0));

  const base = await buildEnrichedGroups(incidents, {
    useLlm: true,
    maxLlmGroups: 8,
  });
  const groups = enrichGroupsWithPriority(base);

  return NextResponse.json({
    groups,
    llm_available: hasLlmKey(),
    source_filter: source,
    game_breaking: gameBreaking,
    count: groups.length,
    fetched_at: new Date().toISOString(),
  });
}
