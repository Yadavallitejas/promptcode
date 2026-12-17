import Dockerode from "dockerode";
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { PassThrough } from "stream";
import type {
  SandboxExecutionRequest,
  SandboxExecutionResult,
} from "./types.js";

const DEFAULT_IMAGE = process.env.SANDBOX_IMAGE ?? "promptcode-sandbox:latest";
const DEFAULT_TIMEOUT_MS = parseInt(
  process.env.SANDBOX_TIMEOUT_MS ?? "15000",
  10
);
const DEFAULT_MEMORY_MB = parseInt(
  process.env.SANDBOX_MEMORY_LIMIT_MB ?? "256",
  10
);
const MAX_OUTPUT_BYTES = 256 * 1024;

// Blocked dangerous modules/calls in dev subprocess fallback (defense-in-depth; real boundary in prod is Docker/gVisor)
const UNSAFE_PYTHON_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(import\s+socket|from\s+socket\b)/,
    reason: "Network socket access is prohibited in sandbox submissions",
  },
  {
    pattern: /\b(import\s+subprocess|from\s+subprocess\b)/,
    reason: "Subprocess spawning is prohibited in sandbox submissions",
  },
  {
    pattern: /\b(import\s+urllib|from\s+urllib|import\s+http\.client|import\s+requests|import\s+httpx)\b/,
    reason: "Outbound HTTP libraries are prohibited in sandbox submissions",
  },
  {
    pattern: /\b(import\s+ctypes|from\s+ctypes\b)/,
    reason: "FFI / ctypes access is prohibited in sandbox submissions",
  },
  {
    pattern: /\bos\.(system|popen|execv|execl|spawn|fork|kill)\b/,
    reason: "OS process execution calls are prohibited in sandbox submissions",
  },
];

export function validatePythonStaticSafety(
  source: string
): { safe: boolean; reason?: string } {
  for (const rule of UNSAFE_PYTHON_PATTERNS) {
    if (rule.pattern.test(source)) {
      return { safe: false, reason: rule.reason };
    }
  }
  return { safe: true };
}

function createDockerClient(): Dockerode {
  if (process.env.DOCKER_HOST) {
    return new Dockerode({ host: process.env.DOCKER_HOST });
  }
  if (process.platform === "win32") {
    return new Dockerode({ socketPath: "//./pipe/docker_engine" });
  }
  return new Dockerode({ socketPath: "/var/run/docker.sock" });
}

let cachedDockerAvailable: { image: string; ok: boolean; checkedAt: number } | null =
  null;

async function isDockerSandboxReady(image: string): Promise<boolean> {
  const mode = (process.env.SANDBOX_MODE ?? "auto").toLowerCase();
  if (mode === "subprocess") return false;

  const now = Date.now();
  if (
    cachedDockerAvailable &&
    cachedDockerAvailable.image === image &&
    now - cachedDockerAvailable.checkedAt < 60_000
  ) {
    return cachedDockerAvailable.ok;
  }

  try {
    const docker = createDockerClient();
    await docker.getImage(image).inspect();
    cachedDockerAvailable = { image, ok: true, checkedAt: now };
    return true;
  } catch {
    cachedDockerAvailable = { image, ok: false, checkedAt: now };
    return false;
  }
}

export async function runInSandbox(
  request: SandboxExecutionRequest
): Promise<SandboxExecutionResult> {
  const image = request.imageOverride ?? DEFAULT_IMAGE;
  const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const memoryMb = request.memoryMb ?? DEFAULT_MEMORY_MB;
  const mode = (process.env.SANDBOX_MODE ?? "auto").toLowerCase();

  // Static safety check on user-submitted files (excluding internal runner harness)
  for (const [filename, content] of Object.entries(request.files)) {
    if (filename === request.entrypoint || filename.startsWith("_harness")) {
      continue;
    }
    if (filename.endsWith(".py")) {
      const safety = validatePythonStaticSafety(content);
      if (!safety.safe) {
        return {
          exitCode: 1,
          stdout: "",
          stderr: `SecurityError: ${safety.reason}`,
          durationMs: 0,
          timedOut: false,
          sandboxMode: mode === "docker" ? "docker" : "subprocess-dev",
        };
      }
    }
  }

  const dockerReady = await isDockerSandboxReady(image);

  if (mode === "docker" && !dockerReady) {
    throw new Error(
      `SANDBOX_MODE=docker requires Docker daemon and image "${image}". Build with: docker build -t ${image} docker/sandbox`
    );
  }

  if (dockerReady) {
    return runInDockerContainer({
      ...request,
      timeoutMs,
      memoryMb,
      imageOverride: image,
    });
  }

  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_SUBPROCESS_SANDBOX !== "true"
  ) {
    throw new Error(
      `Production execution requires Docker sandbox image "${image}". Set SANDBOX_IMAGE or build docker/sandbox/Dockerfile.`
    );
  }

  return runInIsolatedSubprocess({
    ...request,
    timeoutMs,
    memoryMb,
  });
}

async function runInDockerContainer(
  request: SandboxExecutionRequest & {
    timeoutMs: number;
    memoryMb: number;
    imageOverride: string;
  }
): Promise<SandboxExecutionResult> {
  const docker = createDockerClient();
  const memoryBytes = request.memoryMb * 1024 * 1024;
  const startedAt = Date.now();
  let container: Dockerode.Container | null = null;
  let timedOut = false;

  // Encode files safely as base64 JSON so no host bind mounts are ever created
  const filesB64 = Buffer.from(JSON.stringify(request.files), "utf8").toString(
    "base64"
  );
  const bootstrapPy = [
    "import base64, json, os, runpy, sys",
    "os.chdir('/tmp')",
    "files = json.loads(base64.b64decode(os.environ['PC_FILES_B64']).decode('utf-8'))",
    "for name, body in files.items():",
    "    safe_name = os.path.basename(name)",
    "    with open(os.path.join('/tmp', safe_name), 'w', encoding='utf-8') as f:",
    "        f.write(body)",
    "sys.path.insert(0, '/tmp')",
    `runpy.run_path(os.path.join('/tmp', ${JSON.stringify(
      path.basename(request.entrypoint)
    )}), run_name='__main__')`,
  ].join("\n");

  try {
    const runtime = process.env.SANDBOX_RUNTIME;
    container = await docker.createContainer({
      Image: request.imageOverride,
      Cmd: ["python3", "-I", "-c", bootstrapPy],
      Env: [`PC_FILES_B64=${filesB64}`, "PYTHONDONTWRITEBYTECODE=1"],
      WorkingDir: "/tmp",
      User: "10001:10001",
      HostConfig: {
        NetworkMode: "none",
        ReadonlyRootfs: true,
        Tmpfs: { "/tmp": "rw,nosuid,nodev,size=64m" },
        CapDrop: ["ALL"],
        SecurityOpt: ["no-new-privileges:true"],
        PidsLimit: 64,
        Memory: memoryBytes,
        MemorySwap: memoryBytes,
        CpuQuota: 100_000,
        CpuPeriod: 100_000,
        AutoRemove: false,
        ...(runtime ? { Runtime: runtime } : {}),
      },
      AttachStdout: true,
      AttachStderr: true,
    });

    await container.start();

    const waitPromise = container.wait() as Promise<{ StatusCode: number }>;
    const timeoutPromise = new Promise<{ StatusCode: number }>((resolve) => {
      setTimeout(async () => {
        timedOut = true;
        try {
          await container?.kill();
        } catch {
          // container may already have exited
        }
        resolve({ StatusCode: 124 });
      }, request.timeoutMs);
    });

    const waitResult = await Promise.race([waitPromise, timeoutPromise]);
    const durationMs = Date.now() - startedAt;

    const rawLogStream = (await container.logs({
      stdout: true,
      stderr: true,
      follow: false,
    })) as unknown as Buffer;

    const { stdout, stderr } = demuxDockerBuffer(rawLogStream);

    return {
      exitCode: waitResult.StatusCode,
      stdout: stdout.slice(0, MAX_OUTPUT_BYTES),
      stderr: timedOut
        ? `${stderr}\nExecution timed out after ${request.timeoutMs}ms`.trim()
        : stderr.slice(0, MAX_OUTPUT_BYTES),
      durationMs,
      timedOut,
      sandboxMode: "docker",
    };
  } finally {
    if (container) {
      try {
        await container.remove({ force: true });
      } catch {
        // ignore cleanup failures
      }
    }
  }
}

function demuxDockerBuffer(buf: Buffer): { stdout: string; stderr: string } {
  const outPass = new PassThrough();
  const errPass = new PassThrough();
  const outChunks: Buffer[] = [];
  const errChunks: Buffer[] = [];
  outPass.on("data", (c: Buffer) => outChunks.push(c));
  errPass.on("data", (c: Buffer) => errChunks.push(c));

  const docker = createDockerClient();
  const input = new PassThrough();
  docker.modem.demuxStream(input, outPass, errPass);
  input.end(buf);

  const stdout = Buffer.concat(outChunks).toString("utf8");
  const stderr = Buffer.concat(errChunks).toString("utf8");
  if (!stdout && !stderr && buf.length > 0) {
    return { stdout: buf.toString("utf8"), stderr: "" };
  }
  return { stdout, stderr };
}

async function runInIsolatedSubprocess(
  request: SandboxExecutionRequest & { timeoutMs: number; memoryMb: number }
): Promise<SandboxExecutionResult> {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "promptcode-sb-"));
  const startedAt = Date.now();

  try {
    for (const [filename, content] of Object.entries(request.files)) {
      const safeName = path.basename(filename);
      if (safeName !== filename || safeName.includes("..")) {
        throw new Error(`Invalid sandbox filename: ${filename}`);
      }
      fs.writeFileSync(path.join(workDir, safeName), content, "utf8");
    }

    const entryPath = path.join(workDir, path.basename(request.entrypoint));
    const pythonCmd =
      process.env.SANDBOX_PYTHON_BIN ??
      (process.platform === "win32" ? "python" : "python3");

    return await new Promise<SandboxExecutionResult>((resolve) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;

      // Strictly stripped environment — ZERO database/API/auth secrets passed
      const cleanEnv: NodeJS.ProcessEnv = {
        PATH: process.env.PATH ?? "",
        SYSTEMROOT: process.env.SYSTEMROOT ?? "",
        PYTHONNOUSERSITE: "1",
        PYTHONDONTWRITEBYTECODE: "1",
        PYTHONUNBUFFERED: "1",
        PYTHONIOENCODING: "utf-8",
        HOME: workDir,
        TMPDIR: workDir,
        TEMP: workDir,
        TMP: workDir,
      };

      const child = spawn(pythonCmd, ["-I", entryPath], {
        cwd: workDir,
        env: cleanEnv,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });

      if (request.stdin) {
        child.stdin.write(request.stdin);
      }
      child.stdin.end();

      child.stdout.on("data", (chunk: Buffer) => {
        if (stdout.length < MAX_OUTPUT_BYTES) {
          stdout += chunk.toString("utf8");
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        if (stderr.length < MAX_OUTPUT_BYTES) {
          stderr += chunk.toString("utf8");
        }
      });

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }, request.timeoutMs);

      child.on("error", (err) => {
        clearTimeout(timer);
        resolve({
          exitCode: 1,
          stdout,
          stderr: `${stderr}\nFailed to launch sandbox python runtime (${pythonCmd}): ${err.message}`.trim(),
          durationMs: Date.now() - startedAt,
          timedOut: false,
          sandboxMode: "subprocess-dev",
        });
      });

      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({
          exitCode: timedOut ? 124 : code ?? 1,
          stdout: stdout.slice(0, MAX_OUTPUT_BYTES),
          stderr: timedOut
            ? `${stderr}\nExecution timed out after ${request.timeoutMs}ms`.trim()
            : stderr.slice(0, MAX_OUTPUT_BYTES),
          durationMs: Date.now() - startedAt,
          timedOut,
          sandboxMode: "subprocess-dev",
        });
      });
    });
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failure
    }
  }
}
