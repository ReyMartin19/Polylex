import { getDatabase } from "../client";
import { translateDatabaseError } from "../errors";
import type { SqlValue, Tag } from "../../types/models";

export const tagsRepository = {
  /**
   * Returns existing tag names for autocomplete. An empty query returns the
   * most recently used alphabetical slice so the suggestions still help.
   */
  async search(query: string, limit = 8): Promise<Tag[]> {
    const search = query.trim().toLowerCase().replace(/^#/, "");
    const cappedLimit = Math.max(1, Math.min(20, Math.trunc(limit)));
    const database = await getDatabase();
    const values: SqlValue[] = [];

    let condition = "1 = 1";
    let orderBy = "t.name COLLATE NOCASE ASC";

    if (search) {
      values.push(`${search}%`);
      values.push(`%${search}%`);
      condition = `t.name LIKE $1 OR t.name LIKE $2`;
      orderBy = `CASE
                   WHEN t.name = $3 THEN 0
                   WHEN t.name LIKE $1 THEN 1
                   ELSE 2
                 END,
                 t.name COLLATE NOCASE ASC`;
      values.push(search);
    }

    try {
      const rows = await database.select<Tag[]>(
        `SELECT t.id, t.name
         FROM tags AS t
         WHERE ${condition}
         ORDER BY ${orderBy}
         LIMIT ${cappedLimit}`,
        values,
      );
      return rows;
    } catch (error) {
      throw translateDatabaseError(error, "Could not search tags");
    }
  },
};
