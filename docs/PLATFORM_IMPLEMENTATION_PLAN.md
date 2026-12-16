# Promptcode Platform Expansion Implementation Plan

## 1. Repository Audit Summary

### Original Stack & Architecture
- **Monorepo**: `pnpm` workspaces (`apps/web`, `apps/worker`, `packages/db`) with TypeScript 5.5+.
- **Frontend & API (`apps/web`)**: Next.js 16.2.12 (App Router), React 19.2.4, Tailwind CSS 4 + custom CSS (`app/globals.css`), Clerk authentication (`@clerk/nextjs` v7.12.4 via `proxy.ts`), Zod, Recharts.
- **Worker (`apps/worker`)**: Polling job runner (`src/poller.ts`) querying Postgres `Job` rows every 5s, running `gradeSubmission()` -> `runUnifiedGrader()` -> `callPinnedModel()` (OpenAI SDK -> Groq `https://api.groq.com/openai/v1`). `dockerode` and `_archive/run-sandbox.ts` existed in archive only.
- **Database (`packages/db`)**: PostgreSQL 16 + Prisma 5.19.1 with 7 models (`User`, `Problem`, `GoldenDataset`, `Submission`, `Score`, `LeaderboardEntry`, `Job`) and 4 applied migrations.
- **Existing Content**: 5 seeded challenges (`sql-from-natural-language`, `context-window-compression`, `structured-invoice-extraction`, `ambiguous-instruction-resolution`, `fix-failing-test-suite`), 0 users, 0 submissions.

### Critical Bugs & Gaps Identified
1. **Fake synchronous scoring in Web API**: `POST /api/submissions` bypassed the worker queue completely and assigned scores from prompt word/character length heuristics, immediately marking submissions `SCORED`.
2. **Leaderboard overwrite bug**: `POST /api/submissions` overwrote `LeaderboardEntry.bestFinalScore` even when a newer submission scored lower.
3. **Worker rejections**: `grade-submission.ts` threw on non-`PROMPT` tracks (`AGENT`, `CONTEXT`) and crashed on rubric-only `PROMPT` problems without `GoldenDataset` rows.
4. **Silent LLM fallback & no deterministic prompt verification**: `unified-grader.ts` returned `50` on malformed judge JSON responses, set identical scores across every dataset row, and bypassed deterministic output checks.
5. **Missing documented APIs**: `GET /api/submissions`, `GET /api/submissions/[id]`, and `POST /api/webhooks/clerk` were absent; user creation was ad-hoc on submission.
6. **Hidden test exposure risk & lack of sandbox execution**: Public queries fetched `goldenDatasets` indiscriminately, and sandbox execution for code/SQL/ML/RL was archived and unused.
7. **Lint / test gaps**: `apps/web` `next lint` script failed under Next 16 / ESLint 9 without config; only live-API worker test scripts existed.

## 2. Target Architecture

### Phase 2 — Backward-Compatible Database Expansion (`packages/db`)
- Preserve all existing tables, columns, and records (`User`, `Problem`, `GoldenDataset`, `Submission`, `Score`, `LeaderboardEntry`, `Job`).
- Add `BEGINNER` to `Difficulty` and new enums (`EvaluationStrategy`, `SubmissionType`, `EvaluatorEngineType`, `CompetitionStatus`, `TestVisibility`).
- Add DB-driven taxonomy models: `Domain`, `Subdomain`, `Topic` (supporting all 20 AI engineering specializations).
- Extend `Problem` with domain/subdomain/topic links, `submissionType`, `evaluationStrategy`, `evaluatorEngine`, `evaluatorVersion`, `challengeVersion`, `starterTemplate`, `hints`, `editorial`, `expectedSkills`, `points`, `datasetAssets`, and `ProblemVersion` snapshots.
- Add `TestVisibility` (`PUBLIC` / `HIDDEN`) and `weight` / `explanation` to `GoldenDataset` so hidden test cases never leave the backend.
- Add `SubmissionDraft`, `SubmissionArtifact`, `UserChallengeProgress`, `DomainRating`, `RatingHistory`, `XpEvent`, `Achievement`, `UserAchievement`, `Bookmark`, `Competition`, `CompetitionChallenge`, `CompetitionParticipant`, `EvaluatorProviderConfig`, `ApiUsageRecord`, `EvaluationCache`, and `AuditLog`.

### Phase 3 — Modular Evaluation Router, Sandbox & Cost Control (`packages/evaluator` + `apps/worker`)
- Central `EvaluationRouter` dispatching by `(evaluationStrategy, evaluatorEngine)` to modular evaluators:
  - **Deterministic**: `CODE_RUNNER`, `SQL_RUNNER`, `MATH_EVAL`, `DATA_SCIENCE_EVAL`, `ML_DL_EVAL`, `NLP_EVAL`, `CV_EVAL`, `SPEECH_AUDIO_EVAL`, `RL_ROBOTICS_EVAL`, `SAFETY_SECURITY_EVAL`, `MLOPS_EVAL`, `RESEARCH_EVAL`, `JSON_CONFIG_EVAL`.
  - **Hybrid & AI-Based**: `PROMPT_HYBRID` (executes prompt against test cases + deterministic schema/field/SQL checks + optional pinned AI judge), `CONTEXT_EVAL`, `RAG_EVAL`, `AGENT_SIM` (deterministic simulated tools with permission/recovery checks), `MULTIMODAL_EVAL`, `IMAGE_VIDEO_EVAL`.
- **Sandboxed execution**: Hardened Docker container runner (`NetworkMode: "none"`, `ReadonlyRootfs: true`, dropped caps, non-root user, memory/CPU/PID limits, timeout kill) with `docker/sandbox/Dockerfile`, plus an explicit dev-only isolated subprocess sandbox (stripped env secrets, temp workspace cleanup, timeout termination) when Docker sandbox image is not yet built.
- **Cost & honesty guarantees**: Deterministic evaluation default; safe evaluation cache keyed by `(problemId, challengeVersion, evaluatorVersion, modelVersion, payloadHash)`; per-user quotas and rate limits; `ApiUsageRecord` token/USD cost tracking; zero fabricated scores when providers are unconfigured or fail.

### Phase 4 — Scoring, Ratings, XP & Competitions Services (`packages/db` / shared domain services)
- Separate **XP / Points** (anti-farming positive-delta awards via `UserChallengeProgress` + idempotent `XpEvent`) from **Domain Skill Ratings** (versioned Elo-like rating per domain with repeat-attempt dampening + `RatingHistory`) and **Global Rating** (weighted domain strength + breadth bonus).
- Transaction-safe idempotent persistence on evaluation completion, achievement unlocking, streak updates, and backend-enforced competition scoring.

### Phase 5 — Content Seeding (20 Domains, 40+ Challenges)
- Preserve and upgrade all 5 existing challenges (`structured-invoice-extraction`, `ambiguous-instruction-resolution`, `sql-from-natural-language`, `context-window-compression`, `fix-failing-test-suite`).
- Seed all 20 AI engineering domains, subdomains, topics, achievements, default evaluator provider config (referencing env var names only, never storing keys), sample competition, and at least 2 real, evaluatable challenges per domain (40+ total challenges) with both public and hidden test cases.

### Phase 6–8 — Web APIs & Competitive Platform UI (`apps/web`)
- Real async submission intake (`POST /api/submissions` -> `PENDING` + `Job`), sample test run queue, live status polling (`GET /api/submissions/[id]`), draft saving, safe artifact upload, Clerk webhook sync, bookmarks, profile settings, and OpenAPI docs (`/api/docs`, `/api-docs`).
- Dedicated pages: `/domains`, `/domains/[slug]`, `/problems` (server-filtered/paginated discovery), `/problems/[slug]` (dynamic split-pane IDE workspace adapting to every `SubmissionType`), `/dashboard`, `/leaderboard`, `/u/[handle]`, `/competitions`, `/competitions/[slug]`, and RBAC-protected `/admin`.

### Phase 9 — Verification & Automated Testing
- Automated unit & integration tests across evaluators, injection defense, sandbox isolation, hidden-test confidentiality, XP/rating math, competition timing, and API security/RBAC.
- Run database migrations, seeders, typecheck, automated test suite, and Next.js production build.
