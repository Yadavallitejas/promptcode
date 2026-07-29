import { prisma } from "@promptcode/db";
import { runSandbox } from "./run-sandbox.js";
import { scoreOutcome } from "./outcome-scorer.js";
import { judgeProcess } from "./llm-judge.js";
import { aggregateScore } from "./score-aggregator.js";

// ─────────────────────────────────────────────────────────────────────────────
// grade-submission — Main orchestrator
//
// Pipeline:
//   1. Load submission + problem + golden datasets
//   2. Run sandbox (captures interactionTrace)
//   3. Score outcome vs golden datasets
//   4. Judge process via pinned LLM
//   5. Aggregate final score + update DB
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

  if (problem.goldenDatasets.length === 0) {
    throw new Error(`Problem ${problem.id} has no active golden datasets`);
  }

  // ── 2. Run sandbox ────────────────────────────────────────────────────────
  const sandboxResult = await runSandbox({
    submissionId,
    track: problem.track,
    content: extractSubmissionContent(submission.interactionTrace),
    goldenDatasets: problem.goldenDatasets.map((gd: { id: string; inputPayload: unknown }) => ({
      id: gd.id,
      inputPayload: gd.inputPayload,
    })),

    imageOverride: problem.sandboxImage ?? undefined,
    timeoutMs: problem.sandboxTimeoutMs ?? undefined,
    memoryMb: problem.sandboxMemoryMb ?? undefined,
  });

  // Append sandbox trace entries (never overwrite — design rule #2)
  const updatedTrace = [
    ...(submission.interactionTrace as unknown[]),
    ...sandboxResult.traceEntries,
  ];

  await prisma.submission.update({
    where: { id: submissionId },
    data: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      interactionTrace: JSON.parse(JSON.stringify(updatedTrace)) as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rawOutput: JSON.parse(JSON.stringify(sandboxResult.rawOutput)) as any,
    },
  });


  // ── 3. Outcome scoring ────────────────────────────────────────────────────
  const outcomeResult = await scoreOutcome({
    evaluatorType: problem.evaluatorType,
    evaluatorConfig: problem.evaluatorConfig as Record<string, unknown> | null,
    rawOutput: sandboxResult.rawOutput,
    goldenDatasets: problem.goldenDatasets,
  });

  // ── 4. LLM process judging ────────────────────────────────────────────────
  const processResult = await judgeProcess({
    submissionId,
    track: problem.track,
    interactionTrace: updatedTrace,
    problem: {
      title: problem.title,
      description: problem.description,
      constraints: problem.constraints,
    },
  });

  // ── 5. Aggregate + persist ────────────────────────────────────────────────
  await aggregateScore({
    submissionId,
    problemId: problem.id,
    userId: submission.userId,
    outcomeResult,
    processResult,
    outcomeWeightPct: problem.outcomeWeightPct,
    processWeightPct: problem.processWeightPct,
  });
}

// Extracts the original submission content from the first trace entry
function extractSubmissionContent(trace: unknown): string {
  if (!Array.isArray(trace) || trace.length === 0) return "";
  const first = trace[0] as Record<string, unknown>;
  return typeof first["content"] === "string" ? first["content"] : "";
}
