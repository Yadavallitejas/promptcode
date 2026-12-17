export interface SandboxFileMap {
  [filename: string]: string;
}

export interface SandboxExecutionRequest {
  submissionId: string;
  entrypoint: string; // e.g. "runner.py"
  files: SandboxFileMap;
  stdin?: string;
  timeoutMs?: number;
  memoryMb?: number;
  imageOverride?: string;
}

export interface SandboxExecutionResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  sandboxMode: "docker" | "subprocess-dev";
}
