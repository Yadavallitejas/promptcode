import type {
  EvaluationStrategy,
  EvaluatorEngineType,
  GoldenDataset,
  NormalizedSubmissionPayload,
  Problem,
  Submission,
  SubmissionType,
} from "@promptcode/db";

export interface PublicTestResult {
  label: string;
  passed: boolean;
  score: number; // 0 - 1
  message?: string;
  expectedSummary?: string;
  actualSummary?: string;
  runtimeMs?: number;
}

export interface HiddenTestSummary {
  passed: number;
  total: number;
  passRate: number; // 0 - 1
}

export interface EvaluationContext {
  submission: Submission;
  problem: Problem;
  payload: NormalizedSubmissionPayload;
  publicDatasets: GoldenDataset[];
  hiddenDatasets: GoldenDataset[];
  allDatasets: GoldenDataset[];
  isSampleRun: boolean;
  userApiKey?: string;
}

export interface StandardizedEvaluationResult {
  submissionId: string;
  challengeId: string;
  challengeVersion: number;
  evaluatorType: string;
  evaluatorEngine: EvaluatorEngineType;
  evaluatorVersion: string;
  evaluationStrategy: EvaluationStrategy;
  submissionType: SubmissionType;
  status: "SCORED" | "FAILED";
  score: number; // 0 - 100
  maxScore: 100;
  outcomeScore: number; // 0.0 - 1.0
  processScore: number; // 0.0 - 1.0
  metrics: Record<string, number | string | boolean | null>;
  publicTestResults: PublicTestResult[];
  hiddenTestSummary: HiddenTestSummary;
  executionTimeMs: number;
  memoryUsedKb: number | null;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  feedback: string;
  failureCategory: string | null;
  timestamp: string;
  targetModel: string;
  judgeModel: string;
  judgePromptVersion: string | null;
  rawOutput: unknown;
  traceEntries: unknown[];
  breakdown: Record<string, unknown>;
}

export interface ChallengeEvaluator {
  readonly id: string;
  readonly supportedEngines: EvaluatorEngineType[];
  evaluate(ctx: EvaluationContext): Promise<StandardizedEvaluationResult>;
}
