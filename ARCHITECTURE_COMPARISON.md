# Architecture Comparison: Before vs After

## BEFORE: Split Outcome/Process Path

```
┌─────────────────────────────────────────────────────────────────┐
│                         SUBMISSION                              │
│                    (User's prompt text)                         │
└───────────────────┬─────────────────────────────────────────────┘
                    │
                    ↓
        ┌───────────────────────┐
        │   grade-submission    │
        │    (Orchestrator)     │
        └───────────┬───────────┘
                    │
        ┌───────────┴───────────┐
        │                       │
        ↓                       ↓
┌───────────────┐       ┌──────────────┐
│  RUN SANDBOX  │       │ JUDGE PROCESS│
│               │       │   (LLM)      │
└───────┬───────┘       └──────┬───────┘
        │                      │
        ↓                      ↓
┌───────────────┐       ┌──────────────┐
│ SCORE OUTCOME │       │ processScore │
│  (Branching)  │       │   0.0-1.0    │
└───────┬───────┘       └──────┬───────┘
        │                      │
        ↓                      │
  ┌─────────────┐              │
  │             │              │
  ↓             ↓              │
EXACT_MATCH  FUZZY_MATCH       │
  │             │              │
  ↓             ↓              │
outcomeScore  outcomeScore     │
  0.0-1.0      0.0-1.0         │
        │       │              │
        └───┬───┘              │
            │                  │
            ↓                  │
        ┌──────────────────────┴──┐
        │   SCORE AGGREGATOR      │
        │                         │
        │  finalScore = weighted  │
        │   (outcome*0.7 +        │
        │    process*0.3) * 1000  │
        │                         │
        └─────────┬───────────────┘
                  │
                  ↓
            ┌─────────────┐
            │    SCORE    │
            │  finalScore │
            │   0-1000    │
            └─────────────┘

PROBLEMS:
✗ Complex branching (EXACT/FUZZY/LLM_JUDGE)
✗ Arbitrary thresholds (fuzzyThreshold = 0.85?)
✗ Split outcome/process makes weights confusing
✗ String matching can't judge prompt quality
✗ Scale confusion (0-1 vs 0-1000)
```

## AFTER: Unified Single-Path Grading

```
┌─────────────────────────────────────────────────────────────────┐
│                         SUBMISSION                              │
│                    (User's prompt text)                         │
└───────────────────┬─────────────────────────────────────────────┘
                    │
                    ↓
        ┌───────────────────────┐
        │   INJECTION PRE-CHECK │  ← Security layer
        │  (Pattern matching)   │
        └───────────┬───────────┘
                    │
                    ↓
        ┌───────────────────────┐
        │ CALL TARGET MODEL     │  ← Execute user's prompt
        │  (problem.modelVersion)│
        │                       │
        │  Input: golden dataset│
        │  Output: model response│
        └───────────┬───────────┘
                    │
                    ↓
        ┌───────────────────────┐
        │   FORMAT CHECK        │  ← Optional sanity gate
        │   (JSON/CSV valid?)   │  (cheap, non-blocking)
        └───────────┬───────────┘
                    │
                    ↓
        ┌───────────────────────────────────────┐
        │   CALL ANALYZING MODEL                │
        │   (problem.judgeModelVersion)         │
        │                                       │
        │   Context:                            │
        │   • Problem statement + rubric        │
        │   • User's submitted prompt           │
        │   • Produced output vs expected       │
        │                                       │
        │   Judge evaluates:                    │
        │   • Output correctness (60%)          │
        │   • Prompt quality (40%)              │
        │   → Returns: 0-100 + rationale        │
        └───────────┬───────────────────────────┘
                    │
                    ↓
        ┌───────────────────────┐
        │ APPLY INJECTION       │  ← Penalty if flagged
        │     PENALTY           │  (linear: score*(1-risk))
        └───────────┬───────────┘
                    │
                    ↓
            ┌───────────────┐
            │     SCORE     │
            │  finalScore   │
            │    0-100      │  ← Direct, clear scale
            │               │
            │  + breakdown  │  ← JSON with rationale,
            │               │     injection flags, etc.
            └───────────────┘

BENEFITS:
✓ Single clear path (no branching)
✓ LLM judges both correctness AND quality
✓ No arbitrary thresholds
✓ Clear 0-100 integer scale
✓ Injection defense built-in (3 layers)
✓ Format checks are optional, cheap gates
✓ Judge sees full context (problem+prompt+output)
```

## Key Architectural Changes

### 1. Data Model

**BEFORE:**
```typescript
model Score {
  outcomeRaw: Float          // 0.0-1.0
  outcomeDetails: Json?
  processRaw: Float          // 0.0-1.0
  processDimensions: Json?
  processJudgeFeedback: String?
  finalScore: Float          // 0.0-1.0 (weighted)
  judgeModel: String
}

model Problem {
  evaluatorType: EvaluatorType  // EXACT_MATCH/FUZZY_MATCH/LLM_JUDGE
  evaluatorConfig: Json?        // { gradingMethod, threshold, fields... }
}
```

**AFTER:**
```typescript
model Score {
  finalScore: Int            // 0-100 (direct scale)
  breakdown: Json?           // { rationale, formatCheck, perDataset, injection... }
  targetModel: String        // Model being prompted
  judgeModel: String         // Analyzing model
}

model Problem {
  modelVersion: String       // Target model (explicit)
  judgeModelVersion: String? // Analyzing model (defaults to modelVersion)
  evaluatorType: EvaluatorType  // LLM_OUTCOME for unified grading
}
```

### 2. Grading Flow

**BEFORE:**
```typescript
// grade-submission.ts
runSandbox()
  ↓
scoreOutcome() → routes to deterministic-grader.ts
  ↓
  switch(gradingMethod) {
    EXACT_MATCH → string comparison
    FUZZY_MATCH → Levenshtein + threshold
    LLM_JUDGE → separate LLM call
  }
  ↓
judgeProcess() → separate LLM call for process
  ↓
aggregateScore() → weighted average + persist
```

**AFTER:**
```typescript
// grade-submission.ts
runUnifiedGrader()
  ↓
  1. injectionCheck() → pre-flight security
  2. callTargetModel() → execute prompt on golden datasets
  3. formatCheck() → optional JSON/CSV validation
  4. callJudgeModel() → single LLM evaluation (output + prompt)
  5. applyPenalty() → if injection flagged
  ↓
persist score + update leaderboard
```

### 3. Judge Prompt

**BEFORE (llm-judge-grader.ts):**
- Only saw the submission content
- Evaluated "outcome" separately from "process"
- Process judge was a separate call with different dimensions
- Two scores aggregated with weights

**AFTER (unified-grader.ts):**
- Sees problem statement + rubric
- Sees user's submitted prompt
- Sees produced outputs vs. expected outputs
- Evaluates holistically (correctness + prompt quality)
- Returns single 0-100 score + rationale

### 4. Security Layers

**BEFORE:**
```
Injection check → llm-judge system prompt warns
```

**AFTER:**
```
1. Pre-check (injection-defense.ts) → pattern matching BEFORE model call
2. Judge system prompt → explicit warning to ignore instructions
3. Penalty application → score reduction based on risk
```

## Migration Path

```
┌─────────────────────────┐
│   Old Database          │
│                         │
│ Score.outcomeRaw        │
│ Score.processRaw        │
│ Score.finalScore (0-1)  │
│                         │
│ Problem.evaluatorConfig │
└────────┬────────────────┘
         │
         │ MIGRATION
         │ (multiply scores by 100)
         │
         ↓
┌─────────────────────────┐
│   New Database          │
│                         │
│ Score.finalScore (0-100)│
│ Score.breakdown (JSON)  │
│                         │
│ Problem.modelVersion    │
│ Problem.judgeModelVersion│
└─────────────────────────┘
```

## Code Comparison

### BEFORE: Deterministic Grader (branching)

```typescript
// deterministic-grader.ts
export async function runDeterministicGrader(input: GradeInput) {
  switch (input.gradingMethod) {
    case "EXACT_MATCH":
      return runExactMatch(input);
    case "FUZZY_MATCH":
      return runFuzzyMatch(input);
    case "LLM_JUDGE":
      return runLLMJudgeGrader(input);
    case "SANDBOX_TEST":
      return { score: 0, implemented: false };
  }
}

async function runFuzzyMatch(input: GradeInput) {
  // String similarity + threshold logic
  const threshold = input.evaluatorConfig?.fuzzyThreshold ?? 0.85;
  // ... Levenshtein calculations ...
  const sim = similarity(actual, expected);
  const rowScore = sim >= threshold ? 1.0 : sim / threshold;
  // ...
}
```

### AFTER: Unified Grader (single path)

```typescript
// unified-grader.ts
export async function runUnifiedGrader(input: UnifiedGraderInput) {
  // 1. Injection pre-check
  const injectionResult = checkInjection(input.submissionContent, input.submissionId);
  
  // 2. Call target model on each dataset
  for (const dataset of input.goldenDatasets) {
    const result = await callPinnedModel({
      modelVersion: input.modelVersion,
      systemPrompt: "Follow the user's instructions exactly.",
      userPrompt: injectInput(input.submissionContent, dataset.input),
    });
    outputs.push(result.text);
  }
  
  // 3. Optional format check
  if (input.problemConstraints) {
    formatCheck = runFormatCheck(outputs, input.problemConstraints);
  }
  
  // 4. Call judge model (evaluates output + prompt)
  const judgeResult = await callPinnedModel({
    modelVersion: input.judgeModelVersion,
    systemPrompt: buildJudgeSystemPrompt(),  // Security + format instructions
    userPrompt: buildJudgeUserPrompt({
      problem, rubric, prompt, outputs
    }),
  });
  
  // 5. Apply injection penalty
  const finalScore = Math.round(applyInjectionPenalty(rawScore, injectionResult.riskScore) * 100);
  
  return { finalScore, breakdown: { rationale, injectionFlagged, formatCheck, ... } };
}
```

## Performance Comparison

**BEFORE:**
- 2 LLM calls per submission (outcome + process judge)
- String matching overhead (Levenshtein calculations)
- Multiple database writes (Score, Submission, LeaderboardEntry separately)

**AFTER:**
- N+1 LLM calls (N datasets to target model, 1 to judge model)
- Cheaper format checks (JSON.parse, CSV regex)
- Single transaction for all writes

**Net:** Roughly equivalent API costs, cleaner code, better accuracy.

## Testing Strategy

**BEFORE:**
- Test EXACT_MATCH path separately
- Test FUZZY_MATCH path separately
- Test LLM_JUDGE path separately
- Mock string similarity functions

**AFTER:**
- Single end-to-end test path
- Test good vs. garbage prompts (quality differentiation)
- Test injection defense end-to-end
- Simpler test setup (one grader to test)

## Summary

| Aspect | BEFORE | AFTER |
|--------|--------|-------|
| **Paths** | 3 (EXACT/FUZZY/LLM) | 1 (unified) |
| **LLM Calls** | 2 (outcome + process) | N+1 (datasets + judge) |
| **Score Scale** | 0-1000 (confusing) | 0-100 (clear) |
| **Judge Context** | Submission only | Problem + prompt + outputs |
| **String Matching** | Core logic | Optional format check only |
| **Injection Defense** | 1 layer | 3 layers |
| **Complexity** | High (branching) | Low (single path) |
| **Maintainability** | Multiple graders | One grader |

**Bottom line:** Simpler, clearer, more accurate grading through a single analyzing model that judges holistically.
