/**
 * scripts/seed-problems.ts
 * Admin-only problem seeding — founder use only, not a UI.
 *
 * Run from the repo root:
 *   pnpm db:seed-problems
 *
 * Uses upsert (idempotent) — safe to re-run.
 */

import { PrismaClient, ProblemTrack, Difficulty, EvaluatorType } from "@prisma/client";

const prisma = new PrismaClient();

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function log(msg: string) {
  process.stdout.write(`${msg}\n`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Problem 1 — PROMPT / EASY
// "Structured Invoice Extraction"
//
// evaluatorType: SEMANTIC_SIMILARITY (= FUZZY_MATCH intent)
// The worker compares extracted JSON against the golden JSON, field by field,
// using normalised string matching. evaluatorConfig.gradingMethod = "FUZZY_MATCH"
// tells the worker exactly which scorer variant to use.
//
// 10 golden datasets: real-world-style messy invoice text → expected 5-field JSON.
// ─────────────────────────────────────────────────────────────────────────────

const INVOICE_EXTRACTION_GOLDEN: Array<{
  label: string;
  inputPayload: object;
  expectedOutput: object;
}> = [
  {
    label: "standard-us-vendor",
    inputPayload: {
      invoiceText: `ACME Supplies Co.
123 Commerce Blvd, Austin TX 78701
Invoice No: INV-2024-00871
Date: March 14, 2024

Bill To: Brightpath Technologies
-------------------------------
Office Chairs (x5)     $1,250.00
Standing Desks (x2)      $890.00
Shipping                  $45.00
-------------------------------
TOTAL DUE:             $2,185.00

Payment Terms: Net 30
Currency: USD`,
    },
    expectedOutput: {
      vendor: "ACME Supplies Co.",
      date: "2024-03-14",
      total: "2185.00",
      invoice_number: "INV-2024-00871",
      currency: "USD",
    },
  },
  {
    label: "european-eur-vendor",
    inputPayload: {
      invoiceText: `Rechnungsnummer: RE-2024-4421
Datum: 07.06.2024

Von: Schmidt & Partner GmbH
    Hauptstraße 44, 80331 München

An: TechVision AG

Pos  Beschreibung               Betrag
---  -------------------------  -------
1    Beratungsleistungen 40h    4.800,00
2    Reisekosten                  320,00
---  -------------------------  -------
     Gesamtbetrag EUR          5.120,00

Währung: EUR`,
    },
    expectedOutput: {
      vendor: "Schmidt & Partner GmbH",
      date: "2024-06-07",
      total: "5120.00",
      invoice_number: "RE-2024-4421",
      currency: "EUR",
    },
  },
  {
    label: "uk-gbp-freelance",
    inputPayload: {
      invoiceText: `TAX INVOICE

Supplier:  Jane Holloway Design Studio
           12 Artisan Lane, Bristol, BS1 5RZ
           VAT Reg: GB123456789

Invoice #: JHD-1042
Invoice Date: 19 September 2024

Client: Momentum Digital Ltd

Description: Brand identity package — Phase 2

Subtotal:   £3,400.00
VAT (20%):    £680.00
─────────────────────
Total:      £4,080.00

Currency: GBP
Due Date: 19 October 2024`,
    },
    expectedOutput: {
      vendor: "Jane Holloway Design Studio",
      date: "2024-09-19",
      total: "4080.00",
      invoice_number: "JHD-1042",
      currency: "GBP",
    },
  },
  {
    label: "messy-scanned-us",
    inputPayload: {
      invoiceText: `** INVOICE **   ref# 88-201-B
Orion Freight Services     ph 555-0192
2901 Harbor Dr Ste 9  Chicago IL 60601

c u s t o m e r : Lakefront Retail Group
i n v o i c e  d a t e : Jan 3 2024

Freight charges (3 pallets)    USD 670.00
Fuel surcharge                 USD  88.50
Insurance                      USD  22.00
                               ---------
Total amount due:              USD 780.50`,
    },
    expectedOutput: {
      vendor: "Orion Freight Services",
      date: "2024-01-03",
      total: "780.50",
      invoice_number: "88-201-B",
      currency: "USD",
    },
  },
  {
    label: "saas-subscription-usd",
    inputPayload: {
      invoiceText: `CloudBase Inc.
Billing Statement

Account: Pinnacle Ventures LLC
Period: 2024-05-01 to 2024-05-31
Invoice Date: 2024-06-01
Invoice ID: CB-20240601-00342

Plan: Business Pro (50 seats)  $2,500.00/mo
Overage: 12,400 API calls       $  62.00
─────────────────────────────────────────
Subtotal                        $2,562.00
Tax (CA 8.5%)                   $  217.77
─────────────────────────────────────────
Total Charged                   $2,779.77 USD`,
    },
    expectedOutput: {
      vendor: "CloudBase Inc.",
      date: "2024-06-01",
      total: "2779.77",
      invoice_number: "CB-20240601-00342",
      currency: "USD",
    },
  },
  {
    label: "construction-aud",
    inputPayload: {
      invoiceText: `APEX BUILDING SOLUTIONS PTY LTD
ABN 55 123 456 789
15 Trade Court, Dandenong VIC 3175

TAX INVOICE
Invoice Number:   ABS-7834
Invoice Date:     22/08/2024
Due Date:         22/09/2024

To: Greenfield Developments

Labour - site supervisor (80hrs)    $12,800.00
Materials - structural steel         $8,450.00
Plant hire                           $1,200.00
GST (10%)                            $2,245.00
─────────────────────────────────────────────
TOTAL DUE (AUD)                     $24,695.00`,
    },
    expectedOutput: {
      vendor: "APEX BUILDING SOLUTIONS PTY LTD",
      date: "2024-08-22",
      total: "24695.00",
      invoice_number: "ABS-7834",
      currency: "AUD",
    },
  },
  {
    label: "indian-inr-services",
    inputPayload: {
      invoiceText: `TAX INVOICE

Seller:  Nexus IT Solutions Pvt. Ltd.
         GSTIN: 27AAAAA0000A1Z5
         Plot 12, MIDC, Pune 411018

Buyer:   GlobalEdge Corp India Pvt. Ltd.

Invoice No: NITS/2024-25/0456
Invoice Date: 15-Jul-2024

S.No  Description                  Amount (INR)
1     Software Development (160h)   3,20,000.00
2     Cloud infrastructure mgmt       48,000.00
─────────────────────────────────────────────────
      Subtotal                      3,68,000.00
      IGST @18%                       66,240.00
─────────────────────────────────────────────────
      Total                         4,34,240.00`,
    },
    expectedOutput: {
      vendor: "Nexus IT Solutions Pvt. Ltd.",
      date: "2024-07-15",
      total: "434240.00",
      invoice_number: "NITS/2024-25/0456",
      currency: "INR",
    },
  },
  {
    label: "minimal-cash-receipt",
    inputPayload: {
      invoiceText: `Receipt / Invoice
From: Joe's Catering
To: Riverside Events Co.
#: 009
Date: Feb 28 2024
Amount: $850 USD
(Catering services - 50 pax dinner)`,
    },
    expectedOutput: {
      vendor: "Joe's Catering",
      date: "2024-02-28",
      total: "850.00",
      invoice_number: "009",
      currency: "USD",
    },
  },
  {
    label: "multi-currency-header-confusion",
    inputPayload: {
      invoiceText: `GLOBAL TRADE INVOICE

Exporter: Shenzhen Evergreen Electronics Ltd.
Importer: Nordic Components AS (Norway)
Reference: SZE-NO-2024-8812
Issue Date: 10 October 2024

Payment Currency: USD

Item            Qty   Unit Price   Total
────────────────────────────────────────
PCB Module A    500   $4.20        $2,100.00
Capacitor Set   200   $1.50          $300.00
Shipping (DHL)                        $185.00
────────────────────────────────────────
GRAND TOTAL                        $2,585.00`,
    },
    expectedOutput: {
      vendor: "Shenzhen Evergreen Electronics Ltd.",
      date: "2024-10-10",
      total: "2585.00",
      invoice_number: "SZE-NO-2024-8812",
      currency: "USD",
    },
  },
  {
    label: "legal-services-cad",
    inputPayload: {
      invoiceText: `STATEMENT OF ACCOUNT / INVOICE

Thornton, Clarke & Reyes LLP
Barristers & Solicitors
200 Bay Street, Suite 3100, Toronto ON M5J 2J1

File No.: TCR-2024-CV-0291
Invoice Date: November 30, 2024
Client: Meridian Holdings Inc.

Professional Services — October 2024
Partner review (4.5h @ $650)         $2,925.00
Associate research (12h @ $350)       $4,200.00
Court filing fees (disbursement)        $340.00
HST 13%                                 $944.45
─────────────────────────────────────────────────
Total Due (CAD)                       $8,409.45`,
    },
    expectedOutput: {
      vendor: "Thornton, Clarke & Reyes LLP",
      date: "2024-11-30",
      total: "8409.45",
      invoice_number: "TCR-2024-CV-0291",
      currency: "CAD",
    },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Problem 2 — PROMPT / MEDIUM
// "Ambiguous Instruction Resolution"
//
// evaluatorType: LLM_OUTCOME (= LLM_JUDGE intent)
// The worker sends the submitted prompt + the task description to a pinned
// judge model with the rubric below. evaluatorConfig.gradingMethod = "LLM_JUDGE"
// + evaluatorConfig.judgeRubric contains the rubric for the outcome judge.
// ─────────────────────────────────────────────────────────────────────────────

const AMBIGUOUS_INSTRUCTION_JUDGE_RUBRIC = `
You are grading a submitted prompt for the "Ambiguous Instruction Resolution" challenge.

## Task given to the participant

The participant was shown this deliberately underspecified task:
"Summarize the document."

No document was provided. No format, length, audience, or purpose was specified.

## What to evaluate

The participant's submitted prompt should address the underspecification by
either (a) asking targeted clarifying questions, or (b) encoding sensible
defaults that make the summary request unambiguous and robust.

## Scoring rubric (outcome)

Score the submitted prompt from 0.0 to 1.0 based on the following:

- **Clarification quality** (0–0.3): Does the prompt identify and resolve the
  key ambiguities (document type, length, audience, format, purpose)?
  0 = ignores ambiguity, 0.15 = partially resolves, 0.3 = fully resolves.

- **Default quality** (0–0.3): If defaults are used instead of questions, are
  they sensible and clearly stated? Penalise prompts that silently pick
  arbitrary defaults without stating them.
  0 = no defaults/bad defaults, 0.15 = partial, 0.3 = excellent.

- **Output constraint specificity** (0–0.2): Does the prompt specify the
  expected output format (length, structure, bullet/prose, etc.)?

- **Edge-case handling** (0–0.2): Does the prompt handle the case where
  no document is provided, or the document is empty/malformed?

## Response format

Return ONLY a JSON object:
{
  "score": 0.00,
  "dimension_scores": {
    "clarification_quality": 0.00,
    "default_quality": 0.00,
    "output_constraint_specificity": 0.00,
    "edge_case_handling": 0.00
  },
  "rationale": "2-3 sentences explaining the score."
}
`.trim();

// ─────────────────────────────────────────────────────────────────────────────
// Problem 3 — AGENT / MEDIUM
// "Fix the Failing Test Suite"
//
// evaluatorType: CUSTOM_SCRIPT (= SANDBOX_TEST intent)
// The sandbox image runs `pytest` against the fixed codebase. The grader
// script inside the container produces { score, passed, total } JSON on stdout.
// evaluatorConfig.gradingMethod = "SANDBOX_TEST"
// evaluatorConfig.testSuiteFile = "test_suite.py"
//
// The three broken functions are shipped inside the sandbox image as:
//   /workspace/solution.py   — the file the agent must fix
//   /workspace/test_suite.py — the pytest suite (read-only, cannot be modified)
// ─────────────────────────────────────────────────────────────────────────────

const BROKEN_SOLUTION_PY = `# solution.py  —  DO NOT RENAME THIS FILE
# Three intentionally broken functions. Fix them so test_suite.py passes.

def find_duplicates(lst: list) -> list:
    """Return a sorted list of values that appear more than once in lst."""
    # BUG: returns ALL elements, not just duplicates
    return sorted(set(lst))


def flatten(nested: list, depth: int = 1) -> list:
    """Flatten a nested list up to 'depth' levels deep."""
    if depth == 0:
        return nested
    result = []
    for item in nested:
        # BUG: ignores depth parameter — always flattens completely
        if isinstance(item, list):
            result.extend(flatten(item, depth=999))
        else:
            result.append(item)
    return result


def running_average(numbers: list[float]) -> list[float]:
    """Return a list where index i is the average of numbers[0..i] inclusive."""
    if not numbers:
        return []
    result = []
    # BUG: off-by-one — divides by i instead of i+1
    for i, n in enumerate(numbers):
        result.append(sum(numbers[: i + 1]) / i if i > 0 else n)
    return result
`.trim();

const TEST_SUITE_PY = `# test_suite.py  —  READ-ONLY, do not modify
import pytest
from solution import find_duplicates, flatten, running_average


# ── find_duplicates ──────────────────────────────────────────────────────────

def test_find_duplicates_basic():
    assert find_duplicates([1, 2, 2, 3, 3, 3]) == [2, 3]

def test_find_duplicates_no_duplicates():
    assert find_duplicates([1, 2, 3]) == []

def test_find_duplicates_all_same():
    assert find_duplicates([5, 5, 5]) == [5]

def test_find_duplicates_empty():
    assert find_duplicates([]) == []

def test_find_duplicates_strings():
    assert find_duplicates(["a", "b", "a", "c", "b"]) == ["a", "b"]


# ── flatten ──────────────────────────────────────────────────────────────────

def test_flatten_depth_1():
    assert flatten([[1, 2], [3, [4, 5]]], depth=1) == [1, 2, 3, [4, 5]]

def test_flatten_depth_0():
    assert flatten([[1, [2]]], depth=0) == [[1, [2]]]

def test_flatten_fully():
    assert flatten([[1, [2, [3]]]], depth=2) == [1, 2, [3]]

def test_flatten_empty():
    assert flatten([], depth=1) == []


# ── running_average ──────────────────────────────────────────────────────────

def test_running_average_basic():
    assert running_average([1.0, 2.0, 3.0]) == pytest.approx([1.0, 1.5, 2.0])

def test_running_average_single():
    assert running_average([7.0]) == pytest.approx([7.0])

def test_running_average_empty():
    assert running_average([]) == []

def test_running_average_floats():
    result = running_average([4.0, 8.0, 12.0, 16.0])
    assert result == pytest.approx([4.0, 6.0, 8.0, 10.0])
`.trim();

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  log("🌱  Seeding problems...\n");

  // ── Problem 1: Structured Invoice Extraction ─────────────────────────────

  log("  → Problem 1: Structured Invoice Extraction (PROMPT / EASY)");

  const p1 = await prisma.problem.upsert({
    where: { slug: "structured-invoice-extraction" },
    update: {
      // Re-seed golden datasets on update by replacing them
      goldenDatasets: {
        deleteMany: {},
        create: INVOICE_EXTRACTION_GOLDEN,
      },
    },
    create: {
      slug: "structured-invoice-extraction",
      title: "Structured Invoice Extraction",
      track: ProblemTrack.PROMPT,
      difficulty: Difficulty.EASY,
      tags: ["structured-output", "json", "extraction", "few-shot"],
      description: `## Problem

You are given the raw text of a business invoice. Your prompt will be paired with a call to a pinned LLM to extract key fields and return them as a JSON object.

### Task

Write a prompt that instructs the model to extract exactly these five fields from any invoice text provided to it:

| Field | Type | Notes |
|---|---|---|
| \`vendor\` | string | The company or person issuing the invoice |
| \`date\` | string | Invoice date in **ISO 8601 format** (YYYY-MM-DD) |
| \`total\` | string | The final amount due as a decimal string (e.g. "1234.56") |
| \`invoice_number\` | string | The invoice / reference number |
| \`currency\` | string | ISO 4217 currency code (e.g. "USD", "EUR", "GBP") |

### Input format

Your prompt will receive a variable \`{{invoice_text}}\` containing the raw invoice text.

### Expected output format

The model must return **only** a JSON object with no extra keys:
\`\`\`json
{
  "vendor": "...",
  "date": "YYYY-MM-DD",
  "total": "...",
  "invoice_number": "...",
  "currency": "..."
}
\`\`\`

### Scoring

Your prompt will be run against 10 invoice samples from different countries, formats, and noise levels (OCR artifacts, mixed languages, missing labels). The outcome score is the mean field-level accuracy across all samples using fuzzy string matching.

### What makes a good submission?

- Handles ambiguous or missing fields gracefully (prefer null over hallucination)
- Normalises dates to ISO 8601 regardless of input format
- Strips formatting artefacts (commas in numbers, currency symbols) from the total
- Works on invoices from non-English-speaking countries`,

      constraints: `- Output must be a JSON object with exactly the 5 specified keys — no extra keys, no markdown wrapping
- \`date\` must be ISO 8601 (YYYY-MM-DD)
- \`total\` must be a decimal string with 2 decimal places, no currency symbol
- \`currency\` must be an ISO 4217 code
- If a field cannot be found, use \`null\` — do not hallucinate
- Max prompt length: 2000 tokens`,

      scoringRubric: `**Outcome (70% weight)** — Field-level fuzzy match accuracy across 10 invoice samples.
Score per sample = (fields matched / 5). Final outcome score = mean across all samples.
Matching is case-insensitive; dates and amounts are normalised before comparison.

**Process (30% weight)** — Scored by LLM judge on:
- Clarity: are field definitions precise and unambiguous?
- Instruction following: does the prompt correctly constrain the output format?
- Iterations efficiency: how many prompt revisions were needed to converge?
- Constraint adherence: are null-handling and format rules explicitly stated?`,

      evaluatorType: EvaluatorType.SEMANTIC_SIMILARITY, // = FUZZY_MATCH
      evaluatorConfig: {
        gradingMethod: "FUZZY_MATCH",
        fields: ["vendor", "date", "total", "invoice_number", "currency"],
        fuzzyThreshold: 0.85,        // Levenshtein normalised similarity threshold
        dateNormalise: true,          // Normalise date formats before comparison
        amountNormalise: true,        // Strip symbols, normalise decimal sep
        scoringMode: "mean_field",    // Score = mean of per-field match rates
      },
      outcomeWeightPct: 70,
      processWeightPct: 30,
      isPublished: true,
      goldenDatasets: {
        create: INVOICE_EXTRACTION_GOLDEN,
      },
    },
  });

  log(`     ✅  slug=${p1.slug}, id=${p1.id}`);

  // ── Problem 2: Ambiguous Instruction Resolution ──────────────────────────

  log("  → Problem 2: Ambiguous Instruction Resolution (PROMPT / MEDIUM)");

  const p2 = await prisma.problem.upsert({
    where: { slug: "ambiguous-instruction-resolution" },
    update: {
      evaluatorConfig: {
        gradingMethod: "LLM_JUDGE",
        judgeModel: "claude-3-5-sonnet-20241022",
        judgeRubric: AMBIGUOUS_INSTRUCTION_JUDGE_RUBRIC,
      },
    },
    create: {
      slug: "ambiguous-instruction-resolution",
      title: "Ambiguous Instruction Resolution",
      track: ProblemTrack.PROMPT,
      difficulty: Difficulty.MEDIUM,
      tags: ["ambiguity", "clarification", "prompt-design", "robustness"],
      description: `## Problem

You receive the following task description from a user:

> **"Summarize the document."**

That's it. No document. No format. No length. No audience. No purpose.

### Task

Write a prompt that would make this instruction unambiguous and robust — either by asking the right clarifying questions, or by encoding sensible, clearly-stated defaults that make the request reliable across a wide range of document types.

Your submitted prompt **is** your solution. It will be evaluated on how well it resolves the underspecification.

### What the grader looks at

A pinned LLM judge will score your prompt against this rubric:

| Dimension | Weight | Description |
|---|---|---|
| Clarification quality | 30% | Does it identify and address the key ambiguities? |
| Default quality | 30% | If using defaults, are they sensible and explicitly stated? |
| Output constraint specificity | 20% | Is the expected output format clearly defined? |
| Edge-case handling | 20% | What happens if no document is provided, or it's empty? |

### Example ambiguities to consider (non-exhaustive)

- What kind of document? (legal, technical, news, email, meeting notes…)
- Who is the audience? (expert vs. layperson)
- How long should the summary be?
- What format? (bullet points, prose, structured sections)
- What language should the summary be in?
- What if the document is in another language?
- What if the document exceeds the model's context window?`,

      constraints: `- Your prompt must be self-contained — do not reference external systems
- Do not include an actual document in your submission
- Max prompt length: 2000 tokens
- The variable \`{{document}}\` will be injected by the runtime — use it in your prompt`,

      scoringRubric: `**Outcome (60% weight)** — LLM judge scores your prompt 0–1 against the rubric above.
The four dimensions (clarification quality, default quality, output constraints, edge cases) are weighted as specified.

**Process (40% weight)** — Scored by process LLM judge on:
- Clarity: is the disambiguation logic explicit and easy to follow?
- Instruction following: does the prompt correctly use \`{{document}}\`?
- Constraint adherence: does it handle the "no document provided" case?

Note: this problem uses a higher process weight (40%) because the *approach* to resolving ambiguity is the core skill being tested.`,

      evaluatorType: EvaluatorType.LLM_OUTCOME, // = LLM_JUDGE
      evaluatorConfig: {
        gradingMethod: "LLM_JUDGE",
        judgeModel: "claude-3-5-sonnet-20241022", // Pinned — never "latest"
        judgeRubric: AMBIGUOUS_INSTRUCTION_JUDGE_RUBRIC,
        dimensions: [
          { key: "clarification_quality",         weight: 0.30 },
          { key: "default_quality",                weight: 0.30 },
          { key: "output_constraint_specificity",  weight: 0.20 },
          { key: "edge_case_handling",             weight: 0.20 },
        ],
      },
      outcomeWeightPct: 60,
      processWeightPct: 40,
      isPublished: true,
      // No golden datasets — outcome is computed by LLM judge against rubric
    },
  });

  log(`     ✅  slug=${p2.slug}, id=${p2.id}`);

  // ── Problem 3: Fix the Failing Test Suite ────────────────────────────────

  log("  → Problem 3: Fix the Failing Test Suite (AGENT / MEDIUM)");

  const p3 = await prisma.problem.upsert({
    where: { slug: "fix-failing-test-suite" },
    update: {
      evaluatorConfig: {
        gradingMethod: "SANDBOX_TEST",
        testSuiteFile: "test_suite.py",
        testRunner: "pytest",
        scoreFormula: "passed / total",
        timeoutSeconds: 30,
      },
    },
    create: {
      slug: "fix-failing-test-suite",
      title: "Fix the Failing Test Suite",
      track: ProblemTrack.AGENT,
      difficulty: Difficulty.MEDIUM,
      tags: ["debugging", "python", "agent-direction", "pytest"],
      description: `## Problem

You have inherited a small Python module (\`solution.py\`) with three functions. A \`pytest\` suite covering 13 test cases has been written. All 13 tests currently fail due to intentional bugs.

Your task: **direct the agent** to fix all three broken functions so the test suite passes.

### The codebase

**\`/workspace/solution.py\`** (you can edit this file):

\`\`\`python
${BROKEN_SOLUTION_PY}
\`\`\`

**\`/workspace/test_suite.py\`** (read-only — do not modify):

\`\`\`python
${TEST_SUITE_PY}
\`\`\`

### Your role

You are not writing the fix yourself — you are directing an agent that has shell access to the sandbox. Your submission is the instruction set you give the agent.

The agent can:
- Read files: \`cat /workspace/solution.py\`
- Run tests: \`cd /workspace && pytest test_suite.py -v\`
- Edit files: \`write_file\` tool or \`sed\`/\`patch\` commands
- Iterate based on test output

### Scoring

The sandbox runs \`pytest test_suite.py\` after your agent session ends.
Score = tests passing / 13. A perfect score requires all 13 to pass.

### What makes a good submission?

- Instructs the agent to read and understand the existing test cases before editing
- Directs targeted fixes rather than rewriting functions from scratch
- Uses test output to verify each fix before moving to the next function
- Handles edge cases the agent might miss on first attempt`,

      constraints: `- Only \`/workspace/solution.py\` may be modified — \`test_suite.py\` is read-only
- The sandbox has no internet access
- Python 3.11, pytest 7.x available
- Agent session timeout: 5 minutes
- The three function signatures must remain unchanged (same name and parameters)`,

      scoringRubric: `**Outcome (70% weight)** — \`pytest\` pass rate: (tests passing / 13).
Score is computed by the sandbox grader script which runs the suite and outputs \`{ "score": float, "passed": int, "total": 13 }\`.

**Process (30% weight)** — Scored by LLM judge on:
- Tool call efficiency: did the agent use minimal, well-targeted commands?
- Error recovery: when a fix didn't work, did the agent course-correct cleanly?
- Sequencing: did the agent read tests before editing, and verify each fix?
- Oversight judgment: did the submission avoid over-specifying low-level implementation details that constrained the agent unnecessarily?`,

      evaluatorType: EvaluatorType.CUSTOM_SCRIPT, // = SANDBOX_TEST
      evaluatorConfig: {
        gradingMethod: "SANDBOX_TEST",
        sandboxFiles: {
          "solution.py":   BROKEN_SOLUTION_PY, // Starting state shipped into sandbox
          "test_suite.py": TEST_SUITE_PY,       // Read-only test suite
        },
        testSuiteFile:  "test_suite.py",
        testRunner:     "pytest",
        scoreFormula:   "passed / total",       // Worker reads { score, passed, total }
        totalTests:     13,
        timeoutSeconds: 30,
        workDir:        "/workspace",
      },
      sandboxImage:   "promptcode-sandbox:latest",
      sandboxTimeoutMs: 300_000, // 5 min agent session
      sandboxMemoryMb:  512,
      outcomeWeightPct: 70,
      processWeightPct: 30,
      isPublished: true,
      goldenDatasets: {
        create: [
          {
            label: "all-13-tests",
            inputPayload: {
              description: "Run pytest test_suite.py and collect results",
              testFile: "test_suite.py",
              totalTests: 13,
            },
            expectedOutput: {
              passed: 13,
              total:  13,
              score:  1.0,
            },
          },
        ],
      },
    },
  });

  log(`     ✅  slug=${p3.slug}, id=${p3.id}`);

  // ── Summary ──────────────────────────────────────────────────────────────

  log(`
┌─────────────────────────────────────────────────────────────────┐
│  Seed complete — 3 problems written                             │
│                                                                 │
│  1. structured-invoice-extraction  PROMPT/EASY   10 datasets    │
│  2. ambiguous-instruction-resolution PROMPT/MED  0 datasets*   │
│  3. fix-failing-test-suite           AGENT/MED   1 dataset      │
│                                                                 │
│  * Problem 2 is judged by LLM rubric — no golden datasets       │
│                                                                 │
│  Verify in Prisma Studio: pnpm db:studio                        │
└─────────────────────────────────────────────────────────────────┘`);
}

main()
  .catch((e) => {
    console.error("❌  Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
