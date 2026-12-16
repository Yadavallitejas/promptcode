import assert from "node:assert/strict";
import { prisma } from "@promptcode/db";
import { evaluateSubmissionThroughRouter } from "../src/evaluators/router.js";

async function main() {
  const domains = await prisma.domain.findMany({
    where: { isEnabled: true },
    include: { _count: { select: { problems: { where: { isPublished: true } } } } },
    orderBy: { displayOrder: "asc" },
  });
  assert.equal(domains.length, 20, `Expected 20 domains, got ${domains.length}`);
  for (const d of domains) {
    assert.ok(
      d._count.problems >= 2,
      `Domain ${d.slug} has only ${d._count.problems} challenge(s)`
    );
  }

  const problem = await prisma.problem.findUniqueOrThrow({
    where: { slug: "matrix-ops-and-power-iteration" },
  });

  const ts = Date.now();
  const testUser = await prisma.user.create({
    data: {
      clerkId: `e2e_clerk_verify_${ts}`,
      handle: `e2e_verify_${ts}`,
      email: `e2e_${ts}@test.local`,
    },
  });

  const code = `import math
def analyze_matrix(A, B):
    m, k, n = len(A), len(A[0]), len(B[0])
    prod = [[sum(A[i][p]*B[p][j] for p in range(k)) for j in range(n)] for i in range(m)]
    AT = [[A[i][j] for i in range(m)] for j in range(k)]
    S = [[sum(A[i][p]*A[j][p] for p in range(k)) for j in range(m)] for i in range(m)]
    v = [1.0] * m
    for _ in range(100):
        w = [sum(S[i][j]*v[j] for j in range(m)) for i in range(m)]
        norm = math.sqrt(sum(x*x for x in w)) or 1.0
        v = [x / norm for x in w]
    Sv = [sum(S[i][j]*v[j] for j in range(m)) for i in range(m)]
    return {"product": prod, "transpose": AT, "dominant_eigenvalue": sum(v[i]*Sv[i] for i in range(m))}
`;

  const sub = await prisma.submission.create({
    data: {
      userId: testUser.id,
      problemId: problem.id,
      submissionType: "CODE",
      status: "PENDING",
      submittedPayload: { code },
      interactionTrace: [{ role: "user", content: code }],
    },
  });

  try {
    const first = await evaluateSubmissionThroughRouter(sub.id);
    assert.equal(first.result.score, 100);
    assert.ok(first.progression.xpAwarded >= 125, "Expected XP >= 125");
    assert.ok(first.progression.ratingDelta > 0, "Expected positive rating delta");
    assert.ok(first.progression.unlockedAchievements.includes("FIRST_SOLVE"));
    assert.ok(first.progression.unlockedAchievements.includes("PERFECT_100"));

    // Verify idempotency (second call on same submission must NOT double-award)
    const second = await evaluateSubmissionThroughRouter(sub.id);
    assert.equal(second.progression.alreadyScored, true);
    assert.equal(second.progression.xpAwarded, 0);

    console.log("E2E_DB_ROUTER_OK", {
      domains: domains.length,
      totalPublishedChallenges: domains.reduce((s, d) => s + d._count.problems, 0),
      score: first.result.score,
      xpAwarded: first.progression.xpAwarded,
      ratingDelta: first.progression.ratingDelta,
      unlockedAchievements: first.progression.unlockedAchievements,
    });
  } finally {
    await prisma.evaluationCache.deleteMany({ where: { problemId: problem.id } });
    await prisma.score.deleteMany({ where: { submissionId: sub.id } });
    await prisma.submission.deleteMany({ where: { userId: testUser.id } });
    await prisma.leaderboardEntry.deleteMany({ where: { userId: testUser.id } });
    await prisma.user.delete({ where: { id: testUser.id } });
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
