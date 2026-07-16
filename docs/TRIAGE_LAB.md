# QA Triage Lab — Growth potential via X sentiment & aggregation

**Product surface:** [http://localhost:3000/triage](http://localhost:3000/triage)  
**Parent app:** Palworld 1.0 War Room (game launch live-ops on the X API)  
**Audience:** Game studios, QA/live-ops, community, platform partners

This document explains **what the Triage Lab is today**, **how sentiment unlocks product growth**, and **possible extensions of the wider app**—while keeping a clear line on **current product focus (v1)**.

---

## Current product focus (v1)

| | |
|--|--|
| **v1 focus** | **QA Triage Lab** — high-signal bug clusters from X → aggregated evidence → LLM reproduction pack (+ war room pipeline that feeds it) |
| **v1 supporting surfaces** | War room ingest, grouping, sentiment labels, evidence / game-breaking ranking, fixtures + live X pull |
| **Later (not v1)** | Full multi-product suite below (stream console, CSAT suite, OAuth reply bot, multi-tenant SaaS, etc.) |

We are shipping **one sharp vertical** first: *player tweets → triage → “how do we repro this?”*  

Everything in **§ Possible extensions** is product **roadmap**—useful context for where the app can grow, not incomplete v1 work.

```text
┌─────────────────────────────────────────────────────────┐
│  FULL APP VISION (extensions)                           │
│  stream · creators · comms · multi-title · …            │
│                                                         │
│    ┌───────────────────────────────────────────────┐    │
│    │  V1 FOCUS                                    │    │
│    │  War room pipeline  →  QA Triage Lab          │    │
│    │  (aggregate + sentiment context + LLM repro)  │    │
│    └───────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

---

## 1. What the Triage Lab is (today)

The Triage Lab turns **aggregated X conversation** into a **QA-ready reproduction pack**.

```text
X posts (Recent Search / fixtures)
        │
        ▼
  Dedupe · classify · evidence score
        │
        ▼
  Incident groups (same bug theme)
        │
        ├─► Sentiment (cluster + per-report)     [already in war room]
        │
        ▼
  Triage Lab
        │
        ▼
  LLM repro guide: steps, expected/actual,
  debug questions, confidence, unknowns
```

| Capability | Status |
|------------|--------|
| High-signal cluster list | ✅ Live |
| Source reports + Open on X | ✅ Live |
| Cluster sentiment label / score | ✅ Via group insights |
| LLM reproduction steps | ✅ Live (Groq / mock fallback) |
| Cached guides per cluster | ✅ Live |
| Continuous sentiment trends | 🔮 Growth path |
| Sentiment → roadmap / CSAT loops | 🔮 Growth path |

**Primary workflow:** War room ingests X → open **QA triage lab** → pick cluster → review LLM repro → hand to eng.

---

## 2. Why sentiment is the growth lever

Most “social listening” tools stop at **volume** (“many people said crash”).  
Studios pay for **decision quality**:

| Signal | Alone | With sentiment |
|--------|-------|----------------|
| Bug volume | “Lots of crash tweets” | “Furious + rising” vs “relieved after hotfix” |
| Cluster size | 12 reports | 12 reports, **8 furious / 3 concerned / 1 relieved** |
| Repro pack | Steps to break the game | Steps **prioritized by emotional severity** |
| Post-patch | “Mentions dropped” | “Anger collapsed; residual concern only” |

**Sentiment converts X API usage into prioritization power**—which is what expands seat count, patch-day retention of the product, and credit consumption over time.

---

## 3. Growth thesis

> **Every patch day, players broadcast free QA + free NPS-like signal on X.**  
> Products that **structure that signal** (aggregate → sentiment → repro → verify) become **habit-forming live-ops infrastructure**.  
> Habit → more launches monitored → more X API credits → stronger platform story.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
  A["Player tweets"] --> B["Aggregate bugs"]
  B --> C["Sentiment layer"]
  C --> D["Triage & repro"]
  D --> E["Hotfix shipped"]
  E --> F["Sentiment recovery"]
  F --> G["Trust / retention"]
  G --> H["Studio renews tooling"]
  H --> I["More X API usage"]
  I --> A
```

---

## 4. Product growth map (sentiment-centered)

### Phase 0 — Current product (v1)

- Cluster-level sentiment (`furious` → `positive`)  
- Per-report sentiment inside groups  
- Triage Lab repro from aggregation + LLM  
- Game-breaking / evidence ranking so sentiment isn’t noise  

**Value prop:** We don’t just count tweets—we tell QA *what to reproduce* and *how urgent the segment feels*.

---

### Phase 1 — Sentiment as a **priority score** (near-term growth)

| Feature | Description | Why it sells |
|---------|-------------|--------------|
| **Sentiment × volume score** | `priority = f(count, anger, evidence, media)` | Single ranked P0 queue |
| **Anger velocity** | Δ sentiment score hour-over-hour | Catch meltdowns early |
| **“Hot” badge** | Cluster crossed fury threshold in last N minutes | War-room attention |
| **Triage SLA hints** | “Respond within 2h if furious ≥ 60%” | Community + eng alignment |

**Monetization angle:** Pro tier = real-time sentiment velocity + alerts.

---

### Phase 2 — Sentiment **lifecycle** (patch loop)

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart TB
  subgraph before ["Pre-hotfix"]
    B1["Cluster: Xbox crash"]
    B2["Sentiment: furious −0.9"]
  end
  subgraph during ["Hotfix window"]
    D1["Studio ships fix"]
    D2["Triage Lab: re-run repro"]
  end
  subgraph after ["Post-hotfix"]
    A1["Same query window"]
    A2["Sentiment: concerned → relieved"]
    A3["Repro confidence down / closed"]
  end
  B1 --> B2 --> D1 --> D2 --> A1 --> A2 --> A3
```

| Feature | Growth impact |
|---------|----------------|
| **Before/after sentiment charts** | Proves ROI of eng work to leadership |
| **Auto-close cluster when sentiment recovers** | Reduces tool fatigue |
| **Regression alarm** | Sentiment re-angers after patch → reopen triage |

**Why this grows the app:** Studios don’t churn if the tool **shows their win** after a hotfix.

---

### Phase 3 — Sentiment **segments** (who is angry)

Using more of X API (users, metrics, lists):

| Segment | Example | Product use |
|---------|---------|-------------|
| **Creators** | High followers + video | Priority PR + partner outreach |
| **New accounts** | Low followers, copy-paste | Fraud / pile-on filter |
| **Platform cohorts** | Xbox vs PC sentiment | Platform-specific hotfixes |
| **Geo / language** (optional) | Regional anger spikes | Localization / region ops |

**Growth:** Multi-seat (community + PR + eng + console relations).

---

### Phase 4 — Closed-loop **player trust** (platform-scale)

| Capability | Description |
|------------|-------------|
| Draft empathetic replies | LLM + sentiment tone (human approve) |
| Link triage ticket → public acknowledgment | “We see the Xbox crash cluster” |
| Sentiment recovery as KPI | Dashboard for live-ops OKRs |
| Multi-title workspace | Same lab across portfolio games |

**X platform angle:** Write path (OAuth) + read path (search/stream) + **measurable trust recovery**—deep API surface, sticky usage.

---

## 5. How big can it get? (Illustrative expansion model)

Not a financial forecast—**order-of-magnitude product expansion** from a focused war room to a multi-title live-ops platform.

| Stage | Users | X API pattern | Sentiment role |
|-------|-------|---------------|----------------|
| **Pilot** | 1 studio, 1 title | Recent Search bursts | Cluster labels |
| **Team** | Community + QA + eng | Scheduled search + stream | Priority + velocity |
| **Studio** | Multi-title | Always-on filtered stream | Lifecycle + segments |
| **Publisher / tools vendor** | Many studios | Multi-tenant apps | White-label triage + SLA |

### Credit consumption scales with success

| Studio behavior | X API effect |
|-----------------|--------------|
| More titles onboarded | More rules / queries |
| More patch days | Spike usage |
| Stream always-on | Sustained usage |
| Thread + user expand | Higher unit intensity |
| Sentiment windows compared | Repeat historical search |

**Sentiment quality → trust → more titles → more credits.**  
That is the flywheel for both **app growth** and **X Developer Platform revenue**.

```mermaid
%%{init: {'theme': 'dark'}}%%
xychart-beta
    title "Illustrative monthly X API intensity by stage"
    x-axis ["Pilot", "Team", "Studio", "Publisher"]
    y-axis "Relative API usage" 0 --> 100
    bar [5, 20, 55, 100]
```

---

## 6. Sentiment → business value (ties to ROI)

Detailed credit vs retention math: **[BUSINESS_IMPACT.md](./BUSINESS_IMPACT.md)**.

Triage Lab–specific value chain:

| Sentiment insight | Decision | Business outcome |
|-------------------|----------|------------------|
| Furious + high evidence + video | P0 hotfix today | Churn / refund avoidance |
| Concerned + medium volume | Patch notes + watch | Controlled messaging |
| Relieved after fix | Close cluster | Eng capacity free |
| Creator fury spike | Comms + eng bridge | Reputation / creator program |
| Mixed / debate-heavy | Demote (evidence filter) | Avoid wild goose chases |

**Triage Lab without sentiment** = static repro docs.  
**Triage Lab with sentiment** = **living priority system** that reorders eng work as player emotion shifts.

---

## 7. Metrics that prove growth (instrument these next)

| Metric | Definition | North star link |
|--------|------------|-----------------|
| **Time-to-repro pack** | Cluster detected → guide ready | QA velocity |
| **% clusters with video + fury** | High-trust P0 share | Signal quality |
| **Sentiment recovery half-life** | Hours from hotfix to “relieved” mode | Live-ops excellence |
| **False-positive rate** | Triage items rejected by eng | Product trust |
| **Credits per closed P0** | X usage / incident resolved | Cost efficiency of live-ops |
| **Titles per customer** | Expansion | App revenue / stickiness |

---

## 8. Competitive wedge

| Generic social suite | This app’s path |
|----------------------|-----------------|
| Keyword dashboards | **Bug-native** clustering |
| Polarity smileys | **Launch-ops polarity** (furious → relieved) tied to **repro** |
| CSV exports | **QA packet** (steps + tweet links + confidence) |
| One-off reports | **Patch lifecycle** sentiment |

The wedge is not “we have an LLM.”  
The wedge is **X-native aggregation + sentiment + actionable triage** in one loop.

---

## 9. Risks (and how sentiment helps or hurts)

| Risk | Mitigation |
|------|------------|
| Sentiment wrong on sarcasm | Evidence score + media + human confirm |
| Anger without reproducible bug | Triage confidence + unknowns section |
| Credit blowups on stream | Budgets, sampling, usage panel |
| Over-prioritizing loud minorities | Segment by followers vs new accounts |
| Studio legal / ToS | Public data only, retention policies, no scrape theater |

---

## 10. Possible extensions of the app

The war room + Triage Lab are a **vertical slice**. The same X-native core (ingest → dedupe → classify → sentiment → action) can fan out into a broader live-ops platform. Below are **extensions**—not required for v1.

### 10.1 Extensions that deepen **QA / eng** (closest to Triage Lab)

| Extension | What it adds | X API / tech angle |
|-----------|--------------|-------------------|
| **Priority queue** | Rank clusters by `evidence × sentiment × velocity` | Search windows + metrics |
| **Patch before/after** | Same query, two time ranges; sentiment recovery chart | Repeat Recent Search |
| **Repro regression suite** | Store accepted guides; re-run after build | App data model + LLM |
| **Jira / Linear export** | One-click ticket from cluster + repro JSON | Partner integration |
| **False-positive feedback** | Eng marks “not a bug” → improves scoring | Closed-loop ML/rules |

### 10.2 Extensions that broaden **X platform surface**

| Extension | What it adds | X API angle |
|-----------|--------------|-------------|
| **Filtered stream mode** | True launch-second firehose | Filtered Stream + rules + reconnect |
| **Conversation expand** | Full reply threads under a bug post | `conversation_id` / search |
| **Author enrichment** | Followers, verified, creator weight | Users lookup |
| **Official account watch** | Studio replies attached to cluster | User timeline / mentions |
| **Usage & budget panel** | Live credit burn in Ops | Usage API |
| **OAuth draft reply** | Human-approved acknowledgment tweets | User-context write |

### 10.3 Extensions that grow **seats & personas**

| Extension | Primary user | Why it grows ARR |
|-----------|--------------|------------------|
| **Community war room** | CM / support | Volume + macros, not only P0 |
| **Creator desk** | Influencer / PR | High-follower fury alerts |
| **Exec sentiment pulse** | Producers / leads | One chart: anger vs relieved post-patch |
| **Multi-title workspace** | Publisher | Portfolio of games, shared pipeline |
| **White-label partner** | Tools vendor | Per-studio deploy; multi-tenant API keys |

### 10.4 Extensions driven by **sentiment productization**

| Extension | Description |
|-----------|-------------|
| **Anger velocity** | Δ sentiment per hour on a cluster or keyword |
| **Segmented sentiment** | Xbox vs PC vs creator vs organic |
| **Tone-matched comms** | Draft replies calibrated to furious vs concerned |
| **CSAT proxy** | Track “relieved / positive” share as live-ops KPI |
| **Roadmap input** | Feature-request lane + sentiment → quarterly themes |

### 10.5 What we are **not** building in v1

Explicitly deferred so the product stays focused:

- Always-on production stream HA  
- Multi-tenant SaaS billing  
- Automated public replies without human approval  
- Full social suite (ads, non-game verticals)  
- Guaranteed causal retention measurement  

Those belong in later milestones or partner SOWs; they are **not** required for the current Triage Lab release.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart TB
  subgraph demo ["V1 focus"]
    W["War room pipeline"]
    T["QA Triage Lab"]
    W --> T
  end
  subgraph ext ["Possible extensions"]
    S["Stream + usage"]
    C["Creators + threads"]
    P["Patch lifecycle sentiment"]
    M["Multi-title / white-label"]
    R["Reply drafts + ticketing"]
  end
  T -.->|"roadmap"| S
  T -.->|"roadmap"| C
  T -.->|"roadmap"| P
  T -.->|"roadmap"| M
  T -.->|"roadmap"| R
```

---

## 11. Suggested roadmap (after v1)

Build order once Triage Lab is the stable core. **v1 stops at Triage Lab + war room pipeline.**

| Priority | Item | Sentiment growth effect |
|----------|------|-------------------------|
| **Done (v1)** | War room + Triage Lab + cluster sentiment | Core wedge visible |
| **P1** | Priority score = evidence × sentiment | Clear eng queue |
| **P1** | Before/after patch sentiment strip | ROI storytelling |
| **P2** | Stream-fed live anger velocity | “Must keep open on launch day” |
| **P2** | Creator segment boost | PR + eng multi-seat |
| **P3** | Approved reply drafts from tone | Full X read/write loop |
| **P3** | Multi-game workspaces | Account expansion |

---

## 12. Bottom line

| | |
|--|--|
| **v1 focus** | **QA Triage Lab** (+ war room pipeline that feeds it) |
| **Triage Lab now** | Aggregation + LLM repro for high-level bugs |
| **Sentiment now** | Cluster/report polarity for context |
| **Growth engine** | Sentiment as priority, lifecycle, and multi-seat surface |
| **Extensions** | Stream, threads, creators, patch ROI, multi-title, write path—**later** |
| **X API role** | Metered firehose that gets more valuable as we score emotion + evidence |
| **Outcome** | Studios retain players; deeper X API adoption as live-ops matures |

*Ship triage first. Scale with sentiment. Extend when the workflow is trusted.*

---

## Related docs

- [BUSINESS_IMPACT.md](./BUSINESS_IMPACT.md) — API credits vs retention / revenue models  
- [README.md](../README.md) — Run locally, endpoints, hybrid ingest  

### Quick links

| Surface | URL |
|---------|-----|
| War room | http://localhost:3000 |
| **Triage Lab (v1 focus)** | http://localhost:3000/triage |
| Clusters API | `GET /api/triage` |
| Repro API | `POST /api/triage/repro` |
