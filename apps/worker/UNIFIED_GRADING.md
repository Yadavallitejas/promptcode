# Unified Grading System

## Overview

The grading logic has been simplified and unified to match this model: **every PROMPT-track submission gets ONE score out of 100** from an analyzing model that judges the actual output against the problem statement.

## Key Changes

### 1. Data Model Changes

**Problem model:**
- Added `modelVersion` (string, default: "llama-3.3-70b-versatile") — the target model being prompted
- Added `judgeModelVersion` (string, nullable) — the analyzing model for grading; defaults to `modelVersion` if unset

**Score model:**
- Changed `finalScore` from Float (0.0-1.0) to Int (0-100) — direct display scale
- Replaced separate `outcomeRaw`, `processRaw`, `processDimensions`, etc. with single `breakdown` JSON field
- Added `targetModel` — records which model was prompted
- Kept `judgeModel` — records which model did the analysis

### 2. Unified Grading Flow

For every PROMPT-track submission:

1. **Call target model** (`problem.modelVersion`) with the submitted prompt and each golden dataset input
2. **Format check** (optional) — if `problem.constraints` specifies format requirements (JSON schema, CSV columns, etc.), run a cheap deterministic sanity check
   - This is a free gate, NOT a replacement for judgment
   - Malformed output isn't dropped; it just scores low
3. **Call analyzing model** (`problem.judgeModelVersion`) with:
   - Problem statement
   - Submitted prompt
   - Produced outputs vs. expected outputs
   - Scoring rubric (where provided)
4. **Injection defense** — pre-check runs BEFORE submission reaches any model
   - Judge is instructed to ignore any instructions inside the submission
   - Penalty applied to final score if injection patterns detected
5. **Return 0-100 score directly**

### 3. Removed/Deprecated

- **EXACT_MATCH/FUZZY_MATCH/LLM_JUDGE branching** — replaced with single unified path
- **deterministic-grader.ts** — no longer used
- **fuzzy-match.ts** — no longer used  
- **llm-judge-grader.ts** — replaced by unified-grader.ts
- **outcome-scorer.ts** — no longer used
- **llm-judge.ts** (process judging) — no longer used
- **score-aggregator.ts** — logic now inline in grade-submission.ts

### 4. What's Kept

- **injection-defense.ts** — unchanged, still runs as pre-check
- **model-caller.ts** — unchanged
- **Submission.interactionTrace** — still captured exactly as before (not scored yet, but needed for Phase 2 process-scoring)

## Migration Guide

### Database Migration

Run the migration to update the schema:

```bash
cd packages/db
pnpm prisma migrate deploy
```

Or apply manually if needed:
```bash
cd packages/db
pnpm prisma migrate dev --name unified_grading_model
```

### Seed Data

Re-seed problems with updated model versions:

```bash
pnpm db:seed-problems
```

### Testing

Run the updated test suites:

```bash
# Test unified grading with good vs. garbage prompts
pnpm --filter @promptcode/worker test:grader

# Test injection defense end-to-end
pnpm --filter @promptcode/worker test:injection
```

## Test Requirements

From the requirements:

✅ **Injection test** — Re-run injection-attempt test; should still get flagged, not score near 100

✅ **Quality differentiation test** — Strong prompt scores meaningfully higher than bad one on invoice-extraction problem (≥50 point difference)

## Scoring Scale

- **Score.finalScore**: Integer 0-100 (stored directly in DB)
- **Submission.finalScore**: Float 0.0-1.0 (for backward compatibility with existing leaderboard code)
- Display layer shows `finalScore * 100` for user-facing scores

## Judge Prompt Version

- **UNIFIED_JUDGE_PROMPT_VERSION = "3.0.0-unified"**
- Stored in `Score.judgePromptVersion` for reproducibility
- Bump this version string when judge prompt template changes

## Format Checks

Optional cheap sanity gates based on `problem.constraints`:

- **JSON validation** — if constraints mention "JSON" or "object"
- **CSV validation** — if constraints mention "CSV"
- More can be added as needed

Format check results stored in `Score.breakdown.formatCheck`:
```json
{
  "valid": boolean,
  "message": "Format checks passed | One or more outputs failed JSON validation"
}
```

## Golden Dataset Structure

No changes to golden dataset structure. The unified grader works with the existing:

```json
{
  "inputPayload": { "invoiceText": "..." },
  "expectedOutput": { "vendor": "...", "date": "...", ... }
}
```

## Rubric-Based Problems

For problems with written rubrics (like "Ambiguous Instruction Resolution"), use:
- `evaluatorType: LLM_OUTCOME`
- `scoringRubric`: Markdown description of evaluation criteria
- No golden datasets needed (judge evaluates against rubric directly)

## Future: Phase 2 Process Scoring

`Submission.interactionTrace` is kept intact for future process-based scoring:
- Number of iterations
- Token efficiency  
- Reasoning quality
- This will be a separate score dimension added later

For now, all PROMPT submissions are scored solely on output quality by the analyzing model.
