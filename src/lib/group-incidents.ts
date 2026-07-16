import { collapseNearDuplicateIncidents } from "@/lib/content-dedupe";
import type { Incident, Platform, Severity } from "@/lib/types-client";

export type SymptomKey =
  | "crash"
  | "overheat"
  | "freeze"
  | "save_data"
  | "server"
  | "performance"
  | "disconnect"
  | "login"
  | "graphics"
  | "audio"
  | "multiplayer"
  | "ui"
  | "streaming"
  | "patch_update"
  | "other";

const SYMPTOM_RULES: { key: SymptomKey; label: string; pattern: RegExp }[] = [
  {
    key: "overheat",
    label: "Console overheating / shutdown",
    pattern: /overheat|over heat|thermal|shut\s*off|powers?\s*off|too hot/,
  },
  {
    key: "crash",
    label: "Crashes / hard closes",
    pattern: /\bcrash(es|ed|ing)?\b|hard close|ctd|segfault|exception/,
  },
  {
    key: "freeze",
    label: "Freezes / softlocks",
    pattern: /freeze|freezes|freezing|softlock|stuck on|hangs?|unresponsive/,
  },
  {
    key: "save_data",
    label: "Save / progress issues",
    pattern: /save|progress|wiped|corrupt|data loss|lost my/,
  },
  {
    key: "server",
    label: "Server / multiplayer backend",
    pattern: /server|dedicated|host(?:ing)?|backend/,
  },
  {
    key: "disconnect",
    label: "Disconnects / connection",
    pattern: /disconnect|timeout|can't connect|cant connect|connection/,
  },
  {
    key: "login",
    label: "Login / auth",
    pattern: /login|sign[\s-]?in|auth|can't join|cant join/,
  },
  {
    key: "performance",
    label: "FPS / lag / performance",
    pattern: /\bfps\b|lag|stutter|performance|frame|slow/,
  },
  {
    key: "graphics",
    label: "Graphics / display / drivers",
    pattern: /gpu|graphics|driver|black screen|artifact|monitor|display|resolution/,
  },
  {
    key: "audio",
    label: "Audio issues",
    pattern: /audio|sound|mute|volume/,
  },
  {
    key: "streaming",
    label: "Streaming / capture",
    pattern: /stream|obs|capture|broadcast/,
  },
  {
    key: "multiplayer",
    label: "Multiplayer / co-op",
    pattern: /multiplayer|co-?op|invite|party|lobby|desync/,
  },
  {
    key: "ui",
    label: "UI / menu / inventory",
    pattern: /\bui\b|menu|inventory|interface|button|hud/,
  },
  {
    key: "patch_update",
    label: "Patch / update install",
    pattern: /patch|update|hotfix|download|install|1\.0/,
  },
];

export interface IncidentGroup {
  id: string;
  symptom: SymptomKey;
  label: string;
  platform: Platform | "mixed";
  severity: Severity;
  count: number;
  liveCount: number;
  fixtureCount: number;
  /** Near-dupes collapsed within this group (same author + body). */
  nearDuplicatesSuppressed: number;
  /** One-line war-room summary */
  summary: string;
  incidents: Incident[];
}

function detectSymptom(text: string): { key: SymptomKey; label: string } {
  const t = text.toLowerCase();
  for (const rule of SYMPTOM_RULES) {
    if (rule.pattern.test(t)) return { key: rule.key, label: rule.label };
  }
  return { key: "other", label: "Other issues" };
}

function sevRank(s: Severity | string): number {
  return (
    ({ critical: 0, high: 1, medium: 2, low: 3, unknown: 4 } as Record<
      string,
      number
    >)[s] ?? 4
  );
}

function worstSeverity(items: Incident[]): Severity {
  return items.slice().sort((a, b) => sevRank(a.severity) - sevRank(b.severity))[0]
    ?.severity as Severity;
}

function platformForGroup(items: Incident[]): Platform | "mixed" {
  const set = new Set(items.map((i) => i.platform || "unknown"));
  if (set.size === 1) return [...set][0] as Platform;
  // Prefer a concrete platform if only one non-unknown
  const concrete = [...set].filter((p) => p !== "unknown");
  if (concrete.length === 1) return concrete[0] as Platform;
  if (concrete.length === 0) return "unknown";
  return "mixed";
}

function buildSummary(
  label: string,
  platform: Platform | "mixed",
  severity: Severity,
  count: number,
  sample: Incident,
): string {
  const plat =
    platform === "mixed"
      ? "multiple platforms"
      : platform === "unknown"
        ? "platform unclear"
        : platform.replace("_", " ");
  const tip = sample.title.replace(/^\[[^\]]+\]\s*/, "").slice(0, 80);
  return `${count} report${count === 1 ? "" : "s"} · ${severity} · ${plat}. e.g. “${tip}${tip.length >= 80 ? "…" : ""}”`;
}

/**
 * Cluster similar incidents by symptom signature + platform bucket.
 * Near-duplicate posts (same author + same body, different tweet ids) are
 * collapsed so the board doesn't show reply-spam twice.
 */
export function groupIncidents(incidents: Incident[]): IncidentGroup[] {
  const { unique: deduped, aliases } =
    collapseNearDuplicateIncidents(incidents);
  const buckets = new Map<string, Incident[]>();

  for (const inc of deduped) {
    const text = `${inc.title} ${inc.summary}`;
    const { key, label } = detectSymptom(text);
    // Platform bucket: keep unknown separate so Xbox overheat stays tight
    const plat = inc.platform || "unknown";
    // Soft-merge: same symptom + same platform (or unknown with same symptom merges later)
    const bucketKey = `${key}::${plat}`;
    const list = buckets.get(bucketKey) || [];
    list.push(inc);
    buckets.set(bucketKey, list);
  }

  // Second pass: merge "unknown" platform into matching symptom groups when
  // there is exactly one dominant concrete platform group, or keep as unknown.
  // Simpler approach: also create symptom-only merge for small unknown singles.
  const bySymptom = new Map<string, Incident[]>();
  for (const [bucketKey, list] of buckets) {
    const symptom = bucketKey.split("::")[0];
    const merged = bySymptom.get(symptom) || [];
    // Prefer not to merge different concrete platforms
    // Store as-is first
    void merged;
  }

  // Refine: group by symptom + platform where platform is concrete;
  // for unknown, attach to largest same-symptom group if label matches crash-like, else keep.
  const refined = new Map<string, Incident[]>();
  const unknowns: Incident[] = [];

  for (const [bucketKey, list] of buckets) {
    const [symptom, plat] = bucketKey.split("::");
    if (plat === "unknown") {
      unknowns.push(...list);
    } else {
      refined.set(bucketKey, list);
    }
  }

  for (const inc of unknowns) {
    const text = `${inc.title} ${inc.summary}`;
    const { key } = detectSymptom(text);
    // Find refined buckets with same symptom
    const candidates = [...refined.entries()].filter(([k]) =>
      k.startsWith(`${key}::`),
    );
    if (candidates.length === 1) {
      candidates[0][1].push(inc);
    } else if (candidates.length > 1) {
      // attach to largest
      candidates.sort((a, b) => b[1].length - a[1].length);
      candidates[0][1].push(inc);
    } else {
      const k = `${key}::unknown`;
      const list = refined.get(k) || [];
      list.push(inc);
      refined.set(k, list);
    }
  }

  const groups: IncidentGroup[] = [];

  for (const [bucketKey, list] of refined) {
    const symptom = bucketKey.split("::")[0] as SymptomKey;
    const label =
      SYMPTOM_RULES.find((r) => r.key === symptom)?.label || "Other issues";
    const platform = platformForGroup(list);
    const severity = worstSeverity(list);
    // Sort incidents: live first, then severity, then recency
    const sorted = [...list].sort((a, b) => {
      const src = (a.source === "x_api" ? 0 : 1) - (b.source === "x_api" ? 0 : 1);
      if (src !== 0) return src;
      const sev = sevRank(a.severity) - sevRank(b.severity);
      if (sev !== 0) return sev;
      return (b.created_at || "").localeCompare(a.created_at || "");
    });
    const sample = sorted[0];
    const liveCount = sorted.filter((i) => i.source === "x_api").length;
    const fixtureCount = sorted.length - liveCount;
    const nearDuplicatesSuppressed = sorted.reduce(
      (n, i) => n + (aliases.get(i.tweet_id)?.length || 0),
      0,
    );

    groups.push({
      id: bucketKey,
      symptom,
      label,
      platform,
      severity,
      count: sorted.length,
      liveCount,
      fixtureCount,
      nearDuplicatesSuppressed,
      summary: buildSummary(label, platform, severity, sorted.length, sample),
      incidents: sorted,
    });
  }

  // Sort groups: media-backed evidence first, then game-breaking score, then volume
  groups.sort((a, b) => {
    const mediaA = a.incidents.some(
      (i) => (i as Incident & { has_video?: boolean }).has_video,
    )
      ? 2
      : a.incidents.some(
            (i) => (i as Incident & { has_media?: boolean }).has_media,
          )
        ? 1
        : 0;
    const mediaB = b.incidents.some(
      (i) => (i as Incident & { has_video?: boolean }).has_video,
    )
      ? 2
      : b.incidents.some(
            (i) => (i as Incident & { has_media?: boolean }).has_media,
          )
        ? 1
        : 0;
    if (mediaB !== mediaA) return mediaB - mediaA;

    const scoreA = Math.max(
      0,
      ...a.incidents.map(
        (i) => (i as Incident & { evidence_score?: number }).evidence_score || 0,
      ),
    );
    const scoreB = Math.max(
      0,
      ...b.incidents.map(
        (i) => (i as Incident & { evidence_score?: number }).evidence_score || 0,
      ),
    );
    if (scoreB !== scoreA) return scoreB - scoreA;

    if (b.count !== a.count) return b.count - a.count;
    const sev = sevRank(a.severity) - sevRank(b.severity);
    if (sev !== 0) return sev;
    return b.liveCount - a.liveCount;
  });

  // Within each group: video → photo → evidence score → severity
  for (const g of groups) {
    g.incidents.sort((a, b) => {
      const aa = a as Incident & {
        has_video?: boolean;
        has_photo?: boolean;
        evidence_score?: number;
        rank_boost?: number;
      };
      const bb = b as Incident & {
        has_video?: boolean;
        has_photo?: boolean;
        evidence_score?: number;
        rank_boost?: number;
      };
      const rb = (bb.rank_boost || 0) - (aa.rank_boost || 0);
      if (rb !== 0) return rb;
      return sevRank(a.severity) - sevRank(b.severity);
    });
  }

  return groups;
}
