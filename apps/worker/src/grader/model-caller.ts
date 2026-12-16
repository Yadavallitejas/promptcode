import OpenAI from "openai";
import { prisma } from "@promptcode/db";

export class ProviderUnavailableError extends Error {
  readonly code: string;
  constructor(message: string, code = "PROVIDER_UNAVAILABLE") {
    super(message);
    this.name = "ProviderUnavailableError";
    this.code = code;
  }
}

export interface ModelCallInput {
  modelVersion: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
  userId?: string;
  submissionId?: string;
  problemId?: string;
  userApiKey?: string;
}

export interface ModelCallResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  provider: string;
}

// Conservative per-1M token pricing estimates for cost visibility
const MODEL_PRICING_PER_1M: Record<string, { input: number; output: number }> = {
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
  "llama-3.3-70b-versatile": { input: 0.59, output: 0.79 },
  "llama-3.1-8b-instant": { input: 0.05, output: 0.08 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
};

export function estimateModelCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rate = MODEL_PRICING_PER_1M[modelId] ?? { input: 0.3, output: 0.9 };
  const usd =
    (inputTokens / 1_000_000) * rate.input +
    (outputTokens / 1_000_000) * rate.output;
  return Number(usd.toFixed(6));
}

export async function callPinnedModel(
  input: ModelCallInput
): Promise<ModelCallResult> {
  const {
    modelVersion,
    systemPrompt,
    userPrompt,
    maxTokens = 1024,
    temperature = 0,
  } = input;

  if (!modelVersion || modelVersion === "latest") {
    throw new ProviderUnavailableError(
      "callPinnedModel: modelVersion must be explicitly pinned (never 'latest').",
      "UNPINNED_MODEL"
    );
  }

  // Load provider config if present in DB (never stores raw secret keys)
  const providerConfig = await prisma.evaluatorProviderConfig
    .findFirst({
      where: { isEnabled: true, providerName: { in: ["groq", "openai"] } },
      orderBy: { updatedAt: "desc" },
    })
    .catch(() => null);

  const providerName = providerConfig?.providerName ?? "groq";
  const baseURL =
    providerConfig?.baseUrl ??
    (providerName === "openai"
      ? "https://api.openai.com/v1"
      : "https://api.groq.com/openai/v1");
  const envKeyName =
    providerConfig?.envKeyName ??
    (providerName === "openai" ? "OPENAI_API_KEY" : "GROQ_API_KEY");

  const usingUserKey = Boolean(
    input.userApiKey && (providerConfig?.allowUserApiKey ?? true)
  );
  const apiKey = usingUserKey
    ? input.userApiKey
    : process.env[envKeyName] ?? process.env.GROQ_API_KEY;

  if (!apiKey || apiKey.trim().length < 8) {
    throw new ProviderUnavailableError(
      `AI evaluation provider "${providerName}" is not configured (${envKeyName} is missing). Configure provider credentials or supply a session API key if enabled.`,
      "PROVIDER_NOT_CONFIGURED"
    );
  }

  if (providerConfig && !providerConfig.isEnabled) {
    throw new ProviderUnavailableError(
      `Evaluator provider "${providerName}" is disabled by administrator.`,
      "PROVIDER_DISABLED"
    );
  }

  // Enforce daily platform budget & token limits when using platform credentials
  if (!usingUserKey && providerConfig) {
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);

    const dailyAgg = await prisma.apiUsageRecord
      .aggregate({
        where: {
          providerName,
          usedUserKey: false,
          createdAt: { gte: startOfUtcDay },
        },
        _sum: {
          estimatedCostUsd: true,
          inputTokens: true,
          outputTokens: true,
        },
      })
      .catch(() => null);

    const spentToday = dailyAgg?._sum.estimatedCostUsd ?? 0;
    const tokensToday =
      (dailyAgg?._sum.inputTokens ?? 0) + (dailyAgg?._sum.outputTokens ?? 0);

    if (spentToday >= providerConfig.dailyBudgetUsd) {
      throw new ProviderUnavailableError(
        `Daily provider budget ($${providerConfig.dailyBudgetUsd}) reached for ${providerName}.`,
        "BUDGET_EXCEEDED"
      );
    }
    if (tokensToday >= providerConfig.dailyTokenLimit) {
      throw new ProviderUnavailableError(
        `Daily token limit (${providerConfig.dailyTokenLimit}) reached for ${providerName}.`,
        "TOKEN_LIMIT_EXCEEDED"
      );
    }
  }

  const timeoutMs = providerConfig?.timeoutMs ?? 30_000;
  const maxRetries = Math.min(2, providerConfig?.maxRetries ?? 1);
  const client = new OpenAI({ apiKey, baseURL, timeout: timeoutMs });

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const startedAt = Date.now();
    try {
      const response = await client.chat.completions.create({
        model: modelVersion,
        max_tokens: maxTokens,
        temperature,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });

      const latencyMs = Date.now() - startedAt;
      const inputTokens = response.usage?.prompt_tokens ?? 0;
      const outputTokens = response.usage?.completion_tokens ?? 0;
      const estimatedCostUsd = estimateModelCostUsd(
        modelVersion,
        inputTokens,
        outputTokens
      );

      await prisma.apiUsageRecord
        .create({
          data: {
            userId: input.userId ?? null,
            submissionId: input.submissionId ?? null,
            problemId: input.problemId ?? null,
            providerName,
            modelId: modelVersion,
            inputTokens,
            outputTokens,
            estimatedCostUsd,
            latencyMs,
            status: "SUCCESS",
            usedUserKey: usingUserKey,
          },
        })
        .catch(() => undefined);

      return {
        text: response.choices[0]?.message?.content ?? "",
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        latencyMs,
        provider: providerName,
      };
    } catch (err) {
      lastError = err;
      const latencyMs = Date.now() - startedAt;
      await prisma.apiUsageRecord
        .create({
          data: {
            userId: input.userId ?? null,
            submissionId: input.submissionId ?? null,
            problemId: input.problemId ?? null,
            providerName,
            modelId: modelVersion,
            inputTokens: 0,
            outputTokens: 0,
            estimatedCostUsd: 0,
            latencyMs,
            status: "ERROR",
            usedUserKey: usingUserKey,
          },
        })
        .catch(() => undefined);

      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new ProviderUnavailableError(
    `Model provider call failed after ${maxRetries + 1} attempts: ${msg}`,
    "PROVIDER_CALL_FAILED"
  );
}
