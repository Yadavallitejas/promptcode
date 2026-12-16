import { prisma } from "@promptcode/db";
import { ProviderUnavailableError } from "./grader/model-caller.js";
import { gradeSubmission } from "./jobs/grade-submission.js";

const POLL_INTERVAL_MS = 2_000;
const STALE_JOB_TIMEOUT_MS = 5 * 60_000;

let running = true;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let lastStaleCheck = 0;

export function startPoller(): void {
  console.log(
    `[poller] Starting — polling every ${POLL_INTERVAL_MS / 1000}s`
  );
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

async function recoverStaleActiveJobs(): Promise<void> {
  const now = Date.now();
  if (now - lastStaleCheck < 30_000) return;
  lastStaleCheck = now;

  const cutoff = new Date(now - STALE_JOB_TIMEOUT_MS);
  const staleJobs = await prisma.job.findMany({
    where: { status: "ACTIVE", startedAt: { lt: cutoff } },
    select: { id: true, submissionId: true, attemptCount: true, maxAttempts: true },
  });

  for (const job of staleJobs) {
    if (job.attemptCount < job.maxAttempts) {
      await prisma.$transaction([
        prisma.job.update({
          where: { id: job.id },
          data: { status: "CREATED", startedAt: null },
        }),
        prisma.submission.update({
          where: { id: job.submissionId },
          data: { status: "PENDING" },
        }),
      ]);
      console.warn(`[poller] Recovered stale job ${job.id} back to CREATED.`);
    } else {
      await prisma.$transaction([
        prisma.job.update({
          where: { id: job.id },
          data: { status: "FAILED", failedAt: new Date(), payload: {} },
        }),
        prisma.submission.update({
          where: { id: job.submissionId },
          data: {
            status: "FAILED",
            errorCode: "WORKER_TIMEOUT",
            errorMessage:
              "Evaluation timed out while running in worker. Please try submitting again.",
          },
        }),
      ]);
      console.error(`[poller] Marked stale job ${job.id} permanently FAILED.`);
    }
  }
}

async function pollOnce(): Promise<void> {
  await recoverStaleActiveJobs();

  const claimed = await claimOneJob();
  if (!claimed) return;

  const { jobId, submissionId, payload } = claimed;
  console.log(`[poller] Claimed job ${jobId} → submission ${submissionId}`);

  try {
    await gradeSubmission(submissionId, payload);

    await prisma.job.update({
      where: { id: jobId },
      data: { status: "COMPLETED", completedAt: new Date(), payload: {} },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const nonRetryable =
      err instanceof ProviderUnavailableError &&
      [
        "PROVIDER_NOT_CONFIGURED",
        "PROVIDER_DISABLED",
        "BUDGET_EXCEEDED",
        "TOKEN_LIMIT_EXCEEDED",
        "UNPINNED_MODEL",
        "VISION_PROVIDER_NOT_CONFIGURED",
      ].includes(err.code);

    const errorCode =
      err instanceof ProviderUnavailableError ? err.code : "GRADING_FAILED";

    console.error(`[poller] Job ${jobId} failed (${errorCode}):`, msg);
    await handleJobFailure(jobId, submissionId, msg, errorCode, nonRetryable);
  }
}

async function claimOneJob(): Promise<{
  jobId: string;
  submissionId: string;
  payload: unknown;
} | null> {
  return prisma.$transaction(async (tx) => {
    const job = await tx.job.findFirst({
      where: { status: "CREATED" },
      orderBy: { createdAt: "asc" },
      select: { id: true, submissionId: true, payload: true },
    });

    if (!job) return null;

    // Atomic conditional update ensures two concurrent workers cannot claim same row
    const updated = await tx.job.updateMany({
      where: { id: job.id, status: "CREATED" },
      data: {
        status: "ACTIVE",
        startedAt: new Date(),
        attemptCount: { increment: 1 },
      },
    });

    if (updated.count === 0) return null;

    await tx.submission.update({
      where: { id: job.submissionId },
      data: { status: "RUNNING" },
    });

    return {
      jobId: job.id,
      submissionId: job.submissionId,
      payload: job.payload,
    };
  });
}

async function handleJobFailure(
  jobId: string,
  submissionId: string,
  errorMessage: string,
  errorCode: string,
  forceFail: boolean
): Promise<void> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { attemptCount: true, maxAttempts: true },
  });

  if (!job) return;

  if (!forceFail && job.attemptCount < job.maxAttempts) {
    await prisma.$transaction([
      prisma.job.update({
        where: { id: jobId },
        data: { status: "CREATED", startedAt: null },
      }),
      prisma.submission.update({
        where: { id: submissionId },
        data: { status: "PENDING" },
      }),
    ]);
  } else {
    await prisma.$transaction([
      prisma.job.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          failedAt: new Date(),
          payload: {},
          output: { errorCode, errorMessage },
        },
      }),
      prisma.submission.update({
        where: { id: submissionId },
        data: {
          status: "FAILED",
          errorMessage,
          errorCode,
        },
      }),
    ]);
  }
}
