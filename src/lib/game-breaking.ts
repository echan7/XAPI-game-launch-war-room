/**
 * Rank / filter "game-breaking" bug signal vs rhetorical false positives.
 *
 * Priority signals (highest first):
 * 1. Attached video / photo (user showed the failure)
 * 2. First-person + concrete failure (crash/boot/save wipe)
 * 3. Engagement (likes/replies amplify real pain)
 *
 * Penalties:
 * - Debate / quote-tweet vibes ("if you think", "pokemon fans")
 * - Stream title / crash site RP
 * - Bare keyword with no player impact
 */

import type { Severity } from "@/lib/types";

export interface EvidenceInput {
  text: string;
  has_video?: boolean;
  has_photo?: boolean;
  has_media?: boolean;
  public_metrics?: {
    like_count?: number;
    reply_count?: number;
    retweet_count?: number;
    quote_count?: number;
  };
}

export interface EvidenceScore {
  score: number; // 0–100
  is_game_breaking: boolean;
  severity: Severity;
  reasons: string[];
  penalties: string[];
  has_video: boolean;
  has_photo: boolean;
  has_media: boolean;
  rank_boost: number; // higher = show first (media + score)
}

const GAME_BREAKING_THRESHOLD = 48;

function hasFirstPerson(t: string): boolean {
  return /\b(i|my|me|we|our|i'm|im|i've|ive|my game|my xbox|my pc|my ps5)\b/.test(
    t,
  );
}

function isDebateOrMeta(t: string): boolean {
  return (
    /\bif you think\b|\bpeople (saying|pointing|claiming)\b|\bpokemon fans\b|\bnintendo shill\b|\bgeneric ark\b|\bwoke\b|\bseethe\b|\bcopium\b/.test(
      t,
    ) ||
    // pure quote-reply argument with no first-person failure
    (/^@\w+/.test(t.trim()) &&
      !hasFirstPerson(t) &&
      !/\b(crash|freezes?|overheat|won't launch|wont launch|error code|black screen)\b/.test(
        t,
      ))
  );
}

function isCreatorPromo(t: string): boolean {
  return /live right now|come hang|go play it|full guide|beginner guide|\(comm\)|vtuber|just dropped/.test(
    t,
  );
}

/** Concrete, player-impacting failure (not "bug" in abstract). */
function concreteFailure(t: string): {
  hit: boolean;
  strength: "critical" | "high" | "medium" | "none";
  labels: string[];
} {
  const labels: string[] = [];
  let strength: "critical" | "high" | "medium" | "none" = "none";

  const crit = [
    [/\b(keeps? crashing|crashes? every|hard crash|crashed to desktop|ctd)\b/, "repeat crash"],
    [/\b(won't launch|wont launch|can't boot|cant boot|boot loop)\b/, "won't launch"],
    [/\b(black screen|blue screen|bsod)\b/, "black/blue screen"],
    [/\b(save (corrupt|wiped|lost)|data loss|wiped my|progress (gone|lost|wiped))\b/, "save wipe"],
    [/\b(overheat|over heat|thermal|shut(?:s|ting)? off|powers? off)\b/, "overheat/shutdown"],
    [/\b(unplayable|can't play at all|cant play at all)\b/, "unplayable"],
    [/\b(server (down|crash|dead)|can't connect|cant connect)\b/, "server/connect"],
  ] as const;

  for (const [re, label] of crit) {
    if (re.test(t)) {
      labels.push(label);
      strength = "critical";
    }
  }

  const high = [
    [/\b(freezes?|softlock|stuck on (title|loading|boot))\b/, "freeze/softlock"],
    [/\b(disconnect|desync|error code)\b/, "disconnect/error"],
    [/\b(inventory|progress).{0,20}(broken|disappear|wipe)/, "progress bug"],
  ] as const;

  for (const [re, label] of high) {
    if (re.test(t)) {
      labels.push(label);
      if (strength === "none") strength = "high";
    }
  }

  const med = [
    [/\b(fps|stutter|laggy|frame drop)\b/, "performance"],
    [/\b(glitch|visual bug|texture)\b/, "glitch"],
  ] as const;

  for (const [re, label] of med) {
    if (re.test(t)) {
      labels.push(label);
      if (strength === "none") strength = "medium";
    }
  }

  // Weak bare "crash" without first person / media often rhetorical
  if (strength === "none" && /\bcrash(es|ed|ing)?\b/.test(t) && !/crash\s*site/.test(t)) {
    labels.push("mentions crash");
    strength = "medium";
  }

  return { hit: strength !== "none", strength, labels };
}

export function scoreGameBreaking(input: EvidenceInput): EvidenceScore {
  const t = input.text.toLowerCase();
  const reasons: string[] = [];
  const penalties: string[] = [];
  let score = 0;

  const has_video = Boolean(input.has_video);
  const has_photo = Boolean(input.has_photo);
  const has_media = Boolean(input.has_media || has_video || has_photo);

  // --- Media (strongest rank + score) ---
  if (has_video) {
    score += 32;
    reasons.push("has video evidence");
  } else if (has_photo) {
    score += 22;
    reasons.push("has photo evidence");
  } else if (has_media) {
    score += 18;
    reasons.push("has media");
  }

  // Linked external video still counts (weaker than native attach)
  if (/youtube\.com|youtu\.be|streamable\.com|clips\.twitch/.test(t)) {
    score += 12;
    reasons.push("linked video/clip");
  }

  const fail = concreteFailure(t);
  if (fail.strength === "critical") {
    score += 28;
    reasons.push(...fail.labels.map((l) => `failure:${l}`));
  } else if (fail.strength === "high") {
    score += 18;
    reasons.push(...fail.labels.map((l) => `failure:${l}`));
  } else if (fail.strength === "medium") {
    score += 10;
    reasons.push(...fail.labels.map((l) => `failure:${l}`));
  }

  if (hasFirstPerson(t) && fail.hit) {
    score += 14;
    reasons.push("first-person report");
  }

  // Platform mentioned with failure = more actionable
  if (
    fail.hit &&
    /\b(pc|xbox|ps5|ps4|playstation|steam\s*deck|switch|series [xs])\b/.test(t)
  ) {
    score += 8;
    reasons.push("platform named");
  }

  // Engagement soft boost (viral pain)
  const likes = input.public_metrics?.like_count ?? 0;
  const replies = input.public_metrics?.reply_count ?? 0;
  if (likes + replies >= 50) {
    score += 8;
    reasons.push("high engagement");
  } else if (likes + replies >= 10) {
    score += 4;
    reasons.push("some engagement");
  }

  // --- Penalties (false positives) ---
  if (isDebateOrMeta(t)) {
    score -= 35;
    penalties.push("debate/meta tone");
  }
  if (isCreatorPromo(t) && !has_video && !hasFirstPerson(t)) {
    score -= 25;
    penalties.push("creator/promo tone");
  }
  if (/crash\s*site/.test(t) && !hasFirstPerson(t)) {
    score -= 30;
    penalties.push("crash site RP/title");
  }
  // "if X is unplayable" rhetorical
  if (/\bif you think\b.{0,40}unplayable/.test(t)) {
    score -= 40;
    penalties.push("rhetorical unplayable");
  }
  // Other game primary subject
  if (
    /\b(paralives|pokemon|hollow knight|helldivers|elden ring)\b/.test(t) &&
    !/\bpalworld\b/.test(t)
  ) {
    score -= 25;
    penalties.push("other-game focus");
  }
  // Weak signal: only "bug" / "issue" word
  if (
    !fail.hit &&
    /\b(bug|issue|problem)\b/.test(t) &&
    !has_media
  ) {
    score -= 15;
    penalties.push("weak keyword-only");
  }

  score = Math.max(0, Math.min(100, score));

  // Map to severity for war-room cards
  let severity: Severity = "low";
  if (score >= 70 || (fail.strength === "critical" && score >= 48))
    severity = "critical";
  else if (score >= 55) severity = "high";
  else if (score >= 40) severity = "medium";
  else if (score >= 25) severity = "low";
  else severity = "low";

  // Media-first rank: video >> photo >> score
  const rank_boost =
    (has_video ? 1_000_000 : 0) +
    (has_photo && !has_video ? 100_000 : 0) +
    (has_media && !has_video && !has_photo ? 50_000 : 0) +
    score * 100;

  return {
    score,
    is_game_breaking: score >= GAME_BREAKING_THRESHOLD,
    severity,
    reasons,
    penalties,
    has_video,
    has_photo,
    has_media,
    rank_boost,
  };
}

export { GAME_BREAKING_THRESHOLD };
