import { NextResponse } from "next/server";
import { getXApiConfig } from "@/lib/config";
import { getMeta, setMeta } from "@/lib/db";
import { ingestTweets } from "@/lib/pipeline/ingest";

export const runtime = "nodejs";

/**
 * Near-realtime "stream" via Recent Search polling.
 * Uses since_id cursor stored in meta for continuous launch monitoring.
 * (Full filtered stream is a follow-on; polling works on localhost without a long-lived worker.)
 */
export async function POST() {
  const { bearerToken, query, maxResults } = getXApiConfig();
  if (!bearerToken) {
    return NextResponse.json(
      { ok: false, error: "X_BEARER_TOKEN not set" },
      { status: 400 },
    );
  }

  const sinceId = getMeta("poll_since_id") || undefined;
  const params = new URLSearchParams({
    query,
    max_results: String(Math.min(100, Math.max(10, maxResults || 25))),
    "tweet.fields": "created_at,public_metrics,author_id,attachments",
    expansions: "author_id,attachments.media_keys",
    "user.fields": "username,name,public_metrics",
    "media.fields": "type",
  });
  if (sinceId) params.set("since_id", sinceId);

  // Force mock if LLM rate-limited environment
  const prev = process.env.CLASSIFIER_MODE;
  process.env.CLASSIFIER_MODE = process.env.CLASSIFIER_MODE || "mock";

  try {
    const res = await fetch(
      `https://api.x.com/2/tweets/search/recent?${params}`,
      { headers: { Authorization: `Bearer ${bearerToken}` } },
    );
    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: data?.detail || `HTTP ${res.status}`, detail: data },
        { status: 502 },
      );
    }

    const users = new Map(
      (data.includes?.users || []).map(
        (u: { id: string; username: string; name: string }) => [u.id, u],
      ),
    );
    const mediaByKey = new Map(
      (data.includes?.media || []).map(
        (m: { media_key: string; type: string }) => [m.media_key, m],
      ),
    );

    const tweets = (data.data || []).map(
      (t: {
        id: string;
        text: string;
        author_id?: string;
        created_at?: string;
        public_metrics?: object;
        attachments?: { media_keys?: string[] };
      }) => {
        const user = t.author_id ? users.get(t.author_id) : undefined;
        const keys = t.attachments?.media_keys || [];
        const types = keys
          .map((k: string) => mediaByKey.get(k)?.type)
          .filter(Boolean) as string[];
        return {
          id: t.id,
          text: t.text,
          author_id: t.author_id || "unknown",
          author_username: user?.username || "unknown",
          author_name: user?.name || "Unknown",
          created_at: t.created_at || new Date().toISOString(),
          public_metrics: t.public_metrics,
          has_video: types.some((x) => x === "video" || x === "animated_gif"),
          has_photo: types.some((x) => x === "photo"),
          has_media: types.length > 0,
          media_types: types,
        };
      },
    );

    // Newest id for cursor
    if (tweets.length) {
      const newest = tweets.reduce(
        (a: string, t: { id: string }) => (t.id > a ? t.id : a),
        tweets[0].id,
      );
      setMeta("poll_since_id", newest);
    }

    process.env.CLASSIFIER_MODE = "mock";
    const result = await ingestTweets(tweets, "x_api");

    return NextResponse.json({
      ok: true,
      mode: "poll-stream",
      since_id_was: sinceId || null,
      fetched: tweets.length,
      result,
      message: `Poll-stream: +${result.ingested} new · ${result.duplicates} dupes · ${result.incidents_created} incidents`,
    });
  } finally {
    if (prev === undefined) delete process.env.CLASSIFIER_MODE;
    else process.env.CLASSIFIER_MODE = prev;
  }
}
