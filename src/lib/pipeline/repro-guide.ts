import { createHash } from "crypto";
import { GAME } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { EnrichedIncidentGroup } from "@/lib/pipeline/group-insights";
import { chatCompletion, hasLlmKey, parseJsonObject } from "@/lib/llm";

export interface ReproStep {
  order: number;
  action: string;
  observe: string;
}

export interface ReproGuide {
  title: string;
  hypothesis: string;
  severity_assessment: string;
  platforms: string[];
  prerequisites: string[];
  steps: ReproStep[];
  expected: string;
  actual_from_reports: string;
  variations: string[];
  data_to_collect: string[];
  debug_questions: string[];
  confidence: number;
  unknowns: string[];
  aggregation_notes: string;
  source: "llm" | "mock";
}

function ensureTable() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS repro_guides (
      fingerprint TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function fpFromGroup(group: EnrichedIncidentGroup): string {
  const ids = group.incidents
    .map((i) => i.tweet_id)
    .sort()
    .join("|");
  return createHash("sha256")
    .update(`repro|${group.id}|${ids}`)
    .digest("hex")
    .slice(0, 32);
}

function readCache(fp: string): ReproGuide | null {
  ensureTable();
  const row = getDb()
    .prepare("SELECT payload_json FROM repro_guides WHERE fingerprint = ?")
    .get(fp) as { payload_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.payload_json) as ReproGuide;
  } catch {
    return null;
  }
}

function writeCache(fp: string, guide: ReproGuide) {
  ensureTable();
  getDb()
    .prepare(
      `INSERT INTO repro_guides (fingerprint, payload_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(fingerprint) DO UPDATE SET
         payload_json = excluded.payload_json,
         updated_at = excluded.updated_at`,
    )
    .run(fp, JSON.stringify(guide), new Date().toISOString());
}

function mockRepro(group: EnrichedIncidentGroup): ReproGuide {
  const theme = group.insight?.theme || group.label;
  const platform =
    group.platform === "mixed" || group.platform === "unknown"
      ? "PC / console as reported"
      : String(group.platform).replace("_", " ");
  const samples = group.incidents.slice(0, 5);
  const hasVideo = samples.some((i) => i.has_video);
  const maxEv = Math.max(0, ...samples.map((i) => i.evidence_score || 0));

  return {
    title: `Repro draft: ${theme}`,
    hypothesis: `Aggregated player reports (${group.count}) point to a ${group.severity} issue around “${theme}” on ${platform}.`,
    severity_assessment: `${group.severity} · evidence peak ${maxEv}${hasVideo ? " · video evidence present" : ""}`,
    platforms: [platform],
    prerequisites: [
      `${GAME.title} ${GAME.event} build (latest 1.0 / patch as of report window)`,
      `Hardware matching reports: ${platform}`,
      "Clean save or known-good save backup before testing",
      hasVideo
        ? "Review attached player video(s) before attempting repro"
        : "No native video on top reports — rely on text steps",
    ],
    steps: [
      {
        order: 1,
        action: `Launch ${GAME.title} on ${platform} with default/graphics settings similar to reports.`,
        observe: "Note boot time, title screen, any error codes.",
      },
      {
        order: 2,
        action:
          "Progress to the activity most often named in reports (inventory, multiplayer, streaming, mining, etc. per sample texts).",
        observe: "Does the failure occur? Capture timestamp.",
      },
      {
        order: 3,
        action:
          "Repeat 2–3 times. If multiplayer-related, test solo vs multiplayer.",
        observe: "Repro rate (e.g. 1/3, 3/3).",
      },
      {
        order: 4,
        action:
          "If crash/overheat: monitor temps/logs; if save-related: check save integrity after session.",
        observe: "Logs, dump paths, save file state.",
      },
    ],
    expected: "Stable session without crash, freeze, data loss, or thermal shutdown.",
    actual_from_reports: samples
      .map((i) => `@${i.author_username}: ${i.title}`)
      .join(" · "),
    variations: [
      "Different graphics presets / second monitor (if display-related)",
      "After long session vs fresh boot",
      "With / without external overlay (Discord, recording)",
    ],
    data_to_collect: [
      "Exact build/version string",
      "Platform + hardware notes",
      "Repro rate and time-to-failure",
      "Screenshots/video of failure",
      "Links to source tweets for QA packet",
    ],
    debug_questions: [
      "Does it require multiplayer or online services?",
      "Is it regression-only after 1.0 / specific hotfix?",
      "Any correlation with streaming/capture software?",
      "Single platform or cross-platform?",
    ],
    confidence: Math.min(0.75, 0.35 + group.count * 0.05 + (hasVideo ? 0.15 : 0)),
    unknowns: [
      "Exact build numbers not always present in social posts",
      "May mix multiple root causes under one theme",
      "Mock guide — regenerate with LLM for tighter steps",
    ],
    aggregation_notes: `Cluster ${group.id}: ${group.count} reports, severity ${group.severity}, sentiment ${group.insight?.sentiment || "n/a"}.`,
    source: "mock",
  };
}

async function llmRepro(group: EnrichedIncidentGroup): Promise<ReproGuide> {
  const reports = group.incidents
    .slice(0, 10)
    .map((i, idx) => {
      const body = i.body_text || i.summary || i.title;
      return `[${idx + 1}] @${i.author_username} sev=${i.severity} plat=${i.platform} ev=${i.evidence_score ?? "?"} media=${i.has_video ? "video" : i.has_photo ? "photo" : "none"}
tweet_id=${i.tweet_id}
${body}`;
    })
    .join("\n\n");

  const system = `You are a senior QA engineer for ${GAME.title} (${GAME.event}).
Players reported a CLUSTER of similar bugs on X (Twitter). Using ONLY the aggregated reports, draft a practical reproduction guide for engineering.
Return ONLY compact JSON (no markdown):
{
  "title": "short repro title",
  "hypothesis": "1-2 sentences on likely failure mode",
  "severity_assessment": "player impact + urgency",
  "platforms": ["pc", ...],
  "prerequisites": ["..."],
  "steps": [{"order":1,"action":"...","observe":"..."}],
  "expected": "expected correct behavior",
  "actual_from_reports": "what players see",
  "variations": ["alt conditions to try"],
  "data_to_collect": ["logs, builds, ..."],
  "debug_questions": ["questions eng should answer"],
  "confidence": 0.0-1.0,
  "unknowns": ["what social posts do not tell us"],
  "aggregation_notes": "how the cluster informed the steps"
}
Rules:
- Prefer concrete, testable steps over vague advice.
- Call out when evidence is weak or mixed root causes.
- If video evidence is mentioned, say to review it first.
- Do not invent game systems that reports never mention.
- 4-7 steps max.`;

  const user = `Theme: ${group.insight?.theme || group.label}
Symptom label: ${group.label}
Platform bucket: ${group.platform}
Worst severity: ${group.severity}
Report count: ${group.count}
Group sentiment: ${group.insight?.sentiment_label || group.insight?.sentiment || "unknown"}
Ops summary: ${group.insight?.summary || group.summary}

Reports:
${reports}`;

  const content = await chatCompletion(system, user, {
    temperature: 0.25,
    maxTokens: 1200,
  });

  const parsed = parseJsonObject<Partial<ReproGuide>>(content);
  const steps = (parsed.steps || []).map((s, i) => ({
    order: Number(s.order ?? i + 1),
    action: String(s.action || "Investigate"),
    observe: String(s.observe || "Note outcome"),
  }));

  return {
    title: parsed.title || `Repro: ${group.label}`,
    hypothesis: parsed.hypothesis || "Insufficient data.",
    severity_assessment:
      parsed.severity_assessment || String(group.severity),
    platforms: parsed.platforms?.length
      ? parsed.platforms
      : [String(group.platform)],
    prerequisites: parsed.prerequisites || [],
    steps: steps.length ? steps : mockRepro(group).steps,
    expected: parsed.expected || "Stable gameplay",
    actual_from_reports: parsed.actual_from_reports || group.summary,
    variations: parsed.variations || [],
    data_to_collect: parsed.data_to_collect || [],
    debug_questions: parsed.debug_questions || [],
    confidence:
      typeof parsed.confidence === "number" ? parsed.confidence : 0.5,
    unknowns: parsed.unknowns || [],
    aggregation_notes:
      parsed.aggregation_notes ||
      `Derived from ${group.count} aggregated X reports.`,
    source: "llm",
  };
}

export async function buildReproGuide(
  group: EnrichedIncidentGroup,
  opts?: { refresh?: boolean },
): Promise<{ guide: ReproGuide; fingerprint: string; cached: boolean }> {
  const fp = fpFromGroup(group);
  if (!opts?.refresh) {
    const cached = readCache(fp);
    if (cached) return { guide: cached, fingerprint: fp, cached: true };
  }

  let guide: ReproGuide;
  if (hasLlmKey()) {
    try {
      guide = await llmRepro(group);
    } catch {
      guide = mockRepro(group);
    }
  } else {
    guide = mockRepro(group);
  }

  writeCache(fp, guide);
  return { guide, fingerprint: fp, cached: false };
}
