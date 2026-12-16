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
        (curr[j - 1] ?? 0) + 1,
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }

  return prev[b.length] ?? 0;
}

export function normalizeForComparison(value: string): string {
  let s = value.trim().toLowerCase();
  s = s.replace(/[£€$¥₹₩₽฿]/g, "");
  s = s.replace(/(\d)\.(\d{3}),(\d{2})/g, "$1$2.$3");
  s = s.replace(/(\d),(\d{2})(?!\d)/g, "$1.$2");
  s = s.replace(/(\d),(\d{3})(?!\d)/g, "$1$2");
  s = normalizeDate(s);
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

const MONTH_NAMES: Record<string, string> = {
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12",
};

const DATE_PATTERNS: Array<{ re: RegExp; fn: (m: string[]) => string }> = [
  {
    re: /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b/g,
    fn: (m) =>
      `${m[3] ?? ""}-${(m[2] ?? "").padStart(2, "0")}-${(m[1] ?? "").padStart(2, "0")}`,
  },
  {
    re: /\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/gi,
    fn: (m) =>
      `${m[3] ?? ""}-${MONTH_NAMES[(m[2] ?? "").toLowerCase()] ?? "01"}-${(m[1] ?? "").padStart(2, "0")}`,
  },
  {
    re: /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2}),?\s+(\d{4})\b/gi,
    fn: (m) =>
      `${m[3] ?? ""}-${MONTH_NAMES[(m[1] ?? "").toLowerCase()] ?? "01"}-${(m[2] ?? "").padStart(2, "0")}`,
  },
];

function normalizeDate(s: string): string {
  for (const { re, fn } of DATE_PATTERNS) {
    s = s.replace(re, (...args) => fn(args.map(String)));
  }
  return s;
}

export function similarity(a: string, b: string): number {
  const na = normalizeForComparison(a);
  const nb = normalizeForComparison(b);
  if (na === nb) return 1.0;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1.0;
  return 1 - levenshtein(na, nb) / maxLen;
}

export function scoreJsonFields(
  extracted: Record<string, unknown>,
  expected: Record<string, unknown>,
  fields: string[],
  threshold = 0.85
): { fieldScores: Record<string, number>; meanScore: number } {
  const fieldScores: Record<string, number> = {};

  for (const field of fields) {
    const actual = String(extracted[field] ?? "").trim();
    const exp = String(expected[field] ?? "").trim();

    if (exp === "" || exp === "null" || exp === "undefined") {
      fieldScores[field] = actual === "" || actual === "null" ? 1.0 : 0.5;
      continue;
    }

    const sim = similarity(actual, exp);
    fieldScores[field] = sim >= threshold ? 1.0 : sim / threshold;
  }

  const values = Object.values(fieldScores);
  const meanScore =
    values.length > 0
      ? values.reduce((a, b) => a + b, 0) / values.length
      : 0;

  return { fieldScores, meanScore };
}

export function tryParseJson(text: string): Record<string, unknown> | null {
  const cleaned = text.trim();
  const stripped = cleaned
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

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

  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}
