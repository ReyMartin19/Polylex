import { getDatabase, runInTransaction } from "../client";
import {
  DuplicateWordError,
  NotFoundError,
  ValidationError,
  errorMessage,
  translateDatabaseError,
} from "../errors";
import type {
  CreateWordInput,
  SaveMeaningInput,
  SaveMeaningLinkInput,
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
import {
  languageKindFromRow,
  type LanguageKindColumn,
} from "../../lib/languageKind";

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
  kind: LanguageKindColumn;
  is_tool: number;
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
  if (input.id !== undefined) {
    assertId(input.id, "meaningId");
  }
  assertId(input.languageId, "languageId");
  const title = input.title.trim();
  if (!title) {
    throw new ValidationError("Meaning title cannot be empty.");
  }
  const gotcha = input.gotcha?.trim() || null;
  return {
    id: input.id,
    languageId: input.languageId,
    title,
    description: input.description,
    example: input.example,
    gotcha,
    tags: normalizeTagNames(input.tags),
    hasTags: input.tags !== undefined,
  };
}

function assertRelation(relation: string): asserts relation is "confused_with" | "similar_to" {
  if (relation !== "confused_with" && relation !== "similar_to") {
    throw new ValidationError("Link relation must be 'confused_with' or 'similar_to'.");
  }
}

/**
 * Appends link upserts for one save. Both sides of a link are resolved to real
 * meaning ids: existing/new form meanings by id or word + language, and targets
 * by id or (for seed data) same-word language.
 */
function appendLinkStatements(
  statements: SqlStatement[],
  wordText: string,
  meanings: ReturnType<typeof normalizeMeaning>[],
  inputs: SaveMeaningInput[],
): void {
  const languageIds = new Set(meanings.map((meaning) => meaning.languageId));
  const seen = new Map<string, string>();

  function idExpression(
    identity: "source" | "target",
    meaning: ReturnType<typeof normalizeMeaning> | null,
    link: SaveMeaningLinkInput,
  ): { sql: string; values: SqlValue[] } {
    const prefix = identity === "source" ? "source" : "target";
    if (meaning?.id !== undefined) {
      return { sql: `$${prefix}Id`, values: [meaning.id] };
    }

    if (identity === "target" && link.targetMeaningId !== undefined) {
      return { sql: `$${prefix}Id`, values: [link.targetMeaningId] };
    }

    const languageId =
      identity === "source" ? meaning?.languageId : link.languageId;
    if (languageId === undefined) {
      throw new ValidationError("A link target is missing.");
    }
    assertId(languageId, "link languageId");
    if (!languageIds.has(languageId)) {
      throw new ValidationError(
        "A saved word can only link meanings that are part of the same word.",
      );
    }

    return {
      sql: `(SELECT target_meaning.id
             FROM meanings AS target_meaning
             JOIN words AS target_word ON target_word.id = target_meaning.word_id
             WHERE target_word.text = $${prefix}Word COLLATE NOCASE
               AND target_meaning.language_id = $${prefix}Language)`,
      values: [wordText, languageId],
    };
  }

  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index];
    const sourceMeaning = meanings[index];

    for (const link of input.links ?? []) {
      assertRelation(link.relation);

      let targetMeaning: ReturnType<typeof normalizeMeaning> | null = null;
      let targetIdentity: string;

      if (link.targetMeaningId !== undefined) {
        assertId(link.targetMeaningId, "link targetMeaningId");
        if (sourceMeaning.id !== undefined && sourceMeaning.id === link.targetMeaningId) {
          throw new ValidationError("A meaning cannot be linked to itself.");
        }
        targetIdentity = `m:${link.targetMeaningId}`;
      } else {
        if (link.languageId === undefined) {
          throw new ValidationError("A link needs a target meaning or language.");
        }
        assertId(link.languageId, "link languageId");
        if (link.languageId === sourceMeaning.languageId) {
          throw new ValidationError("A meaning cannot be linked to itself.");
        }
        if (!languageIds.has(link.languageId)) {
          throw new ValidationError(
            "A saved word can only link meanings that are part of the same word.",
          );
        }
        targetMeaning = meanings.find(
          (meaning) => meaning.languageId === link.languageId,
        ) ?? null;
        targetIdentity = targetMeaning?.id !== undefined
          ? `m:${targetMeaning.id}`
          : `l:${link.languageId}`;
      }

      const sourceIdentity = sourceMeaning.id !== undefined
        ? `m:${sourceMeaning.id}`
        : `l:${sourceMeaning.languageId}`;
      const pairKey = [sourceIdentity, targetIdentity].sort().join("|");
      const existingRelation = seen.get(pairKey);
      if (existingRelation && existingRelation !== link.relation) {
        throw new ValidationError("The same meaning pair cannot have two relations.");
      }
      if (existingRelation) {
        continue;
      }
      seen.set(pairKey, link.relation);
      const note = link.note?.trim() || null;

      const source = idExpression("source", sourceMeaning, link);
      const target = idExpression("target", targetMeaning, link);
      // Each expression uses distinct parameter names; rewrite them to the
      // numbered placeholders expected by SQLite.
      const values: SqlValue[] = [];
      function bind(expression: { sql: string; values: SqlValue[] }): string {
        return expression.sql.replace(/\$[a-zA-Z]+/g, () => {
          const position = values.length + 1;
          if (expression.values.length > 0) {
            values.push(expression.values.shift() as SqlValue);
          }
          return `$${position}`;
        });
      }

      const sourceSql = bind(source);
      const targetSql = bind(target);
      const relationPosition = values.length + 1;
      values.push(link.relation);
      const notePosition = values.length + 1;
      values.push(note);

      statements.push({
        sql: `INSERT INTO meaning_links (meaning_a_id, meaning_b_id, relation, note)
              VALUES (${sourceSql}, ${targetSql}, $${relationPosition}, $${notePosition})
              ON CONFLICT DO NOTHING`,
        values,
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
  if (meanings.length === 0) {
    throw new ValidationError("A word needs at least one meaning.");
  }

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

  // Existing meanings omitted from the form are deleted first. Deleting by id
  // (not by language) also lets a survivor reuse the removed meaning's
  // language without tripping the (word_id, language_id) unique constraint.
  const survivorIds = meanings
    .map((meaning) => meaning.id)
    .filter((id): id is number => id !== undefined);
  statements.push(
    survivorIds.length > 0
      ? {
          sql: `DELETE FROM meanings
                WHERE word_id = $1
                  AND id NOT IN (${survivorIds
                    .map((_, index) => `$${index + 2}`)
                    .join(", ")})`,
          values: [wordId, ...survivorIds],
        }
      : {
          sql: `DELETE FROM meanings WHERE word_id = $1`,
          values: [wordId],
        },
  );

  for (const meaning of meanings) {
    if (meaning.id !== undefined) {
      statements.push({
        sql: `UPDATE meanings
              SET language_id = $1,
                  title = $2,
                  description = $3,
                  example = $4,
                  gotcha = $5,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
              WHERE id = $6 AND word_id = $7`,
        values: [
          meaning.languageId,
          meaning.title,
          meaning.description,
          meaning.example,
          meaning.gotcha,
          meaning.id,
          wordId,
        ],
      });
    } else {
      statements.push({
        sql: `INSERT INTO meanings
                (word_id, language_id, title, description, example, gotcha)
              VALUES ($1, $2, $3, $4, $5, $6)`,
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
  }

  for (const meaning of meanings) {
    if (!meaning.hasTags) {
      continue;
    }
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

  // Links are synced, not appended: remove every link touching this word and
  // reinsert the links still present in the form (including links loaded from
  // the other side of a saved relationship).
  statements.push({
    sql: `DELETE FROM meaning_links
          WHERE meaning_a_id IN (SELECT id FROM meanings WHERE word_id = $1)
             OR meaning_b_id IN (SELECT id FROM meanings WHERE word_id = $1)`,
    values: [wordId],
  });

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

function translateWordSaveError(
  error: unknown,
  wordText: string,
  fallback: string,
): Error {
  if (error instanceof NotFoundError || error instanceof ValidationError) {
    return error;
  }

  const message = errorMessage(error).toLowerCase();
  if (message.includes("unique constraint failed") && message.includes("words.text")) {
    return new DuplicateWordError(wordText);
  }

  return translateDatabaseError(error, fallback);
}

async function loadMeaningIdsForWord(wordId: number): Promise<Set<number>> {
  const database = await getDatabase();
  const rows = await database.select<{ id: number }[]>(
    `SELECT id FROM meanings WHERE word_id = $1`,
    [wordId],
  );
  return new Set(rows.map((row) => row.id));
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
    `SELECT m.word_id, l.id, l.name, l.color, l.kind, l.is_tool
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
        kind: languageKindFromRow(row.kind, row.is_tool),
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

  /** Case-insensitive exact-text lookup used by the editor's duplicate check. */
  async findByText(text: string): Promise<{ id: number; text: string } | null> {
    const normalized = text.trim();
    if (!normalized) {
      return null;
    }
    const database = await getDatabase();
    try {
      const rows = await database.select<{ id: number; text: string }[]>(
        `SELECT id, text FROM words WHERE text = $1 COLLATE NOCASE LIMIT 1`,
        [normalized],
      );
      return rows[0] ?? null;
    } catch (error) {
      throw translateDatabaseError(error, `Could not look up word "${normalized}"`);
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
    const wordText = input.text.trim();
    try {
      const results = await runInTransaction(statements);
      const wordId = results[0]?.lastInsertId;
      if (!wordId) {
        throw new Error("SQLite did not return the new word id.");
      }
      return await this.get(wordId);
    } catch (error) {
      throw translateWordSaveError(
        error,
        wordText,
        `Could not save word "${wordText}"`,
      );
    }
  },

  /**
   * Updates the word fields and syncs all supplied meanings, tags, and links
   * atomically. Meanings omitted from the input are deleted.
   */
  async updateWithMeanings(id: number, input: SaveWordInput): Promise<WordDetail> {
    assertId(id, "wordId");
    await getWordRow(id);

    const existingMeaningIds = await loadMeaningIdsForWord(id);
    for (const meaning of input.meanings) {
      if (meaning.id !== undefined && !existingMeaningIds.has(meaning.id)) {
        throw new ValidationError(
          `Meaning #${meaning.id} does not belong to word #${id}.`,
        );
      }
    }

    const statements = buildUpdateWordStatements(id, input);
    const wordText = input.text.trim();

    try {
      const results = await runInTransaction(statements);
      if (results[0]?.rowsAffected === 0) {
        throw new NotFoundError(`Word #${id} was not found.`);
      }
      return await this.get(id);
    } catch (error) {
      throw translateWordSaveError(
        error,
        wordText,
        `Could not save word #${id}`,
      );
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
