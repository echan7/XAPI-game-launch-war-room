import { NextResponse } from "next/server";
import {
  DEFAULT_X_BROAD_QUERY,
  DEFAULT_X_INCIDENT_QUERY,
  DEFAULT_X_PALWORLD_10_QUERY,
  DEFAULT_X_VOLUME_QUERY,
  estimateFetchCost,
  getLargePullQueries,
  getXApiConfig,
  postsForBudgetUsd,
  X_PRICING,
} from "@/lib/config";
import { getDb } from "@/lib/db";
import { ingestTweets } from "@/lib/pipeline/ingest";
import type { NormalizedTweet } from "@/lib/types";

export const runtime = "nodejs";
/** Long bulk / $50 dry runs (many pages + classify). */
export const maxDuration = 900;

type XSearchResponse = {
  data?: {
    id: string;
    text: string;
    author_id?: string;
    created_at?: string;
    public_metrics?: NormalizedTweet["public_metrics"];
    attachments?: { media_keys?: string[] };
  }[];
  includes?: {
    users?: { id: string; username: string; name: string }[];
    media?: { media_key: string; type: string }[];
  };
  meta?: {
    result_count?: number;
    next_token?: string;
  };
  title?: string;
  detail?: string;
};

async function searchRecentPage(
  bearerToken: string,
  query: string,
  pageSize: number,
  nextToken?: string,
): Promise<{
  tweets: NormalizedTweet[];
  nextToken?: string;
  error?: string;
}> {
  const params = new URLSearchParams({
    query,
    max_results: String(Math.min(Math.max(pageSize, 10), 100)),
    "tweet.fields": "created_at,public_metrics,author_id,attachments",
    expansions: "author_id,attachments.media_keys",
    "user.fields": "username,name",
    "media.fields": "type,url,preview_image_url",
  });
  if (nextToken) params.set("next_token", nextToken);

  const res = await fetch(
    `https://api.x.com/2/tweets/search/recent?${params}`,
    {
      headers: { Authorization: `Bearer ${bearerToken}` },
    },
  );

  const bodyText = await res.text();
  let data: XSearchResponse = {};
  try {
    data = JSON.parse(bodyText) as XSearchResponse;
  } catch {
    return {
      tweets: [],
      error: `X API non-JSON ${res.status}: ${bodyText.slice(0, 200)}`,
    };
  }

  if (!res.ok) {
    return {
      tweets: [],
      error: `X API error ${res.status}: ${(data.detail || bodyText).slice(0, 400)}`,
    };
  }

  const users = new Map(
    (data.includes?.users || []).map((u) => [u.id, u] as const),
  );
  const mediaByKey = new Map(
    (data.includes?.media || []).map((m) => [m.media_key, m] as const),
  );

  const tweets: NormalizedTweet[] = (data.data || []).map((t) => {
    const user = t.author_id ? users.get(t.author_id) : undefined;
    const keys = t.attachments?.media_keys || [];
    const types = keys
      .map((k) => mediaByKey.get(k)?.type)
      .filter(Boolean) as string[];
    const has_video = types.some((x) => x === "video" || x === "animated_gif");
    const has_photo = types.some((x) => x === "photo");
    const has_media = types.length > 0;
    return {
      id: t.id,
      text: t.text,
      author_id: t.author_id || "unknown",
      author_username: user?.username || "unknown",
      author_name: user?.name || "Unknown",
      created_at: t.created_at || new Date().toISOString(),
      public_metrics: t.public_metrics,
      has_media,
      has_video,
      has_photo,
      media_types: types,
    };
  });

  return { tweets, nextToken: data.meta?.next_token };
}

/**
 * Paginate Recent Search until post target OR estimated $ budget.
 * X API max page size is 100.
 */
async function searchRecentPaginated(
  bearerToken: string,
  query: string,
  targetPosts: number,
  budgetUsd?: number,
): Promise<{
  tweets: NormalizedTweet[];
  pages: number;
  error?: string;
  stoppedReason: "target" | "budget" | "exhausted" | "error";
  uniqueUsers: number;
  estimatedCost: ReturnType<typeof estimateFetchCost>;
}> {
  const byId = new Map<string, NormalizedTweet>();
  const userIds = new Set<string>();
  let nextToken: string | undefined;
  let pages = 0;
  const maxPages = Math.min(Math.ceil(targetPosts / 50) + 20, 200);
  let stoppedReason: "target" | "budget" | "exhausted" | "error" = "exhausted";

  while (byId.size < targetPosts && pages < maxPages) {
    if (budgetUsd != null) {
      const est = estimateFetchCost(byId.size, userIds.size);
      // Leave headroom for one more page of users
      if (est.total >= budgetUsd * 0.98) {
        stoppedReason = "budget";
        break;
      }
    }

    const pageSize = Math.min(100, targetPosts - byId.size);
    const size = Math.max(10, Math.min(100, pageSize < 10 ? 100 : pageSize));
    const page = await searchRecentPage(bearerToken, query, size, nextToken);
    pages += 1;

    if (page.error) {
      if (byId.size > 0) {
        stoppedReason = "error";
        break;
      }
      return {
        tweets: [],
        pages,
        error: page.error,
        stoppedReason: "error",
        uniqueUsers: 0,
        estimatedCost: estimateFetchCost(0, 0),
      };
    }

    for (const t of page.tweets) {
      if (!byId.has(t.id)) {
        byId.set(t.id, t);
        if (t.author_id && t.author_id !== "unknown") {
          userIds.add(t.author_id);
        }
      }
    }

    if (budgetUsd != null) {
      const est = estimateFetchCost(byId.size, userIds.size);
      if (est.total >= budgetUsd) {
        stoppedReason = "budget";
        break;
      }
    }

    if (byId.size >= targetPosts) {
      stoppedReason = "target";
      break;
    }

    if (!page.nextToken || page.tweets.length === 0) {
      stoppedReason = "exhausted";
      break;
    }
    nextToken = page.nextToken;
    await new Promise((r) => setTimeout(r, 200));
  }

  if (byId.size >= targetPosts) stoppedReason = "target";

  const tweets = [...byId.values()].slice(0, targetPosts);
  const uniqueUsers = new Set(
    tweets.map((t) => t.author_id).filter((id) => id && id !== "unknown"),
  ).size;

  return {
    tweets,
    pages,
    stoppedReason,
    uniqueUsers,
    estimatedCost: estimateFetchCost(tweets.length, uniqueUsers),
  };
}

function clearLiveSource() {
  const db = getDb();
  db.exec(`
    DELETE FROM dlq WHERE source = 'x_api';
    DELETE FROM incidents WHERE source = 'x_api';
    DELETE FROM posts WHERE source = 'x_api';
  `);
}

type LiveBody = {
  /** How many posts to fetch (paginated). Default from env / 30. Max 10_000. */
  maxResults?: number;
  /** Dollar budget (optional). Caps fetch by estimated post+user cost. */
  budgetUsd?: number;
  /** Replace existing x_api rows (default true). */
  clear?: boolean;
  /**
   * mock = force mock classify (recommended for bulk dry runs)
   * auto = use env classifier (LLM if key present)
   */
  classify?: "mock" | "auto";
  /** Override search query */
  query?: string;
  /**
   * large = cascade Palworld 1.0 / incident / broad queries until maxResults
   * (used for 10k report dry runs)
   */
  mode?: "normal" | "large";
};

/**
 * Live Recent Search — small pulls or large multi-query dry runs (up to 10k).
 * POST body: { maxResults?, budgetUsd?, clear?, classify?, query?, mode? }
 */
export async function POST(request: Request) {
  const { bearerToken, query: envQuery, fallbackQuery, maxResults: envMax } =
    getXApiConfig();

  if (!bearerToken) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "X_BEARER_TOKEN not set. Fixture mode works without it — add a token for live pull.",
        hint: "Copy .env.example → .env and set X_BEARER_TOKEN",
      },
      { status: 400 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as LiveBody;
  const budgetUsd =
    body.budgetUsd != null && body.budgetUsd > 0
      ? Math.min(100, Number(body.budgetUsd))
      : undefined;

  const hardMax = budgetUsd != null ? postsForBudgetUsd(budgetUsd) : 10_000;
  const target = Math.min(
    hardMax,
    Math.max(
      10,
      Number(
        body.maxResults ??
          (budgetUsd != null ? hardMax : envMax ?? 30),
      ),
    ),
  );

  const clear = body.clear !== false;
  const isLarge = body.mode === "large" || target >= 1000;
  const isBulk = target > 80 || budgetUsd != null || isLarge;
  const classifyMode = body.classify || (isBulk ? "mock" : "auto");

  const prevClassifier = process.env.CLASSIFIER_MODE;
  if (classifyMode === "mock") {
    process.env.CLASSIFIER_MODE = "mock";
  }

  try {
    const byId = new Map<string, NormalizedTweet>();
    const queriesUsed: string[] = [];
    let pages = 0;
    let stoppedReason:
      | "target"
      | "budget"
      | "exhausted"
      | "error" = "exhausted";

    // Multi-query cascade for large Palworld 1.0 report pulls
    const queryList = body.query
      ? [body.query]
      : isLarge
        ? getLargePullQueries()
        : [
            envQuery || DEFAULT_X_INCIDENT_QUERY,
            ...(fallbackQuery && fallbackQuery !== envQuery
              ? [fallbackQuery]
              : []),
          ];

    // Ensure Palworld 1.0 incident query is first for large pulls
    if (isLarge && !body.query) {
      const ordered = [
        DEFAULT_X_PALWORLD_10_QUERY,
        ...queryList.filter((q) => q !== DEFAULT_X_PALWORLD_10_QUERY),
      ];
      // dedupe query strings
      const seenQ = new Set<string>();
      queryList.length = 0;
      for (const q of ordered) {
        if (!seenQ.has(q)) {
          seenQ.add(q);
          queryList.push(q);
        }
      }
    }

    for (const q of queryList) {
      if (byId.size >= target) {
        stoppedReason = "target";
        break;
      }
      const need = target - byId.size;
      const remainingBudget =
        budgetUsd != null
          ? Math.max(
              0.01,
              budgetUsd -
                estimateFetchCost(
                  byId.size,
                  new Set(
                    [...byId.values()]
                      .map((t) => t.author_id)
                      .filter((id) => id && id !== "unknown"),
                  ).size,
                ).total,
            )
          : undefined;

      const batch = await searchRecentPaginated(
        bearerToken,
        q,
        need,
        remainingBudget,
      );
      queriesUsed.push(q);
      pages += batch.pages;

      if (batch.error && byId.size === 0 && queriesUsed.length === 1) {
        return NextResponse.json(
          {
            ok: false,
            error: batch.error,
            query: q,
            target,
            budgetUsd: budgetUsd ?? null,
          },
          { status: 502 },
        );
      }

      for (const t of batch.tweets) {
        if (!byId.has(t.id)) byId.set(t.id, t);
      }
      stoppedReason = batch.stoppedReason;

      if (byId.size >= target) {
        stoppedReason = "target";
        break;
      }
      // If this query exhausted but we still need more, continue cascade
    }

    let tweets = [...byId.values()].slice(0, target);
    let uniqueUsers = new Set(
      tweets.map((t) => t.author_id).filter((id) => id && id !== "unknown"),
    ).size;
    const estimatedCost = estimateFetchCost(tweets.length, uniqueUsers);

    if (tweets.length === 0) {
      return NextResponse.json({
        ok: true,
        message: "X API returned 0 posts for query cascade",
        query: queryList[0],
        queriesUsed,
        target,
        budgetUsd: budgetUsd ?? null,
        result: {
          ingested: 0,
          duplicates: 0,
          classified: 0,
          dlq: 0,
          incidents_created: 0,
          source: "x_api" as const,
        },
      });
    }

    if (clear) clearLiveSource();

    const result = await ingestTweets(tweets, "x_api");

    const label = isLarge
      ? `Palworld 1.0 large dry run (${target.toLocaleString()} target)`
      : budgetUsd != null
        ? `~$${budgetUsd} budget dry run`
        : "Live pull";

    return NextResponse.json({
      ok: true,
      message: `${label}: fetched ${tweets.length}/${target} posts (${pages} page(s), stop=${stoppedReason}) → ${result.incidents_created} incident cards · classify=${classifyMode}`,
      query: queryList[0],
      queriesUsed,
      target,
      mode: isLarge ? "large" : "normal",
      budgetUsd: budgetUsd ?? null,
      fetched: tweets.length,
      uniqueUsers,
      pages,
      stoppedReason,
      classify: classifyMode,
      pricing: {
        postRead: X_PRICING.postRead,
        userRead: X_PRICING.userRead,
        note: "Estimate only; same-day re-reads may be deduped. Confirm in console.x.com.",
      },
      estimatedCost: {
        postsUsd: Number(estimatedCost.posts.toFixed(4)),
        usersUsd: Number(estimatedCost.users.toFixed(4)),
        totalUsd: Number(estimatedCost.total.toFixed(4)),
      },
      result,
      credit_note: isLarge
        ? `Target ${target.toLocaleString()} Palworld-related posts via multi-query cascade (1.0/incident → broad → volume). Est. post cost ≈ $${(target * X_PRICING.postRead).toFixed(2)} if fully filled; actual may be lower if Recent Search (~7d) runs out. Mock classify keeps LLM free.`
        : "X usage scales with posts (+ users if expanded). Bulk uses mock classify by default.",
    });
  } finally {
    if (classifyMode === "mock") {
      if (prevClassifier === undefined) delete process.env.CLASSIFIER_MODE;
      else process.env.CLASSIFIER_MODE = prevClassifier;
    }
  }
}
