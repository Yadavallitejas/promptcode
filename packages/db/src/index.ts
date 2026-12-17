import path from "path";
import fs from "fs";
import { PrismaClient } from "@prisma/client";

// Ensure root .env is loaded if process.env.DATABASE_URL is not set
if (!process.env.DATABASE_URL) {
  const possiblePaths = [
    path.resolve(__dirname, "../../../.env"),
    path.resolve(__dirname, "../../.env"),
    path.resolve(__dirname, "../.env"),
    path.resolve(process.cwd(), "../../.env"),
    path.resolve(process.cwd(), "../.env"),
    path.resolve(process.cwd(), ".env"),
  ];

  for (const envPath of possiblePaths) {
    if (fs.existsSync(envPath)) {
      const envConfig = fs.readFileSync(envPath, "utf8");
      for (const line of envConfig.split("\n")) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#")) {
          const idx = trimmed.indexOf("=");
          if (idx > 0) {
            const key = trimmed.slice(0, idx).trim();
            let val = trimmed.slice(idx + 1).trim();
            if (
              (val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))
            ) {
              val = val.slice(1, -1);
            }
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      }
      if (process.env.DATABASE_URL) break;
    }
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export {
  ProblemTrack,
  Difficulty,
  SubmissionStatus,
  EvaluatorType,
  EvaluationStrategy,
  SubmissionType,
  EvaluatorEngineType,
  TestVisibility,
  CompetitionStatus,
  JobStatus,
  UserTier,
  Prisma,
} from "@prisma/client";

export type {
  User,
  Domain,
  Subdomain,
  Topic,
  Problem,
  ProblemVersion,
  GoldenDataset,
  Submission,
  SubmissionDraft,
  SubmissionArtifact,
  Score,
  LeaderboardEntry,
  UserChallengeProgress,
  DomainRating,
  RatingHistory,
  XpEvent,
  Achievement,
  UserAchievement,
  Bookmark,
  Competition,
  CompetitionChallenge,
  CompetitionParticipant,
  Job,
  EvaluatorProviderConfig,
  ApiUsageRecord,
  EvaluationCache,
  AuditLog,
} from "@prisma/client";

export * from "./scoring";
export * from "./submission-types";
export * from "./progression";
