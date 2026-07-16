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
    if (selectedId) {
      void generateRepro(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <div className="min-h-screen bg-[#0b0f14] text-zinc-100">
      <header className="border-b border-white/10 bg-[#0d1219]/95 sticky top-0 z-20">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.18em] text-amber-400/90">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              QA triage lab
              <Link
                href="/"
                className="normal-case tracking-normal text-sky-400 hover:text-sky-300"
              >
                ← War room
              </Link>
            </div>
            <h1 className="text-lg font-semibold tracking-tight mt-0.5">
              Repro from aggregated X reports
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5 max-w-xl">
              Pick a high-signal bug cluster → LLM turns player posts into a QA
              reproduction pack (with mock fallback).
            </p>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value as typeof source);
                setSelectedId(null);
                setGuide(null);
              }}
              className="text-xs bg-black/40 border border-white/15 rounded-lg px-2 py-1.5"
            >
              <option value="x_api">Live X</option>
              <option value="all">All sources</option>
              <option value="fixture">Fixtures</option>
            </select>
            <button
              type="button"
              onClick={() => void loadGroups()}
              className="text-xs rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 hover:bg-white/10"
            >
              Refresh clusters
            </button>
            <button
              type="button"
              disabled={!selectedId || loadingGuide}
              onClick={() => void generateRepro(true)}
              className="text-xs rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-amber-100 disabled:opacity-50"
            >
              {loadingGuide ? "Generating…" : "Regen with LLM"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5">
        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 text-red-200 text-sm px-3 py-2">
            {error}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-4">
          {/* Cluster list */}
          <aside className="lg:col-span-4 space-y-2">
            <h2 className="text-sm font-medium text-zinc-300">
              High-level clusters{" "}
              <span className="text-zinc-600 font-normal">
                ({groups.length})
              </span>
            </h2>
            {loadingList && (
              <p className="text-xs text-zinc-500">Loading clusters…</p>
            )}
            {!loadingList && groups.length === 0 && (
              <p className="text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl p-4">
                No high-signal groups. Run a{" "}
                <Link href="/" className="text-sky-400">
                  live pull
                </Link>{" "}
                from the war room first.
              </p>
            )}
            <div className="space-y-1.5 max-h-[70vh] overflow-y-auto pr-1">
              {groups.map((g) => {
                const active = g.id === selectedId;
                const theme = g.insight?.theme || g.label;
                const maxEv = Math.max(
                  0,
                  ...g.incidents.map((i) => i.evidence_score || 0),
                );
                const hasVid = g.incidents.some((i) => i.has_video);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedId(g.id)}
                    className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors ${
                      active
                        ? "border-amber-500/40 bg-amber-950/30"
                        : "border-white/10 bg-white/[0.02] hover:border-white/20"
                    }`}
                  >
                    <div className="text-sm font-medium text-zinc-100 line-clamp-1">
                      {theme}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span className="text-[10px] text-zinc-500">
                        {g.count} reports
                      </span>
                      <span className="text-[10px] text-orange-300/80">
                        {g.severity}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {g.platform}
                      </span>
                      {hasVid && (
                        <span className="text-[10px] text-fuchsia-300">
                          ▶ video
                        </span>
                      )}
                      {maxEv > 0 && (
                        <span className="text-[10px] text-zinc-500">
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
              <p className="text-sm text-zinc-500">
                Select a cluster to build a reproduction guide.
              </p>
            )}

            {selected && (
              <>
                {/* Aggregation panel */}
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold">
                        {selected.insight?.theme || selected.label}
                      </h2>
                      <p className="text-sm text-zinc-400 mt-1">
                        {selected.insight?.summary || selected.summary}
                      </p>
                    </div>
                    <div className="text-xs text-zinc-500 space-y-0.5 text-right">
                      <div>
                        {selected.count} aggregated reports · {selected.severity}
                      </div>
                      {selected.insight?.sentiment_label && (
                        <div>Sentiment: {selected.insight.sentiment_label}</div>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs uppercase tracking-wide text-zinc-500 mb-1.5">
                      Source reports (from X aggregation)
                    </h3>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {selected.incidents.slice(0, 8).map((i) => {
                        const href = tweetUrl(i.tweet_id, i.author_username);
                        return (
                          <div
                            key={i.tweet_id}
                            className="text-xs border border-white/10 rounded-lg px-2 py-1.5 flex flex-wrap gap-2 justify-between"
                          >
                            <span className="text-zinc-300">
                              @{i.author_username}:{" "}
                              <span className="text-zinc-500">
                                {(i.body_text || i.title || "").slice(0, 120)}
                              </span>
                            </span>
                            <span className="flex gap-2 shrink-0 items-center">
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
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Repro guide */}
                <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-4 space-y-4">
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
