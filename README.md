# promptcode

> **New here?** Read [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) first — it's the single source of truth for stack decisions, design rules, data model, and phase roadmap.

**LeetCode for AI-native engineering** — a skills-verification and ranking platform for prompt engineering, agent/tool-use engineering, and context engineering. Challenges are scored on **how** you solve the problem (process), not just whether you got the right answer (outcome).

---

## Tech Stack

| Layer | Technology |
|---|---|
| Web | Next.js 15 App Router + TypeScript + Tailwind |
| Database | PostgreSQL 16 + Prisma |
| Auth | Clerk |
| Job Queue | pg-boss (Postgres-backed) |
| Sandbox | Docker via dockerode |
| Deploy (web) | Vercel |
| Deploy (worker) | Fly.io |

---

## Monorepo Structure

```
promptcode/
├── apps/
│   ├── web/          # Next.js 15 — public site + platform UI
│   └── worker/       # Node.js job processor — grading pipeline
└── packages/
    └── db/           # Prisma schema (source of truth) + client
```

---

## Scoring Model

Every submission is graded across two layers:

| Layer | Default Weight | Description |
|---|---|---|
| **Outcome** | 70% | Computable metric — correct output, passing evaluator |
| **Process** | 30% | LLM judge (pinned model) — clarity, efficiency, safety, reasoning |

Weights are tunable per problem via `Problem.outcomeWeightPct` / `Problem.processWeightPct`.

---

## Local Development

### Prerequisites

- Node.js ≥ 20
- pnpm ≥ 9
- Docker Desktop (for Postgres + sandbox)

### Setup

```bash
# 1. Clone + install
git clone ...
cd promptcode
pnpm install

# 2. Configure environment
cp .env.example .env.local
# Fill in: DATABASE_URL, CLERK_*, ANTHROPIC_API_KEY, LLM_JUDGE_MODEL

# 3. Start Postgres
docker compose up -d

# 4. Run migrations + seed
pnpm db:migrate
pnpm db:seed

# 5. Start web app
pnpm dev

# 6. Start worker (separate terminal)
pnpm dev:worker
```

### Useful Commands

```bash
pnpm db:studio     # Open Prisma Studio (DB browser)
pnpm db:generate   # Regenerate Prisma client after schema changes
pnpm typecheck     # Type-check all packages
pnpm build         # Production build (all apps)
```

### Clerk webhook — local dev

User creation is handled by Clerk's `user.created` webhook, not middleware.
Locally, Clerk can't reach `localhost`. Two options:

**Option A — Clerk local dev proxy (recommended)**
```bash
# Install the Clerk CLI and run the dev proxy
npx @clerk/clerk-sdk-node@latest dev --port 3000
# Clerk CLI tunnels webhook events to your local server automatically
```

**Option B — Trigger manually from Clerk Dashboard**
1. Go to [Clerk Dashboard](https://dashboard.clerk.com) → Webhooks
2. Select your endpoint → "Send Example Event"
3. Choose `user.created` and click Send

After either option, you should see a `User` row appear in Prisma Studio.


---

## Non-negotiable Design Rules

1. **Computable outcome score** — every problem evaluator produces a numeric 0–1 score. No subjective grading in Layer A.
2. **Full interaction trace stored** — `Submission.interactionTrace` is append-only and never pruned.
3. **Pinned LLM judge model** — `LLM_JUDGE_MODEL` env var required; worker exits at startup if unset.
4. **Sandboxed execution** — containers run with `NetworkMode: none`, read-only FS, no host mounts.
5. **Tunable score weights** — read from `Problem.outcomeWeightPct` / `processWeightPct`; never hardcoded.

---

## Architecture

```
Browser → Next.js → POST /api/submissions
                         ↓
                   Submission (PENDING) + Job created in Postgres
                         ↓
                   pg-boss worker picks up job
                         ↓
                   ┌─────────────────────────────┐
                   │  grading pipeline           │
                   │  1. run-sandbox (dockerode) │
                   │  2. outcome-scorer          │
                   │  3. llm-judge (pinned model)│
                   │  4. score-aggregator        │
                   └─────────────────────────────┘
                         ↓
                   Submission (SCORED) + Score + LeaderboardEntry
```
