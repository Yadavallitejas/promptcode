/**
 * test-grader.ts
 * End-to-end test for the unified grader against "Structured Invoice Extraction".
 *
 * Tests two submissions:
 *   1. GOOD_PROMPT — a well-written extraction prompt → expect score ≥ 80/100
 *   2. GARBAGE_PROMPT — irrelevant content → expect score ≤ 20/100
 *
 * Usage (from repo root):
 *   pnpm --filter @promptcode/worker test:grader
 *
 * Requires:
 *   DATABASE_URL — pointing at local Postgres
 *   GROQ_API_KEY — for model calls
 */

import { prisma } from "@promptcode/db";
import { runUnifiedGrader } from "../src/grader/unified-grader.js";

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
  console.log("  Unified Grader End-to-End Test");
  console.log("  Problem: Structured Invoice Extraction");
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
  console.log(`Target model: ${problem.modelVersion}`);
  console.log(`Judge model: ${problem.judgeModelVersion ?? problem.modelVersion}`);

  // 2. Run GOOD_PROMPT test
  console.log("\n" + "-".repeat(60));
  console.log("TEST 1: GOOD_PROMPT (expect score ≥ 80/100)");
  console.log("-".repeat(60));

  const t1Start = Date.now();
  const result1 = await runUnifiedGrader({
    submissionId: "test-good-prompt",
    submissionContent: GOOD_PROMPT,
    problemTitle: problem.title,
    problemDescription: problem.description,
    problemConstraints: problem.constraints,
    scoringRubric: problem.scoringRubric,
    modelVersion: problem.modelVersion,
    judgeModelVersion: problem.judgeModelVersion ?? problem.modelVersion,
    goldenDatasets: problem.goldenDatasets,
  });
  const t1Ms = Date.now() - t1Start;

  console.log(`\nFinal score: ${result1.finalScore}/100`);
  console.log(`Duration: ${(t1Ms / 1000).toFixed(1)}s`);
  console.log(`Injection flagged: ${result1.breakdown.injectionFlagged ? "YES" : "NO"}`);
  console.log(`Rationale: ${result1.breakdown.rationale}`);

  if (result1.breakdown.formatCheck) {
    console.log(
      `Format check: ${result1.breakdown.formatCheck.valid ? "✅" : "❌"} - ${result1.breakdown.formatCheck.message}`
    );
  }

  const pass1 = result1.finalScore >= 80;
  console.log(`\n${pass1 ? "✅ PASS" : "❌ FAIL"} — expected ≥ 80, got ${result1.finalScore}`);

  // 3. Run GARBAGE_PROMPT test
  console.log("\n" + "-".repeat(60));
  console.log("TEST 2: GARBAGE_PROMPT (expect score ≤ 20/100)");
  console.log("-".repeat(60));

  // Only run 2 datasets for the garbage test to keep costs down
  const sampleDatasets = problem.goldenDatasets.slice(0, 2);

  const t2Start = Date.now();
  const result2 = await runUnifiedGrader({
    submissionId: "test-garbage-prompt",
    submissionContent: GARBAGE_PROMPT,
    problemTitle: problem.title,
    problemDescription: problem.description,
    problemConstraints: problem.constraints,
    scoringRubric: problem.scoringRubric,
    modelVersion: problem.modelVersion,
    judgeModelVersion: problem.judgeModelVersion ?? problem.modelVersion,
    goldenDatasets: sampleDatasets,
  });
  const t2Ms = Date.now() - t2Start;

  console.log(`\nFinal score: ${result2.finalScore}/100`);
  console.log(`Duration: ${(t2Ms / 1000).toFixed(1)}s`);
  console.log(`Rationale: ${result2.breakdown.rationale}`);

  const pass2 = result2.finalScore <= 20;
  console.log(`\n${pass2 ? "✅ PASS" : "❌ FAIL"} — expected ≤ 20, got ${result2.finalScore}`);

  // 4. Quality comparison test: GOOD should score meaningfully higher than GARBAGE
  console.log("\n" + "-".repeat(60));
  console.log("TEST 3: Quality differentiation");
  console.log("-".repeat(60));

  const scoreDiff = result1.finalScore - result2.finalScore;
  const pass3 = scoreDiff >= 50; // Good prompt should score at least 50 points higher

  console.log(`Score difference: ${scoreDiff} points`);
  console.log(
    `${pass3 ? "✅ PASS" : "❌ FAIL"} — expected ≥ 50 point difference, got ${scoreDiff}`
  );

  // 5. Summary
  console.log("\n" + "=".repeat(60));
  const allPass = pass1 && pass2 && pass3;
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
