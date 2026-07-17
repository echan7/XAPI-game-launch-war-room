import { NextResponse } from "next/server";
import { enrichGroupsWithPriority } from "@/lib/pipeline/enrich-groups";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/** Export priority incident pack as JSON (or CSV via ?format=csv). */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "json";
  const source = searchParams.get("source") || "all";
  const groupId = searchParams.get("groupId");

  let incidents = listIncidentsWithBody(500);
  if (source === "x_api" || source === "fixture") {
    incidents = incidents.filter((i) => i.source === source);
  }

  const groups = enrichGroupsWithPriority(
    await buildEnrichedGroups(incidents, { useLlm: false, maxLlmGroups: 0 }),
  );

  const pack = groupId ? groups.filter((g) => g.id === groupId) : groups;

  if (format === "csv") {
    const lines = [
      "group_id,priority,priority_label,theme,severity,platform,count,anger,sentiment,tweet_id,author,title",
    ];
    for (const g of pack) {
      const theme = (g.insight?.theme || g.label).replace(/,/g, " ");
      for (const i of g.incidents) {
        lines.push(
          [
            g.id,
            g.priority,
            g.priority_label,
            JSON.stringify(theme),
            g.severity,
            g.platform,
            g.count,
            g.anger,
            g.insight?.sentiment || "",
            i.tweet_id,
            i.author_username,
            JSON.stringify(i.title),
          ].join(","),
        );
      }
    }
    return new NextResponse(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="war-room-export.csv"`,
      },
    });
  }

  return NextResponse.json({
    exported_at: new Date().toISOString(),
    count: pack.length,
    groups: pack.map((g) => ({
      id: g.id,
      priority: g.priority,
      priority_label: g.priority_label,
      priority_reasons: g.priority_reasons,
      theme: g.insight?.theme || g.label,
      summary: g.insight?.summary || g.summary,
      sentiment: g.insight?.sentiment,
      anger: g.anger,
      anger_velocity: g.anger_velocity,
      platform_segments: g.platform_segments,
      max_followers: g.max_followers,
      creator_count: g.creator_count,
      count: g.count,
      severity: g.severity,
      platform: g.platform,
      incidents: g.incidents.map((i) => ({
        tweet_id: i.tweet_id,
        author: i.author_username,
        title: i.title,
        url: /^\d+$/.test(i.tweet_id)
          ? `https://x.com/${i.author_username}/status/${i.tweet_id}`
          : null,
        evidence_score: i.evidence_score,
        has_video: i.has_video,
      })),
    })),
  });
}
