import { PrismaClient } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Prisma client singleton — safe for Next.js hot-reload and worker long-running
// processes. In production a single instance is created; in development the
// global object prevents new instances on every hot-reload cycle.
// ─────────────────────────────────────────────────────────────────────────────

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// Re-export Prisma types and enums for convenience
export {
  ProblemTrack,
  Difficulty,
  SubmissionStatus,
  EvaluatorType,
  JobStatus,
  UserTier,
} from "@prisma/client";

export type {
  User,
  Problem,
  GoldenDataset,
  Submission,
  Score,
  LeaderboardEntry,
  Job,
} from "@prisma/client";
