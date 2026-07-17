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

  async function pollStream() {
    await runAction("poll", async () => {
      const res = await fetch("/api/ingest/poll", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Poll stream failed");
      setToast(data.message || "Poll complete");
      setLastAction(data.message);
      await refreshAll();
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
    <div className="min-h-screen text-zinc-100">
      <header className="header-bar sticky top-0 z-20">
        <div className="page-wrap py-3.5 sm:py-4">
          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex items-start gap-3">
              <div className="mt-0.5 hidden sm:flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 shrink-0">
                <span className="logo-dot !w-2 !h-2" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-emerald-400/90">
                  <span className="logo-dot sm:hidden" />
                  War room
                  <span className="text-zinc-600 font-normal normal-case tracking-normal">
                    · live ops on X
                  </span>
                </div>
                <h1 className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight text-white">
                  {stats?.game || "Palworld"}{" "}
                  <span className="text-zinc-500 font-medium">
                    {stats?.event || "1.0"}
                  </span>
                </h1>
                <p className="mt-0.5 text-sm text-zinc-500 max-w-md leading-relaxed">
                  Ingest → cluster → priority → triage
                </p>
              </div>
            </div>
            <nav className="flex flex-wrap items-center gap-1.5 shrink-0">
              <Link href="/triage" className="btn btn-amber">
                Triage lab
              </Link>
              <Link href="/ops" className="btn btn-primary">
                Ops
              </Link>
              <a href="/api/export?format=json" className="btn btn-ghost">
                Export
              </a>
            </nav>
          </div>

          <div className="mt-3.5 toolbar">
            <span className="section-label px-1.5 hidden sm:inline">Ingest</span>
            <ActionButton
              label="Live (~30)"
              busy={busy === "live"}
              onClick={() => void livePull({ maxResults: 30 })}
              variant="primary"
              title="Incident-focused Recent Search (~30 posts, LLM classify)"
            />
            <ActionButton
              label="Dry run 500"
              busy={busy === "bulk"}
              onClick={() => void livePull({ maxResults: 500 })}
              title="Paginated fetch up to 500 posts · mock classify"
            />
            <ActionButton
              label="Poll stream"
              busy={busy === "poll"}
              onClick={() => void pollStream()}
              title="Near-realtime Recent Search poll (since_id cursor)"
            />
            <span className="toolbar-sep hidden sm:block" />
            <span className="section-label px-1.5 hidden sm:inline">Local</span>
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
            <span className="toolbar-sep hidden sm:block" />
            <ActionButton
              label="Regen summaries"
              busy={busy === "regen" || groupsLoading}
              onClick={() => void regenerateSummaries()}
              title="Re-run LLM summary + sentiment for issue groups"
            />
          </div>
        </div>
      </header>

      <main className="page-wrap py-7 space-y-7">
        {error && (
          <div className="banner-err flex items-start justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-300/70 hover:text-red-200 text-xs shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {lastAction && (
          <p className="text-[11px] text-zinc-600 font-mono truncate -mt-4 px-0.5">
            {lastAction}
          </p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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

        <div>
          <div className="flex flex-wrap items-center gap-0.5 border-b divider">
            {(
              [
                ["groups", "Issue groups"],
                ["feed", "Signal feed"],
                ["dlq", `DLQ (${stats?.posts_dlq ?? 0})`],
                ["ops", "Shortcuts"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`nav-tab ${tab === id ? "nav-tab-active" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="pt-5">
            {tab === "groups" && (
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-sm text-zinc-500 leading-relaxed max-w-xl">
                    Ranked by{" "}
                    <span className="text-zinc-300">
                      priority · media · evidence
                    </span>
                    . Toggle game-breaking to hide weak keyword noise.
                    {groupsLoading && (
                      <span className="text-sky-400/90"> Summarizing…</span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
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
                        className={`pill ${sourceFilter === id ? "pill-active" : ""}`}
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
                      className={`pill ${gameBreakingOnly ? "pill-danger" : ""}`}
                      aria-pressed={gameBreakingOnly}
                      title="Media + high evidence score first; hide weak keyword FPs"
                    >
                      Game-breaking
                    </button>
                  </div>
                </div>

                {groupsLoading && groups.length === 0 && (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="group-row p-4 space-y-2">
                        <div className="skeleton h-4 w-2/5" />
                        <div className="skeleton h-3 w-4/5" />
                      </div>
                    ))}
                  </div>
                )}

                {groups.length === 0 && !groupsLoading && (
                  <Empty>
                    No incidents yet. Run <strong className="text-zinc-300">Live (~30)</strong> or
                    load fixtures to populate the board.
                  </Empty>
                )}

                <div className="space-y-2.5">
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
                <p className="text-sm text-zinc-500">
                  Classified posts by lane (not clustered).
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  {CATEGORY_ORDER.map((cat) => (
                    <div key={cat} className="panel">
                      <div className="panel-head">
                        <span>{CATEGORY_LABEL[cat]}</span>
                        <span className="text-zinc-500 text-xs tabular-nums font-normal">
                          {postsByCategory[cat].length}
                        </span>
                      </div>
                      <div className="max-h-72 overflow-y-auto p-2.5 space-y-2">
                        {postsByCategory[cat].length === 0 ? (
                          <p className="text-xs text-zinc-600 py-4 text-center">
                            Empty lane
                          </p>
                        ) : (
                          postsByCategory[cat].slice(0, 20).map((p) => (
                            <FeedPost key={p.id} post={p} />
                          ))
                        )}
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
                    className="rounded-xl border border-red-500/25 bg-red-950/20 p-4 space-y-2.5"
                  >
                    <p className="text-sm line-clamp-3 text-zinc-200 leading-relaxed">
                      {item.text}
                    </p>
                    <p className="text-xs text-red-300/70 font-mono break-all">
                      {item.error}
                    </p>
                    <button
                      type="button"
                      disabled={busy === `dlq-${item.id}`}
                      onClick={() => void reprocess(item)}
                      className="btn btn-danger"
                    >
                      {busy === `dlq-${item.id}` ? "…" : "Reprocess"}
                    </button>
                  </div>
                ))}
              </section>
            )}

            {tab === "ops" && (
              <section className="glass rounded-2xl p-6 space-y-5 text-sm text-zinc-400">
                <div>
                  <h2 className="text-zinc-100 font-medium text-base">
                    Shortcuts
                  </h2>
                  <p className="text-xs text-zinc-500 mt-1">
                    Jump to specialized views for QA and live operations.
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Link
                    href="/triage"
                    className="glass rounded-xl p-4 hover:border-amber-500/35 transition-all hover:shadow-[0_8px_28px_rgba(0,0,0,0.2)] block group"
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-amber-400/80" />
                      <div className="text-amber-100 font-medium text-sm group-hover:text-amber-50">
                        QA triage lab
                      </div>
                    </div>
                    <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed pl-4">
                      Priority queue, LLM repro packs, draft replies, threads.
                    </p>
                  </Link>
                  <Link
                    href="/ops"
                    className="glass rounded-xl p-4 hover:border-sky-500/35 transition-all hover:shadow-[0_8px_28px_rgba(0,0,0,0.2)] block group"
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-sky-400/80" />
                      <div className="text-sky-100 font-medium text-sm group-hover:text-sky-50">
                        Ops control tower
                      </div>
                    </div>
                    <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed pl-4">
                      Credits, poll-stream, snapshots, export, author enrich.
                    </p>
                  </Link>
                </div>
                <ul className="space-y-2 text-xs border-t border-white/[0.06] pt-4">
                  <li className="flex gap-2">
                    <span className="text-zinc-600">→</span>
                    Clusters use symptom + platform; LLM writes summary &amp;
                    sentiment
                  </li>
                  <li className="flex gap-2">
                    <span className="text-zinc-600">→</span>
                    Priority = evidence × anger × volume × creators × media
                  </li>
                  <li className="flex gap-2">
                    <span className="text-zinc-600">→</span>
                    Regen summaries refreshes cached LLM insights
                  </li>
                </ul>
              </section>
            )}
          </div>
        </div>

        <footer className="pt-2 pb-12 text-center text-[11px] text-zinc-600 tracking-wide">
          War room · triage · ops · built on the X API
        </footer>
      </main>

      {(toast || error) && (
        <div className="toast-stack">
          {toast && <div className="toast-item ok">{toast}</div>}
        </div>
      )}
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

  const pl = group.priority_label;
  const stripClass =
    pl === "P0"
      ? "priority-strip-p0"
      : pl === "P1"
        ? "priority-strip-p1"
        : pl === "P2"
          ? "priority-strip-p2"
          : pl
            ? "priority-strip-p3"
            : "";

  return (
    <div
      className={`group-row relative ${open ? "group-row-open" : ""}`}
    >
      {stripClass && <div className={`priority-strip ${stripClass}`} />}
      <button
        type="button"
        onClick={onToggle}
        className="w-full text-left px-4 py-3.5 flex gap-3 items-start pl-5"
      >
        <span
          className={`mt-1 text-zinc-600 text-[10px] transition-transform duration-150 ${open ? "rotate-90 text-sky-400" : ""}`}
        >
          ▸
        </span>
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm text-zinc-50 tracking-tight">
              {title}
            </span>
            {group.priority_label && (
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide border rounded-md px-1.5 py-0.5 ${
                  group.priority_label === "P0"
                    ? "bg-red-500/25 text-red-200 border-red-500/40"
                    : group.priority_label === "P1"
                      ? "bg-orange-500/20 text-orange-200 border-orange-500/40"
                      : "bg-white/10 text-zinc-300 border-white/15"
                }`}
              >
                {group.priority_label}
                {typeof group.priority === "number" ? ` ${group.priority}` : ""}
              </span>
            )}
            {(group.creator_count ?? 0) > 0 && (
              <span className="text-[10px] rounded-full bg-violet-500/20 text-violet-200 px-2 py-0.5 border border-violet-500/20">
                ★ creator ×{group.creator_count}
              </span>
            )}
            {(group.anger_velocity ?? 0) > 0.1 && (
              <span className="text-[10px] rounded-full bg-red-500/15 text-red-300 px-2 py-0.5 border border-red-500/20">
                ↑ anger
              </span>
            )}
            <span
              className={`text-[10px] uppercase tracking-wide border rounded-md px-1.5 py-0.5 ${severityClass(group.severity)}`}
            >
              {group.severity}
            </span>
            <span
              className={`text-[10px] border rounded-md px-1.5 py-0.5 ${sentimentClass(sentiment)}`}
            >
              {sentimentLabel}
            </span>
            <span className="text-[10px] border border-white/12 rounded-md px-1.5 py-0.5 text-zinc-400">
              {group.platform === "mixed"
                ? "mixed"
                : String(group.platform).replace("_", " ")}
            </span>
            <span className="text-[10px] rounded-full bg-white/[0.08] px-2 py-0.5 text-zinc-300 tabular-nums">
              {group.count} report{group.count === 1 ? "" : "s"}
            </span>
            {group.incidents.some((i) => i.has_video) && (
              <span className="text-[10px] rounded-full bg-fuchsia-500/20 text-fuchsia-200 px-2 py-0.5 border border-fuchsia-500/20">
                ▶ video
              </span>
            )}
            {group.incidents.some((i) => i.has_photo && !i.has_video) && (
              <span className="text-[10px] rounded-full bg-indigo-500/20 text-indigo-200 px-2 py-0.5 border border-indigo-500/20">
                photo
              </span>
            )}
            {(() => {
              const maxScore = Math.max(
                0,
                ...group.incidents.map((i) => i.evidence_score || 0),
              );
              return maxScore > 0 ? (
                <span className="text-[10px] rounded-full bg-white/[0.06] text-zinc-400 px-2 py-0.5 tabular-nums">
                  evidence {maxScore}
                </span>
              ) : null;
            })()}
            {(group.nearDuplicatesSuppressed ?? 0) > 0 && (
              <span
                className="text-[10px] rounded-full bg-amber-500/15 text-amber-200/90 px-2 py-0.5 border border-amber-500/15"
                title="Same author + nearly identical text (different tweet ids)"
              >
                −{group.nearDuplicatesSuppressed} near-dupe
                {group.nearDuplicatesSuppressed === 1 ? "" : "s"}
              </span>
            )}
            {insight?.source === "llm" ? (
              <span className="text-[10px] text-emerald-400/80 font-medium">
                llm
              </span>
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
        <div className="border-t border-white/[0.07] bg-black/35 px-3.5 py-3.5 space-y-2.5">
          <p className="section-label px-1">
            Reports in cluster · per-tweet sentiment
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
    <article className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`text-[10px] border rounded-md px-1.5 py-0.5 ${severityClass(incident.severity)}`}
        >
          {incident.severity}
        </span>
        {incident.has_video && (
          <span className="text-[10px] rounded-md bg-fuchsia-500/20 text-fuchsia-200 px-1.5 py-0.5 border border-fuchsia-500/20">
            ▶ video
          </span>
        )}
        {incident.has_photo && !incident.has_video && (
          <span className="text-[10px] rounded-md bg-indigo-500/20 text-indigo-200 px-1.5 py-0.5 border border-indigo-500/20">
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
            className={`text-[10px] border rounded-md px-1.5 py-0.5 ${sentimentClass(reportSentiment.sentiment)}`}
          >
            {reportSentiment.sentiment}
            {reportSentiment.note ? ` · ${reportSentiment.note}` : ""}
          </span>
        )}
        <span
          className={`text-[10px] border rounded-md px-1.5 py-0.5 ${sourceBadge(incident.source)}`}
        >
          {incident.source}
        </span>
      </div>
      <h3 className="text-sm text-zinc-100 leading-snug tracking-tight">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-sky-300 hover:underline underline-offset-2"
          >
            {incident.title}
          </a>
        ) : (
          incident.title
        )}
      </h3>
      <p className="text-xs text-zinc-500 line-clamp-2 leading-relaxed">
        {incident.summary}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 pt-0.5">
        <span className="font-mono text-zinc-400">
          @{incident.author_username}
        </span>
        <div className="flex items-center gap-2.5">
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
    <article className="rounded-lg border border-white/[0.07] bg-black/25 p-2.5 space-y-1.5 hover:border-white/12 transition-colors">
      <div className="flex justify-between gap-2 items-center">
        <span className="text-xs text-zinc-300 font-mono">
          @{post.author_username}
        </span>
        <span
          className={`text-[10px] border rounded-md px-1.5 py-0.5 ${sourceBadge(post.source)}`}
        >
          {post.source}
        </span>
      </div>
      <p className="text-xs text-zinc-400 line-clamp-3 leading-relaxed">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-zinc-300"
          >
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
    <div className="stat-card">
      <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500">
        {label}
        {hint && (
          <span className="text-zinc-600 font-normal normal-case tracking-normal">
            {" "}
            · {hint}
          </span>
        )}
      </div>
      <div
        className={`mt-2 font-semibold tabular-nums tracking-tight text-white ${small ? "text-xs break-all leading-snug" : "text-2xl"}`}
      >
        {value}
      </div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty-state">{children}</div>;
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
  variant?: "default" | "primary" | "accent";
  title?: string;
}) {
  const v =
    variant === "primary" || variant === "accent" ? "btn-primary" : "";
  return (
    <button
      type="button"
      title={title}
      disabled={busy}
      onClick={onClick}
      className={`btn ${v}`}
    >
      {busy ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
          …
        </span>
      ) : (
        label
      )}
    </button>
  );
}
