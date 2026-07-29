# Product Requirements Document
## AI-Native Skills Verification & Ranking Platform

**Working name:** PromptRank *(placeholder only — this name is already live at promptrank.dev on an almost identical concept, and is heavily overused by unrelated SEO tools. Needs replacement before further external use — see §13.1)*

| | |
|---|---|
| **Version** | 0.1 — draft for internal review |
| **Date** | July 28, 2026 |
| **Owners** | Yadavalli Tejas, N. Samuel Praharsh — QAX Labs |
| **Status** | Draft |

---

## 1. Summary

DSA has a canonical, portable proof-of-skill layer — LeetCode, HackerRank, CodeForces, CodeChef — that plugs straight into resumes, LinkedIn, and recruiting pipelines, monetized through a free/premium consumer front and a B2B hiring back end. No equivalent exists yet for AI-native engineering skill: prompt engineering, agent/tool-use engineering, and context engineering. This platform builds that layer.

The one structural difference from the platforms it's modeled on: it grades **how** a solution was produced — prompt iteration, tool-call sequencing, context assembly, error correction — not only whether the final output happens to be correct. That's the core defensibility of the product, and it's the piece none of the current competitors have fully built (§5).

## 2. Problem Statement

- Employers increasingly need to assess AI-native skill but have no standardized, portable, candidate-controlled way to do it.
- Candidates have no LeetCode-profile equivalent to prove this skill on a resume or LinkedIn.
- Correctness in this domain isn't binary the way DSA is: the same prompt can produce different outputs across runs and model versions, and a "correct" final answer can still be reached through poor process. Porting the LeetCode grading model directly (did the output match) is insufficient and easy to game.

## 3. Goals & Non-Goals

**Goals**
- **G1:** A public, portable, credible skill profile across prompt engineering, agent/tool-use engineering, and context engineering.
- **G2:** A standardized signal companies can trust — a score that means roughly the same thing regardless of who's evaluating it.
- **G3:** Score the process, not just the outcome. This is the platform's core differentiator relative to everything found in the landscape scan.
- **G4:** A grading engine cheap enough per submission to sustain a real free tier — don't design problems that cost dollars of LLM-judge spend per attempt.

**Non-goals (v1)**
- **NG1:** Not a general AI/prompting course platform — adjacent, not core.
- **NG2:** Not a general-purpose agent/dev-ops tool — this is a skill-verification and recruiting product, not a LangSmith/PromptLayer competitor.
- **NG3:** Not every AI skill category at launch (fine-tuning, dataset curation, eval engineering, etc.). Taxonomy starts narrow and expands — see §4.

## 4. Skill Taxonomy & Scope

1. **Prompt Engineering** — instruction design, few-shot construction, ambiguity resolution, output-format control, chain-of-thought elicitation.
2. **Agent / Tool-Use Engineering** — directing an agent through a multi-step task: tool selection, call sequencing, error recovery, knowing when to intervene versus let it continue.
3. **Context Engineering** — curating what a model sees at inference: retrieval design, token-budget management, multi-source synthesis, long-horizon memory/state across a session.

**v1 recommendation:** launch with Tracks 1 + 2 combined as a single "prompt-and-agent-direction" challenge type, since most real tasks blend both — this is close to where kodwai and CodeSignal are already validating demand. Add Track 3 in Phase 2.

*Flagging this as a recommendation, not a decision — you said the product covers all three from the start, and you know the market better than a five-search scan does. This is logged as an open question in §13.2, not baked in as settled.*

## 5. Competitive Landscape (July 2026)

| Product | Scope | Scoring philosophy | Market | Gap this platform exploits |
|---|---|---|---|---|
| promptrank.dev | Prompt engineering | Gamified, communication-quality scoring | Consumer | Name collision; no agent/context tracks; no visible B2B product |
| LeetPrompt | Prompt engineering | Practice problems | Consumer, early | No agent/context tracks; no process scoring; not positioned as a hiring signal |
| kodwai | Agent/tool-use direction | Judgment over outcome, public leaderboard | Consumer | Closest philosophical match, but scoped to coding-agent direction only |
| Codemia | Agentic AI system design | Interview-prep content | Consumer, interview prep | Framed as prep content, not an ongoing portable profile |
| CodeSignal (agentic assessments) | Agentic coding | Enterprise hiring assessment | B2B, incumbent distribution | The real threat to the B2B thesis; no public consumer leaderboard/profile though |

**Differentiation thesis:** nothing found combines (a) all three tracks under one profile, (b) process-aware scoring as the primary rubric rather than a bolt-on, and (c) a consumer profile that doubles as the B2B hiring product — rather than pure enterprise tooling (CodeSignal) or a pure practice site (LeetPrompt).

## 6. Users / Personas

- **Builder** (primary consumer): student or working developer proving and improving AI-native skill; wants a shareable profile link, same role a LeetCode profile plays today.
- **Recruiter / hiring manager** (primary B2B): wants a filterable, ranked candidate pool and/or a custom assessment matched to their own stack.
- **Bootcamp / college partner** (secondary B2B): licenses problem sets or cohort scores for their own certification programs.

## 7. Core Mechanic: Process-Aware Scoring

Every submission is scored on two layers.

**Layer A — Outcome score (objective, computable).** Every challenge must reduce to a number a script can compute without human judgment: golden-dataset match accuracy, sandboxed task-completion rate, retrieval precision@k, cost/latency against a budget. If an idea can't be reduced to this, it isn't ready for the platform — this discipline is what keeps grading cheap and fair (§8).

**Layer B — Process score (the differentiator).** Telemetry-based sub-scores computed from the interaction trace, not the final output:

- *Prompt track:* iterations to convergence, specificity delta between first and final draft, instruction-following precision against stated constraints.
- *Agent track:* tool-call efficiency ratio (necessary calls ÷ total calls), time-to-detect when the agent went off track, correction quality after an error, redundant invocations.
- *Context track:* token-budget utilization efficiency, retrieval precision-vs-recall trade-off, relevant-context ÷ irrelevant-context ratio, degradation handling as the window fills.

**Worked example — "Structured Invoice Extraction" (Prompt track, Medium):**
- Outcome (70% weight): field-level accuracy against a 50-invoice golden set, exact + fuzzy match blended.
- Process (30% weight): iterations-to-convergence, capped and only penalized after the point where thrashing replaces genuine refinement.
- Displayed as a 0–1000 score, matching the numeric convention users already trust from LeetCode/CodeSignal.

*(These weights are an illustrative starting hypothesis, not a firm recommendation — they need empirical tuning once real submission data exists.)*

## 8. Grading Engine — Technical Approach

- **Deterministic grading wherever possible** — string/structural match, sandboxed test execution, computed retrieval metrics. Cheap, fast, hard to game, no model-drift risk.
- **LLM-as-judge only where no deterministic check exists** — used sparingly, fixed judge-model version per problem, with known biases (verbosity, self-preference, positional) accounted for in rubric design.
- **Human spot-audit tier** for leaderboard-topping submissions, the same way competitive programming platforms manually review top contest solutions.
- **Model-version pinning:** every problem locks to a specific model version (or small fixed set) at publish time; leaderboards are versioned and re-run on a fixed cadence rather than drifting silently. DSA judges never faced their compiler changing under a solved problem — your grading models will change under yours.

## 9. Anti-Gaming & Security

- Sandboxed, ephemeral execution for anything agent/tool-use related — no live internet or filesystem access by default.
- **Judge-injection defense:** every submission is a potential prompt-injection attempt against your own grading judge, not just untrusted code to sandbox. This risk class has no DSA-judge equivalent and needs its own threat model.
- Problem rotation / freshness policy to limit the same solution-leak problem LeetCode has always had.
- Rate limiting tied to the unit-economics model in §11.

## 10. Public Profile & Portfolio

Shareable profile URL, embeddable badge, a skill radar across the three tracks, submission history, streaks — the same mechanics as a CodeForces/LeetCode profile, extended with the process-score breakdown made visible on the profile itself. A recruiter sees not just "90th percentile" but *"90th percentile, driven by tool-call efficiency and fast error correction"* — the sellable nuance a single CodeSignal-style score doesn't offer.

## 11. Business Model

**B2C — front, visible**
- Free tier: limited daily/weekly challenges, basic profile.
- Premium: full problem bank, detailed process-score analytics, unlimited submissions, interview-prep bundles, verified-profile badge.

**B2B — back, where the real money is, per your own framing**
- Recruiting access: search/filter the ranked pool, sponsored challenges (HackerRank's core model).
- Custom private assessments against a company's own stack — higher margin than generic access.
- A portable standardized score as the anchor B2B product, positioned the way CodeSignal's Coding Score already is.
- Certification licensing to bootcamps/colleges.
- Model-provider sponsored tracks — API credits for exposure, which also subsidizes your grading compute cost from §8. No DSA platform has this lever; you do.

## 12. Go-to-Market

- **Phase 0 users:** your GDG Student Ambassador network and college hackathon community — warm, cheap, and a plausible source of the first "would a top rank mean something to you as a hiring signal" conversations.
- **Distribution:** the @qaxlabs channel running a "solve this AI-engineering challenge with me" series. None of the five competitors in §5 have organic video distribution — this is a real, uncommon asset.
- **Credibility bootstrap:** line up 2–3 real companies willing to say a top rank matters, before optimizing for scale. Every platform in §5 has to solve this chicken-and-egg problem once.

## 13. Open Questions / Risks

1. **Naming.** "PromptRank" is live at promptrank.dev on the same concept, and crowded by unrelated SEO tools. Resolve before more decks, GitHub repos, or domains go out.
2. **v1 track scope.** This doc defaults to Prompt+Agent first, Context second (§4). Confirm or override.
3. **Grading unit economics.** Every submission costs real LLM API spend — free-tier limits and pricing depend on this being modeled before launch, not after.
4. **Model-drift/versioning policy.** Needs deciding before the first problem publishes, not retrofitted later.
5. **Employer validation.** No signed pilot partner yet — the single biggest go/no-go risk for the B2B thesis.

## 14. Success Metrics (v1)

- **Consumer:** daily active solvers, D7/D30 retention, problems solved per user, premium conversion rate.
- **Grading:** cost per submission, deterministic-vs-LLM-judge call ratio, judge-injection attempts caught.
- **B2B validation:** employer conversations run, LOIs/pilot partners signed, and — longer horizon — correlation between platform rank and actual hire outcomes at pilot partners.

## 15. High-Level Technical Architecture (draft)

- **Frontend:** Next.js, public profile pages statically cacheable for SEO and shareability.
- **Backend/API:** submission intake, grading-job queue.
- **Grading engine:** containerized sandbox workers (agent/tool-use track) + deterministic scorers (prompt/context tracks) + an LLM-judge microservice with pinned model versions and injection filtering.
- **Datastore:** problems/golden-datasets, submissions **with full interaction traces** (not just final outputs — this is the one piece of infra that's easy to underbuild early and impossible to backfill later, since the process-score layer depends entirely on it), versioned leaderboards.
- **Auth, profile service, billing** (B2C subscriptions + B2B seats/API).

## 16. Phased Roadmap

| Phase | Focus |
|---|---|
| 0 | Lock name/brand, confirm v1 track scope, define first 15–20 golden problems, design the interaction-trace schema |
| 1 — MVP | Prompt+Agent track live, deterministic + limited LLM-judge grading, public profiles, free tier only |
| 2 | Context Engineering track, premium tier, process-score breakdown surfaced on public profile |
| 3 | B2B pilot — recruiting access + 1–2 custom assessments with design partners from your existing network |
| 4 | Model-provider sponsorships, certification licensing, scale grading infrastructure |
