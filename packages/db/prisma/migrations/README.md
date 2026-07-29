# Migrations

Prisma migrations live here. Never edit migration files manually after they have
been applied to any environment.

## Workflow

```bash
# Create and apply a new migration (dev)
pnpm db:migrate

# Preview schema changes without applying
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma --script

# Reset dev DB (destructive — dev only)
npx prisma migrate reset
```

## Naming Convention

`<timestamp>_<snake_case_description>`

Example: `20240101120000_add_problem_evaluator_config`
