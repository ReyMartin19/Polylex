import { getDatabase } from "../client";
import {
  LanguageInUseError,
  NotFoundError,
  ValidationError,
  errorMessage,
  translateDatabaseError,
} from "../errors";
import type {
  CreateLanguageInput,
  Language,
  LanguageKind,
  LanguageWithMeaningCount,
  UpdateLanguageInput,
} from "../../types/models";

interface LanguageRow {
  id: number;
  name: string;
  color: string;
  kind: LanguageKind;
  sort_order: number;
  created_at: string;
  meaning_count?: number;
}

function mapLanguage(row: LanguageRow): Language {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    kind: row.kind,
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
  if (kind !== "language" && kind !== "framework") {
    throw new ValidationError("Language kind must be 'language' or 'framework'.");
  }
}

async function getLanguage(id: number): Promise<Language> {
  const database = await getDatabase();
  const rows = await database.select<LanguageRow[]>(
    `SELECT id, name, color, kind, sort_order, created_at
     FROM languages
     WHERE id = $1`,
    [id],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Language #${id} was not found.`);
  }
  return mapLanguage(rows[0]);
}

export const languagesRepository = {
  async list(): Promise<LanguageWithMeaningCount[]> {
    const database = await getDatabase();
    try {
      const rows = await database.select<LanguageRow[]>(
        `SELECT
           l.id,
           l.name,
           l.color,
           l.kind,
           l.sort_order,
           l.created_at,
           COUNT(m.id) AS meaning_count
         FROM languages AS l
         LEFT JOIN meanings AS m ON m.language_id = l.id
         GROUP BY l.id
         ORDER BY l.sort_order ASC, l.name COLLATE NOCASE ASC`,
      );

      return rows.map((row) => ({
        ...mapLanguage(row),
        meaningCount: row.meaning_count ?? 0,
      }));
    } catch (error) {
      throw translateDatabaseError(error, "Could not list languages");
    }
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

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `INSERT INTO languages (name, color, kind, sort_order)
         VALUES ($1, $2, $3, $4)`,
        [name, color, input.kind, input.sortOrder ?? 0],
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

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `UPDATE languages
         SET name = $1, color = $2, kind = $3, sort_order = $4
         WHERE id = $5`,
        [name, color, kind, sortOrder, id],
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

    try {
      const counts = await database.select<{ meaning_count: number }[]>(
        `SELECT COUNT(*) AS meaning_count FROM meanings WHERE language_id = $1`,
        [id],
      );
      const meaningCount = counts[0]?.meaning_count ?? 0;
      if (meaningCount > 0) {
        throw new LanguageInUseError(id, meaningCount);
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
        const counts = await database.select<{ meaning_count: number }[]>(
          `SELECT COUNT(*) AS meaning_count FROM meanings WHERE language_id = $1`,
          [id],
        );
        throw new LanguageInUseError(id, counts[0]?.meaning_count ?? 1);
      }

      throw translateDatabaseError(error, `Could not delete language #${id}`);
    }
  },
};
