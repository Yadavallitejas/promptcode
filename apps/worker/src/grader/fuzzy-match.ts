/**
 * fuzzy-match.ts
 * Normalized string similarity utilities for FUZZY_MATCH grading.
 *
 * Uses Levenshtein edit distance — no LLM involved.
 * Normalization pipeline:
 *   1. Lowercase
 *   2. Strip currency symbols and whitespace around numbers
 *   3. Normalize decimal separators (comma → period)
 *   4. Normalize dates to YYYY-MM-DD where detectable
 *   5. Collapse whitespace
 *
 * Design rule §1: every evaluator produces a computable numeric score.
 * No LLM in the hot path for FUZZY_MATCH.
 */

// ── Levenshtein distance (iterative, O(mn) time, O(n) space) ─────────────────

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1]! + 1,        // insertion
        prev[j]! + 1,             // deletion
        prev[j - 1]! + cost       // substitution
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]!;
  }

  return prev[b.length]!;
}

/**
 * Normalized similarity: 1.0 = identical, 0.0 = completely different.
 */
export function similarity(a: string, b: string): number {
  const na = normalizeForComparison(a);
  const nb = normalizeForComparison(b);
  if (na === nb) return 1.0;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1.0;
  return 1 - levenshtein(na, nb) / maxLen;
}

// ── Normalization ─────────────────────────────────────────────────────────────

export function normalizeForComparison(value: string): string {
  let s = value.trim().toLowerCase();

  // Strip currency symbols
  s = s.replace(/[£€$¥₹₩₽฿]/g, "");

  // Normalize European decimal: "1.234,56" → "1234.56"
  // Only when we see a period used as thousands sep + comma as decimal
  s = s.replace(/(\d)\.(\d{3}),(\d{2})/g, "$1$2.$3");
  // Normalize comma-decimal: "1234,56" → "1234.56" (2 decimal places only)
  s = s.replace(/(\d),(\d{2})(?!\d)/g, "$1.$2");

  // Remove thousands separators (comma after 1+ digits, before 3 digits)
  s = s.replace(/(\d),(\d{3})(?!\d)/g, "$1$2");

  // Normalize dates: try common formats → YYYY-MM-DD
  s = normalizeDate(s);

  // Collapse whitespace
  s = s.replace(/\s+/g, " ").trim();

  return s;
}

// Known date patterns → ISO 8601
const DATE_PATTERNS: Array<{ re: RegExp; fn: (m: RegExpMatchArray) => string }> = [
  // DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
  {
    re: /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b/,
    fn: (m) => `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`,
  },
  // MM/DD/YYYY (ambiguous; assume if month ≤ 12 — heuristic)
  {
    re: /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/,
    fn: (m) => `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`,
  },
  // Month name: "March 14, 2024" or "14 March 2024"
  {
    re: /\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/i,
    fn: (m) => `${m[3]}-${monthNum(m[2]!)}-${m[1]!.padStart(2, "0")}`,
  },
  {
    re: /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2}),?\s+(\d{4})\b/i,
    fn: (m) => `${m[3]}-${monthNum(m[1]!)}-${m[2]!.padStart(2, "0")}`,
  },
];

function normalizeDate(s: string): string {
  for (const { re, fn } of DATE_PATTERNS) {
    s = s.replace(re, (_, ...args) => fn(["", ...args] as RegExpMatchArray));
  }
  return s;
}

const MONTH_NAMES: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04",
  may: "05", june: "06", july: "07", august: "08",
  september: "09", october: "10", november: "11", december: "12",
};

function monthNum(name: string): string {
  return MONTH_NAMES[name.toLowerCase()] ?? "01";
}

// ── JSON field-level scoring ──────────────────────────────────────────────────

/**
 * Score a model-extracted JSON object against an expected JSON object,
 * field by field. Fields listed in `fields` are scored individually;
 * the result is the mean.
 *
 * Each field score: 1.0 if similarity ≥ threshold, else linear decay.
 */
export function scoreJsonFields(
  extracted: Record<string, unknown>,
  expected: Record<string, unknown>,
  fields: string[],
  threshold: number = 0.85
): { fieldScores: Record<string, number>; meanScore: number } {
  const fieldScores: Record<string, number> = {};

  for (const field of fields) {
    const actual = String(extracted[field] ?? "").trim();
    const exp = String(expected[field] ?? "").trim();

    if (exp === "" || exp === "null" || exp === "undefined") {
      // Expected is null/empty — check if model also returned null/empty
      fieldScores[field] = actual === "" || actual === "null" ? 1.0 : 0.5;
      continue;
    }

    const sim = similarity(actual, exp);
    // Hard match at threshold, linear below
    fieldScores[field] = sim >= threshold ? 1.0 : sim / threshold;
  }

  const values = Object.values(fieldScores);
  const meanScore = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;

  return { fieldScores, meanScore };
}

// ── Attempt to parse a string as JSON, return null on failure ─────────────────

export function tryParseJson(text: string): Record<string, unknown> | null {
  const cleaned = text.trim();
  // Strip markdown fences if present
  const stripped = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");

  // Try the raw first, then stripped
  for (const attempt of [stripped, cleaned]) {
    try {
      const parsed = JSON.parse(attempt) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // continue
    }
  }

  // Heuristic: try to find a JSON object anywhere in the text
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // give up
    }
  }

  return null;
}
