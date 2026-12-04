import { getDatabase } from "../client";
import { ValidationError, translateDatabaseError } from "../errors";
import type { Theme } from "../../types/models";

function normalizeKey(key: string): string {
  const normalized = key.trim();
  if (!normalized) {
    throw new ValidationError("Setting key cannot be empty.");
  }
  return normalized;
}

export const settingsRepository = {
  async get(key: string): Promise<string | null> {
    const normalized = normalizeKey(key);
    const database = await getDatabase();
    try {
      const rows = await database.select<{ value: string }[]>(
        `SELECT value FROM settings WHERE key = $1`,
        [normalized],
      );
      return rows[0]?.value ?? null;
    } catch (error) {
      throw translateDatabaseError(error, `Could not read setting "${normalized}"`);
    }
  },

  async set(key: string, value: string): Promise<void> {
    const normalized = normalizeKey(key);
    if (typeof value !== "string") {
      throw new ValidationError("Setting value must be a string.");
    }

    const database = await getDatabase();
    try {
      await database.execute(
        `INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
        [normalized, value],
      );
    } catch (error) {
      throw translateDatabaseError(error, `Could not write setting "${normalized}"`);
    }
  },

  /** Theme defaults to dark until the user explicitly saves a setting. */
  async getTheme(): Promise<Theme> {
    const value = await this.get("theme");
    return value === "light" ? "light" : "dark";
  },

  async setTheme(theme: Theme): Promise<void> {
    if (theme !== "dark" && theme !== "light") {
      throw new ValidationError("Theme must be 'dark' or 'light'.");
    }
    await this.set("theme", theme);
  },
};
