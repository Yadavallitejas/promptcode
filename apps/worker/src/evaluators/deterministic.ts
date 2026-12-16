import type { EvaluatorEngineType } from "@promptcode/db";
import { runInSandbox } from "../sandbox/runner.js";
import type {
  ChallengeEvaluator,
  EvaluationContext,
  PublicTestResult,
  StandardizedEvaluationResult,
} from "./types.js";

const EVALUATOR_VERSION = "1.0.0";

const PYTHON_HARNESS_TEMPLATE = `
import importlib.util
import json
import math
import sqlite3
import sys
import time
import traceback
import tracemalloc

def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

def is_safe_readonly_sql(sql):
    cleaned = sql.strip().rstrip(";").strip()
    if not cleaned:
        return False, "Empty SQL statement"
    if ";" in cleaned:
        return False, "Multiple SQL statements are not allowed"
    lowered = cleaned.lower()
    if not (lowered.startswith("select") or lowered.startswith("with")):
        return False, "Only SELECT / WITH queries are permitted"
    forbidden = ("insert ", "update ", "delete ", "drop ", "alter ", "attach ", "pragma ", "create ", "replace ")
    for kw in forbidden:
        if kw in lowered:
            return False, f"Disallowed SQL keyword: {kw.strip().upper()}"
    return True, ""

def normalize_cell(val):
    if isinstance(val, float):
        return round(val, 6)
    return val

def run_sql_case(user_sql, schema_sql, case_obj, order_sensitive, read_only):
    if read_only:
        ok, err = is_safe_readonly_sql(user_sql)
        if not ok:
            return {"passed": False, "score": 0.0, "message": err, "failureCategory": "VALIDATION_ERROR"}
    conn = sqlite3.connect(":memory:")
    try:
        if schema_sql:
            conn.executescript(schema_sql)
        seed_sql = case_obj["inputPayload"].get("seedSql", "")
        if seed_sql:
            conn.executescript(seed_sql)
        t0 = time.perf_counter()
        cur = conn.execute(user_sql)
        actual_cols = [d[0] for d in (cur.description or [])]
        actual_rows = [[normalize_cell(c) for c in row] for row in cur.fetchall()]
        elapsed_ms = int((time.perf_counter() - t0) * 1000)

        exp = case_obj["expectedOutput"]
        exp_cols = exp.get("columns")
        exp_rows = [[normalize_cell(c) for c in row] for row in exp.get("rows", [])]

        if exp_cols and [c.lower() for c in actual_cols] != [c.lower() for c in exp_cols]:
            return {
                "passed": False,
                "score": 0.0,
                "runtimeMs": elapsed_ms,
                "message": f"Columns mismatch: expected {exp_cols}, got {actual_cols}",
                "actualSummary": json.dumps({"columns": actual_cols, "rows": actual_rows[:5]}),
                "failureCategory": "WRONG_ANSWER",
            }

        if order_sensitive:
            match = actual_rows == exp_rows
        else:
            key_fn = lambda r: json.dumps(r, sort_keys=True)
            match = sorted(actual_rows, key=key_fn) == sorted(exp_rows, key=key_fn)

        if match:
            return {
                "passed": True,
                "score": 1.0,
                "runtimeMs": elapsed_ms,
                "message": f"Matched {len(exp_rows)} row(s)",
                "actualSummary": json.dumps({"columns": actual_cols, "rows": actual_rows[:5]}),
            }
        return {
            "passed": False,
            "score": 0.0,
            "runtimeMs": elapsed_ms,
            "message": f"Row mismatch: expected {len(exp_rows)} row(s), got {len(actual_rows)}",
            "actualSummary": json.dumps({"columns": actual_cols, "rows": actual_rows[:5]}),
            "failureCategory": "WRONG_ANSWER",
        }
    except Exception as exc:
        return {
            "passed": False,
            "score": 0.0,
            "message": f"SQL error: {exc}",
            "failureCategory": "RUNTIME_ERROR",
        }
    finally:
        conn.close()

def compare_values(actual, expected, tol=1e-5):
    if isinstance(expected, (int, float)) and isinstance(actual, (int, float)):
        if math.isnan(actual) or math.isinf(actual):
            return False
        return abs(actual - expected) <= tol + tol * abs(expected)
    if isinstance(expected, list) and isinstance(actual, list):
        return len(expected) == len(actual) and all(compare_values(a, e, tol) for a, e in zip(actual, expected))
    if isinstance(expected, dict) and isinstance(actual, dict):
        return set(expected.keys()) == set(actual.keys()) and all(compare_values(actual[k], expected[k], tol) for k in expected)
    return actual == expected

def main():
    with open("_cases.json", "r", encoding="utf-8") as f:
        cfg = json.load(f)

    mode = cfg["mode"]
    cases = cfg["cases"]
    results = []

    tracemalloc.start()
    t_total_0 = time.perf_counter()

    if mode == "sql":
        user_sql = cfg["userSql"]
        schema_sql = cfg.get("schemaSql", "")
        order_sensitive = bool(cfg.get("orderSensitive", False))
        read_only = cfg.get("readOnly", True) is not False
        for c in cases:
            res = run_sql_case(user_sql, schema_sql, c, order_sensitive, read_only)
            res["id"] = c["id"]
            res["label"] = c["label"]
            res["visibility"] = c["visibility"]
            res["weight"] = c.get("weight", 1.0)
            results.append(res)
    else:
        try:
            sol_mod = load_module("solution.py", "solution")
        except SyntaxError as exc:
            print(json.dumps({
                "fatalError": f"SyntaxError: {exc}",
                "failureCategory": "SYNTAX_ERROR",
                "results": [],
            }))
            return
        except Exception as exc:
            print(json.dumps({
                "fatalError": f"ImportError: {exc}",
                "failureCategory": "RUNTIME_ERROR",
                "results": [],
            }))
            return

        verifier_mod = None
        if cfg.get("hasVerifier"):
            verifier_mod = load_module("_verifier.py", "_verifier")

        entry_point = cfg.get("entryPoint", "solve")
        tol = float(cfg.get("tolerance", 1e-5))

        for c in cases:
            t0 = time.perf_counter()
            try:
                if verifier_mod and hasattr(verifier_mod, "verify"):
                    out = verifier_mod.verify(sol_mod, c["inputPayload"], c["expectedOutput"])
                    passed = bool(out.get("passed", False))
                    score = float(out.get("score", 1.0 if passed else 0.0))
                    score = max(0.0, min(1.0, score))
                    msg = str(out.get("message", "Passed" if passed else "Failed"))
                    metrics = out.get("metrics", {})
                    actual_summary = out.get("actualSummary")
                    elapsed_ms = int((time.perf_counter() - t0) * 1000)
                    results.append({
                        "id": c["id"],
                        "label": c["label"],
                        "visibility": c["visibility"],
                        "weight": c.get("weight", 1.0),
                        "passed": passed,
                        "score": score,
                        "runtimeMs": elapsed_ms,
                        "message": msg,
                        "metrics": metrics,
                        "actualSummary": actual_summary,
                        "failureCategory": None if passed else out.get("failureCategory", "WRONG_ANSWER"),
                    })
                else:
                    fn = getattr(sol_mod, entry_point, None)
                    if not callable(fn):
                        results.append({
                            "id": c["id"],
                            "label": c["label"],
                            "visibility": c["visibility"],
                            "weight": c.get("weight", 1.0),
                            "passed": False,
                            "score": 0.0,
                            "runtimeMs": 0,
                            "message": f"Function '{entry_point}' not found in solution.py",
                            "failureCategory": "MISSING_ENTRYPOINT",
                        })
                        continue
                    inp = c["inputPayload"]
                    if isinstance(inp, dict) and "args" in inp:
                        actual = fn(*inp["args"], **(inp.get("kwargs") or {}))
                    elif isinstance(inp, dict) and "kwargs" in inp:
                        actual = fn(**inp["kwargs"])
                    else:
                        actual = fn(inp)
                    exp_obj = c["expectedOutput"]
                    exp_val = exp_obj.get("expected", exp_obj) if isinstance(exp_obj, dict) and "expected" in exp_obj else exp_obj
                    case_tol = float(exp_obj.get("tolerance", tol)) if isinstance(exp_obj, dict) else tol
                    passed = compare_values(actual, exp_val, case_tol)
                    elapsed_ms = int((time.perf_counter() - t0) * 1000)
                    results.append({
                        "id": c["id"],
                        "label": c["label"],
                        "visibility": c["visibility"],
                        "weight": c.get("weight", 1.0),
                        "passed": passed,
                        "score": 1.0 if passed else 0.0,
                        "runtimeMs": elapsed_ms,
                        "message": "Matched expected output" if passed else "Output did not match expected value",
                        "actualSummary": json.dumps(actual)[:240],
                        "failureCategory": None if passed else "WRONG_ANSWER",
                    })
            except Exception as exc:
                elapsed_ms = int((time.perf_counter() - t0) * 1000)
                results.append({
                    "id": c["id"],
                    "label": c["label"],
                    "visibility": c["visibility"],
                    "weight": c.get("weight", 1.0),
                    "passed": False,
                    "score": 0.0,
                    "runtimeMs": elapsed_ms,
                    "message": f"{type(exc).__name__}: {exc}",
                    "failureCategory": "RUNTIME_ERROR",
                })

    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    total_ms = int((time.perf_counter() - t_total_0) * 1000)

    print(json.dumps({
        "fatalError": None,
        "peakMemoryKb": max(1, int(peak_bytes / 1024)),
        "totalMs": total_ms,
        "results": results,
    }))

if __name__ == "__main__":
    main()
`;

export class DeterministicEvaluator implements ChallengeEvaluator {
  readonly id = "deterministic-evaluator";
  readonly supportedEngines: EvaluatorEngineType[] = [
    "CODE_RUNNER",
    "SQL_RUNNER",
    "MATH_EVAL",
    "DATA_SCIENCE_EVAL",
    "ML_DL_EVAL",
    "NLP_EVAL",
    "CV_EVAL",
    "SPEECH_AUDIO_EVAL",
    "RL_ROBOTICS_EVAL",
    "SAFETY_SECURITY_EVAL",
    "MLOPS_EVAL",
    "RESEARCH_EVAL",
    "JSON_CONFIG_EVAL",
    "RAG_EVAL",
    "AGENT_SIM",
    "MULTIMODAL_EVAL",
  ];

  async evaluate(ctx: EvaluationContext): Promise<StandardizedEvaluationResult> {
    const config = (ctx.problem.evaluatorConfig ?? {}) as Record<string, unknown>;
    const engine = ctx.problem.evaluatorEngine;

    if (engine === "JSON_CONFIG_EVAL" || ctx.problem.submissionType === "JSON_CONFIG") {
      return evaluateJsonConfig(ctx, config);
    }

    if (
      ctx.problem.submissionType === "DOCKER_DEPLOYMENT" ||
      config.mode === "dockerfile_static"
    ) {
      return evaluateDockerfileDeployment(ctx, config);
    }

    return evaluateInPythonSandbox(ctx, config);
  }
}

async function evaluateInPythonSandbox(
  ctx: EvaluationContext,
  config: Record<string, unknown>
): Promise<StandardizedEvaluationResult> {
  const startedAt = Date.now();
  const datasets = ctx.isSampleRun ? ctx.publicDatasets : ctx.allDatasets;
  const isSql =
    ctx.problem.evaluatorEngine === "SQL_RUNNER" ||
    ctx.problem.submissionType === "SQL";

  const casesPayload = datasets.map((d) => ({
    id: d.id,
    label: d.label ?? d.id,
    visibility: d.visibility,
    weight: d.weight,
    inputPayload: d.inputPayload,
    expectedOutput: d.expectedOutput,
  }));

  const verifierCode =
    typeof config.verifierCode === "string" ? config.verifierCode : null;

  const files: Record<string, string> = {
    "_harness.py": PYTHON_HARNESS_TEMPLATE,
    "_cases.json": JSON.stringify({
      mode: isSql ? "sql" : "python",
      userSql: ctx.payload.sql ?? ctx.payload.rawText,
      schemaSql: typeof config.schemaSql === "string" ? config.schemaSql : "",
      orderSensitive: Boolean(config.orderSensitive),
      readOnly: config.readOnly !== false,
      entryPoint:
        typeof config.entryPoint === "string" ? config.entryPoint : "solve",
      tolerance:
        typeof config.tolerance === "number" ? config.tolerance : 1e-5,
      hasVerifier: Boolean(verifierCode),
      cases: casesPayload,
    }),
  };

  if (!isSql) {
    files["solution.py"] = ctx.payload.code ?? ctx.payload.rawText;
  }
  if (verifierCode) {
    files["_verifier.py"] = verifierCode;
  }

  const sandboxResult = await runInSandbox({
    submissionId: ctx.submission.id,
    entrypoint: "_harness.py",
    files,
    ...(ctx.problem.sandboxTimeoutMs
      ? { timeoutMs: ctx.problem.sandboxTimeoutMs }
      : {}),
    ...(ctx.problem.sandboxMemoryMb
      ? { memoryMb: ctx.problem.sandboxMemoryMb }
      : {}),
    ...(ctx.problem.sandboxImage
      ? { imageOverride: ctx.problem.sandboxImage }
      : {}),
  });

  const elapsedMs = Date.now() - startedAt;

  if (sandboxResult.timedOut) {
    return buildFailureResult(ctx, {
      score: 0,
      failureCategory: "TIMEOUT",
      feedback: `Execution timed out after ${sandboxResult.durationMs}ms.`,
      executionTimeMs: sandboxResult.durationMs,
      sandboxMode: sandboxResult.sandboxMode,
      rawOutput: sandboxResult.stderr,
    });
  }

  if (sandboxResult.exitCode !== 0 && !sandboxResult.stdout.trim()) {
    const isSecurity = sandboxResult.stderr.includes("SecurityError:");
    return buildFailureResult(ctx, {
      score: 0,
      failureCategory: isSecurity ? "SECURITY_POLICY_VIOLATION" : "RUNTIME_ERROR",
      feedback:
        sandboxResult.stderr.slice(0, 600) ||
        `Sandbox exited with code ${sandboxResult.exitCode}`,
      executionTimeMs: sandboxResult.durationMs || elapsedMs,
      sandboxMode: sandboxResult.sandboxMode,
      rawOutput: sandboxResult.stderr,
    });
  }

  let parsed: {
    fatalError?: string | null;
    failureCategory?: string;
    peakMemoryKb?: number;
    totalMs?: number;
    results?: Array<{
      id: string;
      label: string;
      visibility: "PUBLIC" | "HIDDEN";
      weight: number;
      passed: boolean;
      score: number;
      runtimeMs?: number;
      message?: string;
      metrics?: Record<string, number | string | boolean | null>;
      actualSummary?: string;
      failureCategory?: string | null;
    }>;
  };

  try {
    const lines = sandboxResult.stdout.trim().split("\n");
    const lastLine = lines[lines.length - 1] ?? "{}";
    parsed = JSON.parse(lastLine) as typeof parsed;
  } catch {
    return buildFailureResult(ctx, {
      score: 0,
      failureCategory: "OUTPUT_PARSE_ERROR",
      feedback: `Evaluator output was malformed. Stderr: ${sandboxResult.stderr.slice(0, 400)}`,
      executionTimeMs: sandboxResult.durationMs || elapsedMs,
      sandboxMode: sandboxResult.sandboxMode,
      rawOutput: sandboxResult.stdout.slice(0, 1000),
    });
  }

  if (parsed.fatalError) {
    return buildFailureResult(ctx, {
      score: 0,
      failureCategory: parsed.failureCategory ?? "RUNTIME_ERROR",
      feedback: parsed.fatalError,
      executionTimeMs: sandboxResult.durationMs || elapsedMs,
      sandboxMode: sandboxResult.sandboxMode,
      rawOutput: parsed.fatalError,
    });
  }

  const results = parsed.results ?? [];
  const publicRows = results.filter((r) => r.visibility === "PUBLIC");
  const hiddenRows = results.filter((r) => r.visibility === "HIDDEN");

  let weightedScore = 0;
  let totalWeight = 0;
  const aggregatedMetrics: Record<string, number | string | boolean | null> = {
    sandboxMode: sandboxResult.sandboxMode,
  };

  for (const r of results) {
    const w = r.weight > 0 ? r.weight : 1;
    weightedScore += r.score * w;
    totalWeight += w;
    if (r.metrics && typeof r.metrics === "object") {
      for (const [k, v] of Object.entries(r.metrics)) {
        if (typeof v === "number") {
          aggregatedMetrics[k] = v;
        } else if (aggregatedMetrics[k] === undefined) {
          aggregatedMetrics[k] = v;
        }
      }
    }
  }

  const outcomeScore = totalWeight > 0 ? weightedScore / totalWeight : 0;
  const finalScore = Math.round(outcomeScore * 100);

  const publicTestResults: PublicTestResult[] = publicRows.map((r) => {
    const dataset = ctx.publicDatasets.find((d) => d.id === r.id);
    return {
      label: r.label,
      passed: r.passed,
      score: r.score,
      ...(r.message ? { message: r.message } : {}),
      ...(dataset
        ? {
            expectedSummary: JSON.stringify(dataset.expectedOutput).slice(0, 220),
          }
        : {}),
      ...(r.actualSummary ? { actualSummary: r.actualSummary.slice(0, 220) } : {}),
      ...(r.runtimeMs !== undefined ? { runtimeMs: r.runtimeMs } : {}),
    };
  });

  const publicPassed = publicRows.filter((r) => r.passed).length;
  const hiddenPassed = hiddenRows.filter((r) => r.passed).length;
  const hiddenTotal = hiddenRows.length;

  const firstFailureCat =
    results.find((r) => !r.passed && r.failureCategory)?.failureCategory ??
    null;

  const feedback =
    results.length === 0
      ? "No test cases were configured for this challenge."
      : finalScore === 100
      ? `All ${results.length} test case(s) passed (${publicPassed}/${publicRows.length} public, ${hiddenPassed}/${hiddenTotal} hidden).`
      : `Passed ${publicPassed}/${publicRows.length} public test(s) and ${hiddenPassed}/${hiddenTotal} hidden test(s). Score: ${finalScore}/100.`;

  return {
    submissionId: ctx.submission.id,
    challengeId: ctx.problem.id,
    challengeVersion: ctx.problem.challengeVersion,
    evaluatorType: ctx.problem.evaluatorType,
    evaluatorEngine: ctx.problem.evaluatorEngine,
    evaluatorVersion: ctx.problem.evaluatorVersion || EVALUATOR_VERSION,
    evaluationStrategy: ctx.problem.evaluationStrategy,
    submissionType: ctx.problem.submissionType,
    status: "SCORED",
    score: finalScore,
    maxScore: 100,
    outcomeScore,
    processScore: outcomeScore,
    metrics: {
      ...aggregatedMetrics,
      passRate: results.length
        ? Number(
            (results.filter((r) => r.passed).length / results.length).toFixed(4)
          )
        : 0,
    },
    publicTestResults,
    hiddenTestSummary: {
      passed: hiddenPassed,
      total: hiddenTotal,
      passRate: hiddenTotal > 0 ? hiddenPassed / hiddenTotal : 1,
    },
    executionTimeMs: parsed.totalMs ?? sandboxResult.durationMs ?? elapsedMs,
    memoryUsedKb: parsed.peakMemoryKb ?? null,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    feedback,
    failureCategory: finalScore >= 70 ? null : firstFailureCat ?? "PARTIAL_OR_FAILED",
    timestamp: new Date().toISOString(),
    targetModel: "deterministic-sandbox",
    judgeModel: "none",
    judgePromptVersion: null,
    rawOutput: {
      publicTestResults,
      hiddenTestSummary: { passed: hiddenPassed, total: hiddenTotal },
    },
    traceEntries: [
      {
        type: "deterministic_execution",
        engine: ctx.problem.evaluatorEngine,
        sandboxMode: sandboxResult.sandboxMode,
        durationMs: sandboxResult.durationMs,
        publicPassed,
        publicTotal: publicRows.length,
        hiddenPassed,
        hiddenTotal,
        timestamp: new Date().toISOString(),
      },
    ],
    breakdown: {
      rationale: feedback,
      strategy: ctx.problem.evaluationStrategy,
      sandboxMode: sandboxResult.sandboxMode,
      publicTestResults,
      hiddenTestSummary: { passed: hiddenPassed, total: hiddenTotal },
      metrics: aggregatedMetrics,
    },
  };
}

function evaluateJsonConfig(
  ctx: EvaluationContext,
  config: Record<string, unknown>
): StandardizedEvaluationResult {
  const startedAt = Date.now();
  const data = ctx.payload.jsonConfig;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return buildFailureResult(ctx, {
      score: 0,
      failureCategory: "INVALID_JSON_OBJECT",
      feedback: "Submission must be a valid JSON object.",
      executionTimeMs: Date.now() - startedAt,
      sandboxMode: "deterministic",
      rawOutput: null,
    });
  }

  const obj = data as Record<string, unknown>;
  const datasets = ctx.isSampleRun ? ctx.publicDatasets : ctx.allDatasets;
  const publicResults: PublicTestResult[] = [];
  let hiddenPassed = 0;
  let hiddenTotal = 0;
  let totalPassed = 0;

  for (const ds of datasets) {
    const rule = ds.expectedOutput as Record<string, unknown>;
    const requiredKeys = Array.isArray(rule.requiredKeys)
      ? (rule.requiredKeys as string[])
      : [];
    const equals =
      rule.equals && typeof rule.equals === "object"
        ? (rule.equals as Record<string, unknown>)
        : {};
    const ranges =
      rule.ranges && typeof rule.ranges === "object"
        ? (rule.ranges as Record<string, { min?: number; max?: number }>)
        : {};

    const missing = requiredKeys.filter((k) => !(k in obj));
    const mismatches: string[] = [];

    for (const [k, expVal] of Object.entries(equals)) {
      if (JSON.stringify(obj[k]) !== JSON.stringify(expVal)) {
        mismatches.push(`${k} expected ${JSON.stringify(expVal)}`);
      }
    }

    for (const [k, bounds] of Object.entries(ranges)) {
      const val = obj[k];
      if (typeof val !== "number") {
        mismatches.push(`${k} must be a number`);
      } else {
        if (bounds.min !== undefined && val < bounds.min) {
          mismatches.push(`${k} (${val}) < min ${bounds.min}`);
        }
        if (bounds.max !== undefined && val > bounds.max) {
          mismatches.push(`${k} (${val}) > max ${bounds.max}`);
        }
      }
    }

    const passed = missing.length === 0 && mismatches.length === 0;
    if (passed) totalPassed += 1;

    const msg = passed
      ? "Config rule satisfied"
      : [
          missing.length ? `Missing keys: ${missing.join(", ")}` : "",
          mismatches.join("; "),
        ]
          .filter(Boolean)
          .join(" | ");

    if (ds.visibility === "PUBLIC") {
      publicResults.push({
        label: ds.label ?? ds.id,
        passed,
        score: passed ? 1 : 0,
        message: msg,
      });
    } else {
      hiddenTotal += 1;
      if (passed) hiddenPassed += 1;
    }
  }

  const requiredTopKeys = Array.isArray(config.requiredKeys)
    ? (config.requiredKeys as string[])
    : [];
  if (datasets.length === 0 && requiredTopKeys.length > 0) {
    const missing = requiredTopKeys.filter((k) => !(k in obj));
    const passed = missing.length === 0;
    publicResults.push({
      label: "schema-keys",
      passed,
      score: passed ? 1 : 0,
      message: passed ? "All required keys present" : `Missing: ${missing.join(", ")}`,
    });
    totalPassed = passed ? 1 : 0;
  }

  const denom = Math.max(1, datasets.length || publicResults.length);
  const outcomeScore = totalPassed / denom;
  const score = Math.round(outcomeScore * 100);

  return {
    submissionId: ctx.submission.id,
    challengeId: ctx.problem.id,
    challengeVersion: ctx.problem.challengeVersion,
    evaluatorType: ctx.problem.evaluatorType,
    evaluatorEngine: ctx.problem.evaluatorEngine,
    evaluatorVersion: ctx.problem.evaluatorVersion || EVALUATOR_VERSION,
    evaluationStrategy: ctx.problem.evaluationStrategy,
    submissionType: ctx.problem.submissionType,
    status: "SCORED",
    score,
    maxScore: 100,
    outcomeScore,
    processScore: outcomeScore,
    metrics: { rulesPassed: totalPassed, rulesTotal: denom },
    publicTestResults: publicResults,
    hiddenTestSummary: {
      passed: hiddenPassed,
      total: hiddenTotal,
      passRate: hiddenTotal > 0 ? hiddenPassed / hiddenTotal : 1,
    },
    executionTimeMs: Date.now() - startedAt,
    memoryUsedKb: null,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    feedback: `Validated ${totalPassed}/${denom} configuration constraint(s).`,
    failureCategory: score >= 70 ? null : "CONFIG_VALIDATION_FAILED",
    timestamp: new Date().toISOString(),
    targetModel: "json-schema-validator",
    judgeModel: "none",
    judgePromptVersion: null,
    rawOutput: obj,
    traceEntries: [
      {
        type: "json_config_validation",
        rulesPassed: totalPassed,
        rulesTotal: denom,
        timestamp: new Date().toISOString(),
      },
    ],
    breakdown: {
      rationale: `Validated ${totalPassed}/${denom} configuration constraint(s).`,
      publicTestResults: publicResults,
      hiddenTestSummary: { passed: hiddenPassed, total: hiddenTotal },
    },
  };
}

function evaluateDockerfileDeployment(
  ctx: EvaluationContext,
  _config: Record<string, unknown>
): StandardizedEvaluationResult {
  const startedAt = Date.now();
  const content = ctx.payload.code ?? ctx.payload.rawText;
  const datasets = ctx.isSampleRun ? ctx.publicDatasets : ctx.allDatasets;

  const publicResults: PublicTestResult[] = [];
  let hiddenPassed = 0;
  let hiddenTotal = 0;
  let passedCount = 0;

  for (const ds of datasets) {
    const rule = ds.expectedOutput as {
      pattern?: string;
      forbidPattern?: string;
      description?: string;
    };
    let passed = true;
    let message = rule.description ?? "Rule passed";

    if (rule.pattern) {
      const re = new RegExp(rule.pattern, "im");
      if (!re.test(content)) {
        passed = false;
        message = `Missing required directive: ${rule.description ?? rule.pattern}`;
      }
    }
    if (passed && rule.forbidPattern) {
      const re = new RegExp(rule.forbidPattern, "im");
      if (re.test(content)) {
        passed = false;
        message = `Forbidden pattern matched: ${rule.description ?? rule.forbidPattern}`;
      }
    }

    if (passed) passedCount += 1;

    if (ds.visibility === "PUBLIC") {
      publicResults.push({
        label: ds.label ?? ds.id,
        passed,
        score: passed ? 1 : 0,
        message,
      });
    } else {
      hiddenTotal += 1;
      if (passed) hiddenPassed += 1;
    }
  }

  const total = Math.max(1, datasets.length);
  const outcomeScore = passedCount / total;
  const score = Math.round(outcomeScore * 100);

  return {
    submissionId: ctx.submission.id,
    challengeId: ctx.problem.id,
    challengeVersion: ctx.problem.challengeVersion,
    evaluatorType: ctx.problem.evaluatorType,
    evaluatorEngine: ctx.problem.evaluatorEngine,
    evaluatorVersion: ctx.problem.evaluatorVersion || EVALUATOR_VERSION,
    evaluationStrategy: ctx.problem.evaluationStrategy,
    submissionType: ctx.problem.submissionType,
    status: "SCORED",
    score,
    maxScore: 100,
    outcomeScore,
    processScore: outcomeScore,
    metrics: { checksPassed: passedCount, checksTotal: total },
    publicTestResults: publicResults,
    hiddenTestSummary: {
      passed: hiddenPassed,
      total: hiddenTotal,
      passRate: hiddenTotal > 0 ? hiddenPassed / hiddenTotal : 1,
    },
    executionTimeMs: Date.now() - startedAt,
    memoryUsedKb: null,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    feedback: `Dockerfile & deployment checks: ${passedCount}/${total} passed.`,
    failureCategory: score >= 70 ? null : "DEPLOYMENT_POLICY_FAILED",
    timestamp: new Date().toISOString(),
    targetModel: "docker-policy-validator",
    judgeModel: "none",
    judgePromptVersion: null,
    rawOutput: { passedCount, total, publicResults },
    traceEntries: [
      {
        type: "dockerfile_validation",
        passedCount,
        total,
        timestamp: new Date().toISOString(),
      },
    ],
    breakdown: {
      rationale: `Dockerfile & deployment checks: ${passedCount}/${total} passed.`,
      publicTestResults: publicResults,
      hiddenTestSummary: { passed: hiddenPassed, total: hiddenTotal },
    },
  };
}

function buildFailureResult(
  ctx: EvaluationContext,
  opts: {
    score: number;
    failureCategory: string;
    feedback: string;
    executionTimeMs: number;
    sandboxMode: string;
    rawOutput: unknown;
  }
): StandardizedEvaluationResult {
  return {
    submissionId: ctx.submission.id,
    challengeId: ctx.problem.id,
    challengeVersion: ctx.problem.challengeVersion,
    evaluatorType: ctx.problem.evaluatorType,
    evaluatorEngine: ctx.problem.evaluatorEngine,
    evaluatorVersion: ctx.problem.evaluatorVersion || EVALUATOR_VERSION,
    evaluationStrategy: ctx.problem.evaluationStrategy,
    submissionType: ctx.problem.submissionType,
    status: "SCORED",
    score: opts.score,
    maxScore: 100,
    outcomeScore: opts.score / 100,
    processScore: opts.score / 100,
    metrics: { sandboxMode: opts.sandboxMode },
    publicTestResults: [],
    hiddenTestSummary: {
      passed: 0,
      total: ctx.isSampleRun ? 0 : ctx.hiddenDatasets.length,
      passRate: 0,
    },
    executionTimeMs: opts.executionTimeMs,
    memoryUsedKb: null,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    feedback: opts.feedback,
    failureCategory: opts.failureCategory,
    timestamp: new Date().toISOString(),
    targetModel: "deterministic-sandbox",
    judgeModel: "none",
    judgePromptVersion: null,
    rawOutput: opts.rawOutput,
    traceEntries: [
      {
        type: "deterministic_failure",
        failureCategory: opts.failureCategory,
        feedback: opts.feedback,
        timestamp: new Date().toISOString(),
      },
    ],
    breakdown: {
      rationale: opts.feedback,
      failureCategory: opts.failureCategory,
      sandboxMode: opts.sandboxMode,
    },
  };
}
