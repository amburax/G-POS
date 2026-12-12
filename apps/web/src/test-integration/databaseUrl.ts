/**
 * Resolves and validates the database connection URL for integration tests.
 *
 * Guarantees that integration tests (which delete or truncate tables between runs)
 * can ONLY ever execute against the dedicated 'amburax_test' database on the approved
 * local port 5434 (Host: localhost or 127.0.0.1).
 */

export const APPROVED_INTEGRATION_PORT = "5434";

export function resolveIntegrationDatabaseUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl || typeof rawUrl !== "string" || rawUrl.trim() === "") {
    throw new Error(
      "DATABASE_URL is missing or empty. Integration tests require a valid PostgreSQL connection string targeting 'amburax_test' on port 5434."
    );
  }

  // Preserve the existing /amburax_identity to /amburax_test rewrite
  const rewritten = rawUrl.replace(/\/amburax_identity(\?|$)/, "/amburax_test$1");

  let parsed: URL;
  try {
    parsed = new URL(rewritten);
  } catch {
    throw new Error(
      "DATABASE_URL is malformed. Integration tests require a valid PostgreSQL connection URL."
    );
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(
      "DATABASE_URL must use 'postgresql:' or 'postgres:' protocol."
    );
  }

  // Host must strictly be localhost or 127.0.0.1 (disallows any remote/cloud database)
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error(
      `Integration tests can only target localhost or 127.0.0.1, but the resolved target host is '${parsed.hostname}'.`
    );
  }

  // Port must strictly be the approved test container port (5434)
  if (parsed.port !== APPROVED_INTEGRATION_PORT) {
    const portDesc = parsed.port ? `'${parsed.port}'` : "default";
    throw new Error(
      `Integration tests can only target approved port ${APPROVED_INTEGRATION_PORT}, but the resolved port is ${portDesc}.`
    );
  }

  // Extract database name from pathname: "/amburax_test" -> "amburax_test"
  const dbName = parsed.pathname.replace(/^\//, "");

  if (dbName !== "amburax_test") {
    const targetDesc = dbName ? `'${dbName}'` : "unspecified";
    throw new Error(
      `Integration tests can only target the 'amburax_test' database, but the resolved target database is ${targetDesc}.`
    );
  }

  return rewritten;
}
