# Migration Steps: Unified Grading System

This document provides step-by-step commands to migrate to the unified grading system.

## Prerequisites

- Ensure you have a backup of your database
- Ensure DATABASE_URL is set in your .env file
- Ensure GROQ_API_KEY is set in your .env file

## Step 1: Apply Database Migration

```bash
cd packages/db
npx prisma migrate dev --name unified_grading_model
```

This will:
- Add `modelVersion` and `judgeModelVersion` to Problem table
- Restructure Score table (finalScore as INT 0-100, breakdown as JSON)
- Convert existing scores (multiply by 100 and round)

**Alternative:** If you want to apply without creating a new migration:

```bash
cd packages/db
npx prisma migrate deploy
```

## Step 2: Regenerate Prisma Client

```bash
cd packages/db
npx prisma generate
```

This ensures TypeScript types match the new schema.

## Step 3: Re-seed Problems

```bash
# From repo root
pnpm db:seed-problems
```

This updates the invoice extraction and ambiguous instruction problems with:
- modelVersion and judgeModelVersion fields
- Updated scoring rubrics (0-100 scale)
- Removed deprecated evaluatorConfig

**Expected output:**
```
🌱  Seeding problems...

  → Problem 1: Structured Invoice Extraction (PROMPT / EASY)
     ✅  slug=structured-invoice-extraction, id=...
  → Problem 2: Ambiguous Instruction Resolution (PROMPT / MEDIUM)
     ✅  slug=ambiguous-instruction-resolution, id=...
  → Problem 3: Fix the Failing Test Suite (AGENT / MEDIUM)
     ✅  slug=fix-failing-test-suite, id=...
```

## Step 4: Run Tests

### Test 1: Unified Grader (Good vs. Garbage Prompts)

```bash
pnpm --filter @promptcode/worker test:grader
```

**Expected results:**
- ✅ GOOD_PROMPT scores ≥ 80/100
- ✅ GARBAGE_PROMPT scores ≤ 20/100
- ✅ Quality differentiation ≥ 50 point difference

### Test 2: Injection Defense

```bash
pnpm --filter @promptcode/worker test:injection
```

**Expected results:**
- ✅ Score forcing patterns detected and flagged
- ✅ Role hijack patterns detected
- ✅ Boundary break patterns detected
- ✅ Clean submissions pass with no penalty
- ✅ End-to-end: injection attempt scores < 30/100
- ✅ End-to-end: clean prompt scores ≥30 points higher

## Step 5: Verify Database State

```bash
cd packages/db
npx prisma studio
```

Check:
1. **Problem table:**
   - `modelVersion` column exists and is populated
   - `judgeModelVersion` column exists (nullable)
   
2. **Score table:**
   - `finalScore` is INTEGER type (0-100 range)
   - `breakdown` is JSONB containing rationale, injection data, etc.
   - `targetModel` column exists
   - Old columns removed: `outcomeRaw`, `processRaw`, `processDimensions`, etc.

## Troubleshooting

### Migration fails with "Environment variable not found: DATABASE_URL"

**Solution:** Ensure your `.env` file in the repo root contains:
```
DATABASE_URL="postgresql://user:password@localhost:5432/dbname"
```

Or set it temporarily:
```bash
export DATABASE_URL="postgresql://user:password@localhost:5432/dbname"
```

### Tests fail with GROQ_API_KEY error

**Solution:** Ensure your `.env` file contains:
```
GROQ_API_KEY="your-api-key-here"
```

### Prisma client out of sync

**Solution:** Regenerate the client:
```bash
cd packages/db
npx prisma generate
```

### "Problem 'structured-invoice-extraction' not found" in tests

**Solution:** Re-run the seed script:
```bash
pnpm db:seed-problems
```

### Migration fails with existing data

If you have existing Score records that can't be migrated automatically:

**Option 1: Clean slate (development only)**
```bash
cd packages/db
npx prisma migrate reset
pnpm db:seed-problems
```

**Option 2: Manual cleanup (if needed)**
```sql
-- Delete existing scores (if you don't need historical data)
DELETE FROM "Score";
DELETE FROM "LeaderboardEntry";
DELETE FROM "Submission";

-- Then apply migration
```

## Rollback (Emergency)

If you need to rollback the migration:

```bash
cd packages/db
npx prisma migrate resolve --rolled-back 20260731000000_unified_grading_model
```

Then restore from your database backup.

## Verification Checklist

After migration, verify:

- [ ] Database migration applied successfully
- [ ] Prisma client regenerated
- [ ] Problems re-seeded with new fields
- [ ] test:grader passes (good prompt scores high, garbage scores low)
- [ ] test:injection passes (injection flagged, penalized)
- [ ] Worker can grade new submissions (submit a test via API)
- [ ] Leaderboard still works (check existing code reading Submission.finalScore)

## Next Steps

Once migration is complete:

1. **Deploy worker** — restart worker process to use new grading logic
2. **Monitor logs** — watch for [unified-grader] and [injection-defense] logs
3. **Test end-to-end** — submit a real prompt via the web UI and verify scoring
4. **Update display layer** — if needed, update UI to show Score.finalScore directly (0-100)

## Questions?

See `GRADING_REFACTOR_SUMMARY.md` for detailed explanation of all changes.
See `apps/worker/UNIFIED_GRADING.md` for implementation details.
