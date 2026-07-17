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
2. Open **issue groups** — priority (P0–P3), sentiment, media/evidence  
3. **Re-ingest** — **Dupes skipped** climb (idempotency)  
4. Open **DLQ** — forced failure canary; **Reprocess** → recovers  
5. **Live (~30)** or **Dry run 500** — real X data  
6. **Poll stream** — near-realtime pull via `since_id`  
7. **QA triage lab** — priority queue → LLM repro → draft reply → export  
8. **Ops** — X usage, CSAT proxy, pre/post sentiment snapshots, author enrich  

Studios already live on X on launch day; this turns the firehose into triage, priority, and actionable QA.

---

## Project layout

```
fixtures/palworld-1.0.json   # Synthetic Palworld 1.0 posts
src/app/api/                 # JS/TS route handlers
src/lib/pipeline/            # ingest, classify, queries
src/components/WarRoom.tsx   # Live board UI
data/war-room.db             # SQLite (gitignored, created at runtime)
```

### Product surfaces

| Page | URL | Purpose |
|------|-----|---------|
| War room | http://localhost:3000 | Ingest, groups, priority, poll-stream |
| **QA triage lab** | http://localhost:3000/triage | Priority queue, LLM repro, drafts, threads |
| **Ops** | http://localhost:3000/ops | Usage, CSAT, snapshots, author enrich |

### Useful endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/board` | Stats + posts + incidents + DLQ |
| `POST` | `/api/ingest/fixtures` | Body: `{ "reset": true }` optional |
| `POST` | `/api/ingest/live` | Recent Search `{ maxResults?, classify?, clear? }` |
| `POST` | `/api/ingest/poll` | Near-realtime poll (`since_id` cursor) |
| `POST` | `/api/dlq/reprocess` | Body: `{ "id" }` |
| `POST` | `/api/dlq/reprocess-all` | Recover all open DLQ (mock fallback) |
| `GET` | `/api/triage` | Priority-ranked clusters |
| `POST` | `/api/triage/repro` | `{ "groupId", "refresh?" }` → repro guide |
| `POST` | `/api/comms/draft` | Tone-matched reply draft (not posted) |
| `GET` | `/api/conversation?id=` | Conversation expand |
| `POST` | `/api/authors/enrich` | Users lookup → creator flags |
| `GET` | `/api/export` | JSON/CSV incident pack |
| `GET` | `/api/usage` | X project usage |
| `GET` | `/api/ops` | Ops dashboard payload |
| `POST` | `/api/sentiment/snapshot` | Save pre/post-hotfix snapshot |
| `POST` | `/api/feedback` | false_positive / confirmed |

---

## Stack

- **Next.js** (App Router) + **React** + **TypeScript**
- **SQLite** via `better-sqlite3`
- API in **TypeScript** route handlers (no Python/FastAPI)
- Tailwind CSS

---

## Docs

| Doc | Contents |
|-----|----------|
| **[docs/TRIAGE_LAB.md](./docs/TRIAGE_LAB.md)** | Triage lab, sentiment growth, shipped features, roadmap |
| **[docs/BUSINESS_IMPACT.md](./docs/BUSINESS_IMPACT.md)** | API credits vs retention / revenue models |

## Notes

- Fixture posts are **synthetic** for offline development and reliability tests (scripted bug/DLQ/retry cases). They are not real X accounts.
- Live mode uses official **X API v2 Recent Search** when configured; **poll-stream** uses `since_id` for near-realtime without a long-lived filtered stream worker.
- Local-first SQLite app; multi-tenant SaaS remains a later milestone.

---

## License

Proprietary / internal — rights reserved by the project authors unless otherwise stated.
