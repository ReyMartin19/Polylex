import { invoke } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import type { SqlStatement, SqlStatementResult } from "../types/models";

/**
 * Development uses its own file so running the seeded dev app can never make a
 * production build look non-empty. Both files live in the Tauri app config
 * directory (the same folder exposed as the SQLite "App" base directory).
 */
export const DATABASE_FILE = import.meta.env.DEV ? "polylex-dev.db" : "polylex.db";
export const DATABASE_URL = `sqlite:${DATABASE_FILE}`;

let databasePromise: Promise<Database> | null = null;

/** Loads the database. tauri-plugin-sql applies pending migrations on load. */
export function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = Database.load(DATABASE_URL).catch((error: unknown) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

/**
 * Runs all statements on one SQLite connection inside a transaction.
 *
 * tauri-plugin-sql does not expose transactions to JavaScript, so this uses a
 * small native command that borrows the plugin's managed SQLite pool.
 */
export async function runInTransaction(
  statements: SqlStatement[],
): Promise<SqlStatementResult[]> {
  if (statements.length === 0) {
    return [];
  }

  await getDatabase();
  return invoke<SqlStatementResult[]>("run_sql_transaction", {
    db: DATABASE_URL,
    statements,
  });
}

export async function closeDatabase(): Promise<void> {
  if (!databasePromise) {
    return;
  }
  const database = await databasePromise;
  databasePromise = null;
  await database.close(DATABASE_URL);
}
