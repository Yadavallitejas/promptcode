/**
 * verify-migration.ts
 * Quick verification script to check that the unified grading migration is complete.
 *
 * Checks:
 * 1. Problem table has modelVersion and judgeModelVersion columns
 * 2. Score table has finalScore as INT and breakdown as JSON
 * 3. Problems are seeded with correct values
 *
 * Usage:
 *   pnpm --filter @promptcode/worker verify:migration
 */

import { prisma } from "@promptcode/db";

async function main() {
  console.log("=".repeat(70));
  console.log("  Unified Grading Migration Verification");
  console.log("=".repeat(70));

  let allGood = true;

  // ── Check 1: Problem table schema ─────────────────────────────────────────
  console.log("\n▶ Check 1: Problem table schema");

  try {
    const problem = await prisma.problem.findFirst({
      select: {
        id: true,
        slug: true,
        modelVersion: true,
        judgeModelVersion: true,
      },
    });

    if (!problem) {
      console.log("  ⚠️  No problems found in database. Run: pnpm db:seed-problems");
    } else {
      console.log(`  ✅ modelVersion column exists: ${problem.modelVersion}`);
      console.log(
        `  ✅ judgeModelVersion column exists: ${problem.judgeModelVersion ?? "(null - will default to modelVersion)"}`
      );
    }
  } catch (err) {
    console.error(`  ❌ Error reading Problem table:`, err);
    allGood = false;
  }

  // ── Check 2: Score table schema ───────────────────────────────────────────
  console.log("\n▶ Check 2: Score table schema");

  try {
    const score = await prisma.score.findFirst({
      select: {
        id: true,
        finalScore: true,
        breakdown: true,
        targetModel: true,
        judgeModel: true,
      },
    });

    if (!score) {
      console.log("  ⚠️  No scores in database yet (expected for fresh migration)");
      console.log("  ✅ Score table schema appears correct (no errors thrown)");
    } else {
      // Check that finalScore is an integer (0-100 range)
      if (typeof score.finalScore === "number" && Number.isInteger(score.finalScore)) {
        console.log(`  ✅ finalScore is INTEGER: ${score.finalScore}`);

        if (score.finalScore >= 0 && score.finalScore <= 100) {
          console.log(`  ✅ finalScore in valid range (0-100)`);
        } else {
          console.log(
            `  ❌ finalScore out of range: ${score.finalScore} (should be 0-100)`
          );
          allGood = false;
        }
      } else {
        console.log(`  ❌ finalScore is not an integer: ${typeof score.finalScore}`);
        allGood = false;
      }

      // Check breakdown is JSON
      if (typeof score.breakdown === "object") {
        console.log(`  ✅ breakdown is JSON object`);
      } else {
        console.log(`  ❌ breakdown is not an object: ${typeof score.breakdown}`);
        allGood = false;
      }

      // Check targetModel and judgeModel exist
      console.log(`  ✅ targetModel exists: ${score.targetModel}`);
      console.log(`  ✅ judgeModel exists: ${score.judgeModel}`);
    }
  } catch (err) {
    console.error(`  ❌ Error reading Score table:`, err);
    allGood = false;
  }

  // ── Check 3: Seeded problems have correct values ──────────────────────────
  console.log("\n▶ Check 3: Seeded PROMPT problems");

  try {
    const invoiceProblem = await prisma.problem.findUnique({
      where: { slug: "structured-invoice-extraction" },
      select: {
        slug: true,
        track: true,
        modelVersion: true,
        judgeModelVersion: true,
        evaluatorType: true,
        outcomeWeightPct: true,
        processWeightPct: true,
      },
    });

    if (!invoiceProblem) {
      console.log(
        "  ❌ 'structured-invoice-extraction' not found. Run: pnpm db:seed-problems"
      );
      allGood = false;
    } else {
      console.log(`  ✅ Problem '${invoiceProblem.slug}' found`);
      console.log(`     Track: ${invoiceProblem.track}`);
      console.log(`     Model: ${invoiceProblem.modelVersion}`);
      console.log(
        `     Judge: ${invoiceProblem.judgeModelVersion ?? "(defaults to modelVersion)"}`
      );
      console.log(`     EvaluatorType: ${invoiceProblem.evaluatorType}`);
      console.log(
        `     Weights: outcome=${invoiceProblem.outcomeWeightPct}% process=${invoiceProblem.processWeightPct}%`
      );

      // Check that it's configured for unified grading
      if (invoiceProblem.track === "PROMPT") {
        console.log(`  ✅ Track is PROMPT (unified grader supports this)`);
      } else {
        console.log(`  ⚠️  Track is ${invoiceProblem.track} (unified grader only supports PROMPT for now)`);
      }

      if (invoiceProblem.evaluatorType === "LLM_OUTCOME") {
        console.log(`  ✅ EvaluatorType is LLM_OUTCOME (correct for unified grading)`);
      } else {
        console.log(
          `  ⚠️  EvaluatorType is ${invoiceProblem.evaluatorType} (should be LLM_OUTCOME for unified grading)`
        );
      }
    }
  } catch (err) {
    console.error(`  ❌ Error reading problems:`, err);
    allGood = false;
  }

  // ── Check 4: Unified grader file exists ───────────────────────────────────
  console.log("\n▶ Check 4: Unified grader implementation");

  try {
    const { runUnifiedGrader } = await import("../src/grader/unified-grader.js");
    if (typeof runUnifiedGrader === "function") {
      console.log(`  ✅ unified-grader.ts exists and exports runUnifiedGrader`);
    } else {
      console.log(`  ❌ runUnifiedGrader is not a function`);
      allGood = false;
    }
  } catch (err) {
    console.error(`  ❌ Could not import unified-grader.ts:`, err);
    allGood = false;
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log("\n" + "=".repeat(70));
  if (allGood) {
    console.log("✅ Migration verification PASSED");
    console.log("\nNext steps:");
    console.log("  1. Run tests: pnpm --filter @promptcode/worker test:grader");
    console.log("  2. Run tests: pnpm --filter @promptcode/worker test:injection");
    console.log("  3. Submit a test prompt via the API to verify end-to-end");
  } else {
    console.log("❌ Migration verification FAILED");
    console.log("\nPlease check the errors above and:");
    console.log("  1. Ensure migration was applied: cd packages/db && npx prisma migrate deploy");
    console.log("  2. Regenerate client: cd packages/db && npx prisma generate");
    console.log("  3. Re-seed problems: pnpm db:seed-problems");
  }
  console.log("=".repeat(70));

  process.exit(allGood ? 0 : 1);
}

main()
  .catch((err) => {
    console.error("Verification script failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
