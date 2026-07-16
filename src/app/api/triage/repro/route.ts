import { NextResponse } from "next/server";
import { hasLlmKey } from "@/lib/llm";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { buildReproGuide } from "@/lib/pipeline/repro-guide";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Generate (or fetch cached) LLM repro guide for an incident group.
 * Body: { groupId: string, source?: string, refresh?: boolean }
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    groupId?: string;
    source?: string;
    refresh?: boolean;
  };

  if (!body.groupId) {
    return NextResponse.json({ error: "groupId required" }, { status: 400 });
  }

  const source = body.source || "x_api";
  let incidents = listIncidentsWithBody(500);
  if (source === "x_api" || source === "fixture") {
    incidents = incidents.filter((i) => i.source === source);
  }
  // Include broader set so group id still resolves if not only game-breaking
  const groups = await buildEnrichedGroups(incidents, {
    useLlm: false, // insights optional for repro; avoid extra LLM calls
    maxLlmGroups: 0,
  });

  // If insights empty (useLlm false), still have structure from groupIncidents via buildEnrichedGroups with mock
  // buildEnrichedGroups with useLlm false uses mock insights - good

  let group = groups.find((g) => g.id === body.groupId);
  if (!group) {
    // Fallback: rebuild without source filter
    const all = await buildEnrichedGroups(listIncidentsWithBody(500), {
      useLlm: false,
      maxLlmGroups: 0,
    });
    group = all.find((g) => g.id === body.groupId);
  }

  if (!group) {
    return NextResponse.json(
      { error: "group not found — refresh triage list", groupId: body.groupId },
      { status: 404 },
    );
  }

  const { guide, fingerprint, cached } = await buildReproGuide(group, {
    refresh: Boolean(body.refresh),
  });

  return NextResponse.json({
    ok: true,
    group: {
      id: group.id,
      label: group.label,
      theme: group.insight?.theme || group.label,
      count: group.count,
      platform: group.platform,
      severity: group.severity,
      summary: group.insight?.summary || group.summary,
      sentiment: group.insight?.sentiment,
      incidents: group.incidents.map((i) => ({
        tweet_id: i.tweet_id,
        author_username: i.author_username,
        title: i.title,
        severity: i.severity,
        platform: i.platform,
        evidence_score: i.evidence_score,
        has_video: i.has_video,
        has_photo: i.has_photo,
        body_text: i.body_text?.slice(0, 280),
      })),
    },
    guide,
    fingerprint,
    cached,
    llm_available: hasLlmKey(),
  });
}
