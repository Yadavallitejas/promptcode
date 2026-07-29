import { PrismaClient, ProblemTrack, Difficulty, EvaluatorType } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱  Seeding promptcode database...");

  // ── Sample Problems ──────────────────────────────────────────────────────
  const p1 = await prisma.problem.upsert({
    where: { slug: "sql-from-natural-language" },
    update: {},
    create: {
      slug: "sql-from-natural-language",
      title: "SQL from Natural Language",
      track: ProblemTrack.PROMPT,
      difficulty: Difficulty.EASY,
      tags: ["sql", "few-shot", "structured-output"],
      description: `
## Problem

Given a database schema and a natural language query, produce a syntactically correct SQL SELECT statement.

### Schema
\`\`\`sql
CREATE TABLE orders (
  id         SERIAL PRIMARY KEY,
  customer   TEXT NOT NULL,
  amount     NUMERIC(10,2),
  created_at TIMESTAMPTZ DEFAULT now()
);
\`\`\`

### Task
Convert the user query into a single SQL statement. Output **only** the SQL — no explanation, no markdown fences.
      `.trim(),
      constraints: "Output must be a single SQL statement. No Markdown. Max 200 tokens.",
      scoringRubric: `
- **Outcome (70%)**: Query executes without error and returns the correct rows against the golden dataset.
- **Process (30%)**: Prompt clarity, instruction-following, efficient token use.
      `.trim(),
      evaluatorType: EvaluatorType.CUSTOM_SCRIPT,
      outcomeWeightPct: 70,
      processWeightPct: 30,
      isPublished: true,
      goldenDatasets: {
        create: [
          {
            label: "basic-filter",
            inputPayload: { query: "Show all orders over $100" },
            expectedOutput: {
              sql: "SELECT * FROM orders WHERE amount > 100;",
              matchType: "semantic-sql",
            },
          },
          {
            label: "aggregate",
            inputPayload: { query: "Total revenue by customer" },
            expectedOutput: {
              sql: "SELECT customer, SUM(amount) AS total_revenue FROM orders GROUP BY customer;",
              matchType: "semantic-sql",
            },
          },
        ],
      },
    },
  });

  const p2 = await prisma.problem.upsert({
    where: { slug: "context-window-compression" },
    update: {},
    create: {
      slug: "context-window-compression",
      title: "Context Window Compression",
      track: ProblemTrack.CONTEXT,
      difficulty: Difficulty.MEDIUM,
      tags: ["compression", "summarization", "context-engineering"],
      description: `
## Problem

You are given a long technical document (>8k tokens) and a target budget of **2000 tokens**.
Compress the document so that a downstream LLM can still answer the provided test questions accurately.

### Task
Return a compressed version of the document that fits within the token budget.
      `.trim(),
      constraints: "Output token count must not exceed 2000. Measured via tiktoken cl100k_base.",
      scoringRubric: `
- **Outcome (70%)**: Downstream QA accuracy — 5 questions answered correctly using only your compressed context.
- **Process (30%)**: Compression ratio, information preservation strategy, structure clarity.
      `.trim(),
      evaluatorType: EvaluatorType.LLM_OUTCOME,
      outcomeWeightPct: 70,
      processWeightPct: 30,
      isPublished: true,
    },
  });

  console.log(`✅  Created problems: ${p1.slug}, ${p2.slug}`);
  console.log("🌱  Seed complete.");
}

main()
  .catch((e) => {
    console.error("❌  Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
