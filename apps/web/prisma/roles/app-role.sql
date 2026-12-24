-- BLK-DR-01: the application's database role, with audit and ledger tables append-only.
--
-- Creates the NOLOGIN group role "amburax_app" and grants it what the application needs:
-- read and write on every table in "public", except that the audit trail and the two khata
-- ledgers can only be read and appended to. No UPDATE, DELETE or TRUNCATE on them, so a bug,
-- a compromised app server or a hand-run query through the app's login cannot rewrite history.
--
-- The production login role (the user in DATABASE_URL) must be a member of this role and must
-- NOT be the owner of the tables or a superuser; owners and superusers bypass these grants.
-- Migrations keep running as the owner role.
--
-- Idempotent: safe to run again after every migration (new tables get the default grants).
-- Run as the table owner:  psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/roles/app-role.sql
-- One statement per line-ending semicolon: src/test-integration/appRole.test.ts splits on that.

DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'amburax_app') THEN CREATE ROLE amburax_app NOLOGIN; END IF; END $$;
GRANT USAGE ON SCHEMA public TO amburax_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO amburax_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO amburax_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO amburax_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO amburax_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_logs", "khata_receivable_entries", "khata_advance_entries" FROM amburax_app;
