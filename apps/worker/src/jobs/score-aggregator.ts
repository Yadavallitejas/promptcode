import { prisma } from "@promptcode/db";
import type { OutcomeResult } from "./outcome-scorer.js";
import type { JudgeResult } from "./llm-judge.js";


// ─────────────────────────────────────────────────────────────────────────────
// score-aggregator — Computes weighted final score and persists to DB
//
// Design rule #5: default weighting is 70% outcome / 30% process.
// The weights are read from the Problem row — never hardcoded.
// Writes: Score record, Submission.outcomeScore/processScore/finalScore,
//         LeaderboardEntry upsert.
// ─────────────────────────────────────────────────────────────────────────────

export interface AggregateInput {
  submissionId: string;
  problemId: string;
  userId: string;
  outcomeResult: OutcomeResult;
  processResult: JudgeResult;
  outcomeWeightPct: number; // From Problem row (default 70)
  processWeightPct: number; // From Problem row (default 30)
}

export async function aggregateScore(input: AggregateInput): Promise<void> {
  const {
    submissionId,
    problemId,
    userId,
    outcomeResult,
    processResult,
    outcomeWeightPct,
    processWeightPct,
  } = input;

  if (outcomeWeightPct + processWeightPct !== 100) {
    throw new Error(
      `Score weights must sum to 100. Got: ${outcomeWeightPct} + ${processWeightPct}`
    );
  }

  // Compute weighted final score (design rule #5 — read from Problem row)
  const finalScore =
    (outcomeWeightPct / 100) * outcomeResult.score +
    (processWeightPct / 100) * processResult.processScore;

  const now = new Date();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await prisma.$transaction(async (tx: any) => {
    // 1. Create Score record
    await tx.score.create({

      data: {
        submissionId,
        problemId,
        outcomeRaw: outcomeResult.score,
        outcomeDetails: outcomeResult.details as Record<string, unknown>,
        processRaw: processResult.processScore,
        processDimensions: processResult.dimensions,
        processJudgeFeedback: processResult.feedback,
        judgeModel: processResult.judgeModel,
        judgePromptVersion: processResult.judgePromptVersion,
        judgeLatencyMs: processResult.latencyMs,
        finalScore,
      },
    });

    // 2. Update Submission with scores + SCORED status
    await tx.submission.update({
      where: { id: submissionId },
      data: {
        status: "SCORED",
        outcomeScore: outcomeResult.score,
        processScore: processResult.processScore,
        finalScore,
        scoredAt: now,
      },
    });

    // 3. Upsert LeaderboardEntry — only update if this is a new personal best
    const existing = await tx.leaderboardEntry.findUnique({
      where: { userId_problemId: { userId, problemId } },
      select: { bestFinalScore: true, submissionCount: true },
    });

    if (!existing) {
      await tx.leaderboardEntry.create({
        data: {
          userId,
          problemId,
          bestFinalScore: finalScore,
          bestSubmissionId: submissionId,
          submissionCount: 1,
          lastSubmittedAt: now,
        },
      });
    } else {
      await tx.leaderboardEntry.update({
        where: { userId_problemId: { userId, problemId } },
        data: {
          submissionCount: { increment: 1 },
          lastSubmittedAt: now,
          // Only update best score if this submission is better
          ...(finalScore > existing.bestFinalScore
            ? { bestFinalScore: finalScore, bestSubmissionId: submissionId }
            : {}),
        },
      });
    }
  });

  console.log(
    `[score-aggregator] Submission ${submissionId} scored: ` +
    `outcome=${(outcomeResult.score * 100).toFixed(1)} ` +
    `process=${(processResult.processScore * 100).toFixed(1)} ` +
    `final=${(finalScore * 100).toFixed(1)} ` +
    `(${outcomeWeightPct}/${processWeightPct} weights)`
  );
}
