import PgBoss from "pg-boss";
import { prisma } from "@promptcode/db";
import { gradeSubmission } from "./jobs/grade-submission.js";
import { startPoller, stopPoller } from "./poller.js";

// ─────────────────────────────────────────────────────────────────────────────
// promptcode Worker — pg-boss bootstrap + deterministic DB poller
//
// Two grading paths:
//   1. DB Poller (Step 1.5): polls Job table every 5s, runs EXACT/FUZZY grading.
//   2. pg-boss subscriber (Step 1.6+): receives grade-submission queue events,
//      runs full pipeline including LLM judge + sandbox.
//
// The DB poller handles all deterministic problems (EXACT_MATCH, FUZZY_MATCH).
// LLM_JUDGE and SANDBOX_TEST are handled by the full pg-boss pipeline.
// ─────────────────────────────────────────────────────────────────────────────

const QUEUE_NAME = "grade-submission";
const DATABASE_URL = process.env.DATABASE_URL;
const LLM_JUDGE_MODEL = process.env.LLM_JUDGE_MODEL;

if (!DATABASE_URL) {
  console.error("[worker] FATAL: DATABASE_URL is not set");
  process.exit(1);
}

// Design rule §3: warn (not fatal) — deterministic grader works without it.
// Full LLM judge pipeline (Step 1.6) requires it.
if (!LLM_JUDGE_MODEL) {
  console.warn(
    "[worker] WARNING: LLM_JUDGE_MODEL is not set. " +
    "Deterministic grading (EXACT_MATCH, FUZZY_MATCH) will work, " +
    "but LLM_JUDGE problems will remain in GRADING state until Step 1.6 is wired."
  );
}

const boss = new PgBoss({
  connectionString: DATABASE_URL,
  // Retry failed jobs up to 3 times with exponential backoff
  retryLimit: 3,
  retryDelay: 30,
  retryBackoff: true,
  // Archive completed jobs for 7 days for observability
  archiveCompletedAfterSeconds: 60 * 60 * 24 * 7,
  // Delete archived jobs after 30 days
  deleteAfterSeconds: 60 * 60 * 24 * 30,
});

boss.on("error", (err) => {
  console.error("[pg-boss] Error:", err);
});

async function start() {
  console.log("[worker] Starting pg-boss...");
  await boss.start();
  console.log("[worker] pg-boss started.");

  // Subscribe to grade-submission queue — pg-boss v10 API (handler receives Job[])
  await boss.work<{ submissionId: string }>(
    QUEUE_NAME,
    async (jobs) => {
      // pg-boss calls handler with an array of jobs
      for (const job of jobs) {
        const submissionId = job.data.submissionId;

        console.log(`[worker] Processing job ${job.id} → submission ${submissionId}`);

        try {
          // Update Job record with real pg-boss ID
          await prisma.job.update({
            where: { submissionId },
            data: {
              pgBossId: job.id,
              status: "ACTIVE",
              startedAt: new Date(),
              attemptCount: { increment: 1 },
            },
          });

          // Update Submission to RUNNING
          await prisma.submission.update({
            where: { id: submissionId },
            data: { status: "RUNNING" },
          });

          await gradeSubmission(submissionId);

          // Mark Job as COMPLETED
          await prisma.job.update({
            where: { submissionId },
            data: { status: "COMPLETED", completedAt: new Date() },
          });

          console.log(`[worker] Job ${job.id} completed successfully.`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[worker] Job ${job.id} failed:`, msg);

          // Mark Submission as FAILED
          await prisma.submission.update({
            where: { id: submissionId },
            data: { status: "FAILED", errorMessage: msg, errorCode: "WORKER_ERROR" },
          });

          // Mark Job as FAILED
          await prisma.job.update({
            where: { submissionId },
            data: {
              status: "FAILED",
              failedAt: new Date(),
              output: { error: msg },
            },
          });

          // Re-throw so pg-boss can apply retry logic
          throw err;
        }
      }
    }
  );

  console.log(`[worker] Subscribed to queue: ${QUEUE_NAME}`);
  console.log(`[worker] Judge model: ${LLM_JUDGE_MODEL ?? "(not set — deterministic only)"}`);

  // ── Start the deterministic DB poller (Step 1.5) ─────────────────────────
  startPoller();

  console.log("[worker] Ready. Waiting for jobs...");
}

start().catch((err) => {
  console.error("[worker] Startup failed:", err);
  process.exit(1);
});

// Graceful shutdown
async function shutdown(signal: string) {
  console.log(`[worker] ${signal} received. Shutting down gracefully...`);
  stopPoller();
  await boss.stop({ graceful: true, timeout: 30_000 });
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

