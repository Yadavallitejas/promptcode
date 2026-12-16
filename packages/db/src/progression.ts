import type {
  Difficulty,
  EvaluationStrategy,
  EvaluatorEngineType,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import {
  DIFFICULTY_BASE_POINTS,
  DIFFICULTY_RANK,
  PASS_THRESHOLD,
  RATING_ALGO_VERSION,
  computeDomainRatingDelta,
  computeEarnedXp,
  computeGlobalRating,
} from "./scoring";

export interface EvaluationPersistInput {
  submissionId: string;
  finalScore: number; // 0 - 100 integer
  outcomeScore: number; // 0.0 - 1.0
  processScore: number; // 0.0 - 1.0
  rawOutput: Prisma.InputJsonValue;
  traceAppend: Prisma.InputJsonValue[];
  breakdown: Prisma.InputJsonValue;
  metrics: Prisma.InputJsonValue;
  targetModel: string;
  judgeModel: string;
  judgePromptVersion?: string | null;
  evaluatorEngine: EvaluatorEngineType;
  evaluatorVersion: string;
  evaluationStrategy: EvaluationStrategy;
  executionTimeMs: number;
  memoryUsedKb?: number | null;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  publicTestsPassed: number;
  publicTestsTotal: number;
  hiddenTestsPassed: number;
  hiddenTestsTotal: number;
  failureCategory?: string | null;
}

export interface ProgressionOutcome {
  alreadyScored: boolean;
  xpAwarded: number;
  ratingDelta: number;
  newDomainRating: number | null;
  newGlobalRating: number | null;
  unlockedAchievements: string[];
}

export async function applyEvaluationResultTransaction(
  prisma: PrismaClient,
  input: EvaluationPersistInput
): Promise<ProgressionOutcome> {
  const idempotencyKey = `score:${input.submissionId}`;
  const clampedScore = Math.max(0, Math.min(100, Math.round(input.finalScore)));
  const finalScoreFloat = clampedScore / 100;
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const existingScore = await tx.score.findUnique({
      where: { idempotencyKey },
      select: { id: true },
    });

    if (existingScore) {
      return {
        alreadyScored: true,
        xpAwarded: 0,
        ratingDelta: 0,
        newDomainRating: null,
        newGlobalRating: null,
        unlockedAchievements: [],
      };
    }

    const submission = await tx.submission.findUniqueOrThrow({
      where: { id: input.submissionId },
      include: {
        problem: {
          select: {
            id: true,
            title: true,
            domainId: true,
            difficulty: true,
            points: true,
            evaluationStrategy: true,
          },
        },
      },
    });

    const existingTrace = Array.isArray(submission.interactionTrace)
      ? (submission.interactionTrace as Prisma.InputJsonValue[])
      : [];

    await tx.score.create({
      data: {
        submissionId: input.submissionId,
        problemId: submission.problemId,
        finalScore: clampedScore,
        breakdown: input.breakdown,
        targetModel: input.targetModel,
        judgeModel: input.judgeModel,
        judgePromptVersion: input.judgePromptVersion ?? null,
        judgeLatencyMs: input.executionTimeMs,
        evaluatorEngine: input.evaluatorEngine,
        evaluatorVersion: input.evaluatorVersion,
        evaluationStrategy: input.evaluationStrategy,
        executionTimeMs: input.executionTimeMs,
        memoryUsedKb: input.memoryUsedKb ?? null,
        inputTokens: input.inputTokens ?? 0,
        outputTokens: input.outputTokens ?? 0,
        estimatedCostUsd: input.estimatedCostUsd ?? 0,
        publicTestsPassed: input.publicTestsPassed,
        publicTestsTotal: input.publicTestsTotal,
        hiddenTestsPassed: input.hiddenTestsPassed,
        hiddenTestsTotal: input.hiddenTestsTotal,
        metrics: input.metrics,
        failureCategory: input.failureCategory ?? null,
        idempotencyKey,
      },
    });

    await tx.submission.update({
      where: { id: input.submissionId },
      data: {
        status: "SCORED",
        outcomeScore: input.outcomeScore,
        processScore: input.processScore,
        finalScore: finalScoreFloat,
        rawOutput: input.rawOutput,
        interactionTrace: [...existingTrace, ...input.traceAppend],
        evaluatorVersion: input.evaluatorVersion,
        scoredAt: now,
        errorMessage: null,
        errorCode: null,
      },
    });

    // Sample runs execute in worker sandbox without altering competitive progress/ratings.
    if (submission.isSampleRun) {
      return {
        alreadyScored: false,
        xpAwarded: 0,
        ratingDelta: 0,
        newDomainRating: null,
        newGlobalRating: null,
        unlockedAchievements: [],
      };
    }

    // 1. LeaderboardEntry — never overwrite best score with a lower score
    const existingLb = await tx.leaderboardEntry.findUnique({
      where: {
        userId_problemId: {
          userId: submission.userId,
          problemId: submission.problemId,
        },
      },
      select: { bestFinalScore: true },
    });

    if (!existingLb) {
      await tx.leaderboardEntry.create({
        data: {
          userId: submission.userId,
          problemId: submission.problemId,
          bestFinalScore: finalScoreFloat,
          bestSubmissionId: submission.id,
          submissionCount: 1,
          lastSubmittedAt: now,
        },
      });
    } else {
      await tx.leaderboardEntry.update({
        where: {
          userId_problemId: {
            userId: submission.userId,
            problemId: submission.problemId,
          },
        },
        data: {
          submissionCount: { increment: 1 },
          lastSubmittedAt: now,
          ...(finalScoreFloat > existingLb.bestFinalScore
            ? {
                bestFinalScore: finalScoreFloat,
                bestSubmissionId: submission.id,
              }
            : {}),
        },
      });
    }

    // 2. Challenge Progress + Anti-Farming XP Calculation
    const existingProgress = await tx.userChallengeProgress.findUnique({
      where: {
        userId_problemId: {
          userId: submission.userId,
          problemId: submission.problemId,
        },
      },
    });

    const basePoints =
      submission.problem.points ||
      DIFFICULTY_BASE_POINTS[submission.problem.difficulty] ||
      100;

    const xpCalc = computeEarnedXp({
      basePoints,
      score: clampedScore,
      alreadyAwardedXp: existingProgress?.awardedXp ?? 0,
      alreadySolved: existingProgress?.solved ?? false,
    });

    const nowSolved = Boolean(existingProgress?.solved) || xpCalc.passed;
    const firstSolvedAt =
      existingProgress?.firstSolvedAt ?? (xpCalc.passed ? now : null);

    await tx.userChallengeProgress.upsert({
      where: {
        userId_problemId: {
          userId: submission.userId,
          problemId: submission.problemId,
        },
      },
      create: {
        userId: submission.userId,
        problemId: submission.problemId,
        attempts: 1,
        bestScore: clampedScore,
        solved: nowSolved,
        awardedXp: xpCalc.targetTotalXp,
        firstSolvedAt,
        lastAttemptAt: now,
      },
      update: {
        attempts: { increment: 1 },
        bestScore: Math.max(existingProgress?.bestScore ?? 0, clampedScore),
        solved: nowSolved,
        awardedXp: xpCalc.targetTotalXp,
        firstSolvedAt,
        lastAttemptAt: now,
      },
    });

    if (xpCalc.xpDelta > 0) {
      await tx.xpEvent.create({
        data: {
          userId: submission.userId,
          problemId: submission.problemId,
          submissionId: submission.id,
          competitionId: submission.competitionId ?? null,
          points: xpCalc.xpDelta,
          reason: xpCalc.passed
            ? `Solved "${submission.problem.title}" (${clampedScore}/100)`
            : `Partial progress on "${submission.problem.title}" (${clampedScore}/100)`,
          idempotencyKey: `xp:${submission.id}`,
        },
      });
    }

    // 3. Domain Skill Rating & Global Rating
    let ratingDelta = 0;
    let newDomainRating: number | null = null;

    if (submission.problem.domainId) {
      const domainId = submission.problem.domainId;
      const existingDomainRating = await tx.domainRating.findUnique({
        where: { userId_domainId: { userId: submission.userId, domainId } },
      });

      const currentRating = existingDomainRating?.rating ?? 1200;
      const ratingUpdate = computeDomainRatingDelta({
        currentRating,
        domainAttemptCount: existingDomainRating?.attemptCount ?? 0,
        difficulty: submission.problem.difficulty,
        score: clampedScore,
        attemptsOnProblem: existingProgress?.attempts ?? 0,
        alreadySolved: existingProgress?.solved ?? false,
      });

      const newlySolvedInDomain =
        !existingProgress?.solved && xpCalc.passed ? 1 : 0;

      const prevBestDiff = existingDomainRating?.bestDifficulty;
      const nextBestDiff: Difficulty | null =
        xpCalc.passed &&
        (!prevBestDiff ||
          DIFFICULTY_RANK[submission.problem.difficulty] >
            DIFFICULTY_RANK[prevBestDiff])
          ? submission.problem.difficulty
          : prevBestDiff ?? null;

      await tx.domainRating.upsert({
        where: { userId_domainId: { userId: submission.userId, domainId } },
        create: {
          userId: submission.userId,
          domainId,
          rating: ratingUpdate.newRating,
          solvedCount: newlySolvedInDomain,
          attemptCount: 1,
          bestDifficulty: nextBestDiff,
        },
        update: {
          rating: ratingUpdate.newRating,
          attemptCount: { increment: 1 },
          solvedCount: { increment: newlySolvedInDomain },
          bestDifficulty: nextBestDiff,
        },
      });

      await tx.ratingHistory.create({
        data: {
          userId: submission.userId,
          domainId,
          submissionId: submission.id,
          oldRating: ratingUpdate.oldRating,
          newRating: ratingUpdate.newRating,
          delta: ratingUpdate.delta,
          algoVersion: RATING_ALGO_VERSION,
          reason: `${submission.problem.title} (${clampedScore}/100)`,
        },
      });

      ratingDelta = ratingUpdate.delta;
      newDomainRating = ratingUpdate.newRating;
    }

    const allDomainRatings = await tx.domainRating.findMany({
      where: { userId: submission.userId },
      select: { rating: true, solvedCount: true, attemptCount: true },
    });
    const newGlobalRating = computeGlobalRating(allDomainRatings);

    // 4. Streak Update
    const user = await tx.user.findUnique({
      where: { id: submission.userId },
      select: {
        currentStreak: true,
        longestStreak: true,
        lastActiveDate: true,
      },
    });

    let newCurrentStreak = user?.currentStreak ?? 0;
    if (!user?.lastActiveDate) {
      newCurrentStreak = 1;
    } else {
      const todayUtcDays = Math.floor(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) /
          86_400_000
      );
      const last = new Date(user.lastActiveDate);
      const lastUtcDays = Math.floor(
        Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()) /
          86_400_000
      );
      const diffDays = todayUtcDays - lastUtcDays;
      if (diffDays === 1) newCurrentStreak += 1;
      else if (diffDays > 1) newCurrentStreak = 1;
    }
    const newLongestStreak = Math.max(
      user?.longestStreak ?? 0,
      newCurrentStreak
    );

    // 5. Achievements Evaluation
    const [totalSolved, deterministicSolved, competitionCount] = await Promise.all([
      tx.userChallengeProgress.count({
        where: { userId: submission.userId, solved: true },
      }),
      tx.userChallengeProgress.count({
        where: {
          userId: submission.userId,
          solved: true,
          problem: { evaluationStrategy: "DETERMINISTIC" },
        },
      }),
      tx.competitionParticipant.count({
        where: { userId: submission.userId },
      }),
    ]);

    const solvedDomainsCount = allDomainRatings.filter(
      (d) => d.solvedCount > 0
    ).length;

    const candidateCodes: string[] = [];
    if (totalSolved >= 1) candidateCodes.push("FIRST_SOLVE");
    if (clampedScore === 100) candidateCodes.push("PERFECT_100");
    if (solvedDomainsCount >= 3) candidateCodes.push("MULTI_DOMAIN_3");
    if (totalSolved >= 10) candidateCodes.push("TEN_SOLVED");
    if (newCurrentStreak >= 3) candidateCodes.push("STREAK_3");
    if (newCurrentStreak >= 7) candidateCodes.push("STREAK_7");
    if (deterministicSolved >= 5) candidateCodes.push("DETERMINISTIC_PRO");
    if (competitionCount >= 1) candidateCodes.push("CONTEST_CHALLENGER");

    const unlockedAchievements: string[] = [];
    let achievementBonusXp = 0;

    if (candidateCodes.length > 0) {
      const achievements = await tx.achievement.findMany({
        where: { code: { in: candidateCodes } },
      });

      const alreadyEarned = await tx.userAchievement.findMany({
        where: {
          userId: submission.userId,
          achievementId: { in: achievements.map((a) => a.id) },
        },
        select: { achievementId: true },
      });
      const earnedIds = new Set(alreadyEarned.map((e) => e.achievementId));

      for (const ach of achievements) {
        if (earnedIds.has(ach.id)) continue;
        await tx.userAchievement.create({
          data: {
            userId: submission.userId,
            achievementId: ach.id,
          },
        });
        unlockedAchievements.push(ach.code);
        if (ach.xpReward > 0) {
          achievementBonusXp += ach.xpReward;
          await tx.xpEvent.create({
            data: {
              userId: submission.userId,
              points: ach.xpReward,
              reason: `Achievement unlocked: ${ach.title}`,
              idempotencyKey: `ach:${submission.userId}:${ach.code}`,
            },
          });
        }
      }
    }

    await tx.user.update({
      where: { id: submission.userId },
      data: {
        totalXp: { increment: xpCalc.xpDelta + achievementBonusXp },
        globalRating: newGlobalRating,
        currentStreak: newCurrentStreak,
        longestStreak: newLongestStreak,
        lastActiveDate: now,
      },
    });

    // 6. Competition Standings Update (strictly from verified scores)
    if (submission.competitionId) {
      await recomputeCompetitionParticipant(
        tx,
        submission.competitionId,
        submission.userId,
        now
      );
    }

    return {
      alreadyScored: false,
      xpAwarded: xpCalc.xpDelta + achievementBonusXp,
      ratingDelta,
      newDomainRating,
      newGlobalRating,
      unlockedAchievements,
    };
  });
}

async function recomputeCompetitionParticipant(
  tx: Prisma.TransactionClient,
  competitionId: string,
  userId: string,
  now: Date
): Promise<void> {
  const competition = await tx.competition.findUnique({
    where: { id: competitionId },
    include: { challenges: true },
  });
  if (!competition) return;

  const subs = await tx.submission.findMany({
    where: {
      competitionId,
      userId,
      isSampleRun: false,
      status: "SCORED",
      finalScore: { not: null },
    },
    orderBy: { submittedAt: "asc" },
    select: { problemId: true, finalScore: true, submittedAt: true },
  });

  const bestPerProblem = new Map<string, { score100: number; at: Date }>();
  for (const s of subs) {
    const score100 = Math.round((s.finalScore ?? 0) * 100);
    const prev = bestPerProblem.get(s.problemId);
    if (!prev || score100 > prev.score100) {
      bestPerProblem.set(s.problemId, { score100, at: s.submittedAt });
    }
  }

  let totalScore = 0;
  let solvedCount = 0;
  let penaltySeconds = 0;

  for (const cc of competition.challenges) {
    const best = bestPerProblem.get(cc.problemId);
    if (!best) continue;
    const scaledPoints = Math.round((best.score100 / 100) * cc.maxPoints);
    totalScore += scaledPoints;
    if (best.score100 >= PASS_THRESHOLD) {
      solvedCount += 1;
      penaltySeconds += Math.max(
        0,
        Math.floor(
          (best.at.getTime() - competition.startsAt.getTime()) / 1000
        )
      );
    }
  }

  await tx.competitionParticipant.upsert({
    where: {
      competitionId_userId: { competitionId, userId },
    },
    create: {
      competitionId,
      userId,
      totalScore,
      solvedCount,
      penaltySeconds,
      lastScoredAt: now,
    },
    update: {
      totalScore,
      solvedCount,
      penaltySeconds,
      lastScoredAt: now,
    },
  });
}
