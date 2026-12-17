import crypto from "crypto";
import {
  applyEvaluationResultTransaction,
  normalizeSubmissionInput,
  prisma,
  type EvaluatorEngineType,
  type NormalizedSubmissionPayload,
  type ProgressionOutcome,
} from "@promptcode/db";
import { DeterministicEvaluator } from "./deterministic.js";
import { HybridAndAiEvaluator } from "./hybrid.js";
import type {
  ChallengeEvaluator,
  EvaluationContext,
  StandardizedEvaluationResult,
} from "./types.js";

const EVALUATORS: ChallengeEvaluator[] = [
  new DeterministicEvaluator(),
  new HybridAndAiEvaluator(),
];

export function resolveEvaluator(
  engine: EvaluatorEngineType
): ChallengeEvaluator {
  for (const ev of EVALUATORS) {
    if (ev.supportedEngines.includes(engine)) {
      return ev;
    }
  }
  throw new Error(`No evaluator registered for engine "${engine}"`);
}

export function buildCacheKey(params: {
  problemId: string;
  challengeVersion: number;
  evaluatorVersion: string;
  modelVersion: string;
  isSampleRun: boolean;
  payloadText: string;
}): string {
  const hash = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        p: params.problemId,
        cv: params.challengeVersion,
        ev: params.evaluatorVersion,
        mv: params.modelVersion,
        s: params.isSampleRun,
        t: params.payloadText,
      })
    )
    .digest("hex");
  return `eval:${params.problemId}:v${params.challengeVersion}:${hash}`;
}

export async function evaluateSubmissionThroughRouter(
  submissionId: string,
  opts?: { userApiKey?: string }
): Promise<{
  result: StandardizedEvaluationResult;
  progression: ProgressionOutcome;
  cacheHit: boolean;
}> {
  const submission = await prisma.submission.findUniqueOrThrow({
    where: { id: submissionId },
    include: {
      problem: {
        include: {
          goldenDatasets: {
            where: { isActive: true },
            orderBy: [{ visibility: "asc" }, { createdAt: "asc" }],
          },
        },
      },
    },
  });

  const { problem } = submission;
  const submissionType = submission.submissionType ?? problem.submissionType;

  const normalized = normalizeSubmissionInput(
    {
      submittedPayload: submission.submittedPayload ?? undefined,
      prompt: extractFallbackText(submission.interactionTrace, submission.rawOutput),
    },
    submissionType
  );

  if (!normalized.ok) {
    throw new Error(`Submission validation failed: ${normalized.error}`);
  }

  const payload: NormalizedSubmissionPayload = normalized.payload;
  const publicDatasets = problem.goldenDatasets.filter(
    (d) => d.visibility === "PUBLIC"
  );
  const hiddenDatasets = problem.goldenDatasets.filter(
    (d) => d.visibility === "HIDDEN"
  );

  const cacheKey = buildCacheKey({
    problemId: problem.id,
    challengeVersion: problem.challengeVersion,
    evaluatorVersion: problem.evaluatorVersion,
    modelVersion:
      problem.evaluationStrategy === "DETERMINISTIC"
        ? "deterministic"
        : problem.modelVersion,
    isSampleRun: submission.isSampleRun,
    payloadText: payload.rawText,
  });

  // Safe caching: only reuse identical pinned version evaluations when no BYOK key is passed
  if (!opts?.userApiKey) {
    const cached = await prisma.evaluationCache
      .findUnique({ where: { cacheKey } })
      .catch(() => null);

    if (
      cached &&
      (!cached.expiresAt || cached.expiresAt.getTime() > Date.now())
    ) {
      const snap = cached.resultSnapshot as unknown as StandardizedEvaluationResult;
      const rehydrated: StandardizedEvaluationResult = {
        ...snap,
        submissionId: submission.id,
        timestamp: new Date().toISOString(),
        traceEntries: [
          ...(Array.isArray(snap.traceEntries) ? snap.traceEntries : []),
          { type: "evaluation_cache_hit", cacheKey, at: new Date().toISOString() },
        ],
      };

      await prisma.evaluationCache
        .update({
          where: { id: cached.id },
          data: { hitCount: { increment: 1 } },
        })
        .catch(() => undefined);

      const progression = await persistEvaluation(submission.id, rehydrated);
      return { result: rehydrated, progression, cacheHit: true };
    }
  }

  const evaluator = resolveEvaluator(problem.evaluatorEngine);

  const ctx: EvaluationContext = {
    submission,
    problem,
    payload,
    publicDatasets,
    hiddenDatasets,
    allDatasets: problem.goldenDatasets,
    isSampleRun: submission.isSampleRun,
    ...(opts?.userApiKey ? { userApiKey: opts.userApiKey } : {}),
  };

  const result = await evaluator.evaluate(ctx);

  // Store safe cache snapshot (only for deterministic or non-failed runs without user keys)
  if (!opts?.userApiKey && result.status === "SCORED") {
    const ttlHours = problem.evaluationStrategy === "DETERMINISTIC" ? 168 : 24;
    await prisma.evaluationCache
      .upsert({
        where: { cacheKey },
        create: {
          cacheKey,
          problemId: problem.id,
          challengeVersion: problem.challengeVersion,
          evaluatorVersion: problem.evaluatorVersion,
          modelVersion: result.targetModel,
          resultSnapshot: JSON.parse(JSON.stringify(result)),
          expiresAt: new Date(Date.now() + ttlHours * 3600_000),
        },
        update: {
          resultSnapshot: JSON.parse(JSON.stringify(result)),
          expiresAt: new Date(Date.now() + ttlHours * 3600_000),
        },
      })
      .catch(() => undefined);
  }

  const progression = await persistEvaluation(submission.id, result);
  return { result, progression, cacheHit: false };
}

async function persistEvaluation(
  submissionId: string,
  result: StandardizedEvaluationResult
): Promise<ProgressionOutcome> {
  return applyEvaluationResultTransaction(prisma, {
    submissionId,
    finalScore: result.score,
    outcomeScore: result.outcomeScore,
    processScore: result.processScore,
    rawOutput: JSON.parse(JSON.stringify(result.rawOutput)),
    traceAppend: result.traceEntries.map((t) => JSON.parse(JSON.stringify(t))),
    breakdown: JSON.parse(JSON.stringify(result.breakdown)),
    metrics: JSON.parse(JSON.stringify(result.metrics)),
    targetModel: result.targetModel,
    judgeModel: result.judgeModel,
    judgePromptVersion: result.judgePromptVersion,
    evaluatorEngine: result.evaluatorEngine,
    evaluatorVersion: result.evaluatorVersion,
    evaluationStrategy: result.evaluationStrategy,
    executionTimeMs: result.executionTimeMs,
    memoryUsedKb: result.memoryUsedKb,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    estimatedCostUsd: result.estimatedCostUsd,
    publicTestsPassed: result.publicTestResults.filter((t) => t.passed).length,
    publicTestsTotal: result.publicTestResults.length,
    hiddenTestsPassed: result.hiddenTestSummary.passed,
    hiddenTestsTotal: result.hiddenTestSummary.total,
    failureCategory: result.failureCategory,
  });
}

function extractFallbackText(trace: unknown, rawOutput: unknown): string {
  if (typeof rawOutput === "string" && rawOutput.trim()) return rawOutput;
  if (Array.isArray(trace)) {
    for (let i = trace.length - 1; i >= 0; i--) {
      const entry = trace[i] as Record<string, unknown> | null;
      if (!entry) continue;
      if (typeof entry.content === "string" && entry.content.trim()) {
        return entry.content;
      }
      const p = entry.payload as Record<string, unknown> | undefined;
      if (typeof p?.content === "string" && p.content.trim()) {
        return p.content;
      }
    }
  }
  return "";
}
