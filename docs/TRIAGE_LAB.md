# QA Triage Lab — Growth potential via X sentiment & aggregation

**Product surface:** [http://localhost:3000/triage](http://localhost:3000/triage)  
**Parent app:** Palworld 1.0 War Room (game launch live-ops on the X API)  
**Audience:** Game studios, QA/live-ops, community, platform partners

This document explains **what the Triage Lab is**, **how sentiment unlocks product growth**, and **how the app is expanding** beyond the original vertical slice.

---

## Current product focus

| | |
|--|--|
| **Core vertical** | **QA Triage Lab** — high-signal bug clusters from X → aggregated evidence → LLM reproduction pack |
| **Supporting surfaces** | War room, priority queue, ops dashboard, poll-stream, export, author enrichment, conversation expand |
| **Still later** | Multi-tenant SaaS billing, always-on multi-region stream HA, auto-posting without human approval |

**Primary workflow:** War room ingests X → clusters + sentiment + priority → **QA triage lab** → LLM repro pack → eng.

---

## 1. What the Triage Lab does

```text
X posts (Recent Search / poll-stream / fixtures)
        │
        ▼
  Dedupe · classify · evidence score · author enrich
        │
        ▼
  Incident groups + LLM sentiment
        │
        ▼
  Priority score (evidence × anger × volume × creator × velocity)
        │
        ▼
  Triage Lab
        │
        ├─► LLM repro guide
        ├─► Draft reply (human approve)
        ├─► Thread expand
        ├─► False-positive / confirm feedback
        └─► Export cluster pack
```

| Capability | Status |
|------------|--------|
| High-signal cluster list | ✅ |
| Source reports + Open on X | ✅ |
| Cluster + per-report sentiment | ✅ |
| LLM reproduction steps | ✅ |
| Cached guides per cluster | ✅ |
| **Priority score (P0–P3)** | ✅ |
| **Creator / followers boost** | ✅ (after author enrich) |
| **Anger velocity** | ✅ (via sentiment snapshots) |
| **Conversation expand** | ✅ |
| **Draft reply (no auto-post)** | ✅ |
| **False-positive feedback** | ✅ |
| **Export JSON/CSV** | ✅ |
| **Poll-stream (since_id)** | ✅ |
| **Usage & CSAT proxy (Ops)** | ✅ |
| **Before/after patch snapshots** | ✅ |
| Always-on filtered stream worker | 🔮 later |
| Multi-title workspaces | 🔮 later |
| Auto public replies | ❌ not planned without human approval |

---

## 2. Why sentiment is the growth lever

| Signal | Alone | With sentiment + priority |
|--------|-------|---------------------------|
| Bug volume | “Lots of crash tweets” | “P0 · furious · rising” |
| Cluster size | 12 reports | 12 reports, **creators in mix**, anger velocity |
| Repro pack | Steps to break the game | Steps for **highest-priority** eng work |
| Post-patch | “Mentions dropped” | Snapshot compare: **anger collapsed** |

**Sentiment converts X API usage into prioritization power**—which expands seats, patch-day retention of the product, and ongoing credit consumption.

---

## 3. Growth thesis

> **Every patch day, players broadcast free QA + free NPS-like signal on X.**  
> Products that **structure that signal** (aggregate → sentiment → priority → repro → verify) become **habit-forming live-ops infrastructure**.  
> Habit → more launches monitored → more X API credits → stronger platform story.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
  A["Player tweets"] --> B["Aggregate bugs"]
  B --> C["Sentiment + priority"]
  C --> D["Triage & repro"]
  D --> E["Hotfix shipped"]
  E --> F["Sentiment recovery"]
  F --> G["Trust / retention"]
  G --> H["More titles / seats"]
  H --> I["More X API usage"]
  I --> A
```

---

## 4. Shipped product surfaces

| Surface | URL | Purpose |
|---------|-----|---------|
| **War room** | `/` | Ingest, groups, priority badges, poll-stream, export |
| **QA Triage Lab** | `/triage` | Priority queue, repro, draft reply, threads, feedback |
| **Ops** | `/ops` | X usage, CSAT proxy, snapshots, author enrich, export |

### Key APIs

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/triage` | Priority-ranked clusters |
| `POST` | `/api/triage/repro` | LLM repro guide |
| `POST` | `/api/comms/draft` | Tone-matched reply draft |
| `GET` | `/api/conversation?id=` | Thread expand |
| `POST` | `/api/feedback` | FP / confirmed |
| `GET` | `/api/export` | JSON/CSV pack |
| `GET` | `/api/usage` | X project usage |
| `GET` | `/api/ops` | Ops aggregate |
| `POST` | `/api/authors/enrich` | Users lookup → creator flags |
| `POST` | `/api/ingest/poll` | Near-realtime poll-stream |
| `POST` | `/api/sentiment/snapshot` | Pre/post hotfix snapshot |
| `GET` | `/api/sentiment/snapshot?a=&b=` | Compare anger deltas |

---

## 5. Priority score model

```text
priority ≈ evidence × anger × volume × creator_boost × media × velocity
→ label P0 | P1 | P2 | P3 | watch
```

| Input | Effect |
|-------|--------|
| Evidence score | Stronger technical failure + media |
| Sentiment anger | furious/frustrated lifts priority |
| Report count | log-scaled volume |
| Creator followers | ≥10k / ≥100k boost |
| Video | Media boost |
| Anger velocity | Rising anger vs last snapshot |

---

## 6. Sentiment productization (now + next)

| Feature | Status | Description |
|---------|--------|-------------|
| Cluster sentiment | ✅ | LLM/mock label + score |
| Per-report sentiment | ✅ | Inside group insights |
| Anger velocity | ✅ | Δ vs previous snapshot |
| Platform segments | ✅ | Counts per platform in cluster |
| CSAT proxy | ✅ | Ops dashboard negative/positive share |
| Before/after patch | ✅ | Snapshot + compare |
| Tone-matched drafts | ✅ | Draft only, human approve |
| Roadmap lane analytics | 🔮 | Feature-request sentiment rollups |

---

## 7. Possible extensions (still open)

### Deeper QA / eng

| Extension | Status |
|-----------|--------|
| Priority queue | ✅ |
| Patch before/after | ✅ |
| Repro packs (LLM) | ✅ |
| Export ticket pack | ✅ JSON/CSV (Jira/Linear glue 🔮) |
| False-positive feedback | ✅ |

### X platform surface

| Extension | Status |
|-----------|--------|
| Poll-stream (since_id) | ✅ |
| Full filtered stream worker | 🔮 |
| Conversation expand | ✅ |
| Author enrichment | ✅ |
| Usage panel | ✅ |
| Draft reply (no auto-post) | ✅ |
| OAuth post with approval UI | 🔮 |

### Seats & scale

| Extension | Status |
|-----------|--------|
| Ops / exec pulse | ✅ (CSAT + snapshots) |
| Creator weighting | ✅ |
| Multi-title workspaces | 🔮 |
| White-label multi-tenant | 🔮 |

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart TB
  subgraph now ["Shipped"]
    W["War room"]
    T["Triage Lab"]
    O["Ops"]
    W --> T
    W --> O
  end
  subgraph next ["Next"]
    S["Filtered stream worker"]
    M["Multi-title"]
    J["Jira/Linear sync"]
  end
  T --> S
  O --> M
  T --> J
```

---

## 8. Business value (sentiment → decisions)

See **[BUSINESS_IMPACT.md](./BUSINESS_IMPACT.md)** for credit vs retention math.

| Sentiment insight | Decision | Outcome |
|-------------------|----------|---------|
| P0 + furious + video | Hotfix today | Churn / refund avoidance |
| Concerned + medium volume | Patch notes + watch | Controlled messaging |
| Recovered anger after fix | Close cluster | Eng capacity free |
| Creator fury spike | Comms + eng bridge | Reputation |
| False positive marked | Downrank similar | Cleaner queue |

---

## 9. Metrics to watch

| Metric | Definition |
|--------|------------|
| Time-to-repro pack | Cluster → guide ready |
| % P0 with video | High-trust share |
| Sentiment recovery | Pre/post snapshot Δ anger |
| False-positive rate | Feedback log |
| Credits per closed P0 | Usage efficiency |
| Creators enriched | Author graph coverage |

---

## 10. Bottom line

| | |
|--|--|
| **Core product** | QA Triage Lab on X aggregation |
| **Differentiation** | Sentiment + priority + repro, not keyword dashboards |
| **Shipped expansion** | Ops, poll-stream, authors, threads, export, drafts, snapshots |
| **X API role** | Metered firehose that gets more valuable as we score emotion + evidence |
| **Outcome** | Faster fixes, clearer priorities, path to multi-title live-ops |

*Volume gets attention. Sentiment gets prioritization. Triage gets action. Ops proves recovery. Together the product grows with every patch day.*

---

## Related docs

- [BUSINESS_IMPACT.md](./BUSINESS_IMPACT.md) — API credits vs retention / revenue  
- [README.md](../README.md) — Run locally, endpoints  

### Quick links

| Surface | URL |
|---------|-----|
| War room | http://localhost:3000 |
| **Triage Lab** | http://localhost:3000/triage |
| **Ops** | http://localhost:3000/ops |
