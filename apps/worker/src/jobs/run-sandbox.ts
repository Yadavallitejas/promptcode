import Dockerode from "dockerode";

// ─────────────────────────────────────────────────────────────────────────────
// run-sandbox — Executes submission content in an isolated Docker container
//
// Design rules enforced:
//   • NetworkMode: "none" — no internet access
//   • No bind mounts to host filesystem
//   • Memory and CPU limits enforced
//   • Full stdout/stderr captured as interactionTrace entries
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_IMAGE = process.env.SANDBOX_IMAGE ?? "promptcode-sandbox:latest";
const DEFAULT_TIMEOUT_MS = parseInt(process.env.SANDBOX_TIMEOUT_MS ?? "30000", 10);
const DEFAULT_MEMORY_MB = parseInt(process.env.SANDBOX_MEMORY_LIMIT_MB ?? "512", 10);

// Connect to Docker daemon — uses DOCKER_HOST env var if set, else local socket
const docker = new Dockerode(
  process.env.DOCKER_HOST
    ? { host: process.env.DOCKER_HOST }
    : { socketPath: "/var/run/docker.sock" }
);

export interface SandboxInput {
  submissionId: string;
  track: string;
  content: string;
  goldenDatasets: Array<{ id: string; inputPayload: unknown }>;
  imageOverride?: string | undefined;
  timeoutMs?: number | undefined;
  memoryMb?: number | undefined;
}

export interface SandboxResult {
  rawOutput: unknown;
  traceEntries: unknown[];
  exitCode: number;
  durationMs: number;
}

export async function runSandbox(input: SandboxInput): Promise<SandboxResult> {
  const image = input.imageOverride ?? DEFAULT_IMAGE;
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const memoryBytes = (input.memoryMb ?? DEFAULT_MEMORY_MB) * 1024 * 1024;

  const startedAt = Date.now();

  // Serialise the job payload to pass into the container via env
  const jobPayload = JSON.stringify({
    submissionId: input.submissionId,
    track: input.track,
    content: input.content,
    goldenDatasets: input.goldenDatasets,
  });

  let container: Dockerode.Container | null = null;

  try {
    container = await docker.createContainer({
      Image: image,
      Env: [
        `PROMPTCODE_JOB=${jobPayload}`,
      ],
      HostConfig: {
        // Design rule #4: no internet, no host FS access
        NetworkMode: "none",
        Memory: memoryBytes,
        MemorySwap: memoryBytes, // Disable swap
        CpuQuota: 100_000,       // 1 CPU core
        CpuPeriod: 100_000,
        AutoRemove: false,       // We remove manually after capture
        ReadonlyRootfs: true,   // Read-only FS
        // No Binds — no host mounts
      },
      AttachStdout: true,
      AttachStderr: true,
    });

    await container.start();

    // Wait for completion with timeout
    const waitResult = await Promise.race([
      container.wait(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Sandbox timeout after ${timeoutMs}ms`)), timeoutMs)
      ),
    ]);

    const durationMs = Date.now() - startedAt;
    const exitCode = (waitResult as { StatusCode: number }).StatusCode;

    // Capture logs
    const logBuffer = await container.logs({
      stdout: true,
      stderr: true,
      follow: false,
    });

    const rawLogs = logBuffer.toString("utf-8");
    let rawOutput: unknown = rawLogs;

    // Try to parse stdout as JSON
    try {
      rawOutput = JSON.parse(rawLogs.trim());
    } catch {
      // Keep as string
    }

    const traceEntries = [
      {
        type: "sandbox_execution",
        timestamp: new Date(startedAt).toISOString(),
        image,
        exitCode,
        durationMs,
        stdout: rawLogs,
        memoryLimitMb: input.memoryMb ?? DEFAULT_MEMORY_MB,
        timeoutMs,
      },
    ];

    if (exitCode !== 0) {
      throw new Error(
        `Sandbox exited with code ${exitCode}. Stderr: ${rawLogs.slice(0, 500)}`
      );
    }

    return { rawOutput, traceEntries, exitCode, durationMs };
  } finally {
    if (container) {
      try {
        await container.remove({ force: true });
      } catch (err) {
        console.warn("[sandbox] Failed to remove container:", err);
      }
    }
  }
}
