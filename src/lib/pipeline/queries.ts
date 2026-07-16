import { getClassifierMode, GAME } from "@/lib/config";
import { getDb, getMeta } from "@/lib/db";
import { scoreGameBreaking } from "@/lib/game-breaking";
import { resolveClassifierBackend } from "@/lib/pipeline/classify";
import type {
  DlqRow,
  IncidentRow,
  PipelineStats,
  PostRow,
} from "@/lib/types";

export function listPosts(limit = 500): PostRow[] {
  // Live X posts first so the board surfaces real tweets (with links) above fixtures.
  return getDb()
    .prepare(
      `SELECT * FROM posts
       WHERE status != 'duplicate'
       ORDER BY
         CASE source WHEN 'x_api' THEN 0 ELSE 1 END,
         datetime(created_at) DESC
       LIMIT ?`,
    )
    .all(limit) as PostRow[];
}

export function listIncidents(limit = 500): IncidentRow[] {
  // Prefer live incidents at the top (demo: first 5–8 cards are real tweets when available).
  return getDb()
    .prepare(
      `SELECT * FROM incidents
       ORDER BY
         CASE source WHEN 'x_api' THEN 0 ELSE 1 END,
         CASE severity
           WHEN 'critical' THEN 0
           WHEN 'high' THEN 1
           WHEN 'medium' THEN 2
           WHEN 'low' THEN 3
           ELSE 4
         END,
         datetime(created_at) DESC
       LIMIT ?`,
    )
    .all(limit) as IncidentRow[];
}

/** Incidents joined with original post body + metrics for ranking/dedupe. */
export function listIncidentsWithBody(limit = 500): (IncidentRow & {
  body_text: string | null;
  metrics_json: string | null;
  has_video?: boolean;
  has_photo?: boolean;
  has_media?: boolean;
  evidence_score?: number;
  is_game_breaking?: boolean;
  rank_boost?: number;
})[] {
  const rows = getDb()
    .prepare(
      `SELECT i.*, p.text AS body_text, p.metrics_json AS metrics_json
       FROM incidents i
       LEFT JOIN posts p ON p.id = i.post_id
       ORDER BY
         CASE i.source WHEN 'x_api' THEN 0 ELSE 1 END,
         datetime(i.created_at) DESC
       LIMIT ?`,
    )
    .all(limit) as (IncidentRow & {
    body_text: string | null;
    metrics_json: string | null;
  })[];

  return rows.map((r) => {
    let meta: Record<string, unknown> = {};
    try {
      meta = r.metrics_json ? JSON.parse(r.metrics_json) : {};
    } catch {
      meta = {};
    }
    const has_video = Boolean(meta.has_video);
    const has_photo = Boolean(meta.has_photo);
    const has_media = Boolean(meta.has_media || has_video || has_photo);

    // Re-score on read so older rows (pre-evidence) still rank correctly
    const live = scoreGameBreaking({
      text: r.body_text || `${r.title}\n${r.summary}`,
      has_video,
      has_photo,
      has_media,
      public_metrics: {
        like_count: Number(meta.like_count || 0),
        reply_count: Number(meta.reply_count || 0),
        retweet_count: Number(meta.retweet_count || 0),
        quote_count: Number(meta.quote_count || 0),
      },
    });

    const evidence_score =
      Number(meta.evidence_score) > 0
        ? Number(meta.evidence_score)
        : live.score;
    const is_game_breaking =
      Boolean(meta.is_game_breaking) || live.is_game_breaking;
    const rank_boost =
      Number(meta.rank_boost) > 0 ? Number(meta.rank_boost) : live.rank_boost;

    return {
      ...r,
      has_video,
      has_photo,
      has_media,
      evidence_score,
      is_game_breaking,
      rank_boost,
    };
  });
}

export function listDlq(includeResolved = false): DlqRow[] {
  if (includeResolved) {
    return getDb()
      .prepare("SELECT * FROM dlq ORDER BY created_at DESC LIMIT 100")
      .all() as DlqRow[];
  }
  return getDb()
    .prepare(
      "SELECT * FROM dlq WHERE resolved_at IS NULL ORDER BY created_at DESC LIMIT 100",
    )
    .all() as DlqRow[];
}

export function getStats(): PipelineStats {
  const db = getDb();
  const posts_total = (
    db.prepare("SELECT COUNT(*) AS c FROM posts").get() as { c: number }
  ).c;
  const posts_classified = (
    db
      .prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'classified'")
      .get() as { c: number }
  ).c;
  const posts_dlq = (
    db.prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'dlq'").get() as {
      c: number;
    }
  ).c;
  const incidents_open = (
    db
      .prepare("SELECT COUNT(*) AS c FROM incidents WHERE status = 'open'")
      .get() as { c: number }
  ).c;
  const duplicates_skipped = Number(getMeta("duplicates_skipped") || "0");

  const by_category: Record<string, number> = {};
  for (const row of db
    .prepare(
      `SELECT category AS k, COUNT(*) AS c FROM posts
       WHERE category IS NOT NULL GROUP BY category`,
    )
    .all() as { k: string; c: number }[]) {
    by_category[row.k] = row.c;
  }

  const by_severity: Record<string, number> = {};
  for (const row of db
    .prepare(
      `SELECT severity AS k, COUNT(*) AS c FROM incidents GROUP BY severity`,
    )
    .all() as { k: string; c: number }[]) {
    by_severity[row.k] = row.c;
  }

  const backend = resolveClassifierBackend();
  const mode = getClassifierMode();

  return {
    posts_total,
    posts_classified,
    posts_dlq,
    duplicates_skipped,
    incidents_open,
    by_category,
    by_severity,
    classifier_mode: `${mode} → ${backend}`,
    game: GAME.title,
    event: GAME.event,
  };
}
