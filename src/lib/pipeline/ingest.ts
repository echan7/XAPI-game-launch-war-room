import { randomUUID } from "crypto";
import { contentFingerprint } from "@/lib/content-dedupe";
import { getDb, getMeta, setMeta } from "@/lib/db";
import { classifyWithRetry } from "@/lib/pipeline/classify";
import type {
  IngestResult,
  IngestSource,
  NormalizedTweet,
  PostRow,
} from "@/lib/types";

function nowIso() {
  return new Date().toISOString();
}

/**
 * Idempotency key = tweet_id.
 * Re-ingesting the same tweet never creates a second post/incident.
 */
export function isDuplicate(tweetId: string): boolean {
  const row = getDb()
    .prepare("SELECT 1 AS ok FROM posts WHERE tweet_id = ?")
    .get(tweetId) as { ok: number } | undefined;
  return Boolean(row);
}

/**
 * Near-duplicate: same author + same body (ignoring @mentions/urls).
 * Different tweet_ids, same complaint posted twice (e.g. reply spam).
 */
export function isContentNearDuplicate(
  authorId: string,
  authorUsername: string,
  text: string,
): boolean {
  const hash = contentFingerprint(authorId || authorUsername, text);
  const row = getDb()
    .prepare(
      `SELECT 1 AS ok FROM posts
       WHERE content_hash = ?
         AND (author_id = ? OR author_username = ?)
       LIMIT 1`,
    )
    .get(hash, authorId || "", authorUsername || "") as
    | { ok: number }
    | undefined;
  return Boolean(row);
}

function insertPost(tweet: NormalizedTweet, source: IngestSource): PostRow {
  const id = randomUUID();
  const ingested_at = nowIso();
  const metrics_json = JSON.stringify({
    ...(tweet.public_metrics || {}),
    has_media: Boolean(tweet.has_media),
    has_video: Boolean(tweet.has_video),
    has_photo: Boolean(tweet.has_photo),
    media_types: tweet.media_types || [],
  });
  const content_hash = contentFingerprint(
    tweet.author_id || tweet.author_username,
    tweet.text,
  );

  getDb()
    .prepare(
      `INSERT INTO posts (
        id, tweet_id, text, author_id, author_username, author_name,
        created_at, source, status, metrics_json, content_hash, ingested_at, classify_attempts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, 0)`,
    )
    .run(
      id,
      tweet.id,
      tweet.text,
      tweet.author_id,
      tweet.author_username,
      tweet.author_name,
      tweet.created_at,
      source,
      metrics_json,
      content_hash,
      ingested_at,
    );

  return getDb().prepare("SELECT * FROM posts WHERE id = ?").get(id) as PostRow;
}

function markDuplicateCounter(kind: "id" | "content" = "id") {
  const key =
    kind === "content" ? "content_duplicates_skipped" : "duplicates_skipped";
  const current = Number(getMeta(key) || "0");
  setMeta(key, String(current + 1));
  if (kind === "content") {
    // Also roll into main dupe counter for the war-room stat
    const main = Number(getMeta("duplicates_skipped") || "0");
    setMeta("duplicates_skipped", String(main + 1));
  }
}

function createIncident(post: PostRow) {
  if (post.category !== "bug_report") return false;
  if (!post.summary || !post.platform || !post.severity) return false;

  // Drop low-evidence "bugs" so the board isn't flooded with false positives
  let evidenceScore = 0;
  try {
    const m = post.metrics_json ? JSON.parse(post.metrics_json) : {};
    evidenceScore = Number(m.evidence_score ?? 0);
  } catch {
    /* ignore */
  }
  if (evidenceScore > 0 && evidenceScore < 28) return false;

  const existing = getDb()
    .prepare("SELECT 1 AS ok FROM incidents WHERE tweet_id = ?")
    .get(post.tweet_id) as { ok: number } | undefined;
  if (existing) return false;

  const title =
    post.summary.length > 80 ? `${post.summary.slice(0, 77)}...` : post.summary;
  const ts = nowIso();

  getDb()
    .prepare(
      `INSERT INTO incidents (
        id, post_id, tweet_id, title, summary, platform, severity, status,
        author_username, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      post.id,
      post.tweet_id,
      title,
      post.summary,
      post.platform,
      post.severity,
      post.author_username,
      post.source,
      ts,
      ts,
    );
  return true;
}

function sendToDlq(post: PostRow, error: string) {
  const existing = getDb()
    .prepare(
      "SELECT id FROM dlq WHERE post_id = ? AND resolved_at IS NULL LIMIT 1",
    )
    .get(post.id) as { id: string } | undefined;

  if (existing) {
    getDb()
      .prepare(
        "UPDATE dlq SET error = ?, attempts = ?, created_at = ? WHERE id = ?",
      )
      .run(error, post.classify_attempts, nowIso(), existing.id);
  } else {
    getDb()
      .prepare(
        `INSERT INTO dlq (
          id, post_id, tweet_id, text, error, attempts, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        post.id,
        post.tweet_id,
        post.text,
        error,
        post.classify_attempts,
        post.source,
        nowIso(),
      );
  }

  getDb()
    .prepare(
      "UPDATE posts SET status = 'dlq', last_error = ?, classified_at = ? WHERE id = ?",
    )
    .run(error, nowIso(), post.id);
}

async function classifyPost(postId: string): Promise<"classified" | "dlq"> {
  const post = getDb()
    .prepare("SELECT * FROM posts WHERE id = ?")
    .get(postId) as PostRow;

  const tweet: NormalizedTweet = {
    id: post.tweet_id,
    text: post.text,
    author_id: post.author_id,
    author_username: post.author_username,
    author_name: post.author_name,
    created_at: post.created_at,
  };

  let forceFail = false;
  let forceFailAttempts = 0;
  try {
    const meta = post.metrics_json ? JSON.parse(post.metrics_json) : {};
    forceFail = Boolean(meta._force_classify_fail);
    forceFailAttempts = Number(meta._force_fail_attempts || 0);
    tweet.public_metrics = {
      like_count: meta.like_count,
      reply_count: meta.reply_count,
      retweet_count: meta.retweet_count,
      quote_count: meta.quote_count,
    };
    tweet.has_media = Boolean(meta.has_media);
    tweet.has_video = Boolean(meta.has_video);
    tweet.has_photo = Boolean(meta.has_photo);
    tweet.media_types = meta.media_types;
  } catch {
    /* ignore */
  }
  tweet._force_classify_fail = forceFail;
  tweet._force_fail_attempts = forceFailAttempts;

  try {
    const { result, attempts } = await classifyWithRetry(
      tweet,
      post.classify_attempts,
    );

    // Persist evidence + media flags for ranking / game-breaking filter
    let metrics: Record<string, unknown> = {};
    try {
      metrics = post.metrics_json ? JSON.parse(post.metrics_json) : {};
    } catch {
      metrics = {};
    }
    metrics.evidence_score = result.evidence_score ?? 0;
    metrics.is_game_breaking = Boolean(result.is_game_breaking);
    metrics.has_media = Boolean(result.has_media ?? metrics.has_media);
    metrics.has_video = Boolean(result.has_video ?? metrics.has_video);
    metrics.has_photo = Boolean(result.has_photo ?? metrics.has_photo);
    metrics.evidence_reasons = result.evidence_reasons || [];
    metrics.rank_boost =
      (metrics.has_video ? 1_000_000 : 0) +
      (metrics.has_photo && !metrics.has_video ? 100_000 : 0) +
      Number(result.evidence_score || 0) * 100;

    getDb()
      .prepare(
        `UPDATE posts SET
          status = 'classified',
          category = ?,
          confidence = ?,
          summary = ?,
          platform = ?,
          severity = ?,
          classifier = ?,
          classify_attempts = ?,
          last_error = NULL,
          classified_at = ?,
          metrics_json = ?
        WHERE id = ?`,
      )
      .run(
        result.category,
        result.confidence,
        result.summary,
        result.platform,
        result.severity,
        result.classifier,
        attempts,
        nowIso(),
        JSON.stringify(metrics),
        postId,
      );

    // Resolve any open DLQ entry for this post.
    getDb()
      .prepare(
        "UPDATE dlq SET resolved_at = ? WHERE post_id = ? AND resolved_at IS NULL",
      )
      .run(nowIso(), postId);

    const updated = getDb()
      .prepare("SELECT * FROM posts WHERE id = ?")
      .get(postId) as PostRow;
    createIncident(updated);
    return "classified";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const attempts = Math.max(post.classify_attempts + 1, 3);
    getDb()
      .prepare("UPDATE posts SET classify_attempts = ?, last_error = ? WHERE id = ?")
      .run(attempts, message, postId);
    const failed = getDb()
      .prepare("SELECT * FROM posts WHERE id = ?")
      .get(postId) as PostRow;
    sendToDlq(failed, message);
    return "dlq";
  }
}

export async function ingestTweets(
  tweets: NormalizedTweet[],
  source: IngestSource,
): Promise<IngestResult> {
  const result: IngestResult = {
    ingested: 0,
    duplicates: 0,
    classified: 0,
    dlq: 0,
    incidents_created: 0,
    source,
  };

  const incidentsBefore = (
    getDb().prepare("SELECT COUNT(*) AS c FROM incidents").get() as {
      c: number;
    }
  ).c;

  for (const tweet of tweets) {
    if (!tweet.id || !tweet.text) continue;

    // --- Idempotency: tweet_id is the key ---
    if (isDuplicate(tweet.id)) {
      result.duplicates += 1;
      markDuplicateCounter("id");
      continue;
    }

    // --- Near-dupe: same author + same body (different tweet_id, e.g. multi-reply) ---
    if (
      isContentNearDuplicate(
        tweet.author_id,
        tweet.author_username,
        tweet.text,
      )
    ) {
      result.duplicates += 1;
      markDuplicateCounter("content");
      continue;
    }

    const post = insertPost(tweet, source);
    if (tweet._force_classify_fail || tweet._force_fail_attempts) {
      try {
        const m = post.metrics_json ? JSON.parse(post.metrics_json) : {};
        if (tweet._force_classify_fail) m._force_classify_fail = true;
        if (tweet._force_fail_attempts)
          m._force_fail_attempts = tweet._force_fail_attempts;
        getDb()
          .prepare("UPDATE posts SET metrics_json = ? WHERE id = ?")
          .run(JSON.stringify(m), post.id);
        post.metrics_json = JSON.stringify(m);
      } catch {
        /* ignore */
      }
    }
    result.ingested += 1;

    const outcome = await classifyPost(post.id);
    if (outcome === "classified") result.classified += 1;
    else result.dlq += 1;
  }

  const incidentsAfter = (
    getDb().prepare("SELECT COUNT(*) AS c FROM incidents").get() as {
      c: number;
    }
  ).c;
  result.incidents_created = incidentsAfter - incidentsBefore;
  return result;
}

/** Reprocess a DLQ item through the same classify path. */
export async function reprocessDlq(dlqId: string): Promise<{
  ok: boolean;
  status: string;
  error?: string;
}> {
  const row = getDb()
    .prepare("SELECT * FROM dlq WHERE id = ?")
    .get(dlqId) as
    | {
        id: string;
        post_id: string;
        resolved_at: string | null;
      }
    | undefined;

  if (!row) return { ok: false, status: "not_found", error: "DLQ item missing" };
  if (row.resolved_at)
    return { ok: false, status: "already_resolved", error: "Already resolved" };

  // Clear force-fail hooks so reprocess can succeed in the demo.
  const post = getDb()
    .prepare("SELECT * FROM posts WHERE id = ?")
    .get(row.post_id) as PostRow;
  try {
    const metrics = post.metrics_json ? JSON.parse(post.metrics_json) : {};
    delete metrics._force_classify_fail;
    delete metrics._force_fail_attempts;
    getDb()
      .prepare(
        "UPDATE posts SET metrics_json = ?, classify_attempts = 0, status = 'pending', last_error = NULL WHERE id = ?",
      )
      .run(JSON.stringify(metrics), post.id);
  } catch {
    getDb()
      .prepare(
        "UPDATE posts SET classify_attempts = 0, status = 'pending', last_error = NULL WHERE id = ?",
      )
      .run(post.id);
  }

  const outcome = await classifyPost(post.id);
  return { ok: true, status: outcome };
}
