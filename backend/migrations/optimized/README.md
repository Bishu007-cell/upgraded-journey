# Optimized Database Schema

This directory contains a **consolidated and optimized PostgreSQL** database schema for the Registration Form Builder.

The PostgreSQL migrations are compatible with PostgreSQL 12+, including older PostgreSQL versions commonly available through cPanel hosting.

## File: `001_initial_schema.sql`

This SQL file provides the consolidated baseline for a new PostgreSQL database. The backend migration command also applies PostgreSQL migrations `032` through `049` so the database includes all current application tables, columns, indexes, and functions.

### Key Improvements:
1.  **Consolidated Structure**: Sets up the entire database in one run.
2.  **Performance Optimization**:
    - Added indexes on frequently queried columns (`email`, `status`, `created_at`).
    - Added comprehensive Foreign Key indexes.
    - Added compound indexes for common filtering patterns (e.g., `template_id` + `created_at`).
3.  **Data Integrity**:
    - Enforced `ON DELETE CASCADE` for template-related data to prevent orphans.
    - PostgreSQL identity columns and `JSONB` storage for `custom_fields`.

### Usage

**For New PostgreSQL Installations:**

From the repository root, run:

```bash
cd backend
npm install
npm run db:migrate:optimized
```

The command reads `DATABASE_URL` and `DB_SSL` from `backend/.env`. The current local configuration targets the `plan_db` database and applies the full PostgreSQL migration set through migration `050`.

**For Existing Databases:**
This file represents the *target state* of the database. If your database is already up to date with migration `018`, you do not need to run this.
However, you can use this file as a reference to check for missing indexes in your production database.

To verify the migrated database and start the API:

```bash
npm run db:migrate:optimized
npm run dev
```
