/**
 * process-scorer.ts
 * Heuristic Layer B — process score from interactionTrace.
 *
 * NO LLM calls here. Pure deterministic calculation.
 *
 * Metrics (PRD §7, PROMPT track defaults):
 *
 *   iterationCount (30% weight)
 *     — Number of distinct prompt revisions in the trace.
 *     — Sweet spot: 2–5 revisions. 1 = no refinement. >10 = thrashing.
 *     — Normalised: score peaks at ~3–4 revisions.
 *
 *   specificityDelta (40% weight)
 *     — Word-count difference between first and final revision.
 *     — A meaningful increase in length ≈ added specificity / constraints.
 *     — Normalised: net word-count delta in [0, 200] → 0.0–1.0.
 *
 *   constraintKeywordGrowth (30% weight)
 *     — Growth in "engineering signal" keywords between first and final:
 *       format, output, JSON, field, example, constraint, exactly, only,
 *       return, structure, role, step, avoid, never, always, limit, etc.
 *     — Captures whether the user is building in guardrails over iterations.
 *
 * All three are combined with configurable weights (per-problem override
 * via evaluatorConfig.processWeights, else 30/40/30 defaults).
 *
 * Output: processScore 0.0–1.0 + breakdown object for Score.processDimensions
 */

export interface ProcessScoreInput {
  interactionTrace: unknown[];
  track: string;
  evaluatorConfig: Record<string, unknown> | null;
}

export interface ProcessScoreResult {
  processScore: number;          // 0.0 – 1.0
  dimensions: {
    iterationCount: number;      // Raw count
    iterationScore: number;      // 0.0 – 1.0
    specificityDelta: number;    // Net word-count change
    specificityScore: number;    // 0.0 – 1.0
    constraintKeywords: number;  // Net keyword count change
    constraintScore: number;     // 0.0 – 1.0
  };
  weights: {
    iteration: number;
    specificity: number;
    constraint: number;
  };
  firstRevisionWordCount: number;
  lastRevisionWordCount: number;
}

// ── Engineering signal keywords ───────────────────────────────────────────────
// Presence of these in a prompt signals deliberate engineering,
// not just free-form writing.

const CONSTRAINT_KEYWORDS = [
  "format", "json", "xml", "structure", "schema", "field", "fields",
  "output", "return", "respond", "response", "example", "constraint",
  "exactly", "only", "never", "always", "must", "should", "avoid",
  "limit", "role", "step", "steps", "key", "keys", "array", "object",
  "string", "number", "boolean", "null", "list", "comma", "colon",
  "temperature", "token", "tokens", "system", "user", "assistant",
  "do not", "don't", "no ", "exclude", "include", "specify",
];

// ── Main entry point ──────────────────────────────────────────────────────────

export function computeProcessScore(input: ProcessScoreInput): ProcessScoreResult {
  const { interactionTrace, evaluatorConfig } = input;

  // Extract all revision events (client sends these on every keystroke interval)
  const revisions = extractRevisions(interactionTrace);

  // Weights from evaluatorConfig or defaults
  const customWeights = evaluatorConfig?.["processWeights"] as Record<string, number> | undefined;
  const weights = {
    iteration: customWeights?.["iteration"] ?? 0.30,
    specificity: customWeights?.["specificity"] ?? 0.40,
    constraint: customWeights?.["constraint"] ?? 0.30,
  };

  // Normalise weights to sum to 1.0
  const weightTotal = weights.iteration + weights.specificity + weights.constraint;
  if (Math.abs(weightTotal - 1.0) > 0.01) {
    weights.iteration /= weightTotal;
    weights.specificity /= weightTotal;
    weights.constraint /= weightTotal;
  }

  // ── Metric 1: Iteration count ─────────────────────────────────────────────
  const iterationCount = revisions.length;
  const iterationScore = scoreIterations(iterationCount);

  // ── Metric 2: Specificity delta ───────────────────────────────────────────
  const firstText = revisions[0] ?? "";
  const lastText = revisions[revisions.length - 1] ?? firstText;

  const firstWC = wordCount(firstText);
  const lastWC = wordCount(lastText);
  const specificityDelta = lastWC - firstWC;
  const specificityScore = scoreSpecificityDelta(specificityDelta);

  // ── Metric 3: Constraint keyword growth ───────────────────────────────────
  const firstKeywords = countConstraintKeywords(firstText);
  const lastKeywords = countConstraintKeywords(lastText);
  const constraintKeywords = lastKeywords - firstKeywords;
  const constraintScore = scoreConstraintGrowth(constraintKeywords);

  // ── Final weighted score ──────────────────────────────────────────────────
  const processScore =
    weights.iteration * iterationScore +
    weights.specificity * specificityScore +
    weights.constraint * constraintScore;

  return {
    processScore: Math.max(0, Math.min(1, processScore)),
    dimensions: {
      iterationCount,
      iterationScore,
      specificityDelta,
      specificityScore,
      constraintKeywords,
      constraintScore,
    },
    weights,
    firstRevisionWordCount: firstWC,
    lastRevisionWordCount: lastWC,
  };
}

// ── Scoring functions ─────────────────────────────────────────────────────────

/**
 * Iteration scoring — bell curve peaked at 3–4 revisions.
 * 1 revision → 0.2 (no refinement at all)
 * 3–4 revisions → 1.0 (sweet spot)
 * 8+ revisions → 0.4 (thrashing penalty kicks in)
 */
function scoreIterations(count: number): number {
  if (count <= 0) return 0.0;
  if (count === 1) return 0.2;
  if (count === 2) return 0.6;
  if (count <= 5) return 1.0;
  if (count <= 8) return 0.7;
  if (count <= 12) return 0.5;
  return 0.3; // Heavy thrashing
}

/**
 * Specificity delta — word count growth (net words added).
 * 0 or negative → 0.2 (no improvement or regression)
 * +50 words → ~0.8
 * +100+ words → 1.0
 */
function scoreSpecificityDelta(delta: number): number {
  if (delta <= 0) return 0.2;
  if (delta >= 100) return 1.0;
  // Linear ramp from 0.2 at delta=0 to 1.0 at delta=100
  return 0.2 + (delta / 100) * 0.8;
}

/**
 * Constraint keyword growth.
 * ≤0 new keywords → 0.2
 * 3+ new keywords → 1.0
 */
function scoreConstraintGrowth(growth: number): number {
  if (growth <= 0) return 0.2;
  if (growth >= 3) return 1.0;
  return 0.2 + (growth / 3) * 0.8;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Extract distinct revision snapshots from the trace.
 * The SubmitPanel client stores events like:
 *   { event: "revision", payload: { snapshot: "...", revisionIndex: N } }
 *
 * Falls back to the "submit_clicked" finalText or the first content event.
 */
function extractRevisions(trace: unknown[]): string[] {
  const snapshots: string[] = [];

  for (const item of trace) {
    const event = item as Record<string, unknown>;
    if (event["event"] === "revision") {
      const payload = event["payload"] as Record<string, unknown> | undefined;
      if (typeof payload?.["snapshot"] === "string" && payload["snapshot"].trim()) {
        snapshots.push(payload["snapshot"]);
      }
    }
  }

  // Deduplicate consecutive identical snapshots (keystroke batching)
  const deduped: string[] = [];
  for (const s of snapshots) {
    if (deduped[deduped.length - 1] !== s) deduped.push(s);
  }

  // Minimum 1 revision — if trace has content but no revision events,
  // use the first content field found (compatibility with older trace format)
  if (deduped.length === 0) {
    for (const item of trace) {
      const e = item as Record<string, unknown>;
      if (typeof e["content"] === "string" && e["content"].trim()) {
        deduped.push(e["content"]);
        break;
      }
    }
  }

  return deduped;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function countConstraintKeywords(text: string): number {
  const lower = text.toLowerCase();
  return CONSTRAINT_KEYWORDS.filter((kw) => lower.includes(kw)).length;
}
