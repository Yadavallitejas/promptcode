# Unified Grading Migration Checklist

Use this checklist to verify the migration is complete and working correctly.

## Pre-Migration

- [ ] Database backup created
- [ ] `.env` file has `DATABASE_URL` set
- [ ] `.env` file has `GROQ_API_KEY` set
- [ ] Current worker process stopped

## Migration Steps

- [ ] **Step 1:** Applied database migration
  ```bash
  cd packages/db && npx prisma migrate dev --name unified_grading_model
  ```
  
- [ ] **Step 2:** Regenerated Prisma client
  ```bash
  cd packages/db && npx prisma generate
  ```
  
- [ ] **Step 3:** Re-seeded problems
  ```bash
  pnpm db:seed-problems
  ```
  
- [ ] **Step 4:** Ran verification script
  ```bash
  pnpm --filter @promptcode/worker verify:migration
  ```
  Expected: All checks pass ✅

## Testing

- [ ] **Test 1:** Unified grader test passed
  ```bash
  pnpm --filter @promptcode/worker test:grader
  ```
  Expected output:
  - ✅ GOOD_PROMPT scores ≥ 80/100
  - ✅ GARBAGE_PROMPT scores ≤ 20/100
  - ✅ Quality differentiation ≥ 50 points

- [ ] **Test 2:** Injection defense test passed
  ```bash
  pnpm --filter @promptcode/worker test:injection
  ```
  Expected output:
  - ✅ Score forcing detected
  - ✅ Role hijack detected
  - ✅ Boundary break detected
  - ✅ Clean submission passes
  - ✅ End-to-end: injection scores < 30/100
  - ✅ End-to-end: clean scores ≥30 higher

## Database Verification

- [ ] Opened Prisma Studio
  ```bash
  cd packages/db && npx prisma studio
  ```

- [ ] Verified Problem table:
  - [ ] `modelVersion` column exists and is populated
  - [ ] `judgeModelVersion` column exists (nullable)
  - [ ] "structured-invoice-extraction" has correct values

- [ ] Verified Score table (if scores exist):
  - [ ] `finalScore` is INTEGER (0-100 range)
  - [ ] `breakdown` is JSONB with rationale
  - [ ] `targetModel` column exists
  - [ ] `judgeModel` column exists
  - [ ] Old columns removed: `outcomeRaw`, `processRaw`, etc.

## Code Verification

- [ ] Confirmed new files exist:
  - [ ] `apps/worker/src/grader/unified-grader.ts`
  - [ ] `packages/db/prisma/migrations/20260731000000_unified_grading_model/migration.sql`

- [ ] Confirmed modified files:
  - [ ] `packages/db/prisma/schema.prisma` (Problem + Score updated)
  - [ ] `apps/worker/src/jobs/grade-submission.ts` (simplified)

- [ ] Confirmed unchanged files still present:
  - [ ] `apps/worker/src/grader/injection-defense.ts`
  - [ ] `apps/worker/src/grader/model-caller.ts`

## Requirements Met

From the original requirements:

- [ ] ✅ **One score (0-100)**: Every PROMPT submission gets single score from judge model
- [ ] ✅ **judgeModelVersion**: Added to Problem model, defaults to modelVersion if unset
- [ ] ✅ **finalScore is INT 0-100**: Changed in Score model
- [ ] ✅ **Unified path**: No more EXACT_MATCH/FUZZY_MATCH/LLM_JUDGE branching
- [ ] ✅ **Target model call**: Submitted prompt executed with problem.modelVersion
- [ ] ✅ **Format check**: Optional cheap sanity gate for JSON/CSV validation
- [ ] ✅ **Judge model call**: Analyzing model scores with problem + prompt + output + rubric
- [ ] ✅ **Injection defense**: Pre-check still runs, judge ignores instructions in submission
- [ ] ✅ **Score breakdown**: Rationale and details in Score.breakdown JSON
- [ ] ✅ **interactionTrace kept**: Still captured exactly as before
- [ ] ✅ **Injection test**: Still gets flagged, scores near 0 not near 100
- [ ] ✅ **Quality test**: Strong prompt scores ≥50 points higher than bad prompt

## End-to-End Testing

- [ ] Restarted worker process
  ```bash
  cd apps/worker && pnpm dev
  ```

- [ ] Submitted test prompt via API (manual step)
  - [ ] Submission created successfully
  - [ ] Worker picked up job
  - [ ] Grading completed without errors
  - [ ] Score appears in database
  - [ ] Leaderboard updated

- [ ] Checked worker logs for:
  - [ ] `[unified-grader]` entries
  - [ ] `[injection-defense]` entries (if injection detected)
  - [ ] `[grade-submission] Submission ... scored: .../100`

## Documentation

- [ ] Read `GRADING_REFACTOR_SUMMARY.md` for complete understanding
- [ ] Read `MIGRATION_STEPS.md` for detailed instructions
- [ ] Read `apps/worker/UNIFIED_GRADING.md` for implementation details
- [ ] Read `FILE_CHANGES.md` for list of all file changes

## Cleanup (Optional)

- [ ] Moved deprecated files to `_archive/` folder:
  - `apps/worker/src/grader/deterministic-grader.ts`
  - `apps/worker/src/grader/fuzzy-match.ts`
  - `apps/worker/src/grader/llm-judge-grader.ts`
  - `apps/worker/src/grader/process-scorer.ts`
  - `apps/worker/src/jobs/outcome-scorer.ts`
  - `apps/worker/src/jobs/llm-judge.ts`
  - `apps/worker/src/jobs/score-aggregator.ts`
  - `apps/worker/src/jobs/run-sandbox.ts` (for PROMPT track)

## Deployment

- [ ] All tests passing locally
- [ ] Code changes committed to version control
- [ ] Database migration applied to staging environment
- [ ] Worker deployed to staging
- [ ] End-to-end test in staging successful
- [ ] Ready for production deployment

## Troubleshooting

If any step fails, see `MIGRATION_STEPS.md` → "Troubleshooting" section.

Common issues:
- **Environment variables missing**: Check `.env` file
- **Prisma client out of sync**: Run `npx prisma generate`
- **Problems not found in tests**: Run `pnpm db:seed-problems`
- **Migration fails**: Check database connection, ensure no conflicting changes

## Success Criteria

✅ All boxes checked above
✅ Both test suites pass
✅ Verification script passes
✅ End-to-end submission works
✅ Worker logs show unified grader in action

## Notes

Date completed: _______________
Completed by: _______________
Production deployed: _______________

Any issues encountered:
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
