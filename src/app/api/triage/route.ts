import { NextResponse } from "next/server";
import { hasLlmKey } from "@/lib/llm";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/**
 * High-signal bug clusters for QA triage / repro lab.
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

  // Prefer high rank for triage list
  incidents.sort(
    (a, b) => (b.rank_boost || 0) - (a.rank_boost || 0),
  );

  const groups = await buildEnrichedGroups(incidents, {
    useLlm: true,
    maxLlmGroups: 8,
  });

  // Sort groups for triage: video/evidence first
  groups.sort((a, b) => {
    const score = (g: (typeof groups)[0]) => {
      const maxEv = Math.max(
        0,
        ...g.incidents.map((i) => i.evidence_score || 0),
      );
      const vid = g.incidents.some((i) => i.has_video) ? 1000 : 0;
      return vid + maxEv * 10 + g.count;
    };
    return score(b) - score(a);
  });

  return NextResponse.json({
    groups,
    llm_available: hasLlmKey(),
    source_filter: source,
    game_breaking: gameBreaking,
    count: groups.length,
    fetched_at: new Date().toISOString(),
  });
}
