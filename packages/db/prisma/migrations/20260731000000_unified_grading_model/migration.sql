-- AlterTable Problem: Add modelVersion and judgeModelVersion
ALTER TABLE "Problem" ADD COLUMN "modelVersion" TEXT NOT NULL DEFAULT 'llama-3.3-70b-versatile';
ALTER TABLE "Problem" ADD COLUMN "judgeModelVersion" TEXT;

-- AlterTable Score: Change to unified grading model
-- Drop old columns
ALTER TABLE "Score" DROP COLUMN "outcomeRaw";
ALTER TABLE "Score" DROP COLUMN "outcomeDetails";
ALTER TABLE "Score" DROP COLUMN "processRaw";
ALTER TABLE "Score" DROP COLUMN "processDimensions";
ALTER TABLE "Score" DROP COLUMN "processJudgeFeedback";

-- Add new columns
ALTER TABLE "Score" ADD COLUMN "breakdown" JSONB;
ALTER TABLE "Score" ADD COLUMN "targetModel" TEXT NOT NULL DEFAULT 'llama-3.3-70b-versatile';

-- Rename judgeModel (keep it)
ALTER TABLE "Score" RENAME COLUMN "judgeModel" TO "judgeModel_temp";
ALTER TABLE "Score" ADD COLUMN "judgeModel" TEXT NOT NULL DEFAULT 'llama-3.3-70b-versatile';
UPDATE "Score" SET "judgeModel" = "judgeModel_temp";
ALTER TABLE "Score" DROP COLUMN "judgeModel_temp";

-- Convert finalScore from Float to Int (0-100 scale)
-- First create a temp column, convert values, then swap
ALTER TABLE "Score" ADD COLUMN "finalScore_new" INTEGER;
UPDATE "Score" SET "finalScore_new" = ROUND("finalScore" * 100)::INTEGER;
ALTER TABLE "Score" DROP COLUMN "finalScore";
ALTER TABLE "Score" RENAME COLUMN "finalScore_new" TO "finalScore";
ALTER TABLE "Score" ALTER COLUMN "finalScore" SET NOT NULL;

-- Update index on finalScore (it was already there, just confirm it works with INT)
DROP INDEX IF EXISTS "Score_finalScore_idx";
CREATE INDEX "Score_finalScore_idx" ON "Score"("finalScore");
