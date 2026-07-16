"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  BoardPayload,
  Category,
  DlqItem,
  EnrichedGroup,
  GroupSentiment,
  Incident,
  Post,
  Severity,
} from "@/lib/types-client";

type TabId = "groups" | "feed" | "dlq" | "ops";

const CATEGORY_LABEL: Record<Category, string> = {
  bug_report: "Bug report",
  sentiment: "Sentiment",
  feature_request: "Feature request",
  creator_content: "Creator content",
};

const CATEGORY_ORDER: Category[] = [
  "bug_report",
  "sentiment",
  "feature_request",
  "creator_content",
];

function severityClass(sev: Severity | string) {
  switch (sev) {
    case "critical":
      return "bg-red-500/20 text-red-300 border-red-500/40";
    case "high":
      return "bg-orange-500/20 text-orange-300 border-orange-500/40";
    case "medium":
      return "bg-amber-500/20 text-amber-200 border-amber-500/40";
    case "low":
      return "bg-sky-500/20 text-sky-200 border-sky-500/40";
    default:
      return "bg-zinc-500/20 text-zinc-300 border-zinc-500/40";
  }
}

function sentimentClass(s: GroupSentiment | string) {
  switch (s) {
    case "furious":
      return "bg-red-600/30 text-red-200 border-red-500/50";
    case "frustrated":
      return "bg-orange-500/25 text-orange-200 border-orange-500/40";
    case "concerned":
      return "bg-amber-500/20 text-amber-100 border-amber-500/35";
    case "mixed":
      return "bg-zinc-500/25 text-zinc-200 border-zinc-400/30";
    case "neutral":
      return "bg-slate-500/20 text-slate-200 border-slate-400/30";
    case "relieved":
      return "bg-emerald-500/20 text-emerald-200 border-emerald-500/35";
    case "positive":
      return "bg-green-500/20 text-green-200 border-green-500/40";
    default:
      return "bg-zinc-500/20 text-zinc-300 border-zinc-500/30";
  }
}

function sourceBadge(source: string) {
  return source === "x_api"
    ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
    : "bg-violet-500/15 text-violet-300 border-violet-500/30";
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function tweetUrl(tweetId: string, username?: string | null): string | null {
  if (!/^\d+$/.test(tweetId)) return null;
  const handle = username && username !== "unknown" ? username : "i";
  return `https://x.com/${handle}/status/${tweetId}`;
}

function TweetLink({
  tweetId,
  username,
}: {
  tweetId: string;
  username?: string | null;
}) {
  const href = tweetUrl(tweetId, username);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      Open on X ↗
    </a>
  );
}

export default function WarRoom() {
  const [board, setBoard] = useState<BoardPayload | null>(null);
  const [groups, setGroups] = useState<EnrichedGroup[]>([]);
  const [groupsMeta, setGroupsMeta] = useState<{
    llm_available: boolean;
    fetched_at?: string;
  }>({ llm_available: false });
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("groups");
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<"all" | "x_api" | "fixture">(
    "all",
  );
  /** Prefer high-evidence / media-backed game-breaking reports */
  const [gameBreakingOnly, setGameBreakingOnly] = useState(true);

  const refreshBoard = useCallback(async () => {
    const res = await fetch("/api/board", { cache: "no-store" });
    if (!res.ok) throw new Error(`Board fetch failed (${res.status})`);
    const data = (await res.json()) as BoardPayload;
    setBoard(data);
  }, []);

  const refreshGroups = useCallback(
    async (opts?: { refreshLlm?: boolean }) => {
      setGroupsLoading(true);
      try {
        const q = new URLSearchParams({ source: sourceFilter });
        if (opts?.refreshLlm) q.set("refresh", "1");
        if (gameBreakingOnly) q.set("gameBreaking", "1");
        const res = await fetch(`/api/incident-groups?${q}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`Groups fetch failed (${res.status})`);
        const data = (await res.json()) as {
          groups: EnrichedGroup[];
          llm_available: boolean;
          fetched_at: string;
        };
        setGroups(data.groups || []);
        setGroupsMeta({
          llm_available: data.llm_available,
          fetched_at: data.fetched_at,
        });
      } finally {
        setGroupsLoading(false);
      }
    },
    [sourceFilter, gameBreakingOnly],
  );

  const refreshAll = useCallback(async () => {
    try {
      await refreshBoard();
      await refreshGroups();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [refreshBoard, refreshGroups]);

  useEffect(() => {
    void refreshAll();
    const id = setInterval(() => void refreshBoard(), 5000);
    return () => clearInterval(id);
  }, [refreshAll, refreshBoard]);

  useEffect(() => {
    void refreshGroups();
  }, [sourceFilter, refreshGroups]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  async function runAction(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function loadFixtures(reset: boolean, again = false) {
    await runAction(reset ? "reset" : again ? "again" : "fixtures", async () => {
      const res = await fetch("/api/ingest/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset, again }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fixture ingest failed");
      setLastAction(
        `${data.message}: +${data.result.ingested} · incidents ${data.result.incidents_created}`,
      );
      setToast(data.message);
      setTab("groups");
    });
  }

  async function livePull(opts: { maxResults?: number }) {
    const maxResults = opts.maxResults ?? 30;
    const isHeavy = maxResults > 80;
    const busyKey = isHeavy ? "bulk" : "live";

    await runAction(busyKey, async () => {
      const res = await fetch("/api/ingest/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxResults,
          clear: true,
          // Bulk dry runs: mock classify (fast, no LLM spend).
          classify: isHeavy ? "mock" : "auto",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || "Live pull failed");
      const cost = data.estimatedCost
        ? ` · est. $${data.estimatedCost.totalUsd} (posts $${data.estimatedCost.postsUsd} + users $${data.estimatedCost.usersUsd})`
        : "";
      setLastAction(`${data.message}${cost}`);
      setToast(data.message);
      setTab("groups");
      setSourceFilter("x_api");
    });
  }

  async function reprocess(item: DlqItem) {
    await runAction(`dlq-${item.id}`, async () => {
      const res = await fetch("/api/dlq/reprocess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reprocess failed");
      setToast(`DLQ reprocessed → ${data.status}`);
    });
  }

  async function regenerateSummaries() {
    await runAction("regen", async () => {
      await refreshGroups({ refreshLlm: true });
      setToast(
        groupsMeta.llm_available
          ? "Regenerated group summaries + sentiment via LLM"
          : "Regenerated with mock insights (no LLM key)",
      );
    });
  }

  const postsByCategory = useMemo(() => {
    const map: Record<Category, Post[]> = {
      bug_report: [],
      sentiment: [],
      feature_request: [],
      creator_content: [],
    };
    for (const p of board?.posts || []) {
      if (p.category && map[p.category]) map[p.category].push(p);
    }
    return map;
  }, [board?.posts]);

  const stats = board?.stats;
  const liveIncidentCount = (board?.incidents || []).filter(
    (i) => i.source === "x_api",
  ).length;
  const llmSummaries = groups.filter((g) => g.insight?.source === "llm").length;

  return (
    <div className="min-h-screen bg-[#0b0f14] text-zinc-100">
      <header className="border-b border-white/10 bg-[#0d1219]/95 sticky top-0 z-20">
        <div className="mx-auto max-w-5xl px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-emerald-400/90">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              War room
            </div>
            <h1 className="text-lg font-semibold tracking-tight">
              {stats?.game || "Palworld"}{" "}
              <span className="text-zinc-500 font-normal text-base">
                {stats?.event || "1.0"}
              </span>
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              label="Live (~30)"
              busy={busy === "live"}
              onClick={() => void livePull({ maxResults: 30 })}
              variant="accent"
              title="Incident-focused Recent Search (~30 posts, LLM classify)"
            />
            <ActionButton
              label="Dry run 500"
              busy={busy === "bulk"}
              onClick={() => void livePull({ maxResults: 500 })}
              title="Paginated fetch up to 500 posts · mock classify"
            />
            <ActionButton
              label="Fixtures"
              busy={busy === "fixtures"}
              onClick={() => void loadFixtures(false)}
            />
            <ActionButton
              label="Reset"
              busy={busy === "reset"}
              onClick={() => void loadFixtures(true)}
            />
            <ActionButton
              label="Regen summaries"
              busy={busy === "regen" || groupsLoading}
              onClick={() => void regenerateSummaries()}
              title="Re-run LLM summary + sentiment for issue groups"
            />
            <Link
              href="/triage"
              className="text-xs sm:text-sm rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 px-2.5 py-1.5"
            >
              QA triage lab
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 space-y-5">
        {(toast || error || lastAction) && (
          <div className="space-y-1.5">
            {toast && <Banner tone="ok">{toast}</Banner>}
            {error && <Banner tone="err">{error}</Banner>}
            {lastAction && (
              <p className="text-[11px] text-zinc-600 font-mono truncate">
                {lastAction}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat label="Issue groups" value={groups.length} />
          <Stat
            label="LLM summaries"
            value={llmSummaries}
            hint={groupsMeta.llm_available ? "groq/llm" : "mock"}
          />
          <Stat label="Live bugs" value={liveIncidentCount} />
          <Stat
            label="Classifier"
            value={stats?.classifier_mode ?? "—"}
            small
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-white/10">
          {(
            [
              ["groups", "Issue groups"],
              ["feed", "Signal feed"],
              ["dlq", `DLQ (${stats?.posts_dlq ?? 0})`],
              ["ops", "Ops"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-2 text-sm border-b-2 -mb-px ${
                tab === id
                  ? "border-sky-400 text-sky-200"
                  : "border-transparent text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "groups" && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-zinc-400">
                Ranked <strong className="text-zinc-300">video/media first</strong>,
                then evidence score. Game-breaking filter hides weak keyword
                false positives.
                {groupsLoading && (
                  <span className="text-sky-400/80"> Summarizing…</span>
                )}
              </p>
              <div className="flex flex-wrap gap-1 text-xs">
                {(
                  [
                    ["all", "All"],
                    ["x_api", "Live X"],
                    ["fixture", "Fixtures"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSourceFilter(id);
                      setOpenGroupId(null);
                    }}
                    className={`rounded-full px-2.5 py-1 border ${
                      sourceFilter === id
                        ? "border-sky-500/50 bg-sky-500/15 text-sky-200"
                        : "border-white/10 text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setGameBreakingOnly((v) => !v);
                    setOpenGroupId(null);
                  }}
                  className={`rounded-full px-2.5 py-1 border ${
                    gameBreakingOnly
                      ? "border-red-500/50 bg-red-500/15 text-red-200"
                      : "border-white/10 text-zinc-500 hover:text-zinc-300"
                  }`}
                  title="Media + high evidence score first; hide weak keyword FPs"
                >
                  Game-breaking
                </button>
              </div>
            </div>

            {groups.length === 0 && !groupsLoading && (
              <Empty>
                No incidents yet. Run <strong>Live incidents</strong> or load
                fixtures.
              </Empty>
            )}

            <div className="space-y-2">
              {groups.map((g) => (
                <GroupRow
                  key={g.id}
                  group={g}
                  open={openGroupId === g.id}
                  onToggle={() =>
                    setOpenGroupId((cur) => (cur === g.id ? null : g.id))
                  }
                />
              ))}
            </div>
          </section>
        )}

        {tab === "feed" && (
          <section className="space-y-4">
            <p className="text-sm text-zinc-400">
              Classified posts by lane (not clustered).
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              {CATEGORY_ORDER.map((cat) => (
                <div
                  key={cat}
                  className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-white/10 flex justify-between text-sm">
                    <span>{CATEGORY_LABEL[cat]}</span>
                    <span className="text-zinc-500">
                      {postsByCategory[cat].length}
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto p-2 space-y-2">
                    {postsByCategory[cat].slice(0, 20).map((p) => (
                      <FeedPost key={p.id} post={p} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "dlq" && (
          <section className="space-y-3">
            {(board?.dlq || []).length === 0 && (
              <Empty>DLQ empty — pipeline healthy.</Empty>
            )}
            {(board?.dlq || []).map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-red-500/25 bg-red-950/15 p-3 space-y-2"
              >
                <p className="text-sm line-clamp-3">{item.text}</p>
                <p className="text-xs text-red-300/70 font-mono">{item.error}</p>
                <button
                  type="button"
                  disabled={busy === `dlq-${item.id}`}
                  onClick={() => void reprocess(item)}
                  className="text-xs rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5"
                >
                  Reprocess
                </button>
              </div>
            ))}
          </section>
        )}

        {tab === "ops" && (
          <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3 text-sm text-zinc-400">
            <h2 className="text-zinc-200 font-medium">How insights work</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Heuristic cluster by symptom + platform (crash, overheat, FPS…)
              </li>
              <li>
                Free LLM (Groq) writes group <strong className="text-zinc-200">summary</strong>{" "}
                and <strong className="text-zinc-200">sentiment</strong> for
                reports in that cluster
              </li>
              <li>Results cached by group membership (tweet ids) — use Regen to refresh</li>
              <li>
                Idempotency / retry / DLQ still under Ops & DLQ tabs
              </li>
            </ul>
            <p className="text-xs text-zinc-600 font-mono">
              llm_available={String(groupsMeta.llm_available)} · classifier=
              {stats?.classifier_mode}
            </p>
          </section>
        )}

        <footer className="pt-2 pb-8 text-center text-[11px] text-zinc-600">
          Grouped incidents · LLM summary + sentiment · hybrid X ingest
        </footer>
      </main>
    </div>
  );
}

function GroupRow({
  group,
  open,
  onToggle,
}: {
  group: EnrichedGroup;
  open: boolean;
  onToggle: () => void;
}) {
  const insight = group.insight;
  const title = insight?.theme || group.label;
  const summary = insight?.summary || group.summary;
  const sentiment = insight?.sentiment || "concerned";
  const sentimentLabel = insight?.sentiment_label || sentiment;
  const byTweet = new Map(
    (insight?.reports || []).map((r) => [r.tweet_id, r] as const),
  );

  return (
    <div
      className={`rounded-xl border overflow-hidden ${
        open
          ? "border-sky-500/35 bg-sky-950/20"
          : "border-white/10 bg-white/[0.02] hover:border-white/20"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full text-left px-3.5 py-3 flex gap-3 items-start"
      >
        <span
          className={`mt-0.5 text-zinc-500 transition-transform ${open ? "rotate-90" : ""}`}
        >
          ▸
        </span>
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm text-zinc-100">{title}</span>
            <span
              className={`text-[10px] uppercase tracking-wide border rounded px-1.5 py-0.5 ${severityClass(group.severity)}`}
            >
              {group.severity}
            </span>
            <span
              className={`text-[10px] border rounded px-1.5 py-0.5 ${sentimentClass(sentiment)}`}
            >
              {sentimentLabel}
            </span>
            <span className="text-[10px] border border-white/15 rounded px-1.5 py-0.5 text-zinc-400">
              {group.platform === "mixed"
                ? "mixed"
                : String(group.platform).replace("_", " ")}
            </span>
            <span className="text-[10px] rounded-full bg-white/10 px-2 py-0.5 text-zinc-300 tabular-nums">
              {group.count} report{group.count === 1 ? "" : "s"}
            </span>
            {group.incidents.some((i) => i.has_video) && (
              <span className="text-[10px] rounded-full bg-fuchsia-500/20 text-fuchsia-200 px-2 py-0.5">
                ▶ video
              </span>
            )}
            {group.incidents.some((i) => i.has_photo && !i.has_video) && (
              <span className="text-[10px] rounded-full bg-indigo-500/20 text-indigo-200 px-2 py-0.5">
                photo
              </span>
            )}
            {(() => {
              const maxScore = Math.max(
                0,
                ...group.incidents.map((i) => i.evidence_score || 0),
              );
              return maxScore > 0 ? (
                <span className="text-[10px] rounded-full bg-white/10 text-zinc-400 px-2 py-0.5 tabular-nums">
                  evidence {maxScore}
                </span>
              ) : null;
            })()}
            {(group.nearDuplicatesSuppressed ?? 0) > 0 && (
              <span
                className="text-[10px] rounded-full bg-amber-500/15 text-amber-200/90 px-2 py-0.5"
                title="Same author + nearly identical text (different tweet ids)"
              >
                −{group.nearDuplicatesSuppressed} near-dupe
                {group.nearDuplicatesSuppressed === 1 ? "" : "s"}
              </span>
            )}
            {insight?.source === "llm" ? (
              <span className="text-[10px] text-emerald-400/90">llm</span>
            ) : (
              <span className="text-[10px] text-zinc-600">mock</span>
            )}
          </div>
          <p className="text-xs text-zinc-400 line-clamp-3 leading-relaxed">
            {summary}
          </p>
          {typeof insight?.sentiment_score === "number" && (
            <SentimentBar score={insight.sentiment_score} />
          )}
        </div>
      </button>

      {open && (
        <div className="border-t border-white/10 bg-black/25 px-3 py-2 space-y-2">
          <p className="text-[11px] text-zinc-500 px-1">
            Reports in this cluster · per-tweet sentiment from same LLM pass
          </p>
          {group.incidents.map((inc) => (
            <IncidentDetail
              key={inc.id}
              incident={inc}
              reportSentiment={byTweet.get(inc.tweet_id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SentimentBar({ score }: { score: number }) {
  // score -1..1 → 0..100
  const pct = Math.max(0, Math.min(100, ((score + 1) / 2) * 100));
  return (
    <div className="flex items-center gap-2 max-w-xs">
      <span className="text-[10px] text-zinc-600">−</span>
      <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 opacity-90"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-[10px] text-zinc-600">+</span>
      <span className="text-[10px] text-zinc-500 tabular-nums">
        {score.toFixed(2)}
      </span>
    </div>
  );
}

function IncidentDetail({
  incident,
  reportSentiment,
}: {
  incident: Incident;
  reportSentiment?: { sentiment: GroupSentiment; note?: string };
}) {
  const href = tweetUrl(incident.tweet_id, incident.author_username);
  return (
    <article className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`text-[10px] border rounded px-1.5 py-0.5 ${severityClass(incident.severity)}`}
        >
          {incident.severity}
        </span>
        {incident.has_video && (
          <span className="text-[10px] rounded bg-fuchsia-500/20 text-fuchsia-200 px-1.5 py-0.5">
            ▶ video
          </span>
        )}
        {incident.has_photo && !incident.has_video && (
          <span className="text-[10px] rounded bg-indigo-500/20 text-indigo-200 px-1.5 py-0.5">
            photo
          </span>
        )}
        {typeof incident.evidence_score === "number" &&
          incident.evidence_score > 0 && (
            <span className="text-[10px] text-zinc-500 tabular-nums">
              ev {incident.evidence_score}
            </span>
          )}
        {reportSentiment && (
          <span
            className={`text-[10px] border rounded px-1.5 py-0.5 ${sentimentClass(reportSentiment.sentiment)}`}
          >
            {reportSentiment.sentiment}
            {reportSentiment.note ? ` · ${reportSentiment.note}` : ""}
          </span>
        )}
        <span
          className={`text-[10px] border rounded px-1.5 py-0.5 ${sourceBadge(incident.source)}`}
        >
          {incident.source}
        </span>
      </div>
      <h3 className="text-sm text-zinc-100 leading-snug">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-sky-300 hover:underline"
          >
            {incident.title}
          </a>
        ) : (
          incident.title
        )}
      </h3>
      <p className="text-xs text-zinc-500 line-clamp-2">{incident.summary}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span className="font-mono">@{incident.author_username}</span>
        <div className="flex items-center gap-2">
          <span>{formatTime(incident.created_at)}</span>
          <TweetLink
            tweetId={incident.tweet_id}
            username={incident.author_username}
          />
        </div>
      </div>
    </article>
  );
}

function FeedPost({ post }: { post: Post }) {
  const href = tweetUrl(post.tweet_id, post.author_username);
  return (
    <article className="rounded-lg border border-white/10 bg-black/20 p-2 space-y-1">
      <div className="flex justify-between gap-2">
        <span className="text-xs text-zinc-300">@{post.author_username}</span>
        <span
          className={`text-[10px] border rounded px-1 ${sourceBadge(post.source)}`}
        >
          {post.source}
        </span>
      </div>
      <p className="text-xs text-zinc-400 line-clamp-3">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {post.text}
          </a>
        ) : (
          post.text
        )}
      </p>
      <TweetLink tweetId={post.tweet_id} username={post.author_username} />
    </article>
  );
}

function Stat({
  label,
  value,
  hint,
  small,
}: {
  label: string;
  value: string | number;
  hint?: string;
  small?: boolean;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-zinc-500">
        {label}
        {hint && <span className="text-zinc-600"> · {hint}</span>}
      </div>
      <div
        className={`mt-0.5 font-semibold tabular-nums ${small ? "text-xs break-all" : "text-xl"}`}
      >
        {value}
      </div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-zinc-500">
      {children}
    </div>
  );
}

function Banner({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "ok" | "err";
}) {
  return (
    <div
      className={`rounded-lg border px-3 py-2 text-sm ${
        tone === "ok"
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          : "border-red-500/30 bg-red-500/10 text-red-200"
      }`}
    >
      {children}
    </div>
  );
}

function ActionButton({
  label,
  onClick,
  busy,
  variant = "default",
  title,
}: {
  label: string;
  onClick: () => void;
  busy?: boolean;
  variant?: "default" | "accent";
  title?: string;
}) {
  const styles =
    variant === "accent"
      ? "bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-100"
      : "bg-white/5 hover:bg-white/10 border-white/15 text-zinc-200";
  return (
    <button
      type="button"
      title={title}
      disabled={busy}
      onClick={onClick}
      className={`text-xs sm:text-sm rounded-lg border px-2.5 py-1.5 disabled:opacity-50 ${styles}`}
    >
      {busy ? "…" : label}
    </button>
  );
}
