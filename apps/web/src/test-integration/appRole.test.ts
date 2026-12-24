import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, resetDatabase, seedTwoTenants, IDS } from "./db";

/**
 * BLK-DR-01: the application role from `prisma/roles/app-role.sql` against real PostgreSQL.
 *
 * The audit trail and the khata ledgers are append-only for that role: it can read them and add
 * rows, and every attempt to change or remove a row is refused by the database itself, whatever
 * the application code does. Ordinary tables stay writable.
 */

const SCRIPT = path.resolve(import.meta.dirname, "../../prisma/roles/app-role.sql");

/** The script's statements: one per line that ends in a semicolon, comments dropped. */
function statements(): string[] {
  return readFileSync(SCRIPT, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("--"))
    .join("\n")
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function applyScript() {
  for (const sql of statements()) await db.$executeRawUnsafe(sql);
}

/** Runs one statement as `amburax_app`, in a transaction of its own. */
function asApp(sql: string) {
  return db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL ROLE amburax_app`);
    return tx.$executeRawUnsafe(sql);
  });
}

beforeAll(async () => {
  await resetDatabase();
  await seedTwoTenants();
  await applyScript();
  await db.auditLog.create({
    data: { tenantId: IDS.tenantA, userId: IDS.ownerA, action: "FixtureAction", correlationId: "fixture-1" },
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe("the application role", () => {
  it("the script can be run again without error", async () => {
    await expect(applyScript()).resolves.toBeUndefined();
  });

  it("can read and append to the audit trail", async () => {
    await expect(asApp(`SELECT 1 FROM "audit_logs" LIMIT 1`)).resolves.toBeTypeOf("number");
    await expect(
      asApp(
        `INSERT INTO "audit_logs" ("id", "tenantId", "action", "correlationId") VALUES ('al-role-test', '${IDS.tenantA}', 'RoleTest', 'role-test')`,
      ),
    ).resolves.toBe(1);
  });

  for (const table of ["audit_logs", "khata_receivable_entries", "khata_advance_entries"]) {
    it(`cannot update, delete or truncate ${table}`, async () => {
      await expect(asApp(`UPDATE "${table}" SET "id" = "id"`)).rejects.toThrow(/permission denied/);
      await expect(asApp(`DELETE FROM "${table}"`)).rejects.toThrow(/permission denied/);
      await expect(asApp(`TRUNCATE "${table}"`)).rejects.toThrow(/permission denied/);
    });
  }

  it("leaves the audit rows untouched after the refused attempts", async () => {
    expect(await db.auditLog.count({ where: { action: { in: ["FixtureAction", "RoleTest"] } } })).toBe(2);
  });

  it("can still change ordinary tables", async () => {
    await expect(asApp(`UPDATE "tenants" SET "name" = "name" WHERE "id" = '${IDS.tenantA}'`)).resolves.toBe(1);
  });
});
