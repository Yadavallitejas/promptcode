import path from "path";
import fs from "fs";

// Automatically load root .env into process.env before DB initialization
const rootEnvPath = path.resolve(__dirname ?? process.cwd(), "../../.env");
const altEnvPath = path.resolve(process.cwd(), ".env");
const envFile = fs.existsSync(rootEnvPath)
  ? rootEnvPath
  : fs.existsSync(altEnvPath)
  ? altEnvPath
  : null;

if (envFile) {
  const envConfig = fs.readFileSync(envFile, "utf8");
  for (const line of envConfig.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const idx = trimmed.indexOf("=");
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim();
        let val = trimmed.slice(idx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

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
