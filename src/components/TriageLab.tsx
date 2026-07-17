"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type TriageIncident = {
  tweet_id: string;
  author_username: string;
  title: string;
  severity: string;
  platform: string;
  evidence_score?: number;
  has_video?: boolean;
  has_photo?: boolean;
  body_text?: string;
};

type TriageGroup = {
  id: string;
  label: string;
  count: number;
  platform: string;
  severity: string;
  summary: string;
  priority?: number;
  priority_label?: string;
  priority_reasons?: string[];
  anger?: number;
  anger_velocity?: number;
  creator_count?: number;
  max_followers?: number;
  platform_segments?: Record<string, number>;
  insight?: {
    theme?: string;
    summary?: string;
    sentiment?: string;
    sentiment_label?: string;
    source?: string;
  };
  incidents: Array<{
    tweet_id: string;
    author_username: string;
    title: string;
    severity: string;
    platform: string;
    evidence_score?: number;
    has_video?: boolean;
    has_photo?: boolean;
    body_text?: string | null;
  }>;
};

type ReproGuide = {
  title: string;
  hypothesis: string;
  severity_assessment: string;
  platforms: string[];
  prerequisites: string[];
  steps: { order: number; action: string; observe: string }[];
  expected: string;
  actual_from_reports: string;
  variations: string[];
  data_to_collect: string[];
  debug_questions: string[];
  confidence: number;
  unknowns: string[];
  aggregation_notes: string;
  source: "llm" | "mock";
};

function tweetUrl(id: string, user: string) {
  if (!/^\d+$/.test(id)) return null;
  return `https://x.com/${user || "i"}/status/${id}`;
}

export default function TriageLab() {
  const [groups, setGroups] = useState<TriageGroup[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guide, setGuide] = useState<ReproGuide | null>(null);
  const [guideMeta, setGuideMeta] = useState<{
    cached?: boolean;
    llm_available?: boolean;
  }>({});
  const [loadingList, setLoadingList] = useState(true);
  const [loadingGuide, setLoadingGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<"x_api" | "all" | "fixture">("x_api");
  const [draft, setDraft] = useState<string | null>(null);
  const [thread, setThread] = useState<
    { id: string; text: string; username?: string }[] | null
  >(null);

  const loadGroups = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const q = new URLSearchParams({
        source,
        gameBreaking: "1",
      });
      const res = await fetch(`/api/triage?${q}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Triage list failed (${res.status})`);
      const data = await res.json();
      setGroups(data.groups || []);
      if (data.groups?.length && !selectedId) {
        setSelectedId(data.groups[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingList(false);
    }
  }, [source, selectedId]);

  useEffect(() => {
    void loadGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load on source change only
  }, [source]);

  const selected = groups.find((g) => g.id === selectedId) || null;

  async function generateRepro(refresh = false) {
    if (!selectedId) return;
    setLoadingGuide(true);
    setError(null);
    try {
      const res = await fetch("/api/triage/repro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: selectedId,
          source,
          refresh,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Repro generation failed");
      setGuide(data.guide);
      setGuideMeta({
        cached: data.cached,
        llm_available: data.llm_available,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingGuide(false);
    }
  }

  useEffect(() => {
    setGuide(null);
    setDraft(null);
    setThread(null);
    if (selectedId) {
      void generateRepro(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  async function draftReply() {
    if (!selectedId) return;
    setError(null);
    try {
      const res = await fetch("/api/comms/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: selectedId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Draft failed");
      setDraft(data.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function markFp() {
    if (!selectedId) return;
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId: selectedId,
        kind: "false_positive",
        note: "Marked from triage lab",
      }),
    });
    setError(null);
    setDraft(null);
    // visual confirm via draft area reuse
    setDraft("✓ Marked as false positive (logged for scoring feedback).");
  }

  async function markConfirmed() {
    if (!selectedId) return;
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId: selectedId,
        kind: "confirmed",
        note: "Confirmed bug from triage lab",
      }),
    });
    setDraft("✓ Confirmed as real bug (logged).");
  }

  async function loadThread(tweetId: string) {
    setThread(null);
    try {
      const res = await fetch(
        `/api/conversation?id=${encodeURIComponent(tweetId)}`,
      );
      const data = await res.json();
      setThread(data.tweets || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="min-h-screen text-zinc-100">
      <header className="header-bar sticky top-0 z-20">
        <div className="page-wrap py-3.5 sm:py-4 flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 hidden sm:flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 shrink-0">
              <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.2)]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-amber-400/90">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.2)] sm:hidden" />
                QA triage lab
                <Link
                  href="/"
                  className="normal-case tracking-normal text-zinc-500 hover:text-sky-300 font-normal"
                >
                  ← War room
                </Link>
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight mt-1 text-white">
                Repro from aggregated X reports
              </h1>
              <p className="text-sm text-zinc-500 mt-0.5 max-w-xl leading-relaxed">
                High-signal cluster → LLM QA reproduction pack
              </p>
            </div>
          </div>
          <div className="toolbar shrink-0">
            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value as typeof source);
                setSelectedId(null);
                setGuide(null);
              }}
              className="btn select-btn text-xs bg-black/30"
            >
              <option value="x_api">Live X</option>
              <option value="all">All sources</option>
              <option value="fixture">Fixtures</option>
            </select>
            <button
              type="button"
              onClick={() => void loadGroups()}
              className="btn"
            >
              Refresh
            </button>
            <button
              type="button"
              disabled={!selectedId || loadingGuide}
              onClick={() => void generateRepro(true)}
              className="btn btn-amber"
            >
              {loadingGuide ? "Generating…" : "Regen with LLM"}
            </button>
            <Link href="/ops" className="btn btn-primary">
              Ops
            </Link>
            {selectedId && (
              <a
                href={`/api/export?format=json&groupId=${encodeURIComponent(selectedId)}`}
                className="btn btn-ghost"
              >
                Export
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="page-wrap py-7">
        {error && (
          <div className="banner-err mb-5 flex items-start justify-between gap-3">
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

        <div className="grid lg:grid-cols-12 gap-5">
          {/* Cluster list */}
          <aside className="lg:col-span-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-medium text-zinc-100 tracking-tight">
                Priority queue
              </h2>
              <span className="text-xs text-zinc-600 tabular-nums">
                {groups.length}
              </span>
            </div>
            {loadingList && (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="rounded-xl border border-white/[0.07] p-3 space-y-2">
                    <div className="skeleton h-3.5 w-3/5" />
                    <div className="skeleton h-2.5 w-2/5" />
                  </div>
                ))}
              </div>
            )}
            {!loadingList && groups.length === 0 && (
              <div className="empty-state !py-8 !px-4 text-left">
                No high-signal groups. Run a{" "}
                <Link href="/" className="text-sky-400 hover:underline">
                  live pull
                </Link>{" "}
                from the war room first.
              </div>
            )}
            <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
              {groups.map((g) => {
                const active = g.id === selectedId;
                const theme = g.insight?.theme || g.label;
                const maxEv = Math.max(
                  0,
                  ...g.incidents.map((i) => i.evidence_score || 0),
                );
                const hasVid = g.incidents.some((i) => i.has_video);
                const pl = g.priority_label;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedId(g.id)}
                    className={`w-full text-left rounded-xl border px-3.5 py-3 transition-all relative overflow-hidden ${
                      active
                        ? "border-amber-500/40 bg-gradient-to-br from-amber-500/12 to-transparent shadow-[0_0_0_1px_rgba(251,191,36,0.08),0_8px_24px_rgba(0,0,0,0.2)]"
                        : "border-white/[0.08] bg-white/[0.02] hover:border-white/16 hover:bg-white/[0.035]"
                    }`}
                  >
                    {pl === "P0" && (
                      <span className="priority-strip priority-strip-p0" />
                    )}
                    {pl === "P1" && (
                      <span className="priority-strip priority-strip-p1" />
                    )}
                    <div className="text-sm font-medium text-zinc-100 line-clamp-1 tracking-tight pl-0.5">
                      {theme}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5 pl-0.5">
                      {g.priority_label && (
                        <span className="text-[10px] font-semibold text-red-300">
                          {g.priority_label} {g.priority}
                        </span>
                      )}
                      <span className="text-[10px] text-zinc-500 tabular-nums">
                        {g.count} reports
                      </span>
                      <span className="text-[10px] text-orange-300/80">
                        {g.severity}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {g.platform}
                      </span>
                      {(g.creator_count ?? 0) > 0 && (
                        <span className="text-[10px] text-violet-300">★</span>
                      )}
                      {(g.anger_velocity ?? 0) > 0.1 && (
                        <span className="text-[10px] text-red-400">↑</span>
                      )}
                      {hasVid && (
                        <span className="text-[10px] text-fuchsia-300">
                          ▶ video
                        </span>
                      )}
                      {maxEv > 0 && (
                        <span className="text-[10px] text-zinc-500 tabular-nums">
                          ev {maxEv}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Detail + repro */}
          <section className="lg:col-span-8 space-y-4">
            {!selected && (
              <div className="empty-state">
                Select a cluster from the priority queue to build a reproduction
                guide.
              </div>
            )}

            {selected && (
              <>
                {/* Aggregation panel */}
                <div className="glass rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold tracking-tight text-white">
                        {selected.insight?.theme || selected.label}
                      </h2>
                      <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                        {selected.insight?.summary || selected.summary}
                      </p>
                    </div>
                    <div className="text-xs text-zinc-500 space-y-0.5 text-right">
                      <div>
                        {selected.priority_label && (
                          <span className="text-red-300 font-semibold mr-2">
                            {selected.priority_label} {selected.priority}
                          </span>
                        )}
                        {selected.count} reports · {selected.severity}
                      </div>
                      {selected.insight?.sentiment_label && (
                        <div>Sentiment: {selected.insight.sentiment_label}</div>
                      )}
                      {(selected.creator_count ?? 0) > 0 && (
                        <div>
                          Creators: {selected.creator_count} (max followers{" "}
                          {selected.max_followers?.toLocaleString()})
                        </div>
                      )}
                      {selected.platform_segments && (
                        <div className="text-[10px] text-zinc-600">
                          {Object.entries(selected.platform_segments)
                            .map(([k, v]) => `${k}:${v}`)
                            .join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>

                  {selected.priority_reasons &&
                    selected.priority_reasons.length > 0 && (
                      <p className="text-[11px] text-zinc-500">
                        Priority: {selected.priority_reasons.join(" · ")}
                      </p>
                    )}

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void draftReply()}
                    >
                      Draft reply
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void markFp()}
                    >
                      Mark false positive
                    </button>
                    <button
                      type="button"
                      className="btn btn-emerald"
                      onClick={() => void markConfirmed()}
                    >
                      Confirm bug
                    </button>
                  </div>

                  {draft && (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-950/25 p-3.5 text-sm">
                      <div className="section-label text-sky-400/80 mb-1.5">
                        Draft reply (not posted)
                      </div>
                      <p className="text-zinc-200 leading-relaxed">{draft}</p>
                    </div>
                  )}

                  <div>
                    <h3 className="section-label mb-2">
                      Source reports (from X aggregation)
                    </h3>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {selected.incidents.slice(0, 8).map((i) => {
                        const href = tweetUrl(i.tweet_id, i.author_username);
                        return (
                          <div
                            key={i.tweet_id}
                            className="text-xs border border-white/[0.08] rounded-lg px-2.5 py-2 flex flex-wrap gap-2 justify-between bg-black/20"
                          >
                            <span className="text-zinc-300">
                              @{i.author_username}:{" "}
                              <span className="text-zinc-500">
                                {(i.body_text || i.title || "").slice(0, 120)}
                              </span>
                            </span>
                            <span className="flex gap-2.5 shrink-0 items-center">
                              {i.has_video && (
                                <span className="text-fuchsia-300">▶</span>
                              )}
                              {href && (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sky-400 hover:underline"
                                >
                                  Open
                                </a>
                              )}
                              <button
                                type="button"
                                className="text-zinc-500 hover:text-zinc-300"
                                onClick={() => void loadThread(i.tweet_id)}
                              >
                                Thread
                              </button>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {thread && (
                    <div className="rounded-lg border border-white/10 bg-black/30 p-3 space-y-1 max-h-48 overflow-y-auto">
                      <div className="text-[10px] uppercase text-zinc-500 flex justify-between">
                        <span>Conversation expand</span>
                        <button
                          type="button"
                          className="text-zinc-500"
                          onClick={() => setThread(null)}
                        >
                          Close
                        </button>
                      </div>
                      {thread.length === 0 && (
                        <p className="text-xs text-zinc-600">
                          No thread results (or token missing).
                        </p>
                      )}
                      {thread.map((t) => (
                        <p key={t.id} className="text-xs text-zinc-400">
                          <span className="text-zinc-300">
                            @{t.username || "?"}
                          </span>
                          : {t.text.slice(0, 160)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Repro guide */}
                <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.07] to-transparent p-5 space-y-4 shadow-[0_12px_40px_rgba(0,0,0,0.2)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-amber-50">
                      {guide?.title || "Reproduction guide"}
                    </h2>
                    <div className="text-[11px] text-zinc-500">
                      {loadingGuide && "LLM drafting steps…"}
                      {!loadingGuide && guide && (
                        <>
                          source:{" "}
                          <span className="text-amber-200/90">
                            {guide.source}
                          </span>
                          {guideMeta.cached ? " · cached" : " · fresh"}
                          {guideMeta.llm_available === false &&
                            " · (no LLM key → mock)"}
                        </>
                      )}
                    </div>
                  </div>

                  {guide && !loadingGuide && (
                    <>
                      <Block title="Hypothesis">{guide.hypothesis}</Block>
                      <Block title="Severity">
                        {guide.severity_assessment}
                      </Block>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <ListBlock
                          title="Platforms"
                          items={guide.platforms}
                        />
                        <ListBlock
                          title="Prerequisites"
                          items={guide.prerequisites}
                        />
                      </div>

                      <div>
                        <h3 className="text-xs uppercase tracking-wide text-zinc-500 mb-2">
                          Steps
                        </h3>
                        <ol className="space-y-2">
                          {guide.steps.map((s) => (
                            <li
                              key={s.order}
                              className="rounded-lg border border-white/10 bg-black/20 p-3"
                            >
                              <div className="text-xs text-amber-400/90 font-mono mb-1">
                                Step {s.order}
                              </div>
                              <div className="text-sm text-zinc-100">
                                {s.action}
                              </div>
                              <div className="text-xs text-zinc-500 mt-1">
                                Observe: {s.observe}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-3">
                        <Block title="Expected">{guide.expected}</Block>
                        <Block title="Actual (from reports)">
                          {guide.actual_from_reports}
                        </Block>
                      </div>

                      <ListBlock title="Variations" items={guide.variations} />
                      <ListBlock
                        title="Data to collect"
                        items={guide.data_to_collect}
                      />
                      <ListBlock
                        title="Debug questions (LLM)"
                        items={guide.debug_questions}
                      />
                      <ListBlock title="Unknowns" items={guide.unknowns} />

                      <div className="flex flex-wrap gap-3 text-xs text-zinc-500 pt-1 border-t border-white/10">
                        <span>
                          Confidence:{" "}
                          <strong className="text-zinc-300">
                            {(guide.confidence * 100).toFixed(0)}%
                          </strong>
                        </span>
                        <span className="text-zinc-600">
                          {guide.aggregation_notes}
                        </span>
                      </div>
                    </>
                  )}

                  {loadingGuide && (
                    <p className="text-sm text-zinc-500 animate-pulse">
                      Aggregating cluster signals and asking the LLM for a QA
                      repro pack…
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="text-xs uppercase tracking-wide text-zinc-500 mb-1">
        {title}
      </h3>
      <p className="text-sm text-zinc-200 leading-relaxed">{children}</p>
    </div>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <h3 className="text-xs uppercase tracking-wide text-zinc-500 mb-1">
        {title}
      </h3>
      <ul className="list-disc pl-4 space-y-0.5 text-sm text-zinc-300">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
