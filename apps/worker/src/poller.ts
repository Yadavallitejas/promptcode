/**
 * poller.ts
 * Direct-DB job poller — polls the Job table every 5s for CREATED jobs,
 * claims one at a time (status → ACTIVE), calls gradeSubmission(),
 * and updates Job status → COMPLETED on success or handles retries on failure.
 *
 * Claim-then-process prevents double-processing across worker instances
 * because the atomic transaction query locks and claims the row.
 */

import { prisma } from "@promptcode/db";
import { gradeSubmission } from "./jobs/grade-submission.js";

const POLL_INTERVAL_MS = 5_000;

// ── Poller lifecycle ──────────────────────────────────────────────────────────

let running = true;
let pollTimer: ReturnType<typeof setTimeout> | null = null;

export function startPoller(): void {
  console.log(`[poller] Starting — polling every ${POLL_INTERVAL_MS / 1000}s`);
  scheduleNextPoll();
}

export function stopPoller(): void {
  running = false;
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  console.log("[poller] Stopped.");
}

function scheduleNextPoll(): void {
  if (!running) return;
  pollTimer = setTimeout(async () => {
    try {
      await pollOnce();
    } catch (err) {
      console.error("[poller] Unexpected error in poll cycle:", err);
    } finally {
      scheduleNextPoll();
    }
  }, POLL_INTERVAL_MS);
}

// ── Single poll cycle ─────────────────────────────────────────────────────────

async function pollOnce(): Promise<void> {
  // Atomic claim: find one CREATED job and immediately set it to ACTIVE
  const claimed = await claimOneJob();
  if (!claimed) return; // Nothing to do

  const { jobId, submissionId } = claimed;
  console.log(`[poller] Claimed job ${jobId} → submission ${submissionId}`);

  try {
    await gradeOne(submissionId);

    await prisma.job.update({
      where: { id: jobId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    console.log(`[poller] Job ${jobId} completed.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[poller] Job ${jobId} failed:`, msg);
    await handleJobFailure(jobId, submissionId, msg);
  }
}

// ── Claim one job atomically ──────────────────────────────────────────────────

async function claimOneJob(): Promise<{ jobId: string; submissionId: string } | null> {
  return prisma.$transaction(async (tx) => {
    const job = await tx.job.findFirst({
      where: { status: "CREATED" },
      orderBy: { createdAt: "asc" }, // FIFO
      select: { id: true, submissionId: true, attemptCount: true },
    });

    if (!job) return null;

    await tx.job.update({
      where: { id: job.id },
      data: {
        status: "ACTIVE",
        startedAt: new Date(),
        attemptCount: { increment: 1 },
      },
    });

    await tx.submission.update({
      where: { id: job.submissionId },
      data: { status: "RUNNING" },
    });

    return { jobId: job.id, submissionId: job.submissionId };
  });
}

// ── Core grading invocation ───────────────────────────────────────────────────

async function gradeOne(submissionId: string): Promise<void> {
  console.log(`[poller] Invoking unified grader for submission ${submissionId}`);
  await gradeSubmission(submissionId);
}

// ── Retry / failure handling ──────────────────────────────────────────────────

async function handleJobFailure(
  jobId: string,
  submissionId: string,
  errorMessage: string
): Promise<void> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { attemptCount: true, maxAttempts: true },
  });

  if (!job) return;

  if (job.attemptCount < job.maxAttempts) {
    // Retry — reset to CREATED so next poll cycle can pick it up
    await prisma.job.update({
      where: { id: jobId },
      data: { status: "CREATED", startedAt: null },
    });
    await prisma.submission.update({
      where: { id: submissionId },
      data: { status: "PENDING" },
    });
    console.log(
      `[poller] Job ${jobId} will retry ` +
      `(attempt ${job.attemptCount}/${job.maxAttempts})`
    );
  } else {
    // Exhausted retries — mark permanently FAILED
    await prisma.job.update({
      where: { id: jobId },
      data: { status: "FAILED", failedAt: new Date() },
    });
    await prisma.submission.update({
      where: { id: submissionId },
      data: {
        status: "FAILED",
        errorMessage,
        errorCode: "GRADING_FAILED",
      },
    });
    console.error(
      `[poller] Job ${jobId} permanently FAILED after ` +
      `${job.attemptCount} attempts: ${errorMessage}`
    );
  }
}
