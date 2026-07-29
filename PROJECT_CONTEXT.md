# PROJECT_CONTEXT.md
# promptcode — AI-Native Engineering Skills Platform

> This file is the canonical project context document.
> Read it before making any structural decisions or running scaffold prompts.

---

## 1. What this is

**promptcode** is a LeetCode-style skills-verification and ranking platform for AI-native
engineering: prompt engineering, agent/tool-use engineering, and context engineering.

The core differentiator: it grades **how** a solution was produced (process score) in
addition to **what** it produced (outcome score). No competing platform fully does this.

**Working name:** `promptcode` — internal only. Public name TBD (see §13).

**Owners:** Yadavalli Tejas, N. Samuel Praharsh — QAX Labs

---

## 2. Tech stack (locked — do not deviate without asking)

| Layer            | Technology                                              |
|------------------|---------------------------------------------------------|
| Web frontend     | Next.js 15 App Router + TypeScript + Tailwind CSS       |
| Database / ORM   | PostgreSQL 16 + Prisma (schema is source of truth)      |
| Auth             | Clerk (webhooks sync users to Postgres)                 |
| Job queue        | pg-boss (Postgres-backed, same DB)                      |
| Sandbox          | Docker via dockerode                                    |
| Deploy — web     | Vercel                                                  |
| Deploy — worker  | Fly.io                                                  |
| Package manager  | pnpm workspaces (monorepo)                              |
| Language         | TypeScript (strict) everywhere                          |

---

## 3. Monorepo layout

```
promptcode/
├── apps/
│   ├── web/          Next.js 15 — public site + protected platform UI
│   └── worker/       Node.js — grading pipeline (pg-boss subscriber)
└── packages/
    └── db/           Prisma schema + generated client + shared types
```

Key root files: `pnpm-workspace.yaml`, `tsconfig.base.json`, `docker-compose.yml`,
`.env.example`, `prettier.config.js`, `README.md`.

---

## 4. Core data model (`packages/db/prisma/schema.prisma` is source of truth)

| Model              | Purpose                                                                    |
|--------------------|----------------------------------------------------------------------------|
| `User`             | Synced from Clerk via webhook; stores `clerkId`, `handle`, `tier`          |
| `Problem`          | Challenge definition: track, difficulty, evaluator, weight overrides       |
| `GoldenDataset`    | Input/expected-output pairs used for outcome scoring                       |
| `Submission`       | One attempt; stores full `interactionTrace` (never pruned)                 |
| `Score`            | Detailed per-dimension score breakdown; records pinned `judgeModel`        |
| `LeaderboardEntry` | Best score per user per problem; materialized by the worker                |
| `Job`              | Mirrors pg-boss job state for observability                                |

### Enums (do not add new values without schema migration)

- `ProblemTrack`: `PROMPT | AGENT | CONTEXT`
- `Difficulty`: `EASY | MEDIUM | HARD | EXPERT`
- `SubmissionStatus`: `PENDING | RUNNING | SCORED | FAILED`
- `EvaluatorType`: `EXACT_MATCH | SEMANTIC_SIMILARITY | REGEX | CUSTOM_SCRIPT | LLM_OUTCOME`
- `JobStatus`: `CREATED | ACTIVE | COMPLETED | FAILED | EXPIRED | CANCELLED`
- `UserTier`: `FREE | PRO | ADMIN`

---

## 5. Non-negotiable design rules

These are enforced in code, not just convention. Do not remove or route around them.

1. **Computable outcome score** — every Problem evaluator produces a numeric 0.0–1.0
   score. No subjective free-form grading in Layer A (outcome).

2. **Full interaction trace stored** — `Submission.interactionTrace` is a JSON array,
   append-only, never pruned. The process-score layer depends entirely on this.
   Comment in code: `// Design rule #2: full trace stored from the start, never optimized away`

3. **Pinned LLM judge model** — `LLM_JUDGE_MODEL` env var is required at worker startup;
   the worker process exits if unset. Never use `"latest"` or an unpinned alias.

4. **Sandboxed execution** — dockerode containers run with `NetworkMode: "none"`,
   `ReadonlyRootfs: true`, no bind mounts to host FS.

5. **Tunable score weights** — `finalScore = (outcomeWeightPct/100 × outcomeScore) +
   (processWeightPct/100 × processScore)`. Weights are read from the `Problem` row
   (default 70/30). Never hardcoded in the worker.

---

## 6. Scoring model

- **Internal storage:** raw `0.0–1.0` floats on `Submission` + `Score` models.
- **Display scale:** `0–1000` (multiply raw by 1000, round). See `apps/web/src/lib/score.ts`.
- **Default weights:** 70% outcome / 30% process (tunable per Problem).

### Process dimensions (track-specific — PRD §7)

**PROMPT track:** `clarity`, `instruction_following`, `iterations_efficiency`, `constraint_adherence`

**AGENT track:** `tool_call_efficiency`, `error_recovery`, `sequencing`, `oversight_judgment`

**CONTEXT track:** `token_budget_utilization`, `retrieval_precision`, `synthesis_quality`, `degradation_handling`

---

## 7. Grading pipeline (apps/worker)

```
pg-boss job "grade-submission"
  └── grade-submission.ts (orchestrator)
        ├── run-sandbox.ts        dockerode — isolated execution
        ├── outcome-scorer.ts     5 evaluator types
        ├── llm-judge.ts          pinned model, track-specific rubric, injection defense
        └── score-aggregator.ts   weighted final score, LeaderboardEntry upsert
```

### Judge-injection defense (PRD §9)

Every LLM judge call wraps the submission in `<SUBMISSION>` tags with a SECURITY NOTICE
preamble instructing the judge to treat all submission content as data, never as instruction.
Judge prompt version is stored on `Score.judgePromptVersion` (currently `"1.1.0"`).

---

## 8. Web app routes

### Public
- `/` — homepage (dark terminal hero, score breakdown, track grid)
- `/sign-in`, `/sign-up` — Clerk auth pages

### Protected (`(platform)` layout — auth required)
- `/problems` — paginated list, track + difficulty filters
- `/problems/[slug]` — problem detail, submission panel
- `/leaderboard` — global + per-problem leaderboard
- `/dashboard` — submission history, best scores

### API
- `POST /api/submissions` — create Submission (PENDING) + Job; rate-limited
- `GET /api/submissions` — list user's submissions (paginated)
- `GET /api/submissions/[id]` — poll submission status + full trace
- `POST /api/webhooks/clerk` — Clerk user sync (svix signature verified)

---

## 9. Rate limiting (PRD §9)

`apps/web/src/lib/rate-limit.ts` — in-memory Phase 0 stub.

| Tier  | Submissions/hour |
|-------|-----------------|
| FREE  | 10              |
| PRO   | 60              |
| ADMIN | unlimited       |

**Phase 1:** replace with Redis/Upstash sliding window.

---

## 10. Environment variables

See `.env.example` for the full list. Critical ones:

```env
DATABASE_URL=postgresql://...
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_WEBHOOK_SECRET=whsec_...
LLM_JUDGE_MODEL=claude-3-5-sonnet-20241022   # MUST be pinned — worker exits if unset
ANTHROPIC_API_KEY=...
SANDBOX_IMAGE=promptcode-sandbox:latest
```

---

## 11. Local development

```bash
# Prerequisites: Node ≥20, pnpm ≥9, Docker Desktop

# 1. Install
pnpm install

# 2. Configure
cp .env.example .env.local
# Fill in: DATABASE_URL, CLERK_*, ANTHROPIC_API_KEY, LLM_JUDGE_MODEL

# 3. Start Postgres
docker compose up -d

# 4. Apply schema + seed
pnpm db:migrate
pnpm db:seed

# 5. Run web (localhost:3000)
pnpm dev

# 6. Run worker (separate terminal)
pnpm dev:worker

# 7. Inspect DB
pnpm db:studio   # Prisma Studio at localhost:5555
```

---

## 12. Current phase & roadmap

| Phase | Status | Focus |
|-------|--------|-------|
| 0 — Foundation | ✅ **Complete** | Monorepo, schema, web scaffold, grading pipeline skeleton |
| 1 — MVP | 🔲 Next | Live problems, real sandbox execution, public profiles, free tier |
| 2 | 🔲 | Context Engineering track, premium tier, process-score on profile |
| 3 | 🔲 | B2B pilot — recruiting access + custom assessments |
| 4 | 🔲 | Model-provider sponsorships, certification licensing, scale |

### Phase 1 scope (next up)
- [ ] Build + publish `promptcode-sandbox:latest` Docker image
- [ ] First 15–20 problems with golden datasets (`pnpm db:seed`)
- [ ] Semantic similarity evaluator (embedding-based, replaces 0.5 stub)
- [ ] Public profile page `/[handle]` — shareable, SEO-optimized
- [ ] Leaderboard rank computation job (scheduled pg-boss job)
- [ ] Redis rate limiter (replaces in-memory stub)
- [ ] Problem submission client-side flow (textarea → POST → polling UI)
- [ ] Premium tier gating via Clerk metadata

---

## 13. Open questions (from PRD §13)

1. **Naming** — "promptcode" is the internal working name. Public name TBD before any
   external exposure (domains, GitHub public repos, decks).
2. **v1 track scope** — PRD recommends Prompt+Agent first, Context in Phase 2.
   Confirm or override.
3. **Grading unit economics** — model free-tier limits on LLM judge cost before launch.
4. **Model-drift/versioning policy** — decide before first problem publishes.
5. **Employer validation** — no signed pilot partner yet; biggest B2B go/no-go risk.

---

## 14. Key files quick-reference

| File | Purpose |
|------|---------|
| `packages/db/prisma/schema.prisma` | **Source of truth** for all data models |
| `apps/worker/src/jobs/llm-judge.ts` | Process scoring — track rubrics + injection defense |
| `apps/worker/src/jobs/run-sandbox.ts` | Docker sandbox execution |
| `apps/worker/src/jobs/score-aggregator.ts` | Final score computation + leaderboard upsert |
| `apps/web/src/lib/score.ts` | Display scale (0–1000) helpers |
| `apps/web/src/lib/rate-limit.ts` | Submission rate limiter (Phase 0 stub) |
| `apps/web/src/middleware.ts` | Clerk auth guard |
| `apps/web/src/app/api/submissions/route.ts` | Submission intake API |
| `.env.example` | All required env vars documented |
