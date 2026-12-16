-- CreateEnum
CREATE TYPE "EvaluationStrategy" AS ENUM ('DETERMINISTIC', 'AI_BASED', 'HYBRID');

-- CreateEnum
CREATE TYPE "SubmissionType" AS ENUM ('CODE', 'SQL', 'PROMPT', 'JSON_CONFIG', 'TRAINING_SCRIPT', 'MODEL_ARTIFACT', 'RAG_PIPELINE', 'AGENT_WORKFLOW', 'DOCKER_DEPLOYMENT', 'API_SERVICE', 'IMAGE_GENERATION', 'AUDIO_SPEECH', 'VIDEO_MULTIMODAL', 'RESEARCH_ARTIFACT');

-- CreateEnum
CREATE TYPE "EvaluatorEngineType" AS ENUM ('CODE_RUNNER', 'SQL_RUNNER', 'MATH_EVAL', 'DATA_SCIENCE_EVAL', 'ML_DL_EVAL', 'NLP_EVAL', 'CV_EVAL', 'PROMPT_HYBRID', 'CONTEXT_EVAL', 'RAG_EVAL', 'AGENT_SIM', 'MULTIMODAL_EVAL', 'SPEECH_AUDIO_EVAL', 'IMAGE_VIDEO_EVAL', 'SAFETY_SECURITY_EVAL', 'MLOPS_EVAL', 'RL_ROBOTICS_EVAL', 'RESEARCH_EVAL', 'JSON_CONFIG_EVAL');

-- CreateEnum
CREATE TYPE "TestVisibility" AS ENUM ('PUBLIC', 'HIDDEN');

-- CreateEnum
CREATE TYPE "CompetitionStatus" AS ENUM ('DRAFT', 'UPCOMING', 'ACTIVE', 'ENDED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "Difficulty" ADD VALUE 'BEGINNER';

-- AlterTable
ALTER TABLE "GoldenDataset" ADD COLUMN     "explanation" TEXT,
ADD COLUMN     "visibility" "TestVisibility" NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN     "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0;

-- AlterTable
ALTER TABLE "Problem" ADD COLUMN     "authorId" TEXT,
ADD COLUMN     "background" TEXT,
ADD COLUMN     "challengeVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "datasetAssets" JSONB,
ADD COLUMN     "domainId" TEXT,
ADD COLUMN     "editorial" TEXT,
ADD COLUMN     "evaluationStrategy" "EvaluationStrategy" NOT NULL DEFAULT 'DETERMINISTIC',
ADD COLUMN     "evaluatorEngine" "EvaluatorEngineType" NOT NULL DEFAULT 'PROMPT_HYBRID',
ADD COLUMN     "evaluatorVersion" TEXT NOT NULL DEFAULT '1.0.0',
ADD COLUMN     "expectedSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "hints" JSONB,
ADD COLUMN     "inputSpec" TEXT,
ADD COLUMN     "maxSubmissionSizeKb" INTEGER NOT NULL DEFAULT 256,
ADD COLUMN     "outputSpec" TEXT,
ADD COLUMN     "points" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "requiredOutputFormat" TEXT,
ADD COLUMN     "shortDescription" TEXT,
ADD COLUMN     "starterTemplate" TEXT,
ADD COLUMN     "subdomainId" TEXT,
ADD COLUMN     "submissionType" "SubmissionType" NOT NULL DEFAULT 'PROMPT',
ADD COLUMN     "topicSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "track" SET DEFAULT 'PROMPT',
ALTER COLUMN "tags" SET DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Score" ADD COLUMN     "estimatedCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "evaluationStrategy" "EvaluationStrategy",
ADD COLUMN     "evaluatorEngine" "EvaluatorEngineType",
ADD COLUMN     "evaluatorVersion" TEXT,
ADD COLUMN     "executionTimeMs" INTEGER,
ADD COLUMN     "failureCategory" TEXT,
ADD COLUMN     "hiddenTestsPassed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "hiddenTestsTotal" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "inputTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "memoryUsedKb" INTEGER,
ADD COLUMN     "metrics" JSONB,
ADD COLUMN     "outputTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "publicTestsPassed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "publicTestsTotal" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "challengeVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "competitionId" TEXT,
ADD COLUMN     "evaluatorVersion" TEXT,
ADD COLUMN     "isSampleRun" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "submissionType" "SubmissionType",
ADD COLUMN     "submittedPayload" JSONB;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "displayName" TEXT,
ADD COLUMN     "globalRating" INTEGER NOT NULL DEFAULT 1200,
ADD COLUMN     "isPublicProfile" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showSubmissions" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "totalXp" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Domain" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortDescription" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'terminal',
    "accentColor" TEXT NOT NULL DEFAULT 'lime',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Domain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subdomain" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subdomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Topic" (
    "id" TEXT NOT NULL,
    "subdomainId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProblemVersion" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProblemVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionDraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubmissionDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionArtifact" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubmissionArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserChallengeProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "bestScore" INTEGER NOT NULL DEFAULT 0,
    "solved" BOOLEAN NOT NULL DEFAULT false,
    "awardedXp" INTEGER NOT NULL DEFAULT 0,
    "firstSolvedAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserChallengeProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DomainRating" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL DEFAULT 1200,
    "solvedCount" INTEGER NOT NULL DEFAULT 0,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "bestDifficulty" "Difficulty",
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DomainRating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RatingHistory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "domainId" TEXT,
    "submissionId" TEXT,
    "oldRating" INTEGER NOT NULL,
    "newRating" INTEGER NOT NULL,
    "delta" INTEGER NOT NULL,
    "algoVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RatingHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XpEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT,
    "submissionId" TEXT,
    "competitionId" TEXT,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'award',
    "xpReward" INTEGER NOT NULL DEFAULT 50,
    "criteria" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAchievement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAchievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Competition" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "rules" TEXT,
    "status" "CompetitionStatus" NOT NULL DEFAULT 'UPCOMING',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER,
    "maxSubmissionsPerProblem" INTEGER,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Competition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetitionChallenge" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "maxPoints" INTEGER NOT NULL DEFAULT 100,

    CONSTRAINT "CompetitionChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetitionParticipant" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalScore" INTEGER NOT NULL DEFAULT 0,
    "solvedCount" INTEGER NOT NULL DEFAULT 0,
    "penaltySeconds" INTEGER NOT NULL DEFAULT 0,
    "finalRank" INTEGER,
    "lastScoredAt" TIMESTAMP(3),

    CONSTRAINT "CompetitionParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluatorProviderConfig" (
    "id" TEXT NOT NULL,
    "providerName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "baseUrl" TEXT,
    "modelId" TEXT NOT NULL,
    "envKeyName" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "allowUserApiKey" BOOLEAN NOT NULL DEFAULT false,
    "dailyBudgetUsd" DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    "dailyTokenLimit" INTEGER NOT NULL DEFAULT 500000,
    "maxRequestsPerMinute" INTEGER NOT NULL DEFAULT 30,
    "timeoutMs" INTEGER NOT NULL DEFAULT 30000,
    "maxRetries" INTEGER NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvaluatorProviderConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiUsageRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "submissionId" TEXT,
    "problemId" TEXT,
    "providerName" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "estimatedCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "usedUserKey" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiUsageRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationCache" (
    "id" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "challengeVersion" INTEGER NOT NULL,
    "evaluatorVersion" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "resultSnapshot" JSONB NOT NULL,
    "hitCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Domain_slug_key" ON "Domain"("slug");

-- CreateIndex
CREATE INDEX "Domain_displayOrder_idx" ON "Domain"("displayOrder");

-- CreateIndex
CREATE INDEX "Domain_isEnabled_idx" ON "Domain"("isEnabled");

-- CreateIndex
CREATE INDEX "Subdomain_domainId_idx" ON "Subdomain"("domainId");

-- CreateIndex
CREATE UNIQUE INDEX "Subdomain_domainId_slug_key" ON "Subdomain"("domainId", "slug");

-- CreateIndex
CREATE INDEX "Topic_subdomainId_idx" ON "Topic"("subdomainId");

-- CreateIndex
CREATE UNIQUE INDEX "Topic_subdomainId_slug_key" ON "Topic"("subdomainId", "slug");

-- CreateIndex
CREATE INDEX "ProblemVersion_problemId_idx" ON "ProblemVersion"("problemId");

-- CreateIndex
CREATE UNIQUE INDEX "ProblemVersion_problemId_version_key" ON "ProblemVersion"("problemId", "version");

-- CreateIndex
CREATE INDEX "SubmissionDraft_userId_idx" ON "SubmissionDraft"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionDraft_userId_problemId_key" ON "SubmissionDraft"("userId", "problemId");

-- CreateIndex
CREATE INDEX "SubmissionArtifact_userId_idx" ON "SubmissionArtifact"("userId");

-- CreateIndex
CREATE INDEX "SubmissionArtifact_problemId_idx" ON "SubmissionArtifact"("problemId");

-- CreateIndex
CREATE INDEX "SubmissionArtifact_submissionId_idx" ON "SubmissionArtifact"("submissionId");

-- CreateIndex
CREATE INDEX "UserChallengeProgress_userId_solved_idx" ON "UserChallengeProgress"("userId", "solved");

-- CreateIndex
CREATE INDEX "UserChallengeProgress_problemId_idx" ON "UserChallengeProgress"("problemId");

-- CreateIndex
CREATE UNIQUE INDEX "UserChallengeProgress_userId_problemId_key" ON "UserChallengeProgress"("userId", "problemId");

-- CreateIndex
CREATE INDEX "DomainRating_domainId_rating_idx" ON "DomainRating"("domainId", "rating");

-- CreateIndex
CREATE INDEX "DomainRating_userId_idx" ON "DomainRating"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DomainRating_userId_domainId_key" ON "DomainRating"("userId", "domainId");

-- CreateIndex
CREATE INDEX "RatingHistory_userId_createdAt_idx" ON "RatingHistory"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "RatingHistory_domainId_idx" ON "RatingHistory"("domainId");

-- CreateIndex
CREATE UNIQUE INDEX "RatingHistory_userId_domainId_submissionId_key" ON "RatingHistory"("userId", "domainId", "submissionId");

-- CreateIndex
CREATE UNIQUE INDEX "XpEvent_idempotencyKey_key" ON "XpEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "XpEvent_userId_createdAt_idx" ON "XpEvent"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Achievement_code_key" ON "Achievement"("code");

-- CreateIndex
CREATE INDEX "UserAchievement_userId_idx" ON "UserAchievement"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserAchievement_userId_achievementId_key" ON "UserAchievement"("userId", "achievementId");

-- CreateIndex
CREATE INDEX "Bookmark_userId_idx" ON "Bookmark"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Bookmark_userId_problemId_key" ON "Bookmark"("userId", "problemId");

-- CreateIndex
CREATE UNIQUE INDEX "Competition_slug_key" ON "Competition"("slug");

-- CreateIndex
CREATE INDEX "Competition_status_startsAt_endsAt_idx" ON "Competition"("status", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "CompetitionChallenge_competitionId_idx" ON "CompetitionChallenge"("competitionId");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionChallenge_competitionId_problemId_key" ON "CompetitionChallenge"("competitionId", "problemId");

-- CreateIndex
CREATE INDEX "CompetitionParticipant_competitionId_totalScore_penaltySeco_idx" ON "CompetitionParticipant"("competitionId", "totalScore", "penaltySeconds");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionParticipant_competitionId_userId_key" ON "CompetitionParticipant"("competitionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluatorProviderConfig_providerName_key" ON "EvaluatorProviderConfig"("providerName");

-- CreateIndex
CREATE INDEX "ApiUsageRecord_createdAt_idx" ON "ApiUsageRecord"("createdAt");

-- CreateIndex
CREATE INDEX "ApiUsageRecord_providerName_createdAt_idx" ON "ApiUsageRecord"("providerName", "createdAt");

-- CreateIndex
CREATE INDEX "ApiUsageRecord_userId_createdAt_idx" ON "ApiUsageRecord"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationCache_cacheKey_key" ON "EvaluationCache"("cacheKey");

-- CreateIndex
CREATE INDEX "EvaluationCache_problemId_challengeVersion_idx" ON "EvaluationCache"("problemId", "challengeVersion");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "GoldenDataset_problemId_visibility_isActive_idx" ON "GoldenDataset"("problemId", "visibility", "isActive");

-- CreateIndex
CREATE INDEX "Problem_domainId_difficulty_idx" ON "Problem"("domainId", "difficulty");

-- CreateIndex
CREATE INDEX "Problem_submissionType_idx" ON "Problem"("submissionType");

-- CreateIndex
CREATE INDEX "Problem_evaluationStrategy_idx" ON "Problem"("evaluationStrategy");

-- CreateIndex
CREATE UNIQUE INDEX "Score_idempotencyKey_key" ON "Score"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Submission_competitionId_idx" ON "Submission"("competitionId");

-- CreateIndex
CREATE INDEX "Submission_submittedAt_idx" ON "Submission"("submittedAt");

-- CreateIndex
CREATE INDEX "User_globalRating_idx" ON "User"("globalRating");

-- CreateIndex
CREATE INDEX "User_totalXp_idx" ON "User"("totalXp");

-- AddForeignKey
ALTER TABLE "Subdomain" ADD CONSTRAINT "Subdomain_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Topic" ADD CONSTRAINT "Topic_subdomainId_fkey" FOREIGN KEY ("subdomainId") REFERENCES "Subdomain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Problem" ADD CONSTRAINT "Problem_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Problem" ADD CONSTRAINT "Problem_subdomainId_fkey" FOREIGN KEY ("subdomainId") REFERENCES "Subdomain"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Problem" ADD CONSTRAINT "Problem_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemVersion" ADD CONSTRAINT "ProblemVersion_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionDraft" ADD CONSTRAINT "SubmissionDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionDraft" ADD CONSTRAINT "SubmissionDraft_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionArtifact" ADD CONSTRAINT "SubmissionArtifact_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionArtifact" ADD CONSTRAINT "SubmissionArtifact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionArtifact" ADD CONSTRAINT "SubmissionArtifact_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserChallengeProgress" ADD CONSTRAINT "UserChallengeProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserChallengeProgress" ADD CONSTRAINT "UserChallengeProgress_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DomainRating" ADD CONSTRAINT "DomainRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DomainRating" ADD CONSTRAINT "DomainRating_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RatingHistory" ADD CONSTRAINT "RatingHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RatingHistory" ADD CONSTRAINT "RatingHistory_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpEvent" ADD CONSTRAINT "XpEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competition" ADD CONSTRAINT "Competition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionChallenge" ADD CONSTRAINT "CompetitionChallenge_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionChallenge" ADD CONSTRAINT "CompetitionChallenge_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionParticipant" ADD CONSTRAINT "CompetitionParticipant_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionParticipant" ADD CONSTRAINT "CompetitionParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiUsageRecord" ADD CONSTRAINT "ApiUsageRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

