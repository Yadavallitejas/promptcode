import { prisma } from "@promptcode/db";
import { startPoller, stopPoller } from "./poller.js";

// ─────────────────────────────────────────────────────────────────────────────
// promptcode Worker — DB Job Poller entrypoint
//
// Polls the Job table for status=CREATED, claims jobs atomically,
// and invokes gradeSubmission() via the unified grader.
// ─────────────────────────────────────────────────────────────────────────────

const DATABASE_URL = process.env.DATABASE_URL;
const LLM_JUDGE_MODEL = process.env.LLM_JUDGE_MODEL;

if (!DATABASE_URL) {
  console.error("[worker] FATAL: DATABASE_URL is not set");
  process.exit(1);
}

if (!LLM_JUDGE_MODEL) {
  console.warn(
    "[worker] WARNING: LLM_JUDGE_MODEL is not set. " +
    "Worker will rely on problem.judgeModelVersion or fallback defaults."
  );
}

async function start() {
  console.log("[worker] Starting promptcode worker...");
  startPoller();
  console.log("[worker] Poller started. Ready and waiting for jobs...");
}

start().catch((err) => {
  console.error("[worker] Startup failed:", err);
  process.exit(1);
});

// Graceful shutdown
async function shutdown(signal: string) {
  console.log(`[worker] ${signal} received. Shutting down gracefully...`);
  stopPoller();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
