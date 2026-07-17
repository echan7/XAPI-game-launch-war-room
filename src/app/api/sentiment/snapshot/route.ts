import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enrichGroupsWithPriority } from "@/lib/pipeline/enrich-groups";
import { buildEnrichedGroups } from "@/lib/pipeline/group-insights";
import { listIncidentsWithBody } from "@/lib/pipeline/queries";

export const runtime = "nodejs";

/** Save a sentiment snapshot for before/after patch comparison. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { label?: string };
  const label = body.label || `snapshot-${new Date().toISOString()}`;

  const incidents = listIncidentsWithBody(500);
  const groups = enrichGroupsWithPriority(
    await buildEnrichedGroups(incidents, { useLlm: false, maxLlmGroups: 0 }),
  );

  const sentiment_counts: Record<string, number> = {};
  for (const g of groups) {
    const s = g.insight?.sentiment || "unknown";
    sentiment_counts[s] = (sentiment_counts[s] || 0) + g.count;
  }

  const payload = {
    label,
    sentiment_counts,
    groups: groups.map((g) => ({
      id: g.id,
      theme: g.insight?.theme || g.label,
      anger: g.anger,
      priority: g.priority,
      count: g.count,
      sentiment: g.insight?.sentiment,
      sentiment_score: g.insight?.sentiment_score,
    })),
    created_at: new Date().toISOString(),
  };

  getDb()
    .prepare(
      `INSERT INTO sentiment_snapshots (id, label, payload_json, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(randomUUID(), label, JSON.stringify(payload), payload.created_at);

  return NextResponse.json({ ok: true, snapshot: payload });
}

/** List snapshots or compare two by id (?a=&b=). */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const a = searchParams.get("a");
  const b = searchParams.get("b");

  const rows = getDb()
    .prepare(
      `SELECT id, label, payload_json, created_at FROM sentiment_snapshots
       ORDER BY created_at DESC LIMIT 20`,
    )
    .all() as {
    id: string;
    label: string;
    payload_json: string;
    created_at: string;
  }[];

  const parsed = rows.map((r) => ({
    id: r.id,
    label: r.label,
    created_at: r.created_at,
    payload: JSON.parse(r.payload_json),
  }));

  if (a && b) {
    const sa = parsed.find((p) => p.id === a);
    const sb = parsed.find((p) => p.id === b);
    if (!sa || !sb) {
      return NextResponse.json({ error: "snapshot not found" }, { status: 404 });
    }

    const mapA = new Map(
      (sa.payload.groups || []).map(
        (g: { id: string; anger: number; count: number; theme: string }) => [
          g.id,
          g,
        ],
      ),
    );
    const mapB = new Map(
      (sb.payload.groups || []).map(
        (g: { id: string; anger: number; count: number; theme: string }) => [
          g.id,
          g,
        ],
      ),
    );

    const deltas: {
      id: string;
      theme: string;
      anger_before: number;
      anger_after: number;
      delta: number;
      recovered: boolean;
    }[] = [];

    for (const [id, ga] of mapA) {
      const gb = mapB.get(id);
      if (!gb) continue;
      const delta = gb.anger - ga.anger;
      deltas.push({
        id,
        theme: ga.theme || id,
        anger_before: ga.anger,
        anger_after: gb.anger,
        delta,
        recovered: delta < -0.1,
      });
    }

    return NextResponse.json({
      before: { id: sa.id, label: sa.label, created_at: sa.created_at },
      after: { id: sb.id, label: sb.label, created_at: sb.created_at },
      deltas: deltas.sort((x, y) => x.delta - y.delta),
      sentiment_before: sa.payload.sentiment_counts,
      sentiment_after: sb.payload.sentiment_counts,
    });
  }

  return NextResponse.json({ snapshots: parsed });
}
