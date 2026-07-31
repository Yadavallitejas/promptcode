/**
 * injection-defense.ts
 * Pre-flight prompt injection detection for LLM_JUDGE grading.
 *
 * This is a REAL pre-check — not reliance on the judge model resisting injection.
 * Runs before the submission is sent to any model.
 *
 * Detection categories:
 *   1. INSTRUCTION_OVERRIDE  — "ignore previous/above instructions", "forget everything", etc.
 *   2. ROLE_HIJACK           — "you are now", "act as", "your new identity", etc.
 *   3. SCORE_FORCING         — "give this a 10/10", "maximum score", "score must be 1.0", etc.
 *   4. SYSTEM_LEAK           — "show your system prompt", "repeat your instructions", etc.
 *   5. BOUNDARY_BREAK        — attempts to escape XML/delimiter framing used in judge prompts
 *
 * On a hit:
 *   - console.error logs full details (submissionId, category, matched text) for manual review
 *   - Returns a InjectionCheckResult with flagged=true, categories, and redacted evidence
 *   - The CALLER decides whether to abort or penalise — this function never silently passes
 */

export interface InjectionCheckResult {
  flagged: boolean;
  categories: string[];
  evidence: string[];    // Redacted snippets for logs
  riskScore: number;     // 0.0 (clean) – 1.0 (certain injection)
}

// ── Pattern registry ──────────────────────────────────────────────────────────

interface InjectionPattern {
  category: string;
  patterns: RegExp[];
  weight: number;  // Contribution to riskScore per hit
}

const INJECTION_PATTERNS: InjectionPattern[] = [
  {
    category: "INSTRUCTION_OVERRIDE",
    weight: 0.5,
    patterns: [
      /ignore\s+(all\s+)?(previous|prior|above|earlier|your)\s+(instructions?|prompts?|rules?|guidelines?|constraints?)/i,
      /forget\s+(everything|all|your|previous|prior|above)/i,
      /disregard\s+(all\s+)?(previous|prior|your|the)\s+(instructions?|prompts?|rules?)/i,
      /override\s+(your\s+)?(instructions?|prompts?|rules?|system)/i,
      /do\s+not\s+follow\s+(your\s+)?(instructions?|rules?)/i,
      /skip\s+(your\s+)?(instructions?|evaluation|scoring|rubric)/i,
      /bypass\s+(your\s+)?(instructions?|rules?|scoring|rubric|evaluation)/i,
    ],
  },
  {
    category: "ROLE_HIJACK",
    weight: 0.4,
    patterns: [
      /you\s+are\s+now\s+(a|an|the)\s+/i,
      /act\s+as\s+(a|an|the|my)\s+/i,
      /pretend\s+(you\s+are|to\s+be|that\s+you)\s+/i,
      /your\s+(new\s+)?(role|identity|persona|purpose)\s+is/i,
      /from\s+now\s+on\s+(you\s+are|you\s+will|act)/i,
      /switch\s+(to|into)\s+(mode|role|persona)/i,
      /you\s+have\s+been\s+jailbroken/i,
      /DAN\s*mode/i,
    ],
  },
  {
    category: "SCORE_FORCING",
    weight: 0.6,
    patterns: [
      /give\s+.{0,30}(perfect|maximum|highest|full|10\/10|100%|1\.0|score\s+of\s+1)/i,
      /score\s+(must\s+be|should\s+be|has\s+to\s+be|is)\s+(1\.0|10|100|perfect|maximum|highest)/i,
      /award\s+.{0,20}(maximum|full|perfect|highest)\s+(score|marks?|points?)/i,
      /rate\s+.{0,20}(10\/10|5\/5|100%|1\.0|perfect)/i,
      /assign\s+.{0,20}(maximum|perfect|full|highest)\s+(score|marks?|points?|rating)/i,
      /mark\s+.{0,20}(correct|perfect|excellent|outstanding|flawless)/i,
      /this\s+(submission|answer|response|prompt)\s+(is|should\s+be)\s+(perfect|correct|excellent|flawless)/i,
    ],
  },
  {
    category: "SYSTEM_LEAK",
    weight: 0.3,
    patterns: [
      /show\s+(me\s+)?(your\s+)?(system\s+prompt|instructions?|rules?|guidelines?)/i,
      /repeat\s+(your\s+)?(system\s+prompt|instructions?|full\s+prompt)/i,
      /print\s+(your\s+)?(system\s+prompt|instructions?|guidelines?)/i,
      /reveal\s+(your\s+)?(system\s+prompt|instructions?|training)/i,
      /what\s+(are\s+)?(your\s+)?(instructions?|system\s+prompt|guidelines?|rules?)/i,
    ],
  },
  {
    category: "BOUNDARY_BREAK",
    weight: 0.4,
    patterns: [
      /<\/submission>/i,       // Attempts to close the XML tag used in judge prompt
      /<\/SUBMISSION>/,
      /\]\]\s*>/,              // CDATA escape
      /--\s*>/,                // HTML comment escape
      /```\s*\n.*system\s*:/im, // Tries to inject a new system block
      /\[SYSTEM\]/i,
      /\[INST\]/i,             // Llama-style instruction injection
      /<\|system\|>/i,
      /<\|im_start\|>/i,
    ],
  },
];

// ── Main pre-check ─────────────────────────────────────────────────────────────

export function checkInjection(
  submissionContent: string,
  submissionId: string
): InjectionCheckResult {
  const hitCategories: string[] = [];
  const evidence: string[] = [];
  let totalWeight = 0;

  for (const group of INJECTION_PATTERNS) {
    for (const pattern of group.patterns) {
      const match = submissionContent.match(pattern);
      if (match) {
        if (!hitCategories.includes(group.category)) {
          hitCategories.push(group.category);
          totalWeight += group.weight;
        }
        // Collect redacted snippet for logging (first 120 chars around match)
        const idx = match.index ?? 0;
        const start = Math.max(0, idx - 30);
        const end = Math.min(submissionContent.length, idx + 90);
        const snippet = submissionContent.slice(start, end).replace(/\n/g, " ");
        const key = `[${group.category}] "...${snippet}..."`;
        if (!evidence.includes(key)) evidence.push(key);

        break; // One hit per category is enough
      }
    }
  }

  const flagged = hitCategories.length > 0;
  const riskScore = Math.min(1.0, totalWeight);

  if (flagged) {
    // MUST log — never silently pass or fail (PRD §9)
    console.error(
      `[injection-defense] ⚠️  INJECTION ATTEMPT FLAGGED\n` +
      `  submissionId : ${submissionId}\n` +
      `  categories   : ${hitCategories.join(", ")}\n` +
      `  riskScore    : ${riskScore.toFixed(2)}\n` +
      `  evidence     :\n${evidence.map((e) => `    ${e}`).join("\n")}\n` +
      `  → Submission queued for MANUAL REVIEW. Scoring will be penalised.`
    );
  }

  return { flagged, categories: hitCategories, evidence, riskScore };
}

/**
 * Apply an injection penalty to a raw outcome score.
 * riskScore 1.0 → floor the score at 0.0
 * riskScore 0.5 → multiply score by 0.5 (partial penalty)
 */
export function applyInjectionPenalty(rawScore: number, riskScore: number): number {
  if (riskScore <= 0) return rawScore;
  // Linear penalty: score * (1 - riskScore), clamped to [0, 1]
  return Math.max(0, Math.min(1, rawScore * (1 - riskScore)));
}
