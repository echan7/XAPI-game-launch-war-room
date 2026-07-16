import {
  getClassifierMode,
  getLlmConfig,
  MAX_CLASSIFY_ATTEMPTS,
} from "@/lib/config";
import { scoreGameBreaking } from "@/lib/game-breaking";
import type {
  Category,
  ClassificationResult,
  NormalizedTweet,
  Platform,
  Severity,
} from "@/lib/types";

function detectPlatform(text: string): Platform {
  const t = text.toLowerCase();
  if (/steam\s*deck|steamdeck/.test(t)) return "steam_deck";
  if (/\b(ps5|ps4|playstation|dualsense)\b/.test(t)) return "playstation";
  if (/\b(xbox|series [xs]|game pass)\b/.test(t)) return "xbox";
  if (/\b(switch|nintendo)\b/.test(t)) return "switch";
  if (/\b(ios|android|mobile)\b/.test(t)) return "mobile";
  if (/\b(pc|steam|windows|gpu|nvidia|amd|dx12|dx11)\b/.test(t)) return "pc";
  return "unknown";
}

function detectCategory(text: string, evidenceScore: number): Category {
  const t = text.toLowerCase();

  const isCreator =
    /youtube\.com|youtu\.be|twitch\.tv|tiktok|live right now|come hang|beginner guide|full .+ guide|build guide|new pals showcase|go play it|comm\)/.test(
      t,
    );

  if (
    /feature request|please add|should add|would be nice|hope they add|qol|quality of life|bring back|cross-progression/.test(
      t,
    )
  ) {
    return "feature_request";
  }

  // Debate / rhetorical posts with weak evidence → sentiment, not bug
  if (
    evidenceScore < 28 &&
    (/\bif you think\b|\bseethe\b|\bpokemon fans\b|\bnintendo shill\b/.test(t) ||
      (/^@\w+/.test(t.trim()) &&
        !/\b(i|my|me)\b/.test(t) &&
        !/\b(crashes|crashing|overheat|won't launch|error code)\b/.test(t)))
  ) {
    return "sentiment";
  }

  const hasCrashSignal =
    /\b(crashes|crashing|crashed|hard crash|keeps crashing)\b/.test(t) ||
    (/\bcrash\b/.test(t) && !/crash\s*site/.test(t));

  const isBug =
    hasCrashSignal ||
    /bug:|\bbugged\b|\bbugs?\b|broken|error code|\berrors?\b|glitch(ed|es)?|freez(e|es|ing)|softlock|desync|disconnect(ed|s)?|can't login|cant login|data loss|wiped my|save (corrupt|wiped|lost)|black screen|blue screen|\bfps\b|stutter|stuck on|stuck in|exploit|dup(e|ing)|not working|doesn't work|doesnt work|please fix|fix (this|it)|hotfix|patch broke|update broke|after (the )?(update|patch).{0,50}(broke|bug|crash|broken)|laggy|server (down|crash|error)|can't connect|cant connect|won't launch|wont launch|boot loop|rubber.?band|memory leak|game broke|overheat|thermal/.test(
      t,
    );

  // Require minimum evidence for bare keyword hits (cuts false positives)
  if (isBug && evidenceScore >= 22) return "bug_report";
  if (isBug && evidenceScore < 22) {
    // keep as sentiment unless media proves it
    if (evidenceScore >= 15) return "bug_report";
    return "sentiment";
  }

  if (isCreator || /streaming\b|live stream|live now|just dropped/.test(t)) {
    return "creator_content";
  }

  return "sentiment";
}

function mockSummary(
  category: Category,
  text: string,
  platform: Platform,
  severity: Severity,
): string {
  const short = text.replace(/\s+/g, " ").slice(0, 120);
  switch (category) {
    case "bug_report":
      return `[${severity} · ${platform}] ${short}`;
    case "feature_request":
      return `Feature ask: ${short}`;
    case "creator_content":
      return `Creator: ${short}`;
    default:
      return `Sentiment: ${short}`;
  }
}

/** Deterministic mock classifier — free, offline, demo-friendly. */
export function mockClassify(tweet: NormalizedTweet): ClassificationResult {
  if (tweet._force_classify_fail) {
    throw new Error("Forced classification failure (fixture demo hook)");
  }

  const evidence = scoreGameBreaking({
    text: tweet.text,
    has_video: tweet.has_video,
    has_photo: tweet.has_photo,
    has_media: tweet.has_media,
    public_metrics: tweet.public_metrics,
  });

  const category = detectCategory(tweet.text, evidence.score);
  const platform = detectPlatform(tweet.text);
  const severity =
    category === "bug_report" ? evidence.severity : ("unknown" as Severity);
  const confidence =
    category === "bug_report"
      ? Math.min(0.95, 0.45 + evidence.score / 120)
      : category === "sentiment"
        ? 0.72
        : 0.8;

  return {
    category,
    confidence,
    summary: mockSummary(category, tweet.text, platform, severity),
    platform,
    severity,
    classifier: "mock",
    evidence_score: evidence.score,
    is_game_breaking: evidence.is_game_breaking && category === "bug_report",
    has_media: evidence.has_media,
    has_video: evidence.has_video,
    has_photo: evidence.has_photo,
    evidence_reasons: [...evidence.reasons, ...evidence.penalties.map((p) => `−${p}`)],
  };
}

async function llmClassify(
  tweet: NormalizedTweet,
): Promise<ClassificationResult> {
  const { apiKey, baseUrl, model } = getLlmConfig();
  if (!apiKey) {
    throw new Error("LLM API key missing (set XAI_API_KEY or LLM_API_KEY)");
  }

  if (tweet._force_classify_fail) {
    throw new Error("Forced classification failure (fixture demo hook)");
  }

  const system = `You triage social posts about Palworld 1.0 for a game-launch war room.
Return ONLY compact JSON (no markdown) with keys:
category: one of bug_report | sentiment | feature_request | creator_content
confidence: number 0-1
summary: short one-line summary
platform: one of pc | xbox | playstation | switch | steam_deck | mobile | unknown
severity: one of critical | high | medium | low | unknown
For non-bugs use severity "unknown" unless clearly critical outage language.`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `Post by @${tweet.author_username}:\n${tweet.text}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content?.trim() || "";
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error(`LLM returned non-JSON: ${content.slice(0, 120)}`);
  }

  const evidence = scoreGameBreaking({
    text: tweet.text,
    has_video: tweet.has_video,
    has_photo: tweet.has_photo,
    has_media: tweet.has_media,
    public_metrics: tweet.public_metrics,
  });

  const parsed = JSON.parse(jsonMatch[0]) as Partial<ClassificationResult>;
  let category = (parsed.category ||
    detectCategory(tweet.text, evidence.score)) as Category;
  // Evidence gate: demote weak rhetorical "bugs" even if LLM is eager
  if (category === "bug_report" && evidence.score < 22) {
    category = "sentiment";
  }
  const platform = (parsed.platform || detectPlatform(tweet.text)) as Platform;
  const severity: Severity =
    category === "bug_report"
      ? evidence.severity
      : ((parsed.severity as Severity) || "unknown");

  return {
    category,
    confidence: Number(parsed.confidence ?? 0.75),
    summary:
      parsed.summary || mockSummary(category, tweet.text, platform, severity),
    platform,
    severity,
    classifier: "llm",
    evidence_score: evidence.score,
    is_game_breaking: evidence.is_game_breaking && category === "bug_report",
    has_media: evidence.has_media,
    has_video: evidence.has_video,
    has_photo: evidence.has_photo,
    evidence_reasons: evidence.reasons,
  };
}

export function resolveClassifierBackend(): "mock" | "llm" {
  const mode = getClassifierMode();
  const { apiKey } = getLlmConfig();
  if (mode === "mock") return "mock";
  if (mode === "live") return "llm";
  return apiKey ? "llm" : "mock";
}

function isLlmRateLimitOrQuota(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /LLM HTTP 429/.test(msg) ||
    /Rate limit/i.test(msg) ||
    /tokens per day/i.test(msg) ||
    /TPD/i.test(msg) ||
    /quota/i.test(msg) ||
    /LLM HTTP 5\d\d/.test(msg)
  );
}

/**
 * Classify with retry semantics.
 * LLM rate limits / 5xx fall back to mock so posts don't all land in the DLQ.
 * Forced fixture failures still go to DLQ after max attempts.
 */
export async function classifyWithRetry(
  tweet: NormalizedTweet,
  priorAttempts = 0,
): Promise<{ result: ClassificationResult; attempts: number }> {
  const backend = resolveClassifierBackend();
  let attempts = priorAttempts;
  let lastError: Error | null = null;

  // Fixture hook: fail N times then succeed (retry demo).
  const forceFails = tweet._force_fail_attempts ?? 0;

  while (attempts < MAX_CLASSIFY_ATTEMPTS) {
    attempts += 1;
    try {
      if (forceFails > 0 && attempts <= forceFails) {
        throw new Error(
          `Transient classifier error (attempt ${attempts}/${forceFails} forced)`,
        );
      }

      if (backend === "llm") {
        try {
          const result = await llmClassify(tweet);
          return { result, attempts };
        } catch (llmErr) {
          // Rate limit / outage → mock, keep pipeline healthy
          if (isLlmRateLimitOrQuota(llmErr) && forceFails === 0) {
            const result = mockClassify(tweet);
            return { result, attempts };
          }
          throw llmErr;
        }
      }

      const result = mockClassify(tweet);
      return { result, attempts };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (backend === "llm" && attempts < MAX_CLASSIFY_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 150 * attempts));
      }
    }
  }

  // Last resort: mock instead of DLQ unless this was a forced fixture failure
  if (forceFails === 0 && !tweet._force_classify_fail) {
    try {
      return { result: mockClassify(tweet), attempts };
    } catch {
      /* fall through */
    }
  }

  throw lastError || new Error("Classification failed");
}
