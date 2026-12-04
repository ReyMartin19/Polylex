import { getDatabase } from "./client";

/**
 * Loads the database (running pending migrations) and, in development only,
 * seeds the sample library if the database is empty.
 */
export async function initializeDatabase(): Promise<void> {
  await getDatabase();

  if (import.meta.env.DEV) {
    const { seedDevelopmentData } = await import("./seed");
    await seedDevelopmentData();
  }
}
