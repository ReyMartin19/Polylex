import { getDatabase } from "../client";
import {
  LanguageInUseError,
  NotFoundError,
  ValidationError,
  errorMessage,
  translateDatabaseError,
} from "../errors";
import {
  languageKindFromRow,
  languageKindToColumns,
  type LanguageKindColumn,
} from "../../lib/languageKind";
import type {
  CreateLanguageInput,
  Language,
  LanguageKind,
  LanguageWithMeaningCount,
  UpdateLanguageInput,
} from "../../types/models";

export type LanguageScope = "library" | "commands" | "all";

interface LanguageRow {
  id: number;
  name: string;
  color: string;
  kind: LanguageKindColumn;
  is_tool: number;
  sort_order: number;
  created_at: string;
  meaning_count?: number;
  command_count?: number;
}

function mapLanguage(row: LanguageRow): Language {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    kind: languageKindFromRow(row.kind, row.is_tool),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

function normalizeLanguageName(name: string): string {
  const normalized = name.trim();
  if (!normalized) {
    throw new ValidationError("Language name cannot be empty.");
  }
  return normalized;
}

function normalizeColor(color: string): string {
  const normalized = color.trim();
  if (!/^#[0-9a-f]{6}$/i.test(normalized)) {
    throw new ValidationError("Language color must be a six-digit hex color, such as #3776AB.");
  }
  return normalized.toUpperCase();
}

function assertLanguageKind(kind: string): asserts kind is LanguageKind {
  if (kind !== "language" && kind !== "framework" && kind !== "tool") {
    throw new ValidationError(
      "Language kind must be 'language', 'framework', or 'tool'.",
    );
  }
}

async function getLanguage(id: number): Promise<Language> {
  const database = await getDatabase();
  const rows = await database.select<LanguageRow[]>(
    `SELECT id, name, color, kind, is_tool, sort_order, created_at
     FROM languages
     WHERE id = $1`,
    [id],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Language #${id} was not found.`);
  }
  return mapLanguage(rows[0]);
}

async function countMeanings(languageId: number): Promise<number> {
  const database = await getDatabase();
  const rows = await database.select<{ meaning_count: number }[]>(
    `SELECT COUNT(*) AS meaning_count FROM meanings WHERE language_id = $1`,
    [languageId],
  );
  return Number(rows[0]?.meaning_count ?? 0);
}

async function listLanguages(where: string): Promise<LanguageWithMeaningCount[]> {
  const database = await getDatabase();
  try {
    const rows = await database.select<LanguageRow[]>(
      `SELECT
         l.id,
         l.name,
         l.color,
         l.kind,
         l.is_tool,
         l.sort_order,
         l.created_at,
         (SELECT COUNT(*) FROM meanings WHERE language_id = l.id) AS meaning_count,
         (SELECT COUNT(*) FROM commands WHERE language_id = l.id) AS command_count
       FROM languages AS l
       ${where}
       ORDER BY
         CASE
           WHEN l.is_tool = 1 THEN 2
           WHEN l.kind = 'language' THEN 0
           ELSE 1
         END ASC,
         l.sort_order ASC,
         l.name COLLATE NOCASE ASC`,
    );

    return rows.map((row) => ({
      ...mapLanguage(row),
      meaningCount: row.meaning_count ?? 0,
      commandCount: row.command_count ?? 0,
    }));
  } catch (error) {
    throw translateDatabaseError(error, "Could not list languages");
  }
}

export const languagesRepository = {
  /**
   * Lists languages for one surface. Library surfaces see only languages and
   * frameworks; Commands surfaces see tools as well; Settings asks for all.
   * Ordering is always language, framework, tool, then sort order and name.
   */
  async list(scope: LanguageScope = "all"): Promise<LanguageWithMeaningCount[]> {
    return listLanguages(scope === "library" ? "WHERE l.is_tool = 0" : "");
  },

  /**
   * Every language, framework, and tool together with its Library and command
   * usage counts. Used by the Languages & Tools page.
   */
  async listWithUsage(): Promise<LanguageWithMeaningCount[]> {
    return listLanguages("");
  },

  async get(id: number): Promise<Language> {
    try {
      return await getLanguage(id);
    } catch (error) {
      throw translateDatabaseError(error, `Could not load language #${id}`);
    }
  },

  async create(input: CreateLanguageInput): Promise<Language> {
    const name = normalizeLanguageName(input.name);
    const color = normalizeColor(input.color);
    assertLanguageKind(input.kind);
    const columns = languageKindToColumns(input.kind);

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `INSERT INTO languages (name, color, kind, sort_order, is_tool)
         VALUES ($1, $2, $3, $4, $5)`,
        [name, color, columns.kind, input.sortOrder ?? 0, columns.isTool],
      );
      if (result.lastInsertId === undefined) {
        throw new Error("SQLite did not return the new language id.");
      }
      return await getLanguage(result.lastInsertId);
    } catch (error) {
      throw translateDatabaseError(error, `Could not create language "${name}"`);
    }
  },

  async update(id: number, input: UpdateLanguageInput): Promise<Language> {
    const current = await getLanguage(id);
    const name =
      input.name === undefined ? current.name : normalizeLanguageName(input.name);
    const color =
      input.color === undefined ? current.color : normalizeColor(input.color);
    const kind = input.kind ?? current.kind;
    assertLanguageKind(kind);
    const sortOrder = input.sortOrder ?? current.sortOrder;
    const columns = languageKindToColumns(kind);

    // A tool can only be used by commands. Moving a language or framework
    // with Library meanings into the tool group would leave those meanings
    // attached to a type the Library never displays.
    if (columns.isTool && current.kind !== "tool") {
      const meaningCount = await countMeanings(id);
      if (meaningCount > 0) {
        throw new ValidationError(
          `This has ${meaningCount} meaning${
            meaningCount === 1 ? "" : "s"
          } in the Library. Tools can only be used by commands.`,
        );
      }
    }

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `UPDATE languages
         SET name = $1, color = $2, kind = $3, sort_order = $4, is_tool = $5
         WHERE id = $6`,
        [name, color, columns.kind, sortOrder, columns.isTool, id],
      );
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Language #${id} was not found.`);
      }
      return await getLanguage(id);
    } catch (error) {
      throw translateDatabaseError(error, `Could not update language #${id}`);
    }
  },

  async delete(id: number): Promise<void> {
    const database = await getDatabase();

    async function usageCounts(): Promise<{
      meaning_count: number;
      command_count: number;
    }> {
      const counts = await database.select<
        { meaning_count: number; command_count: number }[]
      >(
        `SELECT
           (SELECT COUNT(*) FROM meanings WHERE language_id = $1) AS meaning_count,
           (SELECT COUNT(*) FROM commands WHERE language_id = $1) AS command_count`,
        [id],
      );
      return counts[0] ?? { meaning_count: 0, command_count: 0 };
    }

    try {
      const counts = await usageCounts();
      const meaningCount = Number(counts.meaning_count);
      const commandCount = Number(counts.command_count);
      if (meaningCount > 0 || commandCount > 0) {
        throw new LanguageInUseError(id, meaningCount, commandCount);
      }

      const result = await database.execute(`DELETE FROM languages WHERE id = $1`, [id]);
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Language #${id} was not found.`);
      }
    } catch (error) {
      if (error instanceof LanguageInUseError || error instanceof NotFoundError) {
        throw error;
      }

      // The count above is the friendly path. This fallback covers a database
      // error such as the RESTRICT constraint being hit by another connection.
      if (errorMessage(error).toLowerCase().includes("foreign key constraint failed")) {
        const counts = await usageCounts();
        throw new LanguageInUseError(
          id,
          Number(counts.meaning_count) || 0,
          Number(counts.command_count) || 0,
        );
      }

      throw translateDatabaseError(error, `Could not delete language #${id}`);
    }
  },
};
