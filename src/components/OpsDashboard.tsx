"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type OpsPayload = {
  stats: {
    posts_total: number;
    posts_classified: number;
    posts_dlq: number;
    incidents_open: number;
    duplicates_skipped: number;
    classifier_mode: string;
    by_category: Record<string, number>;
  };
  usage: {
    project_usage?: string | number;
    project_cap?: string | number;
    cap_reset_day?: number;
    estimated_post_read_usd?: number;
    error?: string;
  };
  csat: {
    positive_share: number;
    relieved_share: number;
    negative_share: number;
    sample: number;
    by_category: Record<string, number>;
  };
  snapshots: { id: string; label: string; created_at: string }[];
  feedback: { kind: string; c: number }[];
  authors: { c: number; creators: number };
  pricing: { postRead: number; userRead: number };
};

export default function OpsDashboard() {
  const [data, setData] = useState<OpsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [compare, setCompare] = useState<{
    before?: { label: string };
    after?: { label: string };
    deltas?: {
      theme: string;
      anger_before: number;
      anger_after: number;
      delta: number;
      recovered: boolean;
    }[];
    sentiment_before?: Record<string, number>;
    sentiment_after?: Record<string, number>;
  } | null>(null);
  const [snapA, setSnapA] = useState("");
  const [snapB, setSnapB] = useState("");
  const [showGuide, setShowGuide] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/ops", { cache: "no-store" });
      if (!res.ok) throw new Error(`Ops load failed (${res.status})`);
      setData(await res.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 8000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function saveSnapshot(label: string) {
    await run("snap", async () => {
      const res = await fetch("/api/sentiment/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Snapshot failed");
      setToast(`Snapshot saved: ${label}`);
    });
  }

  async function enrichAuthors() {
    await run("enrich", async () => {
      const res = await fetch("/api/authors/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 50 }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Enrich failed");
      setToast(
        d.message ||
          `Enriched ${d.enriched} authors (est. $${d.estimated_user_read_usd} user reads)`,
      );
    });
  }

  async function pollStream() {
    await run("poll", async () => {
      const res = await fetch("/api/ingest/poll", { method: "POST" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Poll failed");
      setToast(d.message);
    });
  }

  async function compareSnaps() {
    if (!snapA || !snapB) {
      setError("Pick both a Before and After snapshot to compare.");
      return;
    }
    setError(null);
    const res = await fetch(`/api/sentiment/snapshot?a=${snapA}&b=${snapB}`);
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || "Compare failed");
      return;
    }
    setCompare(d);
    setToast("Comparison ready — see results below.");
  }

  const u = data?.usage;
  const used = Number(u?.project_usage || 0);
  const cap = Number(u?.project_cap || 0);

  return (
    <div className="min-h-screen text-zinc-100">
      <header className="header-bar sticky top-0 z-20">
        <div className="page-wrap py-3.5 sm:py-4 flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 hidden sm:flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/10 shrink-0">
              <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_0_3px_rgba(56,189,248,0.2)]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-sky-400/90">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400 shadow-[0_0_0_3px_rgba(56,189,248,0.2)] sm:hidden" />
                Ops
                <Link
                  href="/"
                  className="normal-case tracking-normal text-zinc-500 hover:text-sky-300 font-normal"
                >
                  ← War room
                </Link>
                <Link
                  href="/triage"
                  className="normal-case tracking-normal text-zinc-500 hover:text-amber-300 font-normal"
                >
                  Triage lab
                </Link>
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight mt-1 text-white">
                Control tower for live ops
              </h1>
              <p className="text-sm text-zinc-500 mt-0.5 max-w-xl leading-relaxed">
                Credits · poll · authors · sentiment · exports
              </p>
            </div>
          </div>
          <div className="toolbar shrink-0">
            <Btn
              label={showGuide ? "Hide guide" : "Show guide"}
              onClick={() => setShowGuide((v) => !v)}
            />
            <Btn
              label="Poll stream"
              busy={busy === "poll"}
              onClick={() => void pollStream()}
            />
            <Btn
              label="Enrich authors"
              busy={busy === "enrich"}
              onClick={() => void enrichAuthors()}
            />
            <a href="/api/export?format=json" className="btn btn-ghost">
              Export JSON
            </a>
            <a href="/api/export?format=csv" className="btn btn-ghost">
              Export CSV
            </a>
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

        {showGuide && (
          <section className="rounded-2xl border border-sky-500/25 bg-gradient-to-br from-sky-500/[0.09] via-sky-500/[0.03] to-transparent p-6 space-y-5 text-sm shadow-[0_16px_48px_rgba(0,0,0,0.25)]">
            <div>
              <h2 className="text-base font-semibold text-sky-50 tracking-tight">
                How to use Ops
              </h2>
              <p className="text-zinc-400 mt-1.5 leading-relaxed max-w-2xl">
                <strong className="text-zinc-200">Ops</strong> is the{" "}
                <strong className="text-zinc-200">control tower</strong> for
                this app: spend, health, continuous monitoring, and whether a
                hotfix improved player sentiment. Use the{" "}
                <Link href="/" className="text-sky-400 hover:underline">
                  war room
                </Link>{" "}
                to browse the firehose, and the{" "}
                <Link href="/triage" className="text-amber-300 hover:underline">
                  triage lab
                </Link>{" "}
                to write repro packs for eng.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-3 text-xs">
              <div className="glass rounded-xl p-4">
                <div className="font-medium text-zinc-100 mb-1.5 flex items-center gap-2">
                  <span className="text-[10px] rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 px-1.5 py-0.5">
                    1
                  </span>
                  War room
                </div>
                <p className="text-zinc-500 leading-relaxed">
                  Load fixtures or Live pull. Review issue groups and priority
                  badges (P0–P3).
                </p>
              </div>
              <div className="glass rounded-xl p-4">
                <div className="font-medium text-zinc-100 mb-1.5 flex items-center gap-2">
                  <span className="text-[10px] rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/25 px-1.5 py-0.5">
                    2
                  </span>
                  Ops
                </div>
                <p className="text-zinc-500 leading-relaxed">
                  Watch credits, poll for new posts, enrich creators, snapshot
                  sentiment before/after a fix, export packs.
                </p>
              </div>
              <div className="glass rounded-xl p-4">
                <div className="font-medium text-zinc-100 mb-1.5 flex items-center gap-2">
                  <span className="text-[10px] rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/25 px-1.5 py-0.5">
                    3
                  </span>
                  Triage lab
                </div>
                <p className="text-zinc-500 leading-relaxed">
                  Pick a high-priority cluster → LLM repro steps → optional
                  draft reply (not auto-posted).
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs uppercase tracking-wide text-zinc-500 mb-2">
                Typical patch-day flow
              </h3>
              <ol className="list-decimal pl-5 space-y-1.5 text-zinc-400 text-xs leading-relaxed">
                <li>
                  <strong className="text-zinc-300">War room:</strong> Live or
                  Dry run 500 to load Palworld conversation.
                </li>
                <li>
                  <strong className="text-zinc-300">Ops → Snapshot (pre):</strong>{" "}
                  freeze current cluster anger before a hotfix.
                </li>
                <li>
                  <strong className="text-zinc-300">Ops → Poll stream:</strong>{" "}
                  keep pulling only <em>new</em> posts during the window
                  (cheap continuous monitor).
                </li>
                <li>
                  <strong className="text-zinc-300">
                    Ops → Enrich authors:
                  </strong>{" "}
                  load follower counts so creator-weighted priority works
                  (costs ~$0.01 per user on X API).
                </li>
                <li>
                  <strong className="text-zinc-300">Triage lab:</strong> open
                  P0 clusters, generate repro, mark false positives if needed.
                </li>
                <li>
                  <strong className="text-zinc-300">
                    Ops → Snapshot (post) → Compare:
                  </strong>{" "}
                  prove whether anger dropped after the fix.
                </li>
                <li>
                  <strong className="text-zinc-300">Export:</strong> hand
                  JSON/CSV to eng or ticketing.
                </li>
              </ol>
            </div>

            <div className="rounded-lg border border-amber-500/20 bg-amber-950/20 px-3 py-2 text-xs text-amber-100/90">
              <strong>Tip:</strong> Poll stream and Live pull spend X credits.
              Enrich authors spends extra on{" "}
              <em>user reads</em> ($0.01 each). Check the usage cards before big
              pulls. LLM (Groq) is separate and may rate-limit; bulk paths use
              mock classify when needed.
            </div>
          </section>
        )}

        {/* KPI cards with how-to under each block */}
        <section>
          <SectionHead
            title="1. Credit & health overview"
            body="Read these first. Usage comes from X’s usage API. Est. $ assumes $0.005 per post read (user lookups are extra). CSAT proxy is a rough negative/positive mix from classified data—not a real survey."
          />
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
            <Card
              title="X project usage"
              value={u?.error ? "—" : String(used)}
              hint={
                u?.error
                  ? u.error
                  : `cap ${cap || "—"} · reset day ${u?.cap_reset_day ?? "—"}`
              }
            />
            <Card
              title="Est. post-read $"
              value={
                u?.estimated_post_read_usd != null
                  ? `$${u.estimated_post_read_usd}`
                  : "—"
              }
              hint={`@ $${data?.pricing.postRead ?? 0.005}/post · confirm in console.x.com`}
            />
            <Card
              title="CSAT proxy (negative %)"
              value={`${data?.csat.negative_share ?? 0}%`}
              hint={`positive ${data?.csat.positive_share ?? 0}% · sample n=${data?.csat.sample ?? 0}`}
            />
            <Card
              title="Authors enriched"
              value={String(data?.authors?.c ?? 0)}
              hint={`${data?.authors?.creators ?? 0} creators (≥10k followers)`}
            />
          </div>
        </section>

        <section className="grid md:grid-cols-2 gap-4">
          <div className="glass rounded-2xl p-5 space-y-2">
            <SectionHead
              title="2. Pipeline stats"
              body="Health of the local SQLite pipeline: how many posts ingested, classified, in DLQ, and skipped as duplicates. High DLQ often means LLM rate limits (app falls back to mock; use reprocess-all if needed)."
            />
            <ul className="text-sm text-zinc-400 space-y-1 pt-1">
              <li>
                Posts:{" "}
                <strong className="text-zinc-200">
                  {data?.stats.posts_total ?? 0}
                </strong>
              </li>
              <li>
                Classified:{" "}
                <strong className="text-zinc-200">
                  {data?.stats.posts_classified ?? 0}
                </strong>
              </li>
              <li>
                Open incidents:{" "}
                <strong className="text-zinc-200">
                  {data?.stats.incidents_open ?? 0}
                </strong>
              </li>
              <li>
                DLQ:{" "}
                <strong
                  className={
                    (data?.stats.posts_dlq ?? 0) > 0
                      ? "text-red-300"
                      : "text-zinc-200"
                  }
                >
                  {data?.stats.posts_dlq ?? 0}
                </strong>
              </li>
              <li>
                Dupes skipped:{" "}
                <strong className="text-zinc-200">
                  {data?.stats.duplicates_skipped ?? 0}
                </strong>
              </li>
              <li className="font-mono text-xs pt-1">
                Classifier: {data?.stats.classifier_mode}
              </li>
            </ul>
            {data?.stats.by_category && (
              <div className="pt-2 border-t border-white/10 text-xs text-zinc-500">
                {Object.entries(data.stats.by_category).map(([k, v]) => (
                  <span key={k} className="mr-3">
                    {k}: {v}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="glass rounded-2xl p-5 space-y-3">
            <SectionHead
              title="3. Poll stream (near-realtime)"
              body="Pulls only new posts since the last poll using X Recent Search + a since_id cursor. Use this during a live patch window instead of re-downloading everything. Each poll spends X credits for returned posts (+ users if expanded)."
            />
            <ol className="text-xs text-zinc-500 list-decimal pl-4 space-y-1">
              <li>Click <strong className="text-zinc-300">Run poll now</strong>.</li>
              <li>Check the green toast for +new / dupes / incidents.</li>
              <li>
                Open the{" "}
                <Link href="/" className="text-sky-400 hover:underline">
                  war room
                </Link>{" "}
                to see new cards.
              </li>
              <li>Repeat every 15–60s while monitoring a launch.</li>
            </ol>
            <Btn
              label={busy === "poll" ? "Polling…" : "Run poll now"}
              busy={busy === "poll"}
              onClick={() => void pollStream()}
            />
          </div>
        </section>

        <section className="glass rounded-2xl p-5 space-y-3">
          <SectionHead
            title="4. Enrich authors (creator weighting)"
            body="Calls the X Users API for recent post authors and stores follower counts. Creators (≥10k followers) boost cluster priority in the war room and triage lab. Costs about $0.01 per user read — only enriches authors not already cached."
          />
          <div className="flex flex-wrap items-center gap-3">
            <Btn
              label={
                busy === "enrich" ? "Enriching…" : "Enrich up to 50 authors"
              }
              busy={busy === "enrich"}
              onClick={() => void enrichAuthors()}
            />
            <span className="text-xs text-zinc-500">
              Cached: {data?.authors?.c ?? 0} · creators:{" "}
              {data?.authors?.creators ?? 0}
            </span>
          </div>
        </section>

        <section className="glass rounded-2xl p-5 space-y-3">
          <SectionHead
            title="5. Patch before / after sentiment"
            body="Proves whether a hotfix helped. Snapshot freezes cluster anger + sentiment counts. Compare two snapshots to see which themes recovered (anger went down)."
          />
          <ol className="text-xs text-zinc-500 list-decimal pl-4 space-y-1 mb-2">
            <li>
              Before shipping a fix: click{" "}
              <strong className="text-zinc-300">Snapshot (pre)</strong>.
            </li>
            <li>Ship the hotfix (outside this app).</li>
            <li>
              Optionally poll stream again so new player posts land.
            </li>
            <li>
              Click <strong className="text-zinc-300">Snapshot (post)</strong>.
            </li>
            <li>
              Select Before + After in the dropdowns →{" "}
              <strong className="text-zinc-300">Compare</strong>.
            </li>
            <li>
              Look for <code className="text-zinc-400">recovered: true</code>{" "}
              (anger dropped) on clusters.
            </li>
          </ol>
          <div className="flex flex-wrap gap-2 items-center">
            <Btn
              label="Snapshot (pre)"
              busy={busy === "snap"}
              onClick={() => void saveSnapshot("pre-hotfix")}
            />
            <Btn
              label="Snapshot (post)"
              busy={busy === "snap"}
              onClick={() => void saveSnapshot("post-hotfix")}
            />
          </div>
          <div className="flex flex-wrap gap-2 items-center text-xs pt-1">
            <select
              className="btn select-btn bg-black/30"
              value={snapA}
              onChange={(e) => setSnapA(e.target.value)}
            >
              <option value="">Before…</option>
              {(data?.snapshots || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({new Date(s.created_at).toLocaleString()})
                </option>
              ))}
            </select>
            <select
              className="btn select-btn bg-black/30"
              value={snapB}
              onChange={(e) => setSnapB(e.target.value)}
            >
              <option value="">After…</option>
              {(data?.snapshots || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({new Date(s.created_at).toLocaleString()})
                </option>
              ))}
            </select>
            <Btn label="Compare" onClick={() => void compareSnaps()} />
          </div>
          {(data?.snapshots || []).length === 0 && (
            <p className="text-xs text-zinc-600">
              No snapshots yet — create pre/post above after you have clusters
              on the board.
            </p>
          )}
          {compare && (
            <div className="space-y-2 pt-2 border-t border-white/10">
              <p className="text-xs text-zinc-400">
                {compare.before?.label} → {compare.after?.label}
              </p>
              {(compare.deltas || []).length === 0 ? (
                <p className="text-xs text-zinc-600">
                  No matching cluster IDs between snapshots (data set may have
                  changed).
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-zinc-500">
                      <tr>
                        <th className="py-1 pr-3">Theme</th>
                        <th className="py-1 pr-3">Anger before</th>
                        <th className="py-1 pr-3">Anger after</th>
                        <th className="py-1 pr-3">Δ</th>
                        <th className="py-1">Recovered?</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-300">
                      {(compare.deltas || []).map((d) => (
                        <tr key={d.theme} className="border-t border-white/5">
                          <td className="py-1.5 pr-3 max-w-[200px] truncate">
                            {d.theme}
                          </td>
                          <td className="py-1.5 pr-3 tabular-nums">
                            {d.anger_before.toFixed(2)}
                          </td>
                          <td className="py-1.5 pr-3 tabular-nums">
                            {d.anger_after.toFixed(2)}
                          </td>
                          <td
                            className={`py-1.5 pr-3 tabular-nums ${
                              d.delta < 0 ? "text-emerald-400" : "text-red-300"
                            }`}
                          >
                            {d.delta.toFixed(2)}
                          </td>
                          <td className="py-1.5">
                            {d.recovered ? (
                              <span className="text-emerald-400">yes</span>
                            ) : (
                              <span className="text-zinc-600">no</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="glass rounded-2xl p-5 space-y-3">
          <SectionHead
            title="6. Export & eng feedback"
            body="Export downloads the current priority-ranked incident pack (all clusters). Use JSON for tools, CSV for spreadsheets. Feedback counts come from the triage lab (false positive / confirmed) so you can track queue quality over time."
          />
          <div className="flex flex-wrap gap-2">
            <a href="/api/export?format=json" className="btn btn-primary">
              Download Export JSON
            </a>
            <a href="/api/export?format=csv" className="btn btn-primary">
              Download Export CSV
            </a>
          </div>
          <div>
            <h3 className="text-xs uppercase tracking-wide text-zinc-500 mb-1">
              Feedback log (from triage lab)
            </h3>
            <div className="flex flex-wrap gap-3 text-sm text-zinc-400">
              {(data?.feedback || []).length === 0 && (
                <span className="text-zinc-600">
                  None yet. In{" "}
                  <Link href="/triage" className="text-amber-300 hover:underline">
                    triage lab
                  </Link>
                  , open a cluster and use{" "}
                  <strong className="text-zinc-400">Mark false positive</strong>{" "}
                  or <strong className="text-zinc-400">Confirm bug</strong>.
                </span>
              )}
              {(data?.feedback || []).map((f) => (
                <span key={f.kind}>
                  {f.kind}: <strong className="text-zinc-200">{f.c}</strong>
                </span>
              ))}
            </div>
          </div>
        </section>

        <footer className="text-center text-[11px] text-zinc-600 pb-12 space-y-1 tracking-wide">
          <p>Ops = control tower · War room = firehose · Triage = QA action</p>
          <p>
            Need the product story? See{" "}
            <code className="text-zinc-500">docs/TRIAGE_LAB.md</code>
          </p>
        </footer>
      </main>

      {toast && (
        <div className="toast-stack">
          <div className="toast-item ok">{toast}</div>
        </div>
      )}
    </div>
  );
}

function SectionHead({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h2 className="text-sm font-medium text-zinc-100 tracking-tight">
        {title}
      </h2>
      <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed max-w-3xl">
        {body}
      </p>
    </div>
  );
}

function Card({
  title,
  value,
  hint,
}: {
  title: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="stat-card">
      <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500">
        {title}
      </div>
      <div className="text-2xl font-semibold mt-2 tabular-nums tracking-tight text-white">
        {value}
      </div>
      {hint && (
        <div className="text-[11px] text-zinc-600 mt-1.5 leading-snug">
          {hint}
        </div>
      )}
    </div>
  );
}

function Btn({
  label,
  onClick,
  busy,
}: {
  label: string;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button type="button" disabled={busy} onClick={onClick} className="btn">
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
