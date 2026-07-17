/**
 * Priority queue scoring: evidence × sentiment anger × volume × creator boost × velocity.
 */

export type SentimentKey =
  | "furious"
  | "frustrated"
  | "concerned"
  | "mixed"
  | "neutral"
  | "relieved"
  | "positive";

const ANGER: Record<string, number> = {
  furious: 1.0,
  frustrated: 0.85,
  concerned: 0.55,
  mixed: 0.4,
  neutral: 0.25,
  relieved: 0.1,
  positive: 0.05,
};

export interface PriorityInput {
  evidenceScore: number; // 0–100
  sentiment?: string | null;
  sentimentScore?: number | null; // -1..1 (negative = angry)
  reportCount: number;
  hasVideo?: boolean;
  hasMedia?: boolean;
  /** Max followers among authors in cluster */
  maxFollowers?: number;
  /** Δ anger vs previous snapshot (0–1) */
  angerVelocity?: number;
  isGameBreaking?: boolean;
}

export interface PriorityResult {
  /** 0–100 composite priority */
  priority: number;
  anger: number;
  volumeFactor: number;
  creatorBoost: number;
  velocityBoost: number;
  label: "P0" | "P1" | "P2" | "P3" | "watch";
  reasons: string[];
}

export function angerFromSentiment(
  sentiment?: string | null,
  sentimentScore?: number | null,
): number {
  if (sentiment && ANGER[sentiment] != null) return ANGER[sentiment];
  if (typeof sentimentScore === "number") {
    // map -1..1 → 1..0 anger
    return Math.max(0, Math.min(1, (1 - sentimentScore) / 2));
  }
  return 0.4;
}

export function computePriority(input: PriorityInput): PriorityResult {
  const reasons: string[] = [];
  const evidence = Math.max(0, Math.min(100, input.evidenceScore || 0)) / 100;
  const anger = angerFromSentiment(input.sentiment, input.sentimentScore);
  const volumeFactor = Math.min(1, Math.log10(1 + (input.reportCount || 1)) / 2);

  let creatorBoost = 0;
  const followers = input.maxFollowers || 0;
  if (followers >= 100_000) {
    creatorBoost = 0.25;
    reasons.push("major creator reach");
  } else if (followers >= 10_000) {
    creatorBoost = 0.15;
    reasons.push("creator / high-follower");
  } else if (followers >= 1_000) {
    creatorBoost = 0.08;
    reasons.push("elevated reach");
  }

  const velocityBoost = Math.min(0.2, Math.max(0, input.angerVelocity || 0) * 0.2);
  if ((input.angerVelocity || 0) > 0.15) reasons.push("anger rising");

  let mediaBoost = 0;
  if (input.hasVideo) {
    mediaBoost = 0.15;
    reasons.push("video evidence");
  } else if (input.hasMedia) {
    mediaBoost = 0.08;
    reasons.push("media evidence");
  }

  if (input.isGameBreaking) reasons.push("game-breaking flag");
  if (anger >= 0.8) reasons.push("high anger sentiment");
  if (evidence >= 0.55) reasons.push("strong evidence");

  // Weighted composite → 0..100
  const raw =
    evidence * 0.35 +
    anger * 0.3 +
    volumeFactor * 0.15 +
    creatorBoost +
    velocityBoost +
    mediaBoost +
    (input.isGameBreaking ? 0.1 : 0);

  const priority = Math.round(Math.max(0, Math.min(100, raw * 100)));

  let label: PriorityResult["label"] = "watch";
  if (priority >= 75) label = "P0";
  else if (priority >= 60) label = "P1";
  else if (priority >= 45) label = "P2";
  else if (priority >= 30) label = "P3";

  return {
    priority,
    anger: Math.round(anger * 100) / 100,
    volumeFactor: Math.round(volumeFactor * 100) / 100,
    creatorBoost,
    velocityBoost,
    label,
    reasons,
  };
}
