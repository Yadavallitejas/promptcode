import { prisma } from "@promptcode/db";
import { runUnifiedGrader } from "../grader/unified-grader.js";

// ─────────────────────────────────────────────────────────────────────────────
// grade-submission — Unified grading for PROMPT track
//
// Pipeline:
//   1. Load submission + problem + golden datasets
//   2. Run unified grader:
//      a. Call target model (problem.modelVersion) with submitted prompt
//      b. Check format if constraints specify one
//      c. Call judge model (problem.judgeModelVersion) to score 0-100
//      d. Apply injection penalty if detected
//   3. Persist score + update submission status
//   4. Update leaderboard
//
// Design: Every PROMPT submission gets ONE score from the analyzing model
// that judges output against problem statement — no split between deterministic
// and LLM paths.
// ─────────────────────────────────────────────────────────────────────────────

export async function gradeSubmission(submissionId: string): Promise<void> {
  // ── 1. Load context ───────────────────────────────────────────────────────
  const submission = await prisma.submission.findUniqueOrThrow({
    where: { id: submissionId },
    include: {
      problem: {
        include: {
          goldenDatasets: { where: { isActive: true } },
        },
      },
    },
  });

  const { problem } = submission;

  if (problem.track !== "PROMPT") {
    throw new Error(
      `Unified grader only supports PROMPT track. Problem ${problem.slug} is ${problem.track}.`
    );
  }

  if (problem.goldenDatasets.length === 0) {
    throw new Error(`Problem ${problem.id} has no active golden datasets`);
  }

  const submissionContent = extractSubmissionContent(submission.interactionTrace, submission.rawOutput);

  if (!submissionContent) {
    throw new Error(`Submission ${submissionId} has no content to grade`);
  }

  // ── 2. Run unified grader ─────────────────────────────────────────────────
  const judgeModelVersion = problem.judgeModelVersion ?? problem.modelVersion;

  const graderResult = await runUnifiedGrader({
    submissionId,
    submissionContent,
    problemTitle: problem.title,
    problemDescription: problem.description,
    problemConstraints: problem.constraints,
    scoringRubric: problem.scoringRubric,
    modelVersion: problem.modelVersion,
    judgeModelVersion,
    goldenDatasets: problem.goldenDatasets,
  });

  const now = new Date();

  // ── 3. Persist score + update submission ─────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await prisma.$transaction(async (tx: any) => {
    // Create Score record
    await tx.score.create({
      data: {
        submissionId,
        problemId: problem.id,
        finalScore: graderResult.finalScore,
        breakdown: graderResult.breakdown as Record<string, unknown>,
        targetModel: graderResult.targetModel,
        judgeModel: graderResult.judgeModel,
        judgePromptVersion: graderResult.judgePromptVersion,
        judgeLatencyMs: graderResult.totalLatencyMs,
      },
    });

    // Update Submission with SCORED status
    // Store finalScore as float 0-1 for backward compat with existing code
    const finalScoreFloat = graderResult.finalScore / 100;

    await tx.submission.update({
      where: { id: submissionId },
      data: {
        status: "SCORED",
        finalScore: finalScoreFloat,
        scoredAt: now,
      },
    });

    // ── 4. Upsert LeaderboardEntry ───────────────────────────────────────────
    const existing = await tx.leaderboardEntry.findUnique({
      where: { userId_problemId: { userId: submission.userId, problemId: problem.id } },
      select: { bestFinalScore: true, submissionCount: true },
    });

    if (!existing) {
      await tx.leaderboardEntry.create({
        data: {
          userId: submission.userId,
          problemId: problem.id,
          bestFinalScore: finalScoreFloat,
          bestSubmissionId: submissionId,
          submissionCount: 1,
          lastSubmittedAt: now,
        },
      });
    } else {
      await tx.leaderboardEntry.update({
        where: {
          userId_problemId: { userId: submission.userId, problemId: problem.id },
        },
        data: {
          submissionCount: { increment: 1 },
          lastSubmittedAt: now,
          // Only update best score if this submission is better
          ...(finalScoreFloat > existing.bestFinalScore
            ? { bestFinalScore: finalScoreFloat, bestSubmissionId: submissionId }
            : {}),
        },
      });
    }

    // ── 5. Update User Streak ────────────────────────────────────────────────
    const user = await tx.user.findUnique({
      where: { id: submission.userId },
      select: { currentStreak: true, longestStreak: true, lastActiveDate: true },
    });

    if (user) {
      const todayUtcDays = Math.floor(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / (1000 * 60 * 60 * 24)
      );

      let newCurrentStreak = user.currentStreak;

      if (!user.lastActiveDate) {
        newCurrentStreak = 1;
      } else {
        const lastActive = new Date(user.lastActiveDate);
        const lastUtcDays = Math.floor(
          Date.UTC(lastActive.getUTCFullYear(), lastActive.getUTCMonth(), lastActive.getUTCDate()) /
            (1000 * 60 * 60 * 24)
        );
        const diffDays = todayUtcDays - lastUtcDays;

        if (diffDays === 1) {
          newCurrentStreak = user.currentStreak + 1;
        } else if (diffDays > 1) {
          newCurrentStreak = 1;
        }
      }

      const newLongestStreak = Math.max(user.longestStreak, newCurrentStreak);

      await tx.user.update({
        where: { id: submission.userId },
        data: {
          currentStreak: newCurrentStreak,
          longestStreak: newLongestStreak,
          lastActiveDate: now,
        },
      });
    }
  });

  console.log(
    `[grade-submission] Submission ${submissionId} scored: ` +
      `${graderResult.finalScore}/100 ` +
      `(injection=${graderResult.breakdown.injectionFlagged ? "YES" : "NO"}, ` +
      `latency=${(graderResult.totalLatencyMs / 1000).toFixed(1)}s)`
  );
}

// Extracts the original submission content from rawOutput or interactionTrace payload entries
function extractSubmissionContent(trace: unknown, rawOutput?: unknown): string {
  // 1. Check rawOutput if string or object
  if (typeof rawOutput === "string" && rawOutput.trim()) {
    return rawOutput;
  }
  if (rawOutput && typeof rawOutput === "object") {
    const rawObj = rawOutput as Record<string, unknown>;
    if (typeof rawObj["content"] === "string" && rawObj["content"].trim()) {
      return rawObj["content"];
    }
  }

  // 2. Check interactionTrace array
  if (Array.isArray(trace) && trace.length > 0) {
    for (let i = trace.length - 1; i >= 0; i--) {
      const item = trace[i] as Record<string, unknown>;
      if (!item) continue;

      // Check payload.content
      const payload = item["payload"] as Record<string, unknown> | undefined;
      if (typeof payload?.["content"] === "string" && payload["content"].trim()) {
        return payload["content"];
      }

      // Check payload.snapshot
      if (typeof payload?.["snapshot"] === "string" && payload["snapshot"].trim()) {
        return payload["snapshot"];
      }

      // Check item.content
      if (typeof item["content"] === "string" && item["content"].trim()) {
        return item["content"];
      }
    }
  }

  // 3. Fallback: stringify trace if non-empty string
  if (typeof trace === "string" && trace.trim()) {
    return trace;
  }

  return "";
}
