# File Changes: Unified Grading Refactor

## New Files Created

### Core Implementation
- ✅ `apps/worker/src/grader/unified-grader.ts` — Single unified grading path for PROMPT track

### Database Migration
- ✅ `packages/db/prisma/migrations/20260731000000_unified_grading_model/migration.sql` — Schema migration

### Scripts & Testing
- ✅ `apps/worker/scripts/verify-migration.ts` — Migration verification script

### Documentation
- ✅ `apps/worker/UNIFIED_GRADING.md` — Detailed implementation documentation
- ✅ `GRADING_REFACTOR_SUMMARY.md` — Complete refactor summary
- ✅ `MIGRATION_STEPS.md` — Step-by-step migration guide
- ✅ `FILE_CHANGES.md` — This file

## Modified Files

### Schema & Data
- ✅ `packages/db/prisma/schema.prisma`
  - Problem: Added `modelVersion`, `judgeModelVersion`
  - Score: Changed to unified model (finalScore INT 0-100, breakdown JSON, targetModel)

- ✅ `packages/db/scripts/seed-problems.ts`
  - Updated invoice extraction problem with model versions
  - Updated ambiguous instruction problem with model versions
  - Removed deprecated evaluatorConfig
  - Updated rubrics to 0-100 scale

### Worker Core
- ✅ `apps/worker/src/jobs/grade-submission.ts`
  - Simplified to use unified grader
  - Removed sandbox/outcome-scorer/process-judge branching
  - Direct score persistence and leaderboard update

### Tests
- ✅ `apps/worker/scripts/test-grader.ts`
  - Updated to test unified grader
  - Changed expectations: ≥80/100 for good, ≤20/100 for garbage
  - Added quality differentiation test (≥50 point gap)

- ✅ `apps/worker/scripts/test-injection.ts`
  - Updated score references (100 instead of 1.0)
  - Added end-to-end injection test (Test 5)
  - Tests injection attempt scores <30, clean scores ≥30 higher

### Configuration
- ✅ `apps/worker/package.json`
  - Added `verify:migration` script

## Deprecated Files (No Longer Used)

These files are kept for reference but are NO LONGER USED in the unified grading flow:

### Graders
- ❌ `apps/worker/src/grader/deterministic-grader.ts` — Branching logic (EXACT_MATCH/FUZZY_MATCH/LLM_JUDGE) removed
- ❌ `apps/worker/src/grader/fuzzy-match.ts` — String similarity scoring moved to judge model
- ❌ `apps/worker/src/grader/llm-judge-grader.ts` — Replaced by unified-grader.ts
- ❌ `apps/worker/src/grader/process-scorer.ts` — Process judging deferred to Phase 2

### Job Orchestrators
- ❌ `apps/worker/src/jobs/outcome-scorer.ts` — Outcome scoring now in unified grader
- ❌ `apps/worker/src/jobs/llm-judge.ts` — Process judging deferred to Phase 2
- ❌ `apps/worker/src/jobs/score-aggregator.ts` — Aggregation logic inline in grade-submission.ts
- ❌ `apps/worker/src/jobs/run-sandbox.ts` — Not used for PROMPT track

**Recommendation:** These files can be moved to an `_archive/` folder or deleted after confirming the new system works.

## Files Kept Unchanged

These files remain in use with NO CHANGES:

### Security & Infrastructure
- ✅ `apps/worker/src/grader/injection-defense.ts` — Unchanged, critical security layer
- ✅ `apps/worker/src/grader/model-caller.ts` — Unchanged, still used by unified grader

### Other Worker Files
- ✅ `apps/worker/src/index.ts` — Worker entry point (unchanged)
- ✅ `apps/worker/src/poller.ts` — Job poller (unchanged)

### Database Seed
- ✅ `packages/db/prisma/seed.ts` — Main seed file (unchanged, but seed-problems.ts updated)

## Summary

```
Created:    9 files (1 implementation, 1 migration, 1 script, 4 docs, 1 doc index, 1 package.json change)
Modified:   6 files (schema, seed, orchestrator, 2 tests, package.json)
Deprecated: 8 files (graders, scorers, aggregators)
Unchanged:  2 files (injection-defense, model-caller)
```

## Migration Commands

See `MIGRATION_STEPS.md` for detailed instructions. Quick reference:

```bash
# 1. Apply migration
cd packages/db && npx prisma migrate dev --name unified_grading_model

# 2. Regenerate client
cd packages/db && npx prisma generate

# 3. Re-seed problems
pnpm db:seed-problems

# 4. Verify migration
pnpm --filter @promptcode/worker verify:migration

# 5. Run tests
pnpm --filter @promptcode/worker test:grader
pnpm --filter @promptcode/worker test:injection
```

## Rollback

If needed, rollback with:

```bash
cd packages/db
npx prisma migrate resolve --rolled-back 20260731000000_unified_grading_model
# Then restore database from backup
```

## Next Steps

1. ✅ Complete migration using steps above
2. ✅ Run verification script
3. ✅ Run both test suites
4. Deploy worker with new code
5. Test end-to-end with a real submission
6. Monitor logs for `[unified-grader]` and `[injection-defense]` entries
7. (Optional) Move deprecated files to `_archive/` folder
8. (Optional) Update display layer to show Score.finalScore directly (0-100)

## Questions?

- Implementation details: See `apps/worker/UNIFIED_GRADING.md`
- Complete summary: See `GRADING_REFACTOR_SUMMARY.md`
- Migration steps: See `MIGRATION_STEPS.md`
