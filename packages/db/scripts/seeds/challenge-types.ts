import type {
  Difficulty,
  EvaluationStrategy,
  EvaluatorEngineType,
  EvaluatorType,
  ProblemTrack,
  SubmissionType,
} from "@prisma/client";

export interface ChallengeTestSeed {
  label: string;
  visibility: "PUBLIC" | "HIDDEN";
  inputPayload: unknown;
  expectedOutput: unknown;
  explanation?: string;
  weight?: number;
}

export interface ChallengeSeed {
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  background: string;
  inputSpec: string;
  outputSpec: string;
  constraints: string;
  scoringRubric: string;
  track: ProblemTrack;
  domainSlug: string;
  subdomainSlug: string;
  topicSlugs: string[];
  difficulty: Difficulty;
  tags: string[];
  submissionType: SubmissionType;
  evaluationStrategy: EvaluationStrategy;
  evaluatorEngine: EvaluatorEngineType;
  evaluatorType: EvaluatorType;
  evaluatorConfig: Record<string, unknown>;
  starterTemplate: string;
  requiredOutputFormat?: string;
  hints: string[];
  editorial: string;
  expectedSkills: string[];
  points: number;
  outcomeWeightPct: number;
  processWeightPct: number;
  tests: ChallengeTestSeed[];
}
