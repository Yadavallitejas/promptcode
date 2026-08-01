import type { EvaluatorType, GoldenDataset } from "@promptcode/db";

// ─────────────────────────────────────────────────────────────────────────────
// outcome-scorer — Compares sandbox output to golden dataset expected output
//
// Design rule #1: every evaluator must produce a computable numeric score.
// No subjective free-form grading in Layer A.
// ─────────────────────────────────────────────────────────────────────────────

export interface OutcomeInput {
  evaluatorType: EvaluatorType;
  evaluatorConfig: Record<string, unknown> | null;
  rawOutput: unknown;
  goldenDatasets: GoldenDataset[];
}

export interface OutcomeResult {
  score: number; // 0.0 – 1.0
  details: Record<string, unknown>;
}

export async function scoreOutcome(input: OutcomeInput): Promise<OutcomeResult> {
  const { evaluatorType, evaluatorConfig, rawOutput, goldenDatasets } = input;

  switch (evaluatorType) {
    case "EXACT_MATCH":
      return scoreExactMatch(rawOutput, goldenDatasets);

    case "REGEX":
      return scoreRegex(rawOutput, goldenDatasets, evaluatorConfig);

    case "SEMANTIC_SIMILARITY":
      return scoreSemanticSimilarity(rawOutput, goldenDatasets, evaluatorConfig);

    case "CUSTOM_SCRIPT":
      // Custom script evaluators run inside the sandbox itself and embed their
      // score in the rawOutput. We expect rawOutput to be { score: number, ... }
      return scoreFromSandboxOutput(rawOutput);

    case "LLM_OUTCOME":
      // LLM-as-judge for outcome — uses the same pinned model as process judge
      // but with an outcome-specific rubric. Delegated to llm-judge module.
      return scoreFromSandboxOutput(rawOutput);

    default:
      throw new Error(`Unknown evaluatorType: ${evaluatorType}`);
  }
}

// ── Evaluator implementations ─────────────────────────────────────────────────

function scoreExactMatch(rawOutput: unknown, goldenDatasets: GoldenDataset[]): OutcomeResult {
  const outputStr = normalizeOutput(rawOutput);
  let passed = 0;

  const results = goldenDatasets.map((gd) => {
    const expectedStr = normalizeOutput(gd.expectedOutput);
    const match = outputStr === expectedStr;
    if (match) passed++;
    return { datasetId: gd.id, label: gd.label, match };
  });

  return {
    score: goldenDatasets.length > 0 ? passed / goldenDatasets.length : 0,
    details: { evaluator: "exact_match", passed, total: goldenDatasets.length, results },
  };
}

function scoreRegex(
  rawOutput: unknown,
  goldenDatasets: GoldenDataset[],
  config: Record<string, unknown> | null
): OutcomeResult {
  const patternStr = (config?.["pattern"] as string) ?? "";
  if (!patternStr) {
    throw new Error("REGEX evaluator requires evaluatorConfig.pattern");
  }

  const flags = (config?.["flags"] as string) ?? "i";
  const pattern = new RegExp(patternStr, flags);
  const outputStr = normalizeOutput(rawOutput);
  const match = pattern.test(outputStr);

  return {
    score: match ? 1.0 : 0.0,
    details: { evaluator: "regex", pattern: patternStr, flags, match },
  };
}

async function scoreSemanticSimilarity(
  rawOutput: unknown,
  goldenDatasets: GoldenDataset[],
  config: Record<string, unknown> | null
): Promise<OutcomeResult> {
  // Phase 0: cosine similarity via embedding comparison
  // In Phase 0 we return a stub — real embedding calls wired in Phase 1
  const threshold = (config?.["threshold"] as number) ?? 0.85;

  console.warn("[outcome-scorer] SEMANTIC_SIMILARITY: embedding stub in Phase 0 — returning 0.5");

  return {
    score: 0.5,
    details: {
      evaluator: "semantic_similarity",
      threshold,
      note: "Embedding-based scoring not yet implemented — Phase 0 stub",
    },
  };
}

function scoreFromSandboxOutput(rawOutput: unknown): OutcomeResult {
  if (
    typeof rawOutput === "object" &&
    rawOutput !== null &&
    "score" in rawOutput &&
    typeof (rawOutput as Record<string, unknown>)["score"] === "number"
  ) {
    const score = (rawOutput as { score: number }).score;
    if (score < 0 || score > 1) {
      throw new Error(`Sandbox score out of range: ${score} (must be 0.0–1.0)`);
    }
    return {
      score,
      details: { evaluator: "sandbox_embedded", rawOutput },
    };
  }

  throw new Error(
    "CUSTOM_SCRIPT/LLM_OUTCOME evaluator: sandbox rawOutput must be JSON with { score: number } (0.0–1.0)"
  );
}

function normalizeOutput(value: unknown): string {
  if (typeof value === "string") return value.trim();
  return JSON.stringify(value);
}
