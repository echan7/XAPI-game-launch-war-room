export const GAME = {
  title: "Palworld",
  event: "1.0 Release / Update",
  tagline: "Game-launch war room for the Palworld 1.0 tweet storm",
} as const;

/** Classifier mode: mock | auto | live */
export function getClassifierMode(): "mock" | "auto" | "live" {
  const mode = (process.env.CLASSIFIER_MODE || "auto").toLowerCase();
  if (mode === "mock" || mode === "live" || mode === "auto") return mode;
  return "auto";
}

export function getLlmConfig() {
  return {
    apiKey: process.env.XAI_API_KEY || process.env.LLM_API_KEY || "",
    baseUrl: process.env.LLM_BASE_URL || "https://api.x.ai/v1",
    model: process.env.LLM_MODEL || "grok-4.5",
    maxPerRun: Number(process.env.LLM_MAX_PER_RUN || "25"),
  };
}

/**
 * Default live query targets *incident-shaped* Palworld chatter (bugs/issues),
 * not general hype / RTs — so the war-room incident cards are real posts.
 */
export const DEFAULT_X_INCIDENT_QUERY =
  "(Palworld OR #Palworld) (crash OR crashes OR crashing OR bug OR bugged OR broken OR glitch OR lag OR laggy OR freeze OR freezes OR error OR hotfix OR desync OR unplayable OR disconnect OR fps OR stutter OR \"server down\" OR \"won't launch\" OR \"cant connect\" OR \"can't connect\" OR \"please fix\" OR \"fix this\" OR \"after the update\" OR \"after update\") -is:retweet";

/** Broader fallback if the incident query is quiet. */
export const DEFAULT_X_BROAD_QUERY =
  "(Palworld OR #Palworld) (1.0 OR update OR patch OR crash OR bug OR issue) -is:retweet";

/** Palworld 1.0–oriented incident / report language (primary for large dry runs). */
export const DEFAULT_X_PALWORLD_10_QUERY =
  "(Palworld OR #Palworld) (1.0 OR release OR patch OR update) (crash OR bug OR broken OR issue OR fix OR lag OR freeze OR error OR server OR fps OR overheat OR stuck OR glitch OR unplayable OR disconnect) -is:retweet";

/** Cascade used when targeting large volumes (e.g. 10k) — each query paginated, merged unique. */
export function getLargePullQueries(): string[] {
  return [
    process.env.X_SEARCH_QUERY || DEFAULT_X_PALWORLD_10_QUERY,
    DEFAULT_X_INCIDENT_QUERY,
    DEFAULT_X_BROAD_QUERY,
    DEFAULT_X_VOLUME_QUERY,
  ];
}

export function getXApiConfig() {
  return {
    bearerToken: process.env.X_BEARER_TOKEN || "",
    /** Primary: problem/incident language */
    query: process.env.X_SEARCH_QUERY || DEFAULT_X_INCIDENT_QUERY,
    /** Optional second pass if primary returns few results */
    fallbackQuery: process.env.X_SEARCH_FALLBACK_QUERY || DEFAULT_X_BROAD_QUERY,
    maxResults: Number(process.env.X_MAX_RESULTS || "30"),
  };
}

/** Max classify attempts before DLQ. */
export const MAX_CLASSIFY_ATTEMPTS = 3;

/** Official pay-per-use list prices (confirm in console.x.com). */
export const X_PRICING = {
  postRead: 0.005,
  userRead: 0.01,
} as const;

/** ~$50 of pure post reads = 10_000 posts. */
export function postsForBudgetUsd(usd: number): number {
  return Math.floor(usd / X_PRICING.postRead);
}

export function estimateFetchCost(posts: number, uniqueUsers: number): {
  posts: number;
  users: number;
  total: number;
} {
  return {
    posts: posts * X_PRICING.postRead,
    users: uniqueUsers * X_PRICING.userRead,
    total: posts * X_PRICING.postRead + uniqueUsers * X_PRICING.userRead,
  };
}

/** Broader query for large budget dry runs (fill volume toward credit target). */
export const DEFAULT_X_VOLUME_QUERY =
  "(Palworld OR #Palworld) -is:retweet lang:en";
