import { createHash } from "crypto";
import { GAME } from "@/lib/config";
import { getDb } from "@/lib/db";
import {
  groupIncidents,
  type IncidentGroup,
} from "@/lib/group-incidents";
import { chatCompletion, hasLlmKey, parseJsonObject } from "@/lib/llm";
import type { Incident } from "@/lib/types";

export type GroupSentiment =
  | "furious"
  | "frustrated"
  | "concerned"
  | "mixed"
  | "neutral"
  | "relieved"
  | "positive";

export interface ReportSentiment {
  tweet_id: string;
  sentiment: GroupSentiment;
  note?: string;
}

export interface GroupInsight {
  summary: string;
  theme: string;
  sentiment: GroupSentiment;
  sentiment_score: number;
  sentiment_label: string;
  reports: ReportSentiment[];
  source: "llm" | "mock";
}

export interface EnrichedIncidentGroup extends IncidentGroup {
  insight: GroupInsight;
}

function fingerprint(incidents: Incident[]): string {
  const ids = incidents
    .map((i) => i.tweet_id)
    .sort()
    .join("|");
  return createHash("sha256").update(ids).digest("hex").slice(0, 32);
}

function ensureCacheTable() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS group_insights (
      fingerprint TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function readCache(fp: string): GroupInsight | null {
  ensureCacheTable();
  const row = getDb()
    .prepare("SELECT payload_json FROM group_insights WHERE fingerprint = ?")
    .get(fp) as { payload_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.payload_json) as GroupInsight;
  } catch {
    return null;
  }
}

function writeCache(fp: string, insight: GroupInsight) {
  ensureCacheTable();
  getDb()
    .prepare(
      `INSERT INTO group_insights (fingerprint, payload_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(fingerprint) DO UPDATE SET
         payload_json = excluded.payload_json,
         updated_at = excluded.updated_at`,
    )
    .run(fp, JSON.stringify(insight), new Date().toISOString());
}

function mockInsight(group: IncidentGroup): GroupInsight {
  const texts = group.incidents.map((i) =>
    `${i.title} ${i.summary}`.toLowerCase(),
  );
  const joined = texts.join(" ");
  let sentiment: GroupSentiment = "concerned";
  let score = -0.25;
  if (/crash|overheat|unplayable|wiped|broken|furious|hate|trash/.test(joined)) {
    sentiment = "frustrated";
    score = -0.65;
  }
  if (/fix|finally|works|solved|great|love/.test(joined)) {
    sentiment = "mixed";
    score = -0.1;
  }
  if (/thank|fixed|glad|happy/.test(joined) && !/crash|broken/.test(joined)) {
    sentiment = "relieved";
    score = 0.35;
  }

  const reports: ReportSentiment[] = group.incidents.map((i) => {
    const t = `${i.title} ${i.summary}`.toLowerCase();
    let s: GroupSentiment = "concerned";
    if (/crash|overheat|broken|hate|trash|unplayable/.test(t)) s = "frustrated";
    if (/fix|works|solved|glad/.test(t)) s = "relieved";
    if (/lol|funny|hype/.test(t)) s = "neutral";
    return { tweet_id: i.tweet_id, sentiment: s };
  });

  return {
    theme: group.label,
    summary: `${group.count} similar reports of ${group.label.toLowerCase()} (${group.platform}). ${group.summary}`,
    sentiment,
    sentiment_score: score,
    sentiment_label: sentiment,
    reports,
    source: "mock",
  };
}

async function llmInsight(group: IncidentGroup): Promise<GroupInsight> {
  const reportsBlock = group.incidents
    .slice(0, 12)
    .map(
      (i, idx) =>
        `[${idx + 1}] id=${i.tweet_id} @${i.author_username} sev=${i.severity} plat=${i.platform}\n${i.title}\n${i.summary}`,
    )
    .join("\n\n");

  const system = `You are a game-launch war-room analyst for ${GAME.title} ${GAME.event}.
These social posts were clustered as the SAME bug/issue theme.
Return ONLY compact JSON (no markdown) with:
{
  "theme": "short issue title (max 8 words)",
  "summary": "2 sentences for ops: what's broken, who is affected, how loud the signal is",
  "sentiment": one of furious|frustrated|concerned|mixed|neutral|relieved|positive,
  "sentiment_score": number from -1 (very negative) to 1 (very positive),
  "sentiment_label": "3-6 word human label e.g. Widespread frustration",
  "reports": [
    { "tweet_id": "...", "sentiment": "same enum", "note": "optional 5 word tone" }
  ]
}
Analyze sentiment of each report in context of this shared bug (not general brand love).
reports must include every tweet_id listed.`;

  const user = `Issue cluster: ${group.label}
Platform bucket: ${group.platform}
Worst severity: ${group.severity}
Report count: ${group.count}

Reports:
${reportsBlock}`;

  const content = await chatCompletion(system, user, {
    temperature: 0.2,
    maxTokens: 800,
  });

  const parsed = parseJsonObject<{
    theme?: string;
    summary?: string;
    sentiment?: GroupSentiment;
    sentiment_score?: number;
    sentiment_label?: string;
    reports?: ReportSentiment[];
  }>(content);

  const byId = new Map(
    (parsed.reports || []).map((r) => [r.tweet_id, r] as const),
  );
  const reports: ReportSentiment[] = group.incidents.map((i) => {
    const hit = byId.get(i.tweet_id);
    return {
      tweet_id: i.tweet_id,
      sentiment: hit?.sentiment || (parsed.sentiment as GroupSentiment) || "concerned",
      note: hit?.note,
    };
  });

  return {
    theme: (parsed.theme || group.label).slice(0, 80),
    summary:
      parsed.summary ||
      `${group.count} reports of ${group.label} on ${group.platform}.`,
    sentiment: parsed.sentiment || "concerned",
    sentiment_score:
      typeof parsed.sentiment_score === "number"
        ? parsed.sentiment_score
        : -0.3,
    sentiment_label: parsed.sentiment_label || parsed.sentiment || "concerned",
    reports,
    source: "llm",
  };
}

/**
 * Group incidents and attach LLM (or mock) summary + per-report sentiment.
 * Insights are cached by membership fingerprint to avoid re-burning free-tier quota.
 */
export async function buildEnrichedGroups(
  incidents: Incident[],
  opts?: { useLlm?: boolean; maxLlmGroups?: number },
): Promise<EnrichedIncidentGroup[]> {
  const useLlm = opts?.useLlm !== false && hasLlmKey();
  const maxLlm = opts?.maxLlmGroups ?? 10;
  // groupIncidents accepts client/server incident shapes (body_text optional)
  const base = groupIncidents(incidents as Parameters<typeof groupIncidents>[0]);
  const out: EnrichedIncidentGroup[] = [];

  let llmCalls = 0;

  for (const group of base) {
    const fp = fingerprint(group.incidents);
    const cached = readCache(fp);
    if (cached) {
      out.push({ ...group, insight: cached });
      continue;
    }

    let insight: GroupInsight;
    if (useLlm && llmCalls < maxLlm) {
      try {
        insight = await llmInsight(group);
        llmCalls += 1;
      } catch {
        insight = mockInsight(group);
      }
    } else {
      insight = mockInsight(group);
    }

    writeCache(fp, insight);
    out.push({ ...group, insight });
  }

  return out;
}
