/**
 * poller.ts
 * Direct-DB job poller — polls the Job table every 5 s for CREATED jobs,
 * claims one at a time (status → GRADING), runs the deterministic grader,
 * then writes Score and transitions Submission → GRADED.
 *
 * This is the self-contained polling loop for Step 1.5. It runs in parallel
 * with pg-boss (which handles queueing). pg-boss creates the Job rows;
 * this poller consumes them.
 *
 * Claim-then-process prevents double-processing even under multiple workers
 * because the UPDATE ... WHERE status = 'CREATED' is atomic in Postgres.
 *
 * Retry logic:
 *   - On failure: increment attemptCount. If attemptCount < maxAttempts,
 *     reset status → CREATED for the next poll cycle.
 *   - If attemptCount >= maxAttempts: mark FAILED + Submission.FAILED.
 */

import { prisma } from "@promptcode/db";
import { runDeterministicGrader } from "./grader/deterministic-grader.js";
import { computeProcessScore } from "./grader/process-scorer.js";

const POLL_INTERVAL_MS = 5_000;
const MAX_ATTEMPTS = 3;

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
  // (Prisma doesn't support UPDATE...RETURNING directly, so we do it in a
  // raw transaction: find + update in one round-trip via $transaction)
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
  // We use a transaction to find + update atomically.
  // findFirst + update in the same tx is safe because Postgres serialises them.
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

// ── Core grading logic ────────────────────────────────────────────────────────

async function gradeOne(submissionId: string): Promise<void> {
  // 1. Load everything we need
  const submission = await prisma.submission.findUniqueOrThrow({
    where: { id: submissionId },
    include: {
      problem: {
        include: { goldenDatasets: { where: { isActive: true } } },
      },
    },
  });

  const { problem } = submission;
  const evaluatorConfig = problem.evaluatorConfig as Record<string, unknown> | null;
  const gradingMethod =
    (evaluatorConfig?.["gradingMethod"] as string | undefined) ?? "EXACT_MATCH";

  console.log(
    `[poller] Grading submission ${submissionId} | ` +
    `problem=${problem.slug} | method=${gradingMethod}`
  );

  // 2. Extract submitted content from the interaction trace
  const submissionContent = extractSubmissionContent(submission.interactionTrace);

  if (!submissionContent.trim()) {
    throw new Error("Submission content is empty — cannot grade.");
  }

  // 3. Determine pinned model
  // evaluatorConfig may carry judgeModel; fallback to LLM_JUDGE_MODEL env
  const modelVersion =
    (evaluatorConfig?.["judgeModel"] as string | undefined) ??
    process.env.LLM_JUDGE_MODEL ??
    "claude-3-5-sonnet-20241022";

  // 4. Run deterministic grader
  const gradeResult = await runDeterministicGrader({
    submissionId,
    submissionContent,
    gradingMethod,
    modelVersion,
    goldenDatasets: problem.goldenDatasets,
    evaluatorConfig,
    // Extra context for LLM_JUDGE rubric
    problemTitle: problem.title,
    problemDescription: problem.description,
    scoringRubric: problem.scoringRubric,
  });

  // 5. If not yet implemented (LLM_JUDGE / SANDBOX_TEST), leave in GRADING
  if (!gradeResult.implemented) {
    console.log(
      `[poller] ${gradingMethod} not implemented yet — submission ${submissionId} remains RUNNING`
    );
    // Leave job ACTIVE — it will be left for future steps
    // We return without marking GRADED/FAILED
    return;
  }

  // 6. Process score — always computed from interactionTrace (never 0 placeholder).
  // Uses heuristic Layer B: iterationCount, specificityDelta, constraintKeywordGrowth.
  // Override weights per-problem via evaluatorConfig.processWeights.
  const processScoreResult = computeProcessScore({
    interactionTrace: submission.interactionTrace as unknown[],
    track: problem.track,
    evaluatorConfig,
  });
  const processScore = processScoreResult.processScore;

  const finalScore =
    (problem.outcomeWeightPct / 100) * gradeResult.outcomeScore +
    (problem.processWeightPct / 100) * processScore;

  const now = new Date();

  // 7. Write Score row + update Submission in one transaction
  await prisma.$transaction(async (tx) => {
    // Score row
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const outcomeDetailsJson = JSON.parse(JSON.stringify(gradeResult.details)) as any;

    await tx.score.create({
      data: {
        submissionId,
        problemId: problem.id,
        outcomeRaw: gradeResult.outcomeScore,
        outcomeDetails: outcomeDetailsJson,
        processRaw: processScore,
        processDimensions: JSON.parse(JSON.stringify({
          ...processScoreResult.dimensions,
          weights: processScoreResult.weights,
          firstRevisionWordCount: processScoreResult.firstRevisionWordCount,
          lastRevisionWordCount: processScoreResult.lastRevisionWordCount,
        })) as any,
        processJudgeFeedback: null,
        judgeModel: modelVersion,
        judgePromptVersion: "1.5.0-heuristic",
        judgeLatencyMs: 0,
        finalScore,
      },
    });

    await tx.submission.update({
      where: { id: submissionId },
      data: {
        status: "SCORED",
        outcomeScore: gradeResult.outcomeScore,
        processScore,
        finalScore,
        scoredAt: now,
      },
    });

    // Upsert LeaderboardEntry
    const existing = await tx.leaderboardEntry.findUnique({
      where: { userId_problemId: { userId: submission.userId, problemId: problem.id } },
      select: { bestFinalScore: true, submissionCount: true },
    });

    if (!existing) {
      await tx.leaderboardEntry.create({
        data: {
          userId: submission.userId,
          problemId: problem.id,
          bestFinalScore: finalScore,
          bestSubmissionId: submissionId,
          submissionCount: 1,
          lastSubmittedAt: now,
        },
      });
    } else {
      await tx.leaderboardEntry.update({
        where: { userId_problemId: { userId: submission.userId, problemId: problem.id } },
        data: {
          submissionCount: { increment: 1 },
          lastSubmittedAt: now,
          ...(finalScore > existing.bestFinalScore
            ? { bestFinalScore: finalScore, bestSubmissionId: submissionId }
            : {}),
        },
      });
    }
  });

  // 8. Append grading trace entry outside the tx (design rule §2)
  const currentTrace = submission.interactionTrace as unknown[];
  const updatedTrace = [
    ...currentTrace,
    {
      timestamp: now.toISOString(),
      event: "grading_completed",
      payload: {
        gradingMethod,
        outcomeScore: gradeResult.outcomeScore,
        processScore: processScorePlaceholder,
        finalScore,
        details: gradeResult.details,
      },
    },
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await prisma.submission.update({
    where: { id: submissionId },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: { interactionTrace: JSON.parse(JSON.stringify(updatedTrace)) as any },
  });

  console.log(
    `[poller] Submission ${submissionId} SCORED: ` +
    `outcome=${(gradeResult.outcomeScore * 100).toFixed(1)}% ` +
    `final=${(finalScore * 100).toFixed(1)}%`
  );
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

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Pull the user's original submission text from the interaction trace.
 * The client SubmitPanel stores the final text in the last "revision" event
 * (snapshot payload) or the "submit_clicked" event's finalLength context.
 * We also check for a "submission_received" event with contentLength.
 *
 * Priority: look for a "revision" event with a snapshot; fall back to
 * the first event's content (legacy API shape).
 */
function extractSubmissionContent(trace: unknown): string {
  if (!Array.isArray(trace) || trace.length === 0) return "";

  // Find the last revision snapshot (most recent text state)
  for (let i = trace.length - 1; i >= 0; i--) {
    const event = trace[i] as Record<string, unknown>;
    if (event["event"] === "revision") {
      const payload = event["payload"] as Record<string, unknown> | undefined;
      if (typeof payload?.["snapshot"] === "string") {
        return payload["snapshot"];
      }
    }
  }

  // Fall back: first event that has a "content" field (old API shape)
  for (const event of trace) {
    const e = event as Record<string, unknown>;
    if (typeof e["content"] === "string" && e["content"].trim()) {
      return e["content"];
    }
  }

  return "";
}
