/** Client-safe type mirrors (no Node imports). */

export type Category =
  | "bug_report"
  | "sentiment"
  | "feature_request"
  | "creator_content";

export type Severity = "critical" | "high" | "medium" | "low" | "unknown";
export type Platform =
  | "pc"
  | "xbox"
  | "playstation"
  | "switch"
  | "steam_deck"
  | "mobile"
  | "unknown";

export interface Post {
  id: string;
  tweet_id: string;
  text: string;
  author_username: string;
  author_name: string;
  created_at: string;
  source: "fixture" | "x_api";
  status: string;
  category: Category | null;
  confidence: number | null;
  summary: string | null;
  platform: Platform | null;
  severity: Severity | null;
  classifier: string | null;
  classify_attempts: number;
  last_error: string | null;
}

export interface Incident {
  id: string;
  post_id: string;
  tweet_id: string;
  title: string;
  summary: string;
  platform: Platform;
  severity: Severity;
  status: string;
  author_username: string;
  source: "fixture" | "x_api";
  created_at: string;
  /** Original tweet body when joined for near-dedupe */
  body_text?: string | null;
  has_video?: boolean;
  has_photo?: boolean;
  has_media?: boolean;
  evidence_score?: number;
  is_game_breaking?: boolean;
  rank_boost?: number;
}

export interface DlqItem {
  id: string;
  post_id: string;
  tweet_id: string;
  text: string;
  error: string;
  attempts: number;
  source: string;
  created_at: string;
  resolved_at: string | null;
}

export interface Stats {
  posts_total: number;
  posts_classified: number;
  posts_dlq: number;
  duplicates_skipped: number;
  incidents_open: number;
  by_category: Record<string, number>;
  by_severity: Record<string, number>;
  classifier_mode: string;
  game: string;
  event: string;
}

export interface BoardPayload {
  stats: Stats;
  posts: Post[];
  incidents: Incident[];
  dlq: DlqItem[];
  fetched_at: string;
}

export type GroupSentiment =
  | "furious"
  | "frustrated"
  | "concerned"
  | "mixed"
  | "neutral"
  | "relieved"
  | "positive";

export interface GroupInsight {
  summary: string;
  theme: string;
  sentiment: GroupSentiment;
  sentiment_score: number;
  sentiment_label: string;
  reports: {
    tweet_id: string;
    sentiment: GroupSentiment;
    note?: string;
  }[];
  source: "llm" | "mock";
}

export interface EnrichedGroup {
  id: string;
  symptom: string;
  label: string;
  platform: Platform | "mixed";
  severity: Severity;
  count: number;
  liveCount: number;
  fixtureCount: number;
  nearDuplicatesSuppressed?: number;
  summary: string;
  incidents: Incident[];
  insight: GroupInsight;
  /** Priority queue fields (from enrich-groups) */
  priority?: number;
  priority_label?: string;
  priority_reasons?: string[];
  anger?: number;
  max_followers?: number;
  creator_count?: number;
  anger_velocity?: number;
  platform_segments?: Record<string, number>;
}
