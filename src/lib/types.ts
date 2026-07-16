/** Categories produced by the triage classifier. */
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

export type IngestSource = "fixture" | "x_api";

export type PostStatus = "pending" | "classified" | "dlq" | "duplicate";

/** Normalized tweet shape (fixture or X API). */
export interface NormalizedTweet {
  id: string;
  text: string;
  author_id: string;
  author_username: string;
  author_name: string;
  created_at: string;
  public_metrics?: {
    retweet_count?: number;
    reply_count?: number;
    like_count?: number;
    quote_count?: number;
  };
  has_media?: boolean;
  has_video?: boolean;
  has_photo?: boolean;
  media_types?: string[];
  /** Optional fixture-only hooks for demo reliability paths. */
  _force_classify_fail?: boolean;
  _force_fail_attempts?: number;
}

export interface ClassificationResult {
  category: Category;
  confidence: number;
  summary: string;
  platform: Platform;
  severity: Severity;
  classifier: "mock" | "llm";
  /** 0–100 evidence score for game-breaking likelihood */
  evidence_score?: number;
  is_game_breaking?: boolean;
  has_media?: boolean;
  has_video?: boolean;
  has_photo?: boolean;
  evidence_reasons?: string[];
}

export interface PostRow {
  id: string;
  tweet_id: string;
  text: string;
  author_id: string;
  author_username: string;
  author_name: string;
  created_at: string;
  source: IngestSource;
  status: PostStatus;
  category: Category | null;
  confidence: number | null;
  summary: string | null;
  platform: Platform | null;
  severity: Severity | null;
  classifier: string | null;
  classify_attempts: number;
  last_error: string | null;
  metrics_json: string | null;
  ingested_at: string;
  classified_at: string | null;
}

export interface IncidentRow {
  id: string;
  post_id: string;
  tweet_id: string;
  title: string;
  summary: string;
  platform: Platform;
  severity: Severity;
  status: "open" | "ack" | "resolved";
  author_username: string;
  source: IngestSource;
  created_at: string;
  updated_at: string;
}

/** Alias used by group-insights (same shape as listIncidents rows). */
export type Incident = IncidentRow & { body_text?: string | null };

export interface DlqRow {
  id: string;
  post_id: string;
  tweet_id: string;
  text: string;
  error: string;
  attempts: number;
  source: IngestSource;
  created_at: string;
  resolved_at: string | null;
}

export interface PipelineStats {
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

export interface IngestResult {
  ingested: number;
  duplicates: number;
  classified: number;
  dlq: number;
  incidents_created: number;
  source: IngestSource;
}
