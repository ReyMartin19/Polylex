import { getDatabase, runInTransaction } from "../client";
import {
  NotFoundError,
  ValidationError,
  translateDatabaseError,
} from "../errors";
import type {
  CreateWordInput,
  SaveMeaningInput,
  SaveWordInput,
  SqlStatement,
  SqlValue,
  WordDetail,
  WordFilters,
  WordKind,
  WordLanguage,
  WordSummary,
  UpdateWordInput,
} from "../../types/models";
import { buildWordSearchExpression } from "../search";
import { loadMeaningsForWord, appendTagStatements, normalizeTagNames } from "./meanings";
import { linksRepository } from "./links";

interface WordRow {
  id: number;
  text: string;
  kind: WordKind;
  created_at: string;
  updated_at: string;
}

interface WordLanguageRow {
  word_id: number;
  id: number;
  name: string;
  color: string;
  kind: WordLanguage["kind"];
}

function assertId(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function normalizeWordText(text: string): string {
  const normalized = text.trim();
  if (!normalized) {
    throw new ValidationError("Word text cannot be empty.");
  }
  return normalized;
}

function assertWordKind(kind: string): asserts kind is WordKind {
  const validKinds: WordKind[] = [
    "Keyword",
    "Operator",
    "Symbol",
    "Function",
    "Directive",
  ];
  if (!validKinds.includes(kind as WordKind)) {
    throw new ValidationError(`Unknown word kind "${kind}".`);
  }
}

function normalizeMeaning(input: SaveMeaningInput) {
  assertId(input.languageId, "languageId");
  const title = input.title.trim();
  if (!title) {
    throw new ValidationError("Meaning title cannot be empty.");
  }
  const gotcha = input.gotcha?.trim() || null;
  return {
    languageId: input.languageId,
    title,
    description: input.description,
    example: input.example,
    gotcha,
    tags: normalizeTagNames(input.tags),
    hasTags: input.tags !== undefined,
  };
}

function appendLinkStatements(
  statements: SqlStatement[],
  wordText: string,
  meanings: ReturnType<typeof normalizeMeaning>[],
  inputs: SaveMeaningInput[],
): void {
  const languageIds = new Set(meanings.map((meaning) => meaning.languageId));
  const seen = new Map<string, string>();

  for (const input of inputs) {
    for (const link of input.links ?? []) {
      assertId(link.languageId, "link languageId");
      if (!languageIds.has(link.languageId)) {
        throw new ValidationError(
          "A saved word can only link meanings that are part of the same word.",
        );
      }
      if (link.languageId === input.languageId) {
        throw new ValidationError("A meaning cannot be linked to itself.");
      }
      if (link.relation !== "confused_with" && link.relation !== "similar_to") {
        throw new ValidationError(
          "Link relation must be 'confused_with' or 'similar_to'.",
        );
      }

      const low = Math.min(input.languageId, link.languageId);
      const high = Math.max(input.languageId, link.languageId);
      const key = `${low}:${high}`;
      const existingRelation = seen.get(key);
      if (existingRelation && existingRelation !== link.relation) {
        throw new ValidationError("The same meaning pair cannot have two relations.");
      }
      if (existingRelation) {
        continue;
      }
      seen.set(key, link.relation);
      const note = link.note?.trim() || null;

      // Scalar subqueries resolve the meaning ids now that every meaning insert
      // has been queued before this statement.
      statements.push({
        sql: `INSERT INTO meaning_links (meaning_a_id, meaning_b_id, relation, note)
              VALUES (
                (SELECT m.id
                 FROM meanings AS m
                 JOIN words AS w ON w.id = m.word_id
                 WHERE w.text = $1 COLLATE NOCASE AND m.language_id = $2),
                (SELECT m.id
                 FROM meanings AS m
                 JOIN words AS w ON w.id = m.word_id
                 WHERE w.text = $1 COLLATE NOCASE AND m.language_id = $3),
                $4,
                $5
              )
              ON CONFLICT DO NOTHING`,
        values: [wordText, low, high, link.relation, note],
      });
    }
  }
}

/** Pure statement builder shared by the repository and the dev seed. */
export function buildCreateWordStatements(input: SaveWordInput): SqlStatement[] {
  const text = normalizeWordText(input.text);
  assertWordKind(input.kind);
  const meanings = input.meanings.map(normalizeMeaning);
  const statements: SqlStatement[] = [];

  statements.push({
    sql: `INSERT INTO words (text, kind) VALUES ($1, $2)`,
    values: [text, input.kind],
  });

  for (const meaning of meanings) {
    statements.push({
      sql: `INSERT INTO meanings
              (word_id, language_id, title, description, example, gotcha)
            VALUES (
              (SELECT id FROM words WHERE text = $1 COLLATE NOCASE),
              $2, $3, $4, $5, $6
            )`,
      values: [
        text,
        meaning.languageId,
        meaning.title,
        meaning.description,
        meaning.example,
        meaning.gotcha,
      ],
    });
  }

  for (const meaning of meanings) {
    appendTagStatements(
      statements,
      { wordText: text, languageId: meaning.languageId },
      meaning.tags,
    );
  }

  appendLinkStatements(statements, text, meanings, input.meanings);
  return statements;
}

function buildUpdateWordStatements(wordId: number, input: SaveWordInput): SqlStatement[] {
  const text = normalizeWordText(input.text);
  assertWordKind(input.kind);
  const meanings = input.meanings.map(normalizeMeaning);
  const statements: SqlStatement[] = [
    {
      sql: `UPDATE words
            SET text = $1,
                kind = $2,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = $3`,
      values: [text, input.kind, wordId],
    },
  ];

  for (const meaning of meanings) {
    statements.push({
      sql: `INSERT INTO meanings
              (word_id, language_id, title, description, example, gotcha)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (word_id, language_id) DO UPDATE SET
              title = excluded.title,
              description = excluded.description,
              example = excluded.example,
              gotcha = excluded.gotcha,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      values: [
        wordId,
        meaning.languageId,
        meaning.title,
        meaning.description,
        meaning.example,
        meaning.gotcha,
      ],
    });
  }

  for (const meaning of meanings) {
    if (meaning.hasTags) {
      statements.push({
        sql: `DELETE FROM meaning_tags
              WHERE meaning_id = (
                SELECT id FROM meanings
                WHERE word_id = $1 AND language_id = $2
              )`,
        values: [wordId, meaning.languageId],
      });
      appendTagStatements(
        statements,
        { wordText: text, languageId: meaning.languageId },
        meaning.tags,
      );
    }
  }

  appendLinkStatements(statements, text, meanings, input.meanings);
  return statements;
}

function mapWord(row: WordRow): Omit<WordDetail, "meanings" | "links"> {
  return {
    id: row.id,
    text: row.text,
    kind: row.kind,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getWordRow(id: number): Promise<WordRow> {
  const database = await getDatabase();
  const rows = await database.select<WordRow[]>(
    `SELECT id, text, kind, created_at, updated_at FROM words WHERE id = $1`,
    [id],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Word #${id} was not found.`);
  }
  return rows[0];
}

async function loadLanguagesForWords(
  wordIds: number[],
): Promise<Map<number, WordLanguage[]>> {
  const result = new Map<number, WordLanguage[]>();
  if (wordIds.length === 0) {
    return result;
  }

  const placeholders = wordIds.map((_, index) => `$${index + 1}`).join(", ");
  const database = await getDatabase();
  const rows = await database.select<WordLanguageRow[]>(
    `SELECT m.word_id, l.id, l.name, l.color, l.kind
     FROM meanings AS m
     JOIN languages AS l ON l.id = m.language_id
     WHERE m.word_id IN (${placeholders})
     ORDER BY l.sort_order ASC, l.name COLLATE NOCASE ASC`,
    wordIds,
  );

  for (const row of rows) {
    const languages = result.get(row.word_id) ?? [];
    if (!languages.some((language) => language.id === row.id)) {
      languages.push({
        id: row.id,
        name: row.name,
        color: row.color,
        kind: row.kind,
      });
      result.set(row.word_id, languages);
    }
  }
  return result;
}

export const wordsRepository = {
  /**
   * Lists words and the languages they have meanings in. Search text is
   * matched against the word plus every meaning title/description.
   */
  async list(filters: WordFilters = {}): Promise<WordSummary[]> {
    const database = await getDatabase();
    const values: SqlValue[] = [];
    const conditions: string[] = [];

    const search = buildWordSearchExpression(filters.search, values.length + 1);
    if (search) {
      conditions.push(search.sql);
      values.push(...search.values);
    }

    if (filters.languageId !== undefined) {
      assertId(filters.languageId, "languageId");
      values.push(filters.languageId);
      const parameter = `$${values.length}`;
      conditions.push(`EXISTS (
        SELECT 1
        FROM meanings AS filter_meanings
        WHERE filter_meanings.word_id = w.id
          AND filter_meanings.language_id = ${parameter}
      )`);
    }

    const orderBy = search
      ? search.order
      : `w.text COLLATE NOCASE ASC, w.id ASC`;

    try {
      const rows = await database.select<WordRow[]>(
        `SELECT w.id, w.text, w.kind, w.created_at, w.updated_at
         FROM words AS w
         WHERE ${conditions.length > 0 ? conditions.join(" AND ") : "1 = 1"}
         ORDER BY ${orderBy}`,
        values,
      );

      const languagesByWord = await loadLanguagesForWords(rows.map((row) => row.id));
      return rows.map((row) => ({
        ...mapWord(row),
        languages: languagesByWord.get(row.id) ?? [],
      }));
    } catch (error) {
      throw translateDatabaseError(error, "Could not list words");
    }
  },

  async count(): Promise<number> {
    const database = await getDatabase();
    try {
      const rows = await database.select<{ count: number }[]>(
        `SELECT COUNT(*) AS count FROM words`,
      );
      return Number(rows[0]?.count ?? 0);
    } catch (error) {
      throw translateDatabaseError(error, "Could not count words");
    }
  },

  async get(id: number): Promise<WordDetail> {
    assertId(id, "wordId");
    try {
      const row = await getWordRow(id);
      const [meanings, links] = await Promise.all([
        loadMeaningsForWord(id),
        linksRepository.listForWord(id),
      ]);
      return {
        ...mapWord(row),
        meanings,
        links,
      };
    } catch (error) {
      throw translateDatabaseError(error, `Could not load word #${id}`);
    }
  },

  async create(input: CreateWordInput): Promise<WordDetail> {
    const text = normalizeWordText(input.text);
    assertWordKind(input.kind);
    const database = await getDatabase();
    try {
      const result = await database.execute(
        `INSERT INTO words (text, kind) VALUES ($1, $2)`,
        [text, input.kind],
      );
      if (result.lastInsertId === undefined) {
        throw new Error("SQLite did not return the new word id.");
      }
      return await this.get(result.lastInsertId);
    } catch (error) {
      throw translateDatabaseError(error, `Could not create word "${text}"`);
    }
  },

  async update(id: number, input: UpdateWordInput): Promise<WordDetail> {
    assertId(id, "wordId");
    const current = await getWordRow(id);
    const text = input.text === undefined ? current.text : normalizeWordText(input.text);
    const kind = input.kind ?? current.kind;
    assertWordKind(kind);

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `UPDATE words
         SET text = $1,
             kind = $2,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = $3`,
        [text, kind, id],
      );
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Word #${id} was not found.`);
      }
      return await this.get(id);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not update word #${id}`);
    }
  },

  /**
   * Creates the word, all meanings, tags, and same-word links in one
   * transaction. A failure in any statement rolls the whole save back.
   */
  async createWithMeanings(input: SaveWordInput): Promise<WordDetail> {
    const statements = buildCreateWordStatements(input);
    try {
      const results = await runInTransaction(statements);
      const wordId = results[0]?.lastInsertId;
      if (!wordId) {
        throw new Error("SQLite did not return the new word id.");
      }
      return await this.get(wordId);
    } catch (error) {
      throw translateDatabaseError(error, `Could not save word "${input.text}"`);
    }
  },

  /**
   * Updates the word fields and upserts the supplied meanings/tags atomically.
   * Meanings omitted from the input are left untouched.
   */
  async updateWithMeanings(id: number, input: SaveWordInput): Promise<WordDetail> {
    assertId(id, "wordId");
    await getWordRow(id);
    const statements = buildUpdateWordStatements(id, input);

    try {
      const results = await runInTransaction(statements);
      if (results[0]?.rowsAffected === 0) {
        throw new NotFoundError(`Word #${id} was not found.`);
      }
      return await this.get(id);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not save word #${id}`);
    }
  },

  async delete(id: number): Promise<void> {
    assertId(id, "wordId");
    const database = await getDatabase();
    try {
      const result = await database.execute(`DELETE FROM words WHERE id = $1`, [id]);
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Word #${id} was not found.`);
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not delete word #${id}`);
    }
  },
};
