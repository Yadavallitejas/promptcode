/**
 * model-caller.ts
 * Model caller using Groq's OpenAI-compatible API.
 *
 * Endpoint: https://api.groq.com/openai/v1
 * Env var:  GROQ_API_KEY
 *
 * Design rule §3: modelVersion is ALWAYS explicitly passed by the caller.
 * It is read from problem.modelVersion in the DB — never defaulted to "latest"
 * and never taken from an env var at call time.
 */

import OpenAI from "openai";

const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY ?? "",
  baseURL: "https://api.groq.com/openai/v1",
});

export interface ModelCallInput {
  modelVersion: string;    // Pinned model ID, e.g. "llama-3.3-70b-versatile" or "openai/gpt-oss-120b"
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
}

export interface ModelCallResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  provider: "groq";
}

export async function callPinnedModel(input: ModelCallInput): Promise<ModelCallResult> {
  const { modelVersion, systemPrompt, userPrompt, maxTokens = 1024, temperature = 0 } = input;

  if (!modelVersion || modelVersion === "latest") {
    throw new Error(
      "callPinnedModel: modelVersion must be explicitly pinned. " +
      "Never pass 'latest' or an empty string. (design rule §3)"
    );
  }

  if (!process.env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not set. Required for Groq models.");
  }

  const startedAt = Date.now();
  const response = await groq.chat.completions.create({
    model: modelVersion,
    max_tokens: maxTokens,
    temperature,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });
  const latencyMs = Date.now() - startedAt;

  return {
    text: response.choices[0]?.message?.content ?? "",
    inputTokens: response.usage?.prompt_tokens ?? 0,
    outputTokens: response.usage?.completion_tokens ?? 0,
    latencyMs,
    provider: "groq",
  };
}
