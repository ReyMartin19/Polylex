import { getDatabase, runInTransaction } from "../client";
import {
  NotFoundError,
  ValidationError,
  translateDatabaseError,
} from "../errors";
import type {
  CreateMeaningInput,
  LinkedMeaning,
  Meaning,
  SqlStatement,
  SqlValue,
  Tag,
  UpdateMeaningInput,
} from "../../types/models";
import {
  languageKindFromRow,
  type LanguageKindColumn,
} from "../../lib/languageKind";
import { linksRepository } from "./links";

interface SearchMeaningRow {
  id: number;
  word_id: number;
  word_text: string;
  title: string;
  language_id: number;
  language_name: string;
  language_color: string;
  language_kind: LanguageKindColumn;
  language_is_tool: number;
}

interface MeaningRow {
  id: number;
  word_id: number;
  language_id: number;
  title: string;
  description: string;
  example: string;
  gotcha: string | null;
  created_at: string;
  updated_at: string;
}

interface MeaningTagRow {
  meaning_id: number;
  id: number;
  name: string;
}

function assertId(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

export function normalizeTagNames(tags: string[] | undefined): string[] {
  if (!tags) {
    return [];
  }
  return [...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

function normalizeTitle(title: string): string {
  const normalized = title.trim();
  if (!normalized) {
    throw new ValidationError("Meaning title cannot be empty.");
  }
  return normalized;
}

function normalizeGotcha(gotcha: string | null | undefined): string | null {
  if (gotcha === undefined || gotcha === null) {
    return null;
  }
  const normalized = gotcha.trim();
  return normalized ? normalized : null;
}

/** Appends tag upserts plus meaning_tags associations to a transaction. */
export function appendTagStatements(
  statements: SqlStatement[],
  target:
    | { wordText: string; languageId: number }
    | { meaningId: number },
  tags: string[],
): void {
  for (const tag of normalizeTagNames(tags)) {
    statements.push({
      sql: `INSERT OR IGNORE INTO tags (name) VALUES ($1)`,
      values: [tag],
    });

    if ("wordText" in target) {
      statements.push({
        sql: `INSERT OR IGNORE INTO meaning_tags (meaning_id, tag_id)
              SELECT m.id, t.id
              FROM meanings AS m
              JOIN words AS w ON w.id = m.word_id
              JOIN tags AS t ON t.name = $3
              WHERE w.text = $1 COLLATE NOCASE
                AND m.language_id = $2`,
        values: [target.wordText, target.languageId, tag],
      });
    } else {
      statements.push({
        sql: `INSERT OR IGNORE INTO meaning_tags (meaning_id, tag_id)
              SELECT $1, id FROM tags WHERE name = $2`,
        values: [target.meaningId, tag],
      });
    }
  }
}

async function loadTagsForMeanings(meaningIds: number[]): Promise<Map<number, Tag[]>> {
  const result = new Map<number, Tag[]>();
  if (meaningIds.length === 0) {
    return result;
  }

  const placeholders = meaningIds.map((_, index) => `$${index + 1}`).join(", ");
  const database = await getDatabase();
  const rows = await database.select<MeaningTagRow[]>(
    `SELECT mt.meaning_id, t.id, t.name
     FROM meaning_tags AS mt
     JOIN tags AS t ON t.id = mt.tag_id
     WHERE mt.meaning_id IN (${placeholders})
     ORDER BY t.name COLLATE NOCASE ASC`,
    meaningIds,
  );

  for (const row of rows) {
    const tags = result.get(row.meaning_id) ?? [];
    tags.push({ id: row.id, name: row.name });
    result.set(row.meaning_id, tags);
  }
  return result;
}

async function hydrateMeaning(row: MeaningRow): Promise<Meaning> {
  const tagsByMeaning = await loadTagsForMeanings([row.id]);
  const links = await linksRepository.listForMeaning(row.id);
  return {
    id: row.id,
    wordId: row.word_id,
    languageId: row.language_id,
    title: row.title,
    description: row.description,
    example: row.example,
    gotcha: row.gotcha,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tags: tagsByMeaning.get(row.id) ?? [],
    links,
  };
}

/** Loads every meaning for a word, including tags and both-way links. */
export async function loadMeaningsForWord(wordId: number): Promise<Meaning[]> {
  assertId(wordId, "wordId");
  const database = await getDatabase();
  const rows = await database.select<MeaningRow[]>(
    `SELECT
       m.id,
       m.word_id,
       m.language_id,
       m.title,
       m.description,
       m.example,
       m.gotcha,
       m.created_at,
       m.updated_at
     FROM meanings AS m
     WHERE m.word_id = $1
     ORDER BY m.created_at ASC, m.id ASC`,
    [wordId],
  );

  if (rows.length === 0) {
    return [];
  }

  const tagsByMeaning = await loadTagsForMeanings(rows.map((row) => row.id));
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      wordId: row.word_id,
      languageId: row.language_id,
      title: row.title,
      description: row.description,
      example: row.example,
      gotcha: row.gotcha,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      tags: tagsByMeaning.get(row.id) ?? [],
      links: await linksRepository.listForMeaning(row.id),
    })),
  );
}

async function getMeaningRowForWord(
  wordId: number,
  meaningId: number,
): Promise<MeaningRow> {
  const database = await getDatabase();
  const rows = await database.select<MeaningRow[]>(
    `SELECT m.id, m.word_id, m.language_id, m.title, m.description, m.example,
            m.gotcha, m.created_at, m.updated_at
     FROM meanings AS m
     WHERE m.id = $1 AND m.word_id = $2`,
    [meaningId, wordId],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Meaning #${meaningId} was not found in word #${wordId}.`);
  }
  return rows[0];
}

async function getMeaningByNaturalKey(
  wordId: number,
  languageId: number,
): Promise<Meaning> {
  const database = await getDatabase();
  const rows = await database.select<MeaningRow[]>(
    `SELECT m.id, m.word_id, m.language_id, m.title, m.description, m.example,
            m.gotcha, m.created_at, m.updated_at
     FROM meanings AS m
     WHERE m.word_id = $1 AND m.language_id = $2`,
    [wordId, languageId],
  );
  if (rows.length === 0) {
    throw new NotFoundError(
      `Meaning for word #${wordId} and language #${languageId} was not found.`,
    );
  }
  return hydrateMeaning(rows[0]);
}

export const meaningsRepository = {
  /**
   * Searches saved meanings by word text, language name, or meaning title.
   * Returns at most 20 results and excludes the supplied meaning ids.
   */
  async search(query: string, excludeIds: number[] = []): Promise<LinkedMeaning[]> {
    const search = query.trim();
    const database = await getDatabase();
    const values: SqlValue[] = [];
    const conditions: string[] = [];

    const exclusions = excludeIds.filter(
      (id) => Number.isInteger(id) && id > 0,
    );
    if (exclusions.length > 0) {
      values.push(...exclusions);
      const placeholders = exclusions.map((_, index) => `$${index + 1}`).join(", ");
      conditions.push(`m.id NOT IN (${placeholders})`);
    }

    let orderBy = `w.text COLLATE NOCASE ASC,
                   l.name COLLATE NOCASE ASC,
                   m.title COLLATE NOCASE ASC,
                   m.id ASC`;

    if (search) {
      const containsIndex = values.length + 1;
      values.push(`%${search}%`);
      const prefixIndex = values.length + 1;
      values.push(`${search}%`);
      const exactIndex = values.length + 1;
      values.push(search);

      conditions.push(`(
        w.text LIKE $${containsIndex} COLLATE NOCASE
        OR l.name LIKE $${containsIndex} COLLATE NOCASE
        OR m.title LIKE $${containsIndex} COLLATE NOCASE
      )`);

      orderBy = `CASE
                    WHEN w.text = $${exactIndex} COLLATE NOCASE THEN 0
                    WHEN w.text LIKE $${prefixIndex} COLLATE NOCASE THEN 1
                    WHEN w.text LIKE $${containsIndex} COLLATE NOCASE THEN 2
                    ELSE 3
                  END,
                  w.text COLLATE NOCASE ASC,
                  l.name COLLATE NOCASE ASC,
                  m.title COLLATE NOCASE ASC,
                  m.id ASC`;
    }

    try {
      const rows = await database.select<SearchMeaningRow[]>(
        `SELECT
           m.id,
           m.word_id,
           w.text AS word_text,
           m.title,
           l.id AS language_id,
           l.name AS language_name,
           l.color AS language_color,
           l.kind AS language_kind,
           l.is_tool AS language_is_tool
         FROM meanings AS m
         JOIN words AS w ON w.id = m.word_id
         JOIN languages AS l ON l.id = m.language_id
         WHERE ${conditions.length > 0 ? conditions.join(" AND ") : "1 = 1"}
         ORDER BY ${orderBy}
         LIMIT 20`,
        values,
      );

      return rows.map((row) => ({
        id: row.id,
        wordId: row.word_id,
        wordText: row.word_text,
        title: row.title,
        languageId: row.language_id,
        languageName: row.language_name,
        languageColor: row.language_color,
        languageKind: languageKindFromRow(row.language_kind, row.language_is_tool),
      }));
    } catch (error) {
      throw translateDatabaseError(error, "Could not search meanings");
    }
  },

  async create(wordId: number, input: CreateMeaningInput): Promise<Meaning> {
    assertId(wordId, "wordId");
    assertId(input.languageId, "languageId");

    const title = normalizeTitle(input.title);
    const gotcha = normalizeGotcha(input.gotcha);
    const tags = normalizeTagNames(input.tags);

    const statements: SqlStatement[] = [
      {
        sql: `INSERT INTO meanings
                (word_id, language_id, title, description, example, gotcha)
              VALUES ($1, $2, $3, $4, $5, $6)`,
        values: [
          wordId,
          input.languageId,
          title,
          input.description,
          input.example,
          gotcha,
        ],
      },
    ];
    appendTagStatements(
      statements,
      { wordText: (await getWordText(wordId)).text, languageId: input.languageId },
      tags,
    );

    try {
      await runInTransaction(statements);
      return await getMeaningByNaturalKey(wordId, input.languageId);
    } catch (error) {
      throw translateDatabaseError(error, "Could not create meaning");
    }
  },

  async get(wordId: number, meaningId: number): Promise<Meaning> {
    assertId(wordId, "wordId");
    assertId(meaningId, "meaningId");
    try {
      return await hydrateMeaning(await getMeaningRowForWord(wordId, meaningId));
    } catch (error) {
      throw translateDatabaseError(error, `Could not load meaning #${meaningId}`);
    }
  },

  async update(
    wordId: number,
    meaningId: number,
    input: UpdateMeaningInput,
  ): Promise<Meaning> {
    assertId(wordId, "wordId");
    assertId(meaningId, "meaningId");

    const current = await getMeaningRowForWord(wordId, meaningId);
    const languageId = input.languageId ?? current.language_id;
    assertId(languageId, "languageId");
    const title = input.title === undefined ? current.title : normalizeTitle(input.title);
    const description = input.description ?? current.description;
    const example = input.example ?? current.example;
    const gotcha =
      input.gotcha === undefined ? current.gotcha : normalizeGotcha(input.gotcha);

    const statements: SqlStatement[] = [
      {
        sql: `UPDATE meanings
              SET language_id = $1,
                  title = $2,
                  description = $3,
                  example = $4,
                  gotcha = $5,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
              WHERE id = $6 AND word_id = $7`,
        values: [languageId, title, description, example, gotcha, meaningId, wordId],
      },
    ];

    if (input.tags !== undefined) {
      statements.push({
        sql: `DELETE FROM meaning_tags WHERE meaning_id = $1`,
        values: [meaningId],
      });
      appendTagStatements(
        statements,
        { meaningId },
        normalizeTagNames(input.tags),
      );
    }

    try {
      const results = await runInTransaction(statements);
      if (results[0]?.rowsAffected === 0) {
        throw new NotFoundError(`Meaning #${meaningId} was not found in word #${wordId}.`);
      }
      return await getMeaningByNaturalKey(wordId, languageId);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not update meaning #${meaningId}`);
    }
  },

  async delete(wordId: number, meaningId: number): Promise<void> {
    assertId(wordId, "wordId");
    assertId(meaningId, "meaningId");
    const database = await getDatabase();
    try {
      const result = await database.execute(
        `DELETE FROM meanings WHERE id = $1 AND word_id = $2`,
        [meaningId, wordId],
      );
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Meaning #${meaningId} was not found in word #${wordId}.`);
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not delete meaning #${meaningId}`);
    }
  },
};

async function getWordText(wordId: number): Promise<{ text: string }> {
  const database = await getDatabase();
  const rows = await database.select<{ text: string }[]>(
    `SELECT text FROM words WHERE id = $1`,
    [wordId],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Word #${wordId} was not found.`);
  }
  return rows[0];
}
