import type { SubmissionType } from "@prisma/client";
export type { SubmissionType };

export interface SubmissionTypeDescriptor {
  type: SubmissionType;
  label: string;
  editorMode: "code" | "sql" | "prompt" | "json" | "artifact";
  language?: string;
  acceptedExtensions: string[];
  instructions: string;
}

export const SUBMISSION_TYPE_META: Record<SubmissionType, SubmissionTypeDescriptor> = {
  CODE: {
    type: "CODE",
    label: "Python Code",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py"],
    instructions: "Implement the required Python functions/classes. Your code runs in an isolated sandbox against public and hidden test cases.",
  },
  SQL: {
    type: "SQL",
    label: "SQL Query",
    editorMode: "sql",
    language: "sql",
    acceptedExtensions: [".sql"],
    instructions: "Write a valid SQL query matching the schema and ordering requirements. Executed against isolated test databases.",
  },
  PROMPT: {
    type: "PROMPT",
    label: "Prompt Engineering",
    editorMode: "prompt",
    acceptedExtensions: [".txt", ".md", ".prompt"],
    instructions: "Provide your system/user prompt template. Your prompt will be executed against test scenarios and checked for output format and correctness.",
  },
  JSON_CONFIG: {
    type: "JSON_CONFIG",
    label: "JSON / Config",
    editorMode: "json",
    language: "json",
    acceptedExtensions: [".json"],
    instructions: "Submit a valid JSON configuration object adhering to the challenge schema and constraints.",
  },
  TRAINING_SCRIPT: {
    type: "TRAINING_SCRIPT",
    label: "Training / ML Script",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py"],
    instructions: "Submit a reproducible Python training/evaluation script conforming to the expected entry-point contract.",
  },
  MODEL_ARTIFACT: {
    type: "MODEL_ARTIFACT",
    label: "Model File / Adapter",
    editorMode: "artifact",
    acceptedExtensions: [".json", ".safetensors", ".pt", ".onnx", ".pkl", ".bin", ".py"],
    instructions: "Upload your model weights/adapter manifest or inference entrypoint and verify checksums.",
  },
  RAG_PIPELINE: {
    type: "RAG_PIPELINE",
    label: "RAG Pipeline",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py", ".json"],
    instructions: "Implement retrieval, reranking, and citation grounding logic conforming to the pipeline interface.",
  },
  AGENT_WORKFLOW: {
    type: "AGENT_WORKFLOW",
    label: "Agent Workflow",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py", ".json"],
    instructions: "Implement the agent decision policy or tool-calling handler tested inside a simulated tool environment.",
  },
  DOCKER_DEPLOYMENT: {
    type: "DOCKER_DEPLOYMENT",
    label: "Dockerfile / Deployment",
    editorMode: "code",
    language: "dockerfile",
    acceptedExtensions: ["Dockerfile", ".dockerfile", ".yaml", ".yml", ".py"],
    instructions: "Provide a hardened Dockerfile / serving manifest meeting security, healthcheck, and resource constraints.",
  },
  API_SERVICE: {
    type: "API_SERVICE",
    label: "API Service",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py"],
    instructions: "Implement the Python inference service handler tested for schema validity, error handling, and latency.",
  },
  IMAGE_GENERATION: {
    type: "IMAGE_GENERATION",
    label: "Image Generation Prompt / Output",
    editorMode: "artifact",
    acceptedExtensions: [".png", ".jpg", ".jpeg", ".webp", ".json", ".txt"],
    instructions: "Submit generation prompt specifications and/or generated image artifacts for constraint & quality evaluation.",
  },
  AUDIO_SPEECH: {
    type: "AUDIO_SPEECH",
    label: "Audio / Speech Solution",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py", ".wav", ".json"],
    instructions: "Submit speech/audio processing code or validated transcript output evaluated with WER/CER/F1.",
  },
  VIDEO_MULTIMODAL: {
    type: "VIDEO_MULTIMODAL",
    label: "Video / Multimodal Solution",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py", ".json", ".mp4"],
    instructions: "Submit multimodal alignment/VQA code or structured multimodal submission artifact.",
  },
  RESEARCH_ARTIFACT: {
    type: "RESEARCH_ARTIFACT",
    label: "Research Implementation",
    editorMode: "code",
    language: "python",
    acceptedExtensions: [".py", ".json"],
    instructions: "Implement the research algorithm/metric pipeline reproducibly against held-out benchmark fixtures.",
  },
};

export interface NormalizedSubmissionPayload {
  rawText: string;
  systemPrompt?: string;
  userPrompt?: string;
  variables?: Record<string, string>;
  code?: string;
  sql?: string;
  jsonConfig?: unknown;
  artifactIds?: string[];
  notes?: string;
}

export function normalizeSubmissionInput(
  rawBody: Record<string, unknown>,
  submissionType: SubmissionType
): { ok: true; payload: NormalizedSubmissionPayload } | { ok: false; error: string } {
  const payloadObj =
    rawBody.submittedPayload && typeof rawBody.submittedPayload === "object"
      ? (rawBody.submittedPayload as Record<string, unknown>)
      : null;

  const fallbackText =
    typeof rawBody.prompt === "string"
      ? rawBody.prompt
      : typeof rawBody.content === "string"
      ? rawBody.content
      : "";

  if (submissionType === "PROMPT") {
    const systemPrompt =
      typeof payloadObj?.systemPrompt === "string" ? payloadObj.systemPrompt.trim() : "";
    const userPrompt =
      typeof payloadObj?.userPrompt === "string"
        ? payloadObj.userPrompt.trim()
        : fallbackText.trim();
    const combined = systemPrompt
      ? `[SYSTEM]\n${systemPrompt}\n\n[USER]\n${userPrompt}`
      : userPrompt;

    if (combined.length < 10) {
      return { ok: false, error: "Prompt submission must be at least 10 characters." };
    }

    const variables =
      payloadObj?.variables && typeof payloadObj.variables === "object"
        ? (payloadObj.variables as Record<string, string>)
        : undefined;

    return {
      ok: true,
      payload: {
        rawText: combined,
        ...(systemPrompt ? { systemPrompt } : {}),
        userPrompt,
        ...(variables ? { variables } : {}),
      },
    };
  }

  if (submissionType === "SQL") {
    const sql =
      typeof payloadObj?.sql === "string"
        ? payloadObj.sql.trim()
        : fallbackText.trim();
    if (sql.length < 6) {
      return { ok: false, error: "SQL query cannot be empty." };
    }
    return {
      ok: true,
      payload: { rawText: sql, sql },
    };
  }

  if (submissionType === "JSON_CONFIG") {
    const rawJson =
      typeof payloadObj?.code === "string"
        ? payloadObj.code
        : typeof payloadObj?.jsonText === "string"
        ? payloadObj.jsonText
        : fallbackText;
    try {
      const parsed =
        payloadObj?.jsonConfig !== undefined
          ? payloadObj.jsonConfig
          : JSON.parse(rawJson);
      return {
        ok: true,
        payload: {
          rawText: typeof rawJson === "string" && rawJson.trim() ? rawJson : JSON.stringify(parsed, null, 2),
          jsonConfig: parsed,
        },
      };
    } catch {
      return { ok: false, error: "Submission must be valid JSON." };
    }
  }

  if (
    submissionType === "MODEL_ARTIFACT" ||
    submissionType === "IMAGE_GENERATION"
  ) {
    const notes =
      typeof payloadObj?.notes === "string"
        ? payloadObj.notes.trim()
        : typeof payloadObj?.userPrompt === "string"
        ? payloadObj.userPrompt.trim()
        : fallbackText.trim();
    const artifactIds = Array.isArray(payloadObj?.artifactIds)
      ? payloadObj.artifactIds.filter((id): id is string => typeof id === "string")
      : [];
    const jsonText =
      typeof payloadObj?.jsonText === "string" ? payloadObj.jsonText.trim() : "";

    let jsonConfig: unknown = undefined;
    if (jsonText) {
      try {
        jsonConfig = JSON.parse(jsonText);
      } catch {
        return { ok: false, error: "Configuration manifest must be valid JSON." };
      }
    }

    const rawText = [notes, jsonText].filter(Boolean).join("\n\n");
    if (rawText.length < 5 && artifactIds.length === 0) {
      return {
        ok: false,
        error: "Provide a submission specification/manifest or upload an artifact file.",
      };
    }
    return {
      ok: true,
      payload: {
        rawText: rawText || `Uploaded ${artifactIds.length} artifact(s)`,
        ...(notes ? { notes } : {}),
        ...(artifactIds.length ? { artifactIds } : {}),
        ...(jsonConfig !== undefined ? { jsonConfig } : {}),
      },
    };
  }

  // Code / Python / Training / RAG / Agent / Docker / API / Speech / Video / Research
  const code =
    typeof payloadObj?.code === "string"
      ? payloadObj.code
      : fallbackText;

  if (!code || code.trim().length < 10) {
    return { ok: false, error: "Submission code/content must be at least 10 characters." };
  }

  const artifactIds = Array.isArray(payloadObj?.artifactIds)
    ? payloadObj.artifactIds.filter((id): id is string => typeof id === "string")
    : [];

  return {
    ok: true,
    payload: {
      rawText: code,
      code,
      ...(artifactIds.length ? { artifactIds } : {}),
    },
  };
}
