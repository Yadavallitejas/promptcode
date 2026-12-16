import test from "node:test";
import assert from "node:assert/strict";
import {
  computeDomainRatingDelta,
  computeEarnedXp,
  computeGlobalRating,
  normalizeSubmissionInput,
} from "../src/index";

test("XP anti-farming: first solve awards bonus, subsequent retries yield 0 delta", () => {
  const first = computeEarnedXp({
    basePoints: 200,
    score: 90,
    alreadyAwardedXp: 0,
    alreadySolved: false,
  });
  assert.equal(first.passed, true);
  assert.equal(first.xpDelta, 250); // 200 + 25% first solve bonus

  const repeat = computeEarnedXp({
    basePoints: 200,
    score: 100,
    alreadyAwardedXp: first.targetTotalXp,
    alreadySolved: true,
  });
  assert.equal(repeat.xpDelta, 0);
});

test("XP partial credit: awards fractional points before pass, then positive delta on pass", () => {
  const partial = computeEarnedXp({
    basePoints: 200,
    score: 50,
    alreadyAwardedXp: 0,
    alreadySolved: false,
  });
  assert.equal(partial.passed, false);
  assert.equal(partial.xpDelta, 50);

  const solved = computeEarnedXp({
    basePoints: 200,
    score: 80,
    alreadyAwardedXp: partial.targetTotalXp,
    alreadySolved: false,
  });
  assert.equal(solved.passed, true);
  assert.equal(solved.xpDelta, 200); // 250 total - 50 already awarded
});

test("Domain rating: harder solve increases rating more and easy repeat farming is capped", () => {
  const hardGain = computeDomainRatingDelta({
    currentRating: 1200,
    domainAttemptCount: 0,
    difficulty: "HARD",
    score: 95,
    attemptsOnProblem: 0,
    alreadySolved: false,
  });
  assert.ok(hardGain.delta > 20, `expected strong rating gain, got ${hardGain.delta}`);

  const cappedRepeat = computeDomainRatingDelta({
    currentRating: 1400,
    domainAttemptCount: 10,
    difficulty: "EASY",
    score: 100,
    attemptsOnProblem: 3,
    alreadySolved: true,
  });
  assert.equal(cappedRepeat.delta, 0);
});

test("Global rating: defaults to 1200 and rewards strong domains + breadth", () => {
  assert.equal(computeGlobalRating([]), 1200);
  const g = computeGlobalRating([
    { rating: 1500, solvedCount: 3, attemptCount: 4 },
    { rating: 1350, solvedCount: 2, attemptCount: 2 },
  ]);
  assert.ok(g > 1400 && g < 1600, `unexpected global rating ${g}`);
});

test("Submission payload normalization validates CODE, SQL, JSON_CONFIG, and PROMPT", () => {
  const sqlOk = normalizeSubmissionInput(
    { submittedPayload: { sql: "SELECT * FROM orders;" } },
    "SQL"
  );
  assert.equal(sqlOk.ok, true);

  const jsonBad = normalizeSubmissionInput(
    { submittedPayload: { jsonText: "{bad json" } },
    "JSON_CONFIG"
  );
  assert.equal(jsonBad.ok, false);

  const promptOk = normalizeSubmissionInput(
    { submittedPayload: { systemPrompt: "Be concise.", userPrompt: "Summarize {{input}}" } },
    "PROMPT"
  );
  assert.equal(promptOk.ok, true);
  if (promptOk.ok) {
    assert.ok(promptOk.payload.rawText.includes("[SYSTEM]"));
  }
});
