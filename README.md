# promptcode

**Competitive AI Engineering Platform** — solve, evaluate, and compete across **20 AI engineering specializations** with modular deterministic, hybrid, and pinned AI evaluation engines.

See [`docs/PLATFORM_IMPLEMENTATION_PLAN.md`](./docs/PLATFORM_IMPLEMENTATION_PLAN.md) for the full architectural breakdown.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Web & API | Next.js 16 App Router + TypeScript + React 19 |
| Database / ORM | PostgreSQL 16 + Prisma 5 |
| Auth | Clerk (`@clerk/nextjs` + Svix webhooks) |
| Job Queue & Worker | PostgreSQL-backed `Job` queue + Node.js worker (`apps/worker`) |
| Sandbox | Docker (`docker/sandbox/Dockerfile`, `NetworkMode: none`) + dev-only isolated subprocess fallback |
| Monorepo | pnpm workspaces (`apps/web`, `apps/worker`, `packages/db`) |

---

## Evaluation Architecture

Every challenge explicitly configures its `evaluationStrategy` and `evaluatorEngine`:

1. **Strategy A — `DETERMINISTIC` (default)**: Python sandbox harnesses, isolated SQLite execution (`SQL_RUNNER`), math tolerance verification (`MATH_EVAL`), ML/DL metrics (`accuracy`, `F1`, `RMSE`), NLP span F1, CV IoU/NMS, ASR WER/CER & VAD F1, RAG `RRF`/`Recall@K`/citations, simulated tool agents (`AGENT_SIM`), security guardrails, MLOps Dockerfile/PSI checks, Q-Learning & robotics path planning (`RL_ROBOTICS_EVAL`), and recommender `NDCG@K`. Zero LLM calls.
2. **Strategy B — `AI_BASED`**: Selective pinned-model rubric judging for genuinely subjective prompt tasks, with token/cost tracking and honest failure reporting when provider keys are unconfigured.
3. **Strategy C — `HYBRID`**: Live prompt execution against public & hidden test cases + deterministic output/JSON/SQL validation + pre-flight injection defense + optional pinned AI judge.

---

## Local Development

### Prerequisites

- Node.js >= 20
- pnpm >= 9
- Python 3.11+ (for local sandbox dev fallback)
- Docker Desktop (for PostgreSQL and hardened container sandbox)

### Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment
cp .env.example .env
# Fill in: DATABASE_URL, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY
# Optional: GROQ_API_KEY (for AI/hybrid prompt evaluation), ADMIN_CLERK_IDS (comma-separated)

# 3. Start PostgreSQL
docker compose up -d

# 4. Run migrations + generate Prisma client
pnpm --filter @promptcode/db db:migrate:prod
pnpm db:generate

# 5. Seed all 20 domains, 42 challenges, achievements, provider config, and sprint
pnpm db:seed-platform

# 6. Optional: build hardened Docker sandbox image
pnpm sandbox:build

# 7. Start Web app (terminal 1) & Evaluation Worker (terminal 2)
pnpm dev
pnpm dev:worker
```

### Verification Commands

```bash
pnpm typecheck   # Type-check all packages
pnpm test        # Run automated unit & evaluator suites
pnpm build       # Production build across workspace
```
