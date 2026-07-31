/**
 * model-caller.ts
 * Unified model caller that routes to Grok (xAI) or Claude (Anthropic).
 *
 * PRIMARY: Grok models via xAI API (OpenAI-compatible)
 *   - Endpoint: https://api.x.ai/v1
 *   - Env var:  XAI_API_KEY
 *   - Models:   grok-3, grok-3-fast, grok-2-1212, etc.
 *
 * FALLBACK: Anthropic claude-* models (if still in .env)
 *   - Env var:  ANTHROPIC_API_KEY
 *
 * Design rule §3: modelVersion is ALWAYS explicitly passed by the caller.
 * It is read from problem.modelVersion in the DB — never defaulted to "latest"
 * and never taken from an env var at call time.
 */

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// xAI client — OpenAI-compatible SDK pointed at api.x.ai
const xai = new OpenAI({
  apiKey: process.env.XAI_API_KEY ?? "",
  baseURL: "https://api.x.ai/v1",
});

// Anthropic client — fallback for existing claude-* pinned problems
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY ?? "",
});

export interface ModelCallInput {
  modelVersion: string;    // e.g. "grok-3" or "claude-3-5-sonnet-20241022"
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
  provider: "xai" | "anthropic";
}

export async function callPinnedModel(input: ModelCallInput): Promise<ModelCallResult> {
  const { modelVersion, systemPrompt, userPrompt, maxTokens = 1024, temperature = 0 } = input;

  if (!modelVersion || modelVersion === "latest") {
    throw new Error(
      "callPinnedModel: modelVersion must be explicitly pinned. " +
      "Never pass 'latest' or an empty string. (design rule §3)"
    );
  }

  // ── Grok / xAI (primary) ──────────────────────────────────────────────────
  if (modelVersion.startsWith("grok-")) {
    if (!process.env.XAI_API_KEY) {
      throw new Error("XAI_API_KEY is not set. Required for grok-* models.");
    }
    const startedAt = Date.now();
    const response = await xai.chat.completions.create({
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
      provider: "xai",
    };
  }

  // ── Anthropic claude-* (fallback) ─────────────────────────────────────────
  if (modelVersion.startsWith("claude-")) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is not set. Required for claude-* models.");
    }
    const startedAt = Date.now();
    const response = await anthropic.messages.create({
      model: modelVersion,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });
    const latencyMs = Date.now() - startedAt;
    const block = response.content[0];
    return {
      text: block?.type === "text" ? block.text : "",
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      latencyMs,
      provider: "anthropic",
    };
  }

  throw new Error(
    `Unknown model family: "${modelVersion}". ` +
    `Supported prefixes: grok-* (xAI), claude-* (Anthropic).`
  );
}
