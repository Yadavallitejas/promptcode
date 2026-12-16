import type { Difficulty } from "@prisma/client";

export const PASS_THRESHOLD = 70;
export const RATING_ALGO_VERSION = "1.0.0";
export const DEFAULT_RATING = 1200;

export const DIFFICULTY_BASE_POINTS: Record<Difficulty, number> = {
  BEGINNER: 50,
  EASY: 100,
  MEDIUM: 200,
  HARD: 350,
  EXPERT: 500,
};

export const DIFFICULTY_EXPECTED_RATING: Record<Difficulty, number> = {
  BEGINNER: 1000,
  EASY: 1200,
  MEDIUM: 1450,
  HARD: 1700,
  EXPERT: 1950,
};

export const DIFFICULTY_RANK: Record<Difficulty, number> = {
  BEGINNER: 1,
  EASY: 2,
  MEDIUM: 3,
  HARD: 4,
  EXPERT: 5,
};

export interface XpComputationInput {
  basePoints: number;
  score: number; // 0 - 100
  alreadyAwardedXp: number;
  alreadySolved: boolean;
}

export interface XpComputationResult {
  targetTotalXp: number;
  xpDelta: number;
  passed: boolean;
  firstSolveBonus: number;
}

/**
 * Separates cumulative Challenge XP / Points from Elo Domain Skill Rating.
 * Prevents unlimited point farming via delta-only awards capped by challenge points.
 */
export function computeEarnedXp(input: XpComputationInput): XpComputationResult {
  const clampedScore = Math.max(0, Math.min(100, Math.round(input.score)));
  const passed = clampedScore >= PASS_THRESHOLD;

  let targetTotalXp = 0;
  let firstSolveBonus = 0;

  if (passed) {
    // Full base points on pass, plus a one-time 25% first-solve bonus
    const bonus = Math.round(input.basePoints * 0.25);
    firstSolveBonus = bonus;
    targetTotalXp = input.basePoints + bonus;
  } else if (clampedScore >= 30) {
    // Partial credit (up to 50% of base points, no solve bonus)
    targetTotalXp = Math.floor(input.basePoints * (clampedScore / 100) * 0.5);
  }

  const xpDelta = Math.max(0, targetTotalXp - Math.max(0, input.alreadyAwardedXp));

  return {
    targetTotalXp: Math.max(input.alreadyAwardedXp, targetTotalXp),
    xpDelta,
    passed,
    firstSolveBonus: !input.alreadySolved && passed ? firstSolveBonus : 0,
  };
}

export interface DomainRatingUpdateInput {
  currentRating: number;
  domainAttemptCount: number;
  difficulty: Difficulty;
  score: number; // 0 - 100
  attemptsOnProblem: number;
  alreadySolved: boolean;
}

export interface DomainRatingUpdateResult {
  oldRating: number;
  newRating: number;
  delta: number;
}

/**
 * Versioned Elo-like domain skill rating calculation.
 * Accounts for challenge difficulty, score performance, domain experience,
 * and repeat-attempt dampening so easy challenges cannot inflate ratings indefinitely.
 */
export function computeDomainRatingDelta(
  input: DomainRatingUpdateInput
): DomainRatingUpdateResult {
  const oldRating = input.currentRating;
  const challengeRating = DIFFICULTY_EXPECTED_RATING[input.difficulty] ?? 1200;
  const actualPerformance = Math.max(0, Math.min(1, input.score / 100));

  const expectedPerformance =
    1 / (1 + Math.pow(10, (challengeRating - oldRating) / 400));

  const baseK = input.domainAttemptCount < 5 ? 36 : 24;

  let repeatMultiplier = 1.0;
  if (input.alreadySolved) {
    repeatMultiplier = 0.1;
  } else if (input.attemptsOnProblem > 0) {
    repeatMultiplier = 0.5;
  }

  let rawDelta = Math.round(
    baseK * repeatMultiplier * (actualPerformance - expectedPerformance)
  );

  // Prevent easy-problem farming above challengeRating + 150
  if (input.alreadySolved && rawDelta > 0 && oldRating >= challengeRating + 150) {
    rawDelta = 0;
  }

  // Ensure passing a harder challenge on first solve never lowers rating
  if (!input.alreadySolved && input.score >= PASS_THRESHOLD && rawDelta < 2) {
    rawDelta = oldRating <= challengeRating + 200 ? 2 : 0;
  }

  const newRating = Math.max(400, Math.min(3500, oldRating + rawDelta));

  return {
    oldRating,
    newRating,
    delta: newRating - oldRating,
  };
}

export interface DomainRatingSummary {
  rating: number;
  solvedCount: number;
  attemptCount: number;
}

/**
 * Computes global skill rating across active domains.
 * Weighted average favoring strongest specializations + modest verified breadth bonus.
 */
export function computeGlobalRating(domains: DomainRatingSummary[]): number {
  const active = domains
    .filter((d) => d.attemptCount > 0)
    .sort((a, b) => b.rating - a.rating);

  if (active.length === 0) return DEFAULT_RATING;

  let weightedSum = 0;
  let weightTotal = 0;

  active.forEach((d, idx) => {
    const w = Math.pow(0.85, idx);
    weightedSum += d.rating * w;
    weightTotal += w;
  });

  const avg = weightedSum / weightTotal;
  const solvedDomains = active.filter((d) => d.solvedCount > 0).length;
  const breadthBonus = Math.min(150, solvedDomains * 12);

  return Math.max(400, Math.min(3650, Math.round(avg + breadthBonus)));
}

export function normalizeScorePercent(score: number | null | undefined): number {
  if (score === null || score === undefined || Number.isNaN(score)) return 0;
  if (score <= 1 && score >= 0) {
    return Math.round(score * 100);
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}
