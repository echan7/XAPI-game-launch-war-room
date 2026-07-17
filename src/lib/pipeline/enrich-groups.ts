import { computePriority } from "@/lib/priority";
import type { EnrichedIncidentGroup } from "@/lib/pipeline/group-insights";
import { getDb } from "@/lib/db";

export interface PriorityEnrichedGroup extends EnrichedIncidentGroup {
  priority: number;
  priority_label: string;
  priority_reasons: string[];
  anger: number;
  max_followers: number;
  creator_count: number;
  anger_velocity: number;
  platform_segments: Record<string, number>;
}

function loadAuthorFollowers(usernames: string[]): Map<string, number> {
  const map = new Map<string, number>();
  if (!usernames.length) return map;
  const db = getDb();
  for (const u of usernames) {
    const row = db
      .prepare(
        "SELECT followers_count FROM authors WHERE lower(username) = lower(?)",
      )
      .get(u) as { followers_count: number } | undefined;
    if (row) map.set(u.toLowerCase(), row.followers_count || 0);
  }
  return map;
}

function previousAnger(groupId: string): number | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT payload_json FROM sentiment_snapshots
       ORDER BY created_at DESC LIMIT 5`,
    )
    .all() as { payload_json: string }[];

  for (const r of row) {
    try {
      const payload = JSON.parse(r.payload_json) as {
        groups?: { id: string; anger?: number }[];
      };
      const hit = payload.groups?.find((g) => g.id === groupId);
      if (hit && typeof hit.anger === "number") return hit.anger;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function enrichGroupsWithPriority(
  groups: EnrichedIncidentGroup[],
): PriorityEnrichedGroup[] {
  const allUsers = groups.flatMap((g) =>
    g.incidents.map((i) => i.author_username),
  );
  const followers = loadAuthorFollowers(allUsers);

  return groups
    .map((g) => {
      const maxEv = Math.max(
        0,
        ...g.incidents.map((i) => i.evidence_score || 0),
      );
      const maxFollowers = Math.max(
        0,
        ...g.incidents.map(
          (i) => followers.get(i.author_username.toLowerCase()) || 0,
        ),
      );
      const creator_count = g.incidents.filter(
        (i) => (followers.get(i.author_username.toLowerCase()) || 0) >= 10_000,
      ).length;

      const angerNow = (() => {
        const s = g.insight?.sentiment;
        const sc = g.insight?.sentiment_score;
        if (typeof sc === "number") return Math.max(0, Math.min(1, (1 - sc) / 2));
        const map: Record<string, number> = {
          furious: 1,
          frustrated: 0.85,
          concerned: 0.55,
          mixed: 0.4,
          neutral: 0.25,
          relieved: 0.1,
          positive: 0.05,
        };
        return map[s || ""] ?? 0.4;
      })();

      const prev = previousAnger(g.id);
      const anger_velocity =
        prev == null ? 0 : Math.max(0, angerNow - prev);

      const platform_segments: Record<string, number> = {};
      for (const i of g.incidents) {
        const p = i.platform || "unknown";
        platform_segments[p] = (platform_segments[p] || 0) + 1;
      }

      const pr = computePriority({
        evidenceScore: maxEv,
        sentiment: g.insight?.sentiment,
        sentimentScore: g.insight?.sentiment_score,
        reportCount: g.count,
        hasVideo: g.incidents.some((i) => i.has_video),
        hasMedia: g.incidents.some((i) => i.has_media || i.has_photo),
        maxFollowers,
        angerVelocity: anger_velocity,
        isGameBreaking: g.incidents.some((i) => i.is_game_breaking),
      });

      return {
        ...g,
        priority: pr.priority,
        priority_label: pr.label,
        priority_reasons: pr.reasons,
        anger: angerNow,
        max_followers: maxFollowers,
        creator_count,
        anger_velocity,
        platform_segments,
      };
    })
    .sort((a, b) => b.priority - a.priority);
}

/** CSAT-style proxy from classified posts / insights. */
export function computeCsatProxy(): {
  positive_share: number;
  relieved_share: number;
  negative_share: number;
  sample: number;
  by_category: Record<string, number>;
} {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT category, severity, metrics_json FROM posts WHERE status = 'classified'`,
    )
    .all() as { category: string; severity: string; metrics_json: string }[];

  let pos = 0;
  let relieved = 0;
  let neg = 0;
  const by_category: Record<string, number> = {};

  for (const r of rows) {
    by_category[r.category || "unknown"] =
      (by_category[r.category || "unknown"] || 0) + 1;
    if (r.category === "sentiment") {
      // heuristic from summary not stored; use severity unknown + category
      pos += 0.3;
    }
    if (r.category === "bug_report") neg += 1;
    if (r.category === "creator_content") pos += 0.5;
    if (r.category === "feature_request") pos += 0.2;
  }

  // Prefer last sentiment snapshot if present
  const snap = db
    .prepare(
      `SELECT payload_json FROM sentiment_snapshots ORDER BY created_at DESC LIMIT 1`,
    )
    .get() as { payload_json: string } | undefined;

  if (snap) {
    try {
      const p = JSON.parse(snap.payload_json) as {
        sentiment_counts?: Record<string, number>;
      };
      const sc = p.sentiment_counts || {};
      const total = Object.values(sc).reduce((a, b) => a + b, 0) || 1;
      const positive = (sc.positive || 0) + (sc.relieved || 0);
      const negative =
        (sc.furious || 0) + (sc.frustrated || 0) + (sc.concerned || 0);
      return {
        positive_share: Math.round((positive / total) * 1000) / 10,
        relieved_share: Math.round(((sc.relieved || 0) / total) * 1000) / 10,
        negative_share: Math.round((negative / total) * 1000) / 10,
        sample: total,
        by_category,
      };
    } catch {
      /* fall through */
    }
  }

  const n = rows.length || 1;
  return {
    positive_share: Math.round((pos / n) * 1000) / 10,
    relieved_share: 0,
    negative_share: Math.round((neg / n) * 1000) / 10,
    sample: rows.length,
    by_category,
  };
}
