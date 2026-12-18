# Temporary Supabase Test Mode

This project now supports an isolated DB provider toggle:

- Default: `mysql` (current behavior, unchanged)
- Optional test mode: `postgres` / `supabase`

## Safety

- If `DB_PROVIDER` is not set, the backend uses MySQL exactly as before.
- Rollback is immediate: set `DB_PROVIDER=mysql` (or remove it) and restart backend.

## Required Supabase values

You need Postgres connection credentials, not only `NEXT_PUBLIC_SUPABASE_URL` and publishable key.

Set these in `backend/.env` (or a dedicated test env file):

```env
DB_PROVIDER=supabase
DATABASE_URL=postgresql://postgres:<YOUR_DB_PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres
DB_SSL=true
```

Alternative (without `DATABASE_URL`):

```env
DB_PROVIDER=postgres
DB_HOST=db.<PROJECT_REF>.supabase.co
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=<YOUR_DB_PASSWORD>
DB_NAME=postgres
DB_SSL=true
```

## Current limitation

The backend models still contain MySQL-specific SQL in multiple places (`JSON_EXTRACT`, `ON DUPLICATE KEY`, etc.).

In postgres mode:
- Generic SQL paths can work.
- MySQL-specific queries will fail with explicit errors until converted.

## Run

```bash
cd backend
npm install
ENV_FILE=.env.supabase npm run dev
```

To keep using your current MySQL config, run normally:

```bash
cd backend
npm run dev
```

## Rollback

1. Set `DB_PROVIDER=mysql` (or remove `DB_PROVIDER`).
2. Keep your existing `DB_*` MySQL values.
3. Start backend without `ENV_FILE=.env.supabase`.
