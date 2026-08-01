/**
 * deterministic-grader.ts
 * Routes EXACT_MATCH and FUZZY_MATCH (SEMANTIC_SIMILARITY) problems through
 * the pinned model + deterministic scoring. Stubs LLM_JUDGE and SANDBOX_TEST.
 *
 * This is the core of Step 1.5 — the deterministic half of the grading worker.
 * LLM_JUDGE (Step 1.6) and SANDBOX_TEST (Step 1.7) are wired later.
 *
 * Design rules enforced:
 *   §1: every evaluator produces a computable numeric score
 *   §3: model version is always pinned — read from problem.modelVersion
 *   §5: outcome weight read from Problem row, never hardcoded
 */

import type { GoldenDataset } from "@promptcode/db";
import { callPinnedModel } from "./model-caller.js";
import { scoreJsonFields, tryParseJson, similarity } from "./fuzzy-match.js";
import { runLLMJudge, JUDGE_PROMPT_VERSION } from "./llm-judge-grader.js";

// ── Public interface ──────────────────────────────────────────────────────────

export interface GradeInput {
  submissionId: string;          // Needed for injection logging
  submissionContent: string;     // The user's submitted prompt / instructions
  gradingMethod: string;         // From evaluatorConfig.gradingMethod
  modelVersion: string;          // Pinned model version from Problem
  goldenDatasets: GoldenDataset[];
  evaluatorConfig: Record<string, unknown> | null;
  // Extra context for LLM_JUDGE
  problemTitle?: string;
  problemDescription?: string;
  scoringRubric?: string | null;
}

export interface GradeResult {
  outcomeScore: number;          // 0.0 – 1.0
  details: Record<string, unknown>;
  implemented: boolean;          // false = stub, grader should not mark GRADED
}

// ── Main router ───────────────────────────────────────────────────────────────

export async function runDeterministicGrader(input: GradeInput): Promise<GradeResult> {
  const { gradingMethod } = input;

  switch (gradingMethod) {
    case "EXACT_MATCH":
      return runExactMatch(input);

    case "FUZZY_MATCH":
      return runFuzzyMatch(input);

    case "LLM_JUDGE":
      return runLLMJudgeGrader(input);

    case "SANDBOX_TEST":
      console.log(
        `[deterministic-grader] SANDBOX_TEST not yet implemented (Step 1.7). ` +
        `Leaving submission in GRADING state.`
      );
      return { outcomeScore: 0, details: { note: "SANDBOX_TEST not yet implemented — Step 1.7" }, implemented: false };

    default:
      throw new Error(`Unknown gradingMethod: ${gradingMethod}`);
  }
}

// ── LLM_JUDGE ─────────────────────────────────────────────────────────────────
// Calls the pinned judge model with injection defense + structured rubric prompt.

async function runLLMJudgeGrader(input: GradeInput): Promise<GradeResult> {
  const {
    submissionId,
    submissionContent,
    modelVersion,
    problemTitle = "Unknown Problem",
    problemDescription = "",
    scoringRubric,
  } = input;

  const judgeResult = await runLLMJudge({
    submissionId,
    submissionContent,
    problemTitle,
    problemDescription,
    scoringRubric: scoringRubric ?? null,
    judgeModel: modelVersion,
  });

  return {
    outcomeScore: judgeResult.outcomeScore,
    details: {
      evaluator: "llm_judge",
      judgeModel: judgeResult.judgeModel,
      judgePromptVersion: JUDGE_PROMPT_VERSION,
      rationale: judgeResult.rationale,
      rawScore: (judgeResult as any).rawScore ?? judgeResult.outcomeScore,
      injectionFlagged: judgeResult.injectionFlagged,
      injectionCategories: judgeResult.injectionCategories,
      injectionRiskScore: judgeResult.injectionRiskScore,
      inputTokens: judgeResult.inputTokens,
      outputTokens: judgeResult.outputTokens,
      latencyMs: judgeResult.latencyMs,
    },
    implemented: true,
  };
}

// ── EXACT_MATCH ───────────────────────────────────────────────────────────────
// Run prompt against every golden dataset row, exact-compare output to expected.


async function runExactMatch(input: GradeInput): Promise<GradeResult> {
  const { submissionContent, modelVersion, goldenDatasets } = input;

  const rowResults: Array<{
    label: string | null;
    passed: boolean;
    actual: string;
    expected: string;
  }> = [];

  for (const row of goldenDatasets) {
    const inputText = extractInputText(row.inputPayload);
    const userPrompt = injectInput(submissionContent, inputText);

    const result = await callPinnedModel({
      modelVersion,
      systemPrompt: "You are a helpful assistant. Follow the user's instructions exactly.",
      userPrompt,
    });

    const actual = result.text.trim();
    const expected = normalizeExpected(row.expectedOutput);
    const passed = actual === expected;

    rowResults.push({ label: row.label ?? null, passed, actual, expected });
  }

  const passed = rowResults.filter((r) => r.passed).length;
  const outcomeScore = goldenDatasets.length > 0 ? passed / goldenDatasets.length : 0;

  return {
    outcomeScore,
    details: {
      evaluator: "exact_match",
      passed,
      total: goldenDatasets.length,
      rows: rowResults,
    },
    implemented: true,
  };
}

// ── FUZZY_MATCH ───────────────────────────────────────────────────────────────
// Run prompt against every golden dataset row; compare extracted JSON fields
// using normalized Levenshtein similarity (no secondary LLM call).

async function runFuzzyMatch(input: GradeInput): Promise<GradeResult> {
  const { submissionContent, modelVersion, goldenDatasets, evaluatorConfig } = input;

  const fields = (evaluatorConfig?.["fields"] as string[] | undefined) ?? [];
  const threshold = (evaluatorConfig?.["fuzzyThreshold"] as number | undefined) ?? 0.85;

  const rowResults: Array<{
    label: string | null;
    rowScore: number;
    fieldScores: Record<string, number>;
    parsedOk: boolean;
    actual: string;
  }> = [];

  for (const row of goldenDatasets) {
    const inputText = extractInputText(row.inputPayload);
    const userPrompt = injectInput(submissionContent, inputText);

    const result = await callPinnedModel({
      modelVersion,
      systemPrompt: "You are a helpful assistant. Follow the user's instructions exactly and return only the requested output.",
      userPrompt,
    });

    const actual = result.text.trim();
    const expected = row.expectedOutput as Record<string, unknown>;

    // Try to parse the model's output as JSON
    const extracted = tryParseJson(actual);

    if (!extracted) {
      // Model returned non-JSON — all fields score 0
      const fieldScores: Record<string, number> = {};
      for (const f of fields) fieldScores[f] = 0;
      rowResults.push({
        label: row.label ?? null,
        rowScore: 0,
        fieldScores,
        parsedOk: false,
        actual: actual.slice(0, 300),
      });
      continue;
    }

    // Score field by field
    if (fields.length > 0) {
      const { fieldScores, meanScore } = scoreJsonFields(extracted, expected, fields, threshold);
      rowResults.push({
        label: row.label ?? null,
        rowScore: meanScore,
        fieldScores,
        parsedOk: true,
        actual: JSON.stringify(extracted),
      });
    } else {
      // No field list — fall back to full JSON string similarity
      const actualStr = JSON.stringify(extracted);
      const expectedStr = JSON.stringify(expected);
      const sim = similarity(actualStr, expectedStr);
      rowResults.push({
        label: row.label ?? null,
        rowScore: sim >= threshold ? 1.0 : sim,
        fieldScores: {},
        parsedOk: true,
        actual: actualStr.slice(0, 300),
      });
    }
  }

  const outcomeScore =
    rowResults.length > 0
      ? rowResults.reduce((sum, r) => sum + r.rowScore, 0) / rowResults.length
      : 0;

  return {
    outcomeScore,
    details: {
      evaluator: "fuzzy_match",
      fields,
      threshold,
      rowCount: goldenDatasets.length,
      meanScore: outcomeScore,
      rows: rowResults,
    },
    implemented: true,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Extract a string representation of the golden dataset input.
 * Supports:
 *   { invoiceText: "..." }  → returns the invoice text directly
 *   { query: "..." }        → returns the query
 *   plain string            → returned as-is
 */
function extractInputText(inputPayload: unknown): string {
  if (typeof inputPayload === "string") return inputPayload;
  if (typeof inputPayload === "object" && inputPayload !== null) {
    const p = inputPayload as Record<string, unknown>;
    // Look for the most common single-text-field patterns
    for (const key of ["invoiceText", "text", "input", "document", "query", "content"]) {
      if (typeof p[key] === "string") return p[key] as string;
    }
    // Fall back to full JSON
    return JSON.stringify(inputPayload);
  }
  return String(inputPayload);
}

/**
 * Replace {{input}} / {{invoice_text}} / {{document}} placeholders in the
 * submitted prompt with the actual input text.
 * If no placeholder found, append the input as a new message.
 */
function injectInput(prompt: string, inputText: string): string {
  const placeholders = ["{{input}}", "{{invoice_text}}", "{{invoiceText}}", "{{document}}", "{{text}}"];
  for (const ph of placeholders) {
    if (prompt.includes(ph)) {
      return prompt.replace(new RegExp(escapeRegex(ph), "g"), inputText);
    }
  }
  // No placeholder found — append inline
  return `${prompt}\n\n---\n\n${inputText}`;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeExpected(expected: unknown): string {
  if (typeof expected === "string") return expected.trim();
  return JSON.stringify(expected);
}
