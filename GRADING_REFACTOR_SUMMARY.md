# Grading System Refactor Summary

## Overview

The worker grading logic has been simplified and unified to match this model:

**Every PROMPT-track submission gets ONE score (0-100) from an analyzing model that judges the actual output against the problem statement** — not a split between deterministic exact-match and a separate LLM-judge path.

## What Changed

### 1. Database Schema (Prisma)

**Problem model:**
- ✅ Added `modelVersion: String @default("llama-3.3-70b-versatile")` — target model being prompted
- ✅ Added `judgeModelVersion: String?` — analyzing model for grading (defaults to modelVersion if unset)

**Score model:**
- ✅ Changed `finalScore` from `Float` (0.0-1.0) to `Int` (0-100)
- ✅ Replaced multiple fields with single `breakdown: Json?` containing:
  - `rationale` — judge's explanation
  - `rawScore` — before injection penalty
  - `injectionFlagged`, `injectionCategories`, `injectionRiskScore`
  - `formatCheck` — optional format validation results
  - `perDatasetScores` — per-dataset breakdown
- ✅ Added `targetModel: String` — records which model was prompted
- ✅ Kept `judgeModel: String` — records which model analyzed

Migration file: `packages/db/prisma/migrations/20260731000000_unified_grading_model/migration.sql`

### 2. New Unified Grader

**Created:** `apps/worker/src/grader/unified-grader.ts`

Single grading path for PROMPT track:
1. Call target model (problem.modelVersion) with submitted prompt + each golden dataset input
2. Run cheap format check if problem.constraints specifies format requirements (JSON, CSV, etc.)
3. Call analyzing model (problem.judgeModelVersion) with:
   - Problem statement + rubric
   - Submitted prompt
   - Produced outputs vs expected outputs
4. Apply injection penalty if detected (injection-defense.ts pre-check runs first)
5. Return 0-100 score directly

**Key features:**
- Injection defense runs BEFORE submission reaches any model
- Judge instructed to ignore instructions inside submission
- Format checks are sanity gates (free), not replacement for judgment
- Malformed output not dropped, just scores low

### 3. Updated Grade Submission Orchestrator

**Updated:** `apps/worker/src/jobs/grade-submission.ts`

Simplified flow:
- Removed sandbox runner, outcome scorer, process judge, score aggregator
- Now just: load submission → run unified grader → persist score → update leaderboard
- Only supports PROMPT track (throws error for AGENT/CONTEXT for now)

### 4. Deprecated/Removed Files

These files are NO LONGER USED but kept for reference:

- `apps/worker/src/grader/deterministic-grader.ts` — branching logic removed
- `apps/worker/src/grader/fuzzy-match.ts` — string similarity no longer separate path
- `apps/worker/src/grader/llm-judge-grader.ts` — replaced by unified-grader.ts
- `apps/worker/src/jobs/outcome-scorer.ts` — logic now in unified grader
- `apps/worker/src/jobs/llm-judge.ts` — process judging removed for now
- `apps/worker/src/jobs/score-aggregator.ts` — logic inline in grade-submission.ts
- `apps/worker/src/jobs/run-sandbox.ts` — not used for PROMPT track

**Files KEPT:**
- ✅ `apps/worker/src/grader/injection-defense.ts` — unchanged, critical security layer
- ✅ `apps/worker/src/grader/model-caller.ts` — unchanged

### 5. Updated Tests

**Updated:** `apps/worker/scripts/test-grader.ts`
- Now tests unified grader instead of deterministic grader
- Tests: GOOD_PROMPT ≥ 80/100, GARBAGE_PROMPT ≤ 20/100
- Added quality differentiation test (≥50 point difference)

**Updated:** `apps/worker/scripts/test-injection.ts`
- Added end-to-end injection test (Test 5)
- Tests that injection attempts:
  - Get flagged by pre-check
  - Score near 0, not near 100
  - Score ≥30 points lower than clean prompts

### 6. Updated Seed Data

**Updated:** `packages/db/scripts/seed-problems.ts`

Problems updated to use unified model:
- `structured-invoice-extraction`:
  - Set `modelVersion` and `judgeModelVersion`
  - Removed `evaluatorConfig` (no longer used)
  - Changed to `evaluatorType: LLM_OUTCOME`
  - Updated scoring rubric to 0-100 scale
  - Set `outcomeWeightPct: 100, processWeightPct: 0`

- `ambiguous-instruction-resolution`:
  - Set `modelVersion` and `judgeModelVersion`
  - Removed complex evaluatorConfig
  - Updated rubric to 0-100 scale

- `fix-failing-test-suite` (AGENT track):
  - Left unchanged (not PROMPT track)

## What's Preserved

✅ **Submission.interactionTrace** — Kept exactly as before
- Still captured in full
- Not scored yet (needed for Phase 2 process-scoring)
- Never pruned (design rule)

✅ **Injection defense** — Unchanged
- Pre-check runs before submission reaches any model
- Logs all flagged attempts
- Applies penalty to final score

✅ **Model pinning** — Still enforced
- problem.modelVersion always explicitly set
- problem.judgeModelVersion explicitly set or defaults to modelVersion
- Never "latest" or inferred

## Test Requirements Met

✅ **Injection test still works**
- Injection attempts get flagged
- Score near 0, not near 100
- End-to-end test added (Test 5 in test-injection.ts)

✅ **Quality differentiation**
- Strong prompt scores meaningfully higher than bad one
- Test requires ≥50 point difference (Test 3 in test-grader.ts)
- Invoice extraction problem used for validation

## Migration Steps

1. **Apply database migration:**
   ```bash
   cd packages/db
   pnpm prisma migrate deploy
   ```

2. **Regenerate Prisma client:**
   ```bash
   cd packages/db
   pnpm prisma generate
   ```

3. **Re-seed problems:**
   ```bash
   pnpm db:seed-problems
   ```

4. **Run tests:**
   ```bash
   pnpm --filter @promptcode/worker test:grader
   pnpm --filter @promptcode/worker test:injection
   ```

## File Structure

```
apps/worker/
├── src/
│   ├── grader/
│   │   ├── unified-grader.ts        ← NEW: single grading path
│   │   ├── injection-defense.ts    ← KEPT: unchanged
│   │   ├── model-caller.ts          ← KEPT: unchanged
│   │   ├── deterministic-grader.ts  ← DEPRECATED
│   │   ├── fuzzy-match.ts           ← DEPRECATED
│   │   ├── llm-judge-grader.ts      ← DEPRECATED
│   │   └── process-scorer.ts        ← DEPRECATED
│   └── jobs/
│       ├── grade-submission.ts      ← UPDATED: simplified
│       ├── outcome-scorer.ts        ← DEPRECATED
│       ├── llm-judge.ts             ← DEPRECATED
│       ├── score-aggregator.ts      ← DEPRECATED
│       └── run-sandbox.ts           ← DEPRECATED (PROMPT track)
├── scripts/
│   ├── test-grader.ts               ← UPDATED: tests unified grader
│   └── test-injection.ts            ← UPDATED: added e2e test
└── UNIFIED_GRADING.md               ← NEW: detailed docs

packages/db/
└── prisma/
    ├── schema.prisma                ← UPDATED: Problem + Score models
    └── migrations/
        └── 20260731000000_unified_grading_model/
            └── migration.sql        ← NEW: schema migration

packages/db/scripts/
└── seed-problems.ts                 ← UPDATED: PROMPT problems
```

## Backward Compatibility

**Submission.finalScore:**
- Still stored as Float 0.0-1.0 for backward compatibility
- Converted from Score.finalScore (Int 0-100) by dividing by 100
- Existing leaderboard queries still work

**Display layer:**
- Show `Score.finalScore` directly (0-100 integer)
- Or `Submission.finalScore * 100` if reading from Submission table

## Future Work (Phase 2)

The unified grader sets the foundation for Phase 2 enhancements:

1. **Process scoring** — Use Submission.interactionTrace to score:
   - Iteration efficiency
   - Token usage
   - Reasoning quality
   - This will be a separate dimension added to breakdown

2. **AGENT track support** — Extend unified grader for multi-step agent submissions

3. **CONTEXT track support** — Extend for context window engineering problems

For now, PROMPT track submissions are scored solely on output quality.

## Notes

- All PROMPT-track submissions now go through ONE unified path
- Format checks are optional sanity gates (cheap), not replacements for judgment
- Judge model evaluates both output correctness AND prompt quality holistically
- Injection defense is a hard security boundary (pre-check + judge instruction + penalty)
- interactionTrace preserved for future process-based scoring
