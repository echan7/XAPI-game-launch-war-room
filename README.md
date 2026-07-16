# Palworld 1.0 War Room

**Game-launch war room** for live ops on the **X API**.

Capture the tweet storm around **Palworld 1.0**, triage posts into actionable lanes, and auto-structure bug reports into **incident cards** — with reliability patterns built in:

| Pattern | How it shows up |
|--------|------------------|
| **Idempotency** | `tweet_id` is the key — re-ingest skips duplicates |
| **Retry** | Classifier retries (up to 3) before giving up |
| **DLQ** | Failed classifications land in a dead-letter queue; **Reprocess** from the UI |

Built to run **fully offline** on fixtures (no API keys). Optional **live X Recent Search** and **LLM classification** when you add keys.

---

## Quick start

```bash
# Node 20+ recommended
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

1. Click **Load fixtures** (or **Reset + load**)
2. Inspect **incident cards**, **triage lanes**, and **DLQ**
3. Click **Re-ingest (idempotency)** — same tweet IDs → duplicates skipped
4. **Reprocess** the DLQ canary item

No keys required for the above.

---

## What this showcases

### Pipeline

```
fixtures | X Recent Search
        ↓
   normalize tweet
        ↓
   idempotent insert (tweet_id)
        ↓
   classify (mock | optional LLM)
        ↓
   success → board / incident card
   fail    → retry → DLQ
```

### Categories

- `bug_report` → **incident card** (platform + severity extracted)
- `sentiment`
- `feature_request`
- `creator_content`

### Hybrid ingest

| Mode | Credits / keys | Use |
|------|----------------|-----|
| **Fixture replay** (default) | None | Local dev, tests, offline dry runs |
| **Live pull** (button) | `X_BEARER_TOKEN` + X API credits | Real Palworld 1.0 / update noise |

### Hybrid classifier

| Mode | Env | Behavior |
|------|-----|----------|
| `mock` | `CLASSIFIER_MODE=mock` | Always local heuristics |
| `auto` (default) | key optional | LLM if key present, else mock |
| `live` | key required | LLM only |

---

## Optional configuration

```bash
cp .env.example .env
```

| Variable | Purpose |
|----------|---------|
| `CLASSIFIER_MODE` | `mock` \| `auto` \| `live` |
| `XAI_API_KEY` or `LLM_API_KEY` | Optional real classification |
| `LLM_BASE_URL` / `LLM_MODEL` | OpenAI-compatible endpoint (default xAI) |
| `LLM_MAX_PER_RUN` | Cap LLM calls (default 25) |
| `X_BEARER_TOKEN` | Optional live Recent Search |
| `X_SEARCH_QUERY` | Default targets Palworld 1.0 / update language |
| `X_MAX_RESULTS` | Cap live pull (default 25) |

**Never commit `.env`.** Keys stay local.

---

## Walkthrough (~5 minutes)

1. **Reset + load** — Palworld 1.0 fixture storm fills the board  
2. Open a **critical** incident (e.g. save wipe / crash) — platform + severity  
3. **Re-ingest** — **Dupes skipped** climb (idempotency)  
4. Open **DLQ** — forced failure canary; **Reprocess** → recovers  
5. (Optional) **Live pull** — same pipeline, `source: x_api` badges  
6. **QA triage lab** — pick a cluster → LLM reproduction pack  

Studios already live on X on launch day; this turns the firehose into triage and actionable QA.

---

## Project layout

```
fixtures/palworld-1.0.json   # Synthetic Palworld 1.0 posts
src/app/api/                 # JS/TS route handlers
src/lib/pipeline/            # ingest, classify, queries
src/components/WarRoom.tsx   # Live board UI
data/war-room.db             # SQLite (gitignored, created at runtime)
```

### QA triage lab

Open **[http://localhost:3000/triage](http://localhost:3000/triage)** (or **QA triage lab** from the war room).

- Lists **high-signal** bug clusters from X aggregation  
- Generates an **LLM reproduction guide** (steps, expected/actual, debug questions)  
- Cached per cluster; **Regen with LLM** to refresh  

### Useful endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/board` | Stats + posts + incidents + DLQ |
| `POST` | `/api/ingest/fixtures` | Body: `{ "reset": true }` optional |
| `POST` | `/api/ingest/live` | X Recent Search. Body: `{ maxResults?, classify?, clear? }` (e.g. 30 live, 500 dry run) |
| `POST` | `/api/dlq/reprocess` | Body: `{ "id": "<dlq id>" }` |
| `GET` | `/api/triage` | High-signal clusters for QA lab |
| `POST` | `/api/triage/repro` | Body: `{ "groupId", "refresh?" }` → repro guide |

---

## Stack

- **Next.js** (App Router) + **React** + **TypeScript**
- **SQLite** via `better-sqlite3`
- API in **TypeScript** route handlers (no Python/FastAPI)
- Tailwind CSS

---

## Business impact (API credits → retention / revenue)

See **[docs/BUSINESS_IMPACT.md](./docs/BUSINESS_IMPACT.md)** for:

- Measured X API usage from early development  
- Illustrative ROI (launch P0 → retention → revenue)  
- Why X credits can **support studio revenue** and sustained API adoption  

## Triage Lab growth (sentiment → product scale)

See **[docs/TRIAGE_LAB.md](./docs/TRIAGE_LAB.md)** for:

- How the QA Triage Lab works today  
- Growth roadmap powered by **tweet sentiment** (priority, lifecycle, segments)  
- How better triage drives multi-title adoption and X API usage  

## Notes

- Fixture posts are **synthetic** for offline development and reliability tests (scripted bug/DLQ/retry cases). They are not real X accounts.
- Live mode uses official **X API v2 Recent Search** when configured.
- v1 is a focused live-ops + QA triage app (local-first); multi-tenant SaaS is a later milestone—see roadmap in docs.

---

## License

Proprietary / internal — rights reserved by the project authors unless otherwise stated.
