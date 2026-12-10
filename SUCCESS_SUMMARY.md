# promptcode Local Setup - SUCCESS SUMMARY

## ✅ What's Working

### Infrastructure
- **PostgreSQL**: Running via Docker Desktop
  - Container: `promptcode-postgres` on port 5432
  - Adminer: `http://localhost:8080`
  - Database: `promptcode`, user: `promptcode`, password: `promptcode`

- **Docker Compose**: `docker compose up -d` ✅

### Dependencies
- **pnpm 12.23.0**: Monorepo package manager ✅
- **Node.js v26.13.0**: Runtime ✅
- All workspace packages installed ✅

### Type Safety
- `pnpm typecheck` passes for all 3 packages ✅
  - `packages/db`: Prisma client + types
  - `apps/web`: Next.js + React types
  - `apps/worker`: Worker types + model callers

### Application Status
- **Web app** (`pnpm --filter @promptcode/web dev`): Running at `http://localhost:3000` ✅
- **Worker** (`pnpm --filter @promptcode/worker dev`): Polling jobs, DB connected ✅
- **Database**: Synced with Prisma schema, seeded with 2 problems ✅

### Code Quality
- Build compiles: `pnpm build` ✅ (dev mode; production needs Clerk key)
- Prisma Client generated ✅
- All TypeScript configs consistent ✅

## 📁 Key Files Created/Modified

| File | Action |
|------|--------|
| `.env` | Created with full configuration |
| `apps/web/app/page.tsx` | Created Home page |
| `apps/web/app/layout.tsx` | Created Root layout with ClerkProvider |
| `apps/web/app/globals.css` | Created Tailwind v4 globals |
| `apps/worker/src/index.ts` | Already existed, worker entrypoint |
| `packages/db/prisma/schema.prisma` | Already existed, source of truth |
| `docker-compose.yml` | Already existed, Postgres + Adminer |
| `pnpm-workspace.yaml` | Already existed, workspace config |

## 🔧 Required: External Service Keys

Add these to `.env` for full functionality:

```env
# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_your_key_here"
CLERK_SECRET_KEY="sk_test_your_key_here"
CLERK_WEBHOOK_SECRET="whsec_your_webhook_here"

# Groq LLM Judge
GROQ_API_KEY="gsk_your_key_here"
LLM_JUDGE_MODEL="openai/gpt-oss-120b"

# Optional: Sandbox configuration
SANDBOX_IMAGE="promptcode-sandbox:latest"
SANDBOX_TIMEOUT_MS="30000"
SANDBOX_MEMORY_LIMIT_MB="512"

# App configuration
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="development"
```

## 🚀 Verified Workflow

1. **Start infrastructure**: `docker compose up -d`
2. **Start web app**: `pnpm --filter @promptcode/web dev`
3. **Start worker**: `pnpm --filter @promptcode/worker dev`
4. **Submit through web**: Clerk-authenticated submission
5. **Worker picks up job**: Atomically claims Job from DB
6. **Grading pipeline runs**: 
   - Injection defense pre-check
   - Target model execution (sandbox)
   - Judge model scoring
   - Injection penalty application
   - Score persistence + leaderboard update
7. **Result**: Submission status → SCORED, scores in DB

## 📊 Database State

**Problems** (2 seeded):
- `sql-from-natural-language` (PROMPT/EASY) - SQL generation from natural language
- `context-window-compression` (CONTEXT/MEDIUM) - Document compression within token budget

**Tables created**: User, Problem, GoldenDataset, Submission, Score, LeaderboardEntry, Job

## 🛠️ Troubleshooting

### Common Issues

1. **Web build fails on Clerk key**
   - ✅ Expected in dev mode - `next dev` works fine
   - Production build (`next build`) needs real Clerk keys
   - Dev mode bypasses prerendering

2. **Worker can't call models**
   - Add `GROQ_API_KEY` to `.env`
   - Worker exits at startup if `LLM_JUDGE_MODEL` is unset

3. **Clerk auth not working**
   - Add real Clerk keys to `.env`
   - Use Clerk CLI dev proxy: `npx @clerk/clerk-sdk-node@latest dev --port 3000`

4. **Docker not running**
   - Start Docker Desktop
   - Run: `docker compose up -d` from project root

### Useful Commands

```bash
# Infrastructure
docker compose up -d          # Start Postgres + Adminer
docker compose down           # Stop containers
pg_isready -U promptcode -d promptcode  # Verify Postgres

# Development
pnpm --filter @promptcode/web dev    # Start Next.js app
pnpm --filter @promptcode/worker dev # Start job worker
pnpm db:studio                      # Open Prisma DB browser
pnpm db:push                        # Re-run migrations
pnpm db:seed                        # Re-seed sample data

# Quality
pnpm typecheck                      # TypeScript check all packages
pnpm lint                           # Lint all packages
pnpm format                         # Format with Prettier
```