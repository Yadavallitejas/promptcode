-- AlterTable
ALTER TABLE "Job" ALTER COLUMN "pgBossId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Problem" ALTER COLUMN "modelVersion" SET DEFAULT 'openai/gpt-oss-120b';

-- AlterTable
ALTER TABLE "Score" ALTER COLUMN "targetModel" DROP DEFAULT,
ALTER COLUMN "judgeModel" DROP DEFAULT;
