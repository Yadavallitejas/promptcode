import { PrismaClient } from "@prisma/client";
import { ALL_DOMAINS, ACHIEVEMENTS_SEED, slugifyTopic } from "./seeds/domains-data";
import { CHALLENGES_PART_1 } from "./seeds/challenges-part1";
import { CHALLENGES_PART_2 } from "./seeds/challenges-part2";
import type { ChallengeSeed } from "./seeds/challenge-types";

const prisma = new PrismaClient();

async function seedDomains() {
  const domainMap = new Map<string, string>();
  const subdomainMap = new Map<string, string>();

  for (const dom of ALL_DOMAINS) {
    const domain = await prisma.domain.upsert({
      where: { slug: dom.slug },
      create: {
        slug: dom.slug,
        name: dom.name,
        shortDescription: dom.shortDescription,
        description: dom.description,
        icon: dom.icon,
        accentColor: dom.accentColor,
        displayOrder: dom.displayOrder,
        isEnabled: true,
      },
      update: {
        name: dom.name,
        shortDescription: dom.shortDescription,
        description: dom.description,
        icon: dom.icon,
        accentColor: dom.accentColor,
        displayOrder: dom.displayOrder,
      },
    });

    domainMap.set(dom.slug, domain.id);

    for (let sIdx = 0; sIdx < dom.subdomains.length; sIdx++) {
      const sub = dom.subdomains[sIdx]!;
      const subdomain = await prisma.subdomain.upsert({
        where: { domainId_slug: { domainId: domain.id, slug: sub.slug } },
        create: {
          domainId: domain.id,
          slug: sub.slug,
          name: sub.name,
          description: sub.description,
          displayOrder: sIdx + 1,
        },
        update: {
          name: sub.name,
          description: sub.description,
          displayOrder: sIdx + 1,
        },
      });

      subdomainMap.set(`${dom.slug}:${sub.slug}`, subdomain.id);

      for (const topicName of sub.topics) {
        const tSlug = slugifyTopic(topicName);
        await prisma.topic.upsert({
          where: { subdomainId_slug: { subdomainId: subdomain.id, slug: tSlug } },
          create: {
            subdomainId: subdomain.id,
            slug: tSlug,
            name: topicName,
          },
          update: {
            name: topicName,
          },
        });
      }
    }
  }

  return { domainMap, subdomainMap };
}

async function seedChallenges(
  domainMap: Map<string, string>,
  subdomainMap: Map<string, string>
) {
  const allChallenges: ChallengeSeed[] = [
    ...CHALLENGES_PART_1,
    ...CHALLENGES_PART_2,
  ];

  const problemIds = new Map<string, string>();

  for (const ch of allChallenges) {
    const domainId = domainMap.get(ch.domainSlug);
    const subdomainId = subdomainMap.get(`${ch.domainSlug}:${ch.subdomainSlug}`);
    if (!domainId) {
      throw new Error(`Missing domainId for slug: ${ch.domainSlug}`);
    }

    const existing = await prisma.problem.findUnique({
      where: { slug: ch.slug },
      include: { _count: { select: { goldenDatasets: true, submissions: true } } },
    });

    const problem = await prisma.problem.upsert({
      where: { slug: ch.slug },
      create: {
        slug: ch.slug,
        title: ch.title,
        shortDescription: ch.shortDescription,
        description: ch.description,
        background: ch.background,
        inputSpec: ch.inputSpec,
        outputSpec: ch.outputSpec,
        constraints: ch.constraints,
        scoringRubric: ch.scoringRubric,
        track: ch.track,
        domainId,
        subdomainId: subdomainId ?? null,
        topicSlugs: ch.topicSlugs,
        difficulty: ch.difficulty,
        tags: ch.tags,
        submissionType: ch.submissionType,
        evaluationStrategy: ch.evaluationStrategy,
        evaluatorEngine: ch.evaluatorEngine,
        evaluatorType: ch.evaluatorType,
        evaluatorConfig: JSON.parse(JSON.stringify(ch.evaluatorConfig)),
        evaluatorVersion: "1.0.0",
        challengeVersion: 1,
        starterTemplate: ch.starterTemplate,
        requiredOutputFormat: ch.requiredOutputFormat ?? null,
        hints: ch.hints,
        editorial: ch.editorial,
        expectedSkills: ch.expectedSkills,
        points: ch.points,
        outcomeWeightPct: ch.outcomeWeightPct,
        processWeightPct: ch.processWeightPct,
        modelVersion: "openai/gpt-oss-120b",
        judgeModelVersion: "openai/gpt-oss-120b",
        isPublished: true,
        isArchived: false,
      },
      update: {
        title: ch.title,
        shortDescription: ch.shortDescription,
        description: ch.description,
        background: ch.background,
        inputSpec: ch.inputSpec,
        outputSpec: ch.outputSpec,
        constraints: ch.constraints,
        scoringRubric: ch.scoringRubric,
        track: ch.track,
        domainId,
        subdomainId: subdomainId ?? null,
        topicSlugs: ch.topicSlugs,
        difficulty: ch.difficulty,
        tags: ch.tags,
        submissionType: ch.submissionType,
        evaluationStrategy: ch.evaluationStrategy,
        evaluatorEngine: ch.evaluatorEngine,
        evaluatorType: ch.evaluatorType,
        evaluatorConfig: JSON.parse(JSON.stringify(ch.evaluatorConfig)),
        starterTemplate: ch.starterTemplate,
        requiredOutputFormat: ch.requiredOutputFormat ?? null,
        hints: ch.hints,
        editorial: ch.editorial,
        expectedSkills: ch.expectedSkills,
        points: ch.points,
        outcomeWeightPct: ch.outcomeWeightPct,
        processWeightPct: ch.processWeightPct,
        isPublished: true,
      },
    });

    problemIds.set(ch.slug, problem.id);

    await prisma.problemVersion.upsert({
      where: {
        problemId_version: { problemId: problem.id, version: problem.challengeVersion },
      },
      create: {
        problemId: problem.id,
        version: problem.challengeVersion,
        snapshot: {
          title: ch.title,
          difficulty: ch.difficulty,
          submissionType: ch.submissionType,
          evaluationStrategy: ch.evaluationStrategy,
          evaluatorEngine: ch.evaluatorEngine,
        },
      },
      update: {},
    });

    // Preserve structured-invoice-extraction's existing 10 datasets, marking 2 PUBLIC and 8 HIDDEN
    if (ch.slug === "structured-invoice-extraction" && existing && existing._count.goldenDatasets > 0) {
      const existingDatasets = await prisma.goldenDataset.findMany({
        where: { problemId: problem.id },
        orderBy: { createdAt: "asc" },
      });
      for (let i = 0; i < existingDatasets.length; i++) {
        await prisma.goldenDataset.update({
          where: { id: existingDatasets[i]!.id },
          data: { visibility: i < 2 ? "PUBLIC" : "HIDDEN" },
        });
      }
      continue;
    }

    if (ch.tests.length > 0) {
      // Refresh test cases idempotently when safe (preserve if submissions already scored against them unless empty)
      if (!existing || existing._count.goldenDatasets === 0 || existing._count.submissions === 0) {
        await prisma.goldenDataset.deleteMany({ where: { problemId: problem.id } });
        await prisma.goldenDataset.createMany({
          data: ch.tests.map((t) => ({
            problemId: problem.id,
            label: t.label,
            visibility: t.visibility,
            inputPayload: JSON.parse(JSON.stringify(t.inputPayload)),
            expectedOutput: JSON.parse(JSON.stringify(t.expectedOutput)),
            explanation: t.explanation ?? null,
            weight: t.weight ?? 1.0,
            isActive: true,
          })),
        });
      }
    }
  }

  return problemIds;
}

async function seedAchievementsAndProviders(problemIds: Map<string, string>) {
  for (const ach of ACHIEVEMENTS_SEED) {
    await prisma.achievement.upsert({
      where: { code: ach.code },
      create: ach,
      update: {
        title: ach.title,
        description: ach.description,
        icon: ach.icon,
        xpReward: ach.xpReward,
      },
    });
  }

  await prisma.evaluatorProviderConfig.upsert({
    where: { providerName: "groq" },
    create: {
      providerName: "groq",
      displayName: "Groq Inference (OpenAI-Compatible)",
      baseUrl: "https://api.groq.com/openai/v1",
      modelId: process.env.LLM_JUDGE_MODEL ?? "openai/gpt-oss-120b",
      envKeyName: "GROQ_API_KEY",
      isEnabled: true,
      allowUserApiKey: true,
      dailyBudgetUsd: 15.0,
      dailyTokenLimit: 1_000_000,
      maxRequestsPerMinute: 30,
      timeoutMs: 30_000,
      maxRetries: 2,
    },
    update: {},
  });

  // Seed one active competitive sprint using verified deterministic challenges
  const now = new Date();
  const startsAt = new Date(now.getTime() - 24 * 3600_000);
  const endsAt = new Date(now.getTime() + 14 * 24 * 3600_000);

  const contestSlugs = [
    "weighted-maze-astar-pathfinder",
    "missing-value-outlier-pipeline",
    "hybrid-rrf-rag-reranker",
    "prompt-injection-guardrail-detector",
  ];

  const comp = await prisma.competition.upsert({
    where: { slug: "ai-engineering-open-sprint-1" },
    create: {
      slug: "ai-engineering-open-sprint-1",
      title: "AI Engineering Open Sprint #1",
      description:
        "Multi-domain competitive sprint testing Search, Data Engineering, Hybrid RAG Retrieval, and AI Security Guardrails under deterministic automated judging.",
      rules:
        "1. All submissions run in isolated sandboxes.\n2. Score per challenge is scaled to 100 points.\n3. Ties break by earlier total completion penalty.",
      status: "ACTIVE",
      startsAt,
      endsAt,
      durationMinutes: 120,
      maxSubmissionsPerProblem: 15,
      isPublic: true,
    },
    update: {},
  });

  for (let i = 0; i < contestSlugs.length; i++) {
    const pid = problemIds.get(contestSlugs[i]!);
    if (!pid) continue;
    await prisma.competitionChallenge.upsert({
      where: {
        competitionId_problemId: { competitionId: comp.id, problemId: pid },
      },
      create: {
        competitionId: comp.id,
        problemId: pid,
        orderIndex: i + 1,
        maxPoints: 100,
      },
      update: {},
    });
  }
}

async function main() {
  console.log("Seeding 20 AI Engineering domains, 42 challenges, achievements, providers, and sprint...");
  const { domainMap, subdomainMap } = await seedDomains();
  const problemIds = await seedChallenges(domainMap, subdomainMap);
  await seedAchievementsAndProviders(problemIds);

  const [domainCount, problemCount, datasetCount] = await Promise.all([
    prisma.domain.count(),
    prisma.problem.count({ where: { isPublished: true } }),
    prisma.goldenDataset.count(),
  ]);

  console.log(
    `Seed complete: ${domainCount} domains, ${problemCount} published challenges, ${datasetCount} test cases.`
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
