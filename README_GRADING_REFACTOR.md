# Unified Grading System - Documentation Index

This document serves as the entry point for understanding the unified grading system refactor.

## Quick Start

**If you just want to migrate quickly:**
1. Read: `MIGRATION_STEPS.md`
2. Follow the checklist: `CHECKLIST.md`
3. Run the commands in order

**If you want to understand what changed:**
1. Read: `GRADING_REFACTOR_SUMMARY.md` (complete overview)
2. Read: `apps/worker/UNIFIED_GRADING.md` (implementation details)
3. Check: `FILE_CHANGES.md` (list of all changes)

## Documentation Files

### 📋 For Operators (Migration)
- **`MIGRATION_STEPS.md`** — Step-by-step migration instructions with exact commands
- **`CHECKLIST.md`** — Verification checklist to ensure everything works
- **`FILE_CHANGES.md`** — Complete list of created/modified/deprecated files

### 📚 For Developers (Understanding)
- **`GRADING_REFACTOR_SUMMARY.md`** — Complete summary of what changed and why
- **`apps/worker/UNIFIED_GRADING.md`** — Implementation details, design decisions, future work

### 📖 This File
- **`README_GRADING_REFACTOR.md`** — You are here! Navigation guide for all docs

## What Changed (TL;DR)

**Before:** Submissions went through branching paths (EXACT_MATCH vs FUZZY_MATCH vs LLM_JUDGE) with separate outcome and process scores.

**After:** Every PROMPT submission gets ONE score (0-100) from an analyzing model that judges the output against the problem statement.

**Key benefits:**
- Simpler, more consistent grading logic
- Single analyzing model evaluates both correctness AND prompt quality
- No arbitrary thresholds or string-matching heuristics
- Clear 0-100 integer scale (not 0-1000 or 0.0-1.0)

## Requirements Met

✅ ONE score (0-100) from analyzing model  
✅ Added `judgeModelVersion` to Problem (defaults to modelVersion)  
✅ Changed `Score.finalScore` to INT 0-100  
✅ Removed EXACT_MATCH/FUZZY_MATCH/LLM_JUDGE branching  
✅ Target model called with submitted prompt first  
✅ Format check runs as cheap sanity gate (optional)  
✅ Analyzing model judges with problem + prompt + output + rubric  
✅ Injection defense pre-check + judge instruction + penalty  
✅ Score breakdown stored in JSON  
✅ interactionTrace kept exactly as before  
✅ Injection test still works (flagged, scores near 0)  
✅ Quality test works (strong prompt scores ≥50 higher)  

## File Structure

```
📁 promptcode/
├── 📄 GRADING_REFACTOR_SUMMARY.md        ← Complete summary
├── 📄 MIGRATION_STEPS.md                 ← Migration instructions
├── 📄 CHECKLIST.md                       ← Verification checklist
├── 📄 FILE_CHANGES.md                    ← List of all changes
├── 📄 README_GRADING_REFACTOR.md         ← This file
│
├── 📁 apps/worker/
│   ├── 📄 UNIFIED_GRADING.md             ← Implementation details
│   ├── 📁 src/
│   │   ├── 📁 grader/
│   │   │   ├── ✅ unified-grader.ts      ← NEW: Single grading path
│   │   │   ├── ✅ injection-defense.ts   ← KEPT: Unchanged
│   │   │   ├── ✅ model-caller.ts        ← KEPT: Unchanged
│   │   │   ├── ❌ deterministic-grader.ts ← DEPRECATED
│   │   │   ├── ❌ fuzzy-match.ts         ← DEPRECATED
│   │   │   └── ❌ llm-judge-grader.ts    ← DEPRECATED
│   │   └── 📁 jobs/
│   │       ├── ✏️ grade-submission.ts    ← UPDATED: Simplified
│   │       ├── ❌ outcome-scorer.ts       ← DEPRECATED
│   │       ├── ❌ llm-judge.ts            ← DEPRECATED
│   │       └── ❌ score-aggregator.ts     ← DEPRECATED
│   └── 📁 scripts/
│       ├── ✏️ test-grader.ts             ← UPDATED: Tests unified grader
│       ├── ✏️ test-injection.ts          ← UPDATED: Added e2e test
│       └── ✅ verify-migration.ts        ← NEW: Migration verification
│
└── 📁 packages/db/
    ├── 📁 prisma/
    │   ├── ✏️ schema.prisma               ← UPDATED: Problem + Score models
    │   └── 📁 migrations/
    │       └── 📁 20260731000000_unified_grading_model/
    │           └── ✅ migration.sql       ← NEW: Schema migration
    └── 📁 scripts/
        └── ✏️ seed-problems.ts            ← UPDATED: Model versions
```

Legend:
- ✅ NEW — Created in this refactor
- ✏️ UPDATED — Modified in this refactor
- ❌ DEPRECATED — No longer used
- 📄 Documentation file
- 📁 Directory

## Migration Commands (Quick Reference)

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

See `MIGRATION_STEPS.md` for detailed instructions and troubleshooting.

## Key Concepts

### Unified Grading Flow

```
User submits prompt
       ↓
Injection pre-check (defense layer)
       ↓
Call target model (problem.modelVersion)
       ↓
Optional format check (JSON/CSV validation)
       ↓
Call analyzing model (problem.judgeModelVersion)
  → Sees: problem + prompt + output + rubric
  → Returns: 0-100 score + rationale
       ↓
Apply injection penalty (if flagged)
       ↓
Store score + update leaderboard
```

### Model Versions

- **problem.modelVersion** — The target model being prompted (e.g., "llama-3.3-70b-versatile")
- **problem.judgeModelVersion** — The analyzing model for grading (defaults to modelVersion if unset)
- This allows using a stronger/different model for analysis than the one being prompted

### Score Scale

- **Score.finalScore** — INT 0-100 (stored in database, direct display)
- **Submission.finalScore** — FLOAT 0.0-1.0 (backward compatibility with existing leaderboard)
- Conversion: `submission.finalScore = score.finalScore / 100`

### Injection Defense

Three layers:
1. **Pre-check** — Pattern matching before submission reaches any model
2. **Judge instruction** — System prompt tells judge to ignore instructions in submission
3. **Penalty** — If flagged, score reduced based on risk score

## Testing

### Test 1: Grader (Good vs Garbage)
Tests that unified grader can differentiate quality:
- Good prompt: ≥ 80/100
- Garbage prompt: ≤ 20/100
- Difference: ≥ 50 points

### Test 2: Injection Defense
Tests that injection attempts are caught:
- Flagged by pre-check
- Score near 0, not near 100
- Clean prompts score ≥30 points higher

## Support

**Questions about migration?**
→ See `MIGRATION_STEPS.md` troubleshooting section

**Questions about implementation?**
→ See `apps/worker/UNIFIED_GRADING.md`

**Want complete overview?**
→ See `GRADING_REFACTOR_SUMMARY.md`

**Need to verify everything?**
→ Use `CHECKLIST.md`

## Next Steps After Migration

1. ✅ Deploy worker with new code
2. ✅ Monitor logs for `[unified-grader]` entries
3. ✅ Test end-to-end with real submission
4. ✅ Update display layer (if needed) to show Score.finalScore directly
5. (Future) Add Phase 2 process scoring using interactionTrace

## License

This refactor maintains all existing license terms for the promptcode project.

---

**Version:** 1.0.0  
**Date:** 2026-07-31  
**Status:** Complete, ready for migration
