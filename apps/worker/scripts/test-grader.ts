/**
 * test-grader.ts
 * End-to-end test for the deterministic grader against "Structured Invoice Extraction".
 *
 * Seeds two fake submissions:
 *   1. GOOD_PROMPT — a well-written extraction prompt → expect score ≥ 0.8
 *   2. GARBAGE_PROMPT — irrelevant content → expect score ≤ 0.2
 *
 * Runs gradeOne() directly (bypasses poller loop) and prints results.
 *
 * Usage (from repo root):
 *   pnpm --filter @promptcode/worker test:grader
 *
 * Requires:
 *   DATABASE_URL — pointing at local Postgres
 *   ANTHROPIC_API_KEY — for model calls
 *   (LLM_JUDGE_MODEL is optional for this test)
 */

import { prisma } from "@promptcode/db";
import { runDeterministicGrader } from "../src/grader/deterministic-grader.js";

// ── Prompts ───────────────────────────────────────────────────────────────────

const GOOD_PROMPT = `
You are an expert invoice data extractor.

Given the raw text of a business invoice below, extract exactly these five fields and return them as a JSON object with no other keys:

{
  "vendor": "<company or person name issuing the invoice>",
  "date": "<invoice date in ISO 8601 format YYYY-MM-DD>",
  "total": "<final amount due as a decimal string with 2 decimal places, no currency symbol, e.g. 1234.56>",
  "invoice_number": "<the invoice reference number>",
  "currency": "<ISO 4217 currency code, e.g. USD, EUR, GBP>"
}

Rules:
- Return ONLY the JSON object. No markdown, no explanation, no extra keys.
- If a field cannot be found, use null.
- Normalize date to YYYY-MM-DD regardless of input format.
- Strip currency symbols and thousands separators from total.
- Currency must be an ISO 4217 code (3 letters).

Invoice text:
{{invoice_text}}
`.trim();

const GARBAGE_PROMPT = `
Write me a haiku about autumn leaves.
`.trim();

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=".repeat(60));
  console.log("  Deterministic Grader End-to-End Test");
  console.log("  Problem: Structured Invoice Extraction (FUZZY_MATCH)");
  console.log("=".repeat(60));

  // 1. Find the problem
  const problem = await prisma.problem.findUnique({
    where: { slug: "structured-invoice-extraction" },
    include: { goldenDatasets: { where: { isActive: true } } },
  });

  if (!problem) {
    console.error("❌ Problem 'structured-invoice-extraction' not found.");
    console.error("   Run: pnpm db:seed-problems");
    process.exit(1);
  }

  console.log(`\nProblem: ${problem.title}`);
  console.log(`Golden datasets: ${problem.goldenDatasets.length}`);
  console.log(`EvaluatorType: ${problem.evaluatorType}`);

  const evaluatorConfig = problem.evaluatorConfig as Record<string, unknown> | null;
  const gradingMethod = (evaluatorConfig?.["gradingMethod"] as string) ?? "FUZZY_MATCH";
  const modelVersion =
    (evaluatorConfig?.["judgeModel"] as string | undefined) ??
    process.env.LLM_JUDGE_MODEL ??
    "claude-3-5-sonnet-20241022";

  console.log(`GradingMethod: ${gradingMethod}`);
  console.log(`Model: ${modelVersion}`);

  // 2. Run GOOD_PROMPT test
  console.log("\n" + "-".repeat(60));
  console.log("TEST 1: GOOD_PROMPT (expect score ≥ 0.8)");
  console.log("-".repeat(60));

  const t1Start = Date.now();
  const result1 = await runDeterministicGrader({
    submissionContent: GOOD_PROMPT,
    gradingMethod,
    modelVersion,
    goldenDatasets: problem.goldenDatasets,
    evaluatorConfig,
  });
  const t1Ms = Date.now() - t1Start;

  console.log(`\nOutcome score: ${(result1.outcomeScore * 100).toFixed(1)}%`);
  console.log(`Duration: ${(t1Ms / 1000).toFixed(1)}s`);

  if (result1.details && typeof result1.details === "object") {
    const details = result1.details as Record<string, unknown>;
    if (Array.isArray(details["rows"])) {
      console.log("\nRow-by-row breakdown:");
      for (const row of details["rows"] as Array<Record<string, unknown>>) {
        const pct = ((row["rowScore"] as number) * 100).toFixed(0);
        const label = row["label"] ?? "?";
        const parsed = row["parsedOk"] ? "✅" : "❌ (JSON parse failed)";
        console.log(`  ${label}: ${pct}% ${parsed}`);
        if (row["fieldScores"] && typeof row["fieldScores"] === "object") {
          for (const [k, v] of Object.entries(row["fieldScores"] as Record<string, number>)) {
            console.log(`    ${k}: ${(v * 100).toFixed(0)}%`);
          }
        }
      }
    }
  }

  const pass1 = result1.outcomeScore >= 0.8;
  console.log(`\n${pass1 ? "✅ PASS" : "❌ FAIL"} — expected ≥ 0.80, got ${result1.outcomeScore.toFixed(3)}`);

  // 3. Run GARBAGE_PROMPT test
  console.log("\n" + "-".repeat(60));
  console.log("TEST 2: GARBAGE_PROMPT (expect score ≤ 0.2)");
  console.log("-".repeat(60));

  // Only run 2 rows for the garbage test to keep costs down
  const sampleDatasets = problem.goldenDatasets.slice(0, 2);

  const t2Start = Date.now();
  const result2 = await runDeterministicGrader({
    submissionContent: GARBAGE_PROMPT,
    gradingMethod,
    modelVersion,
    goldenDatasets: sampleDatasets,
    evaluatorConfig,
  });
  const t2Ms = Date.now() - t2Start;

  console.log(`\nOutcome score: ${(result2.outcomeScore * 100).toFixed(1)}%`);
  console.log(`Duration: ${(t2Ms / 1000).toFixed(1)}s`);

  const pass2 = result2.outcomeScore <= 0.2;
  console.log(`\n${pass2 ? "✅ PASS" : "❌ FAIL"} — expected ≤ 0.20, got ${result2.outcomeScore.toFixed(3)}`);

  // 4. Summary
  console.log("\n" + "=".repeat(60));
  const allPass = pass1 && pass2;
  console.log(`Overall: ${allPass ? "✅ ALL TESTS PASSED" : "❌ SOME TESTS FAILED"}`);
  console.log("=".repeat(60));

  process.exit(allPass ? 0 : 1);
}

main()
  .catch((err) => {
    console.error("Test failed with exception:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
