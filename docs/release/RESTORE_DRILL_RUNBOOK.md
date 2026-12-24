# Restore drill runbook (BLK-DR-01)

A backup that has never been restored is a hope, not a backup. This runbook is how AMBURAX G-POS
proves, on a schedule, that its PostgreSQL backups restore into a working database with every row
intact, and how the audit trail is kept append-only at the database level.

It complements `ROLLBACK_AND_RECOVERY_PLAN.md`: that document says what to do in an incident; this
one rehearses the restore half of it before an incident needs it.

## When to run it

- Before every release that changes the schema (after `prisma migrate deploy` on staging).
- Once a month on staging once a staging database exists, and after any change to backup tooling.
- Locally on the Docker database whenever `scripts/backup-db.ps1` or this runbook changes.

Record every run in the drill log at the end of this file.

## Rules

- Synthetic or staging data only. Never point these scripts at a production database from a
  workstation (TSK-015 still blocks production access).
- The restore target is always a new, disposable database. `backup-db.ps1` refuses to restore over
  `postgres`, `template0/1`, `amburax_identity`, `amburax_test`, the source database or any existing
  database, and never drops anything itself.
- Stop writers first (dev server, Playwright, workers), so the row-count comparison is exact.

## Steps (local Docker, PowerShell, from the repository root)

1. **Back up** the source database to a custom-format dump:

   ```powershell
   ./scripts/backup-db.ps1 -Backup -SourceDatabase amburax_identity -BackupDir ./backups
   ```

   The script also checks the archive's table of contents with `pg_restore -l`.

2. **Restore** it into a new disposable database:

   ```powershell
   $drill = "amburax_restore_drill_$(Get-Date -Format yyyyMMddHHmm)"
   ./scripts/backup-db.ps1 -TestRestore -BackupFile ./backups/<file>.dump -TestDatabase $drill -Force
   ```

   Passes when `pg_restore` exits 0 and the core tables exist.

3. **Verify the data**, table by table:

   ```powershell
   ./scripts/ops/restore-verify.ps1 -SourceDatabase amburax_identity -RestoredDatabase $drill
   ```

   Passes when every base table in `public` has the same exact row count in both databases.

4. **Check the application can use it**: point a scratch `DATABASE_URL` at `$drill`, run
   `npx prisma migrate status` (expect "Database schema is up to date"), and sign in once with the
   synthetic owner account.

5. **Clean up** the disposable database by hand once the drill is recorded:

   ```powershell
   docker exec amburax-postgres psql -U amburax -d postgres -c "DROP DATABASE \"$drill\";"
   ```

   Delete the local dump unless it is being kept as the drill's evidence.

Time each step. The total from step 1 to the end of step 3 is the measured restore time to compare
against the recovery time objective once the Owner sets one.

## Audit trail protection at the database role level

`apps/web/prisma/roles/app-role.sql` creates the group role `amburax_app`. It can read and write
every table, but on `audit_logs`, `khata_receivable_entries` and `khata_advance_entries` it can only
`SELECT` and `INSERT`. `UPDATE`, `DELETE` and `TRUNCATE` are refused by PostgreSQL itself.
`src/test-integration/appRole.test.ts` proves this against `amburax_test`.

For it to protect anything, the application must not connect as the table owner or a superuser:

1. Run the script as the owner after every `prisma migrate deploy`:
   `psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/web/prisma/roles/app-role.sql`
2. Create a login role for the app and make it a member:
   `CREATE ROLE amburax_web LOGIN PASSWORD '<from the secret store>' IN ROLE amburax_app;`
3. Set the app's `DATABASE_URL` to `amburax_web`. Keep the owner credentials for migrations only.

Today the local Docker setup still connects as `amburax` (owner and superuser), so locally the
protection is proven by the integration test, not enforced on the dev server.

## Drill log

| Date | Where | Source | Dump size | Tables | Rows | Result | Restore time | By |
|---|---|---|---|---|---|---|---|---|
| 2026-12-24 | Local Docker `amburax-postgres` (PG16) | `amburax_identity` (synthetic demo data) | 15.0 MB | 89 | 326,658 | PASS: restore exit 0, 0 mismatched tables, `migrate status` up to date (69 migrations) | 88 s (backup 23 s, restore 56 s, verify 9 s) | Claude, at the Owner's request |

Notes on the first drill: the first restore attempt stopped half-way because the Docker Desktop
engine crashed (`docker-desktop` WSL distro stopped). The engine was started again and the drill
re-run from the same dump into a new database, which passed. Both drill databases were dropped
afterwards. Lesson: a restore can fail for reasons outside PostgreSQL, so the drill must be
re-runnable from the same dump and never reuse a half-restored database, which `backup-db.ps1`
already enforces.
