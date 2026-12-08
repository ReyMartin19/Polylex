import { getDatabase } from "../client";
import {
  NotFoundError,
  ValidationError,
  translateDatabaseError,
} from "../errors";
import type {
  AddMeaningLinkInput,
  LinkedMeaning,
  MeaningLink,
  MeaningRelation,
  WordLink,
} from "../../types/models";
import {
  languageKindFromRow,
  type LanguageKindColumn,
} from "../../lib/languageKind";

interface LinkRow {
  id: number;
  relation: MeaningRelation;
  note: string | null;
  other_meaning_id: number;
  word_id: number;
  word_text: string;
  title: string;
  language_id: number;
  language_name: string;
  language_color: string;
  language_kind: LanguageKindColumn;
  language_is_tool: number;
}

interface WordLinkRow {
  id: number;
  relation: MeaningRelation;
  note: string | null;
  a_id: number;
  a_word_id: number;
  a_word_text: string;
  a_title: string;
  a_language_id: number;
  a_language_name: string;
  a_language_color: string;
  a_language_kind: LanguageKindColumn;
  a_language_is_tool: number;
  a_created_at: string;
  b_id: number;
  b_word_id: number;
  b_word_text: string;
  b_title: string;
  b_language_id: number;
  b_language_name: string;
  b_language_color: string;
  b_language_kind: LanguageKindColumn;
  b_language_is_tool: number;
  b_created_at: string;
}

const LINK_SELECT = `
  SELECT
    ml.id,
    ml.relation,
    ml.note,
    CASE
      WHEN ml.meaning_a_id = $1 THEN ml.meaning_b_id
      ELSE ml.meaning_a_id
    END AS other_meaning_id,
    other_meaning.word_id,
    other_word.text AS word_text,
    other_meaning.title,
    other_language.id AS language_id,
    other_language.name AS language_name,
    other_language.color AS language_color,
    other_language.kind AS language_kind,
    other_language.is_tool AS language_is_tool
  FROM meaning_links AS ml
  JOIN meanings AS other_meaning
    ON other_meaning.id = CASE
      WHEN ml.meaning_a_id = $1 THEN ml.meaning_b_id
      ELSE ml.meaning_a_id
    END
  JOIN words AS other_word ON other_word.id = other_meaning.word_id
  JOIN languages AS other_language ON other_language.id = other_meaning.language_id
`;

function mapLink(row: LinkRow): MeaningLink {
  return {
    id: row.id,
    relation: row.relation,
    note: row.note ?? null,
    otherMeaning: {
      id: row.other_meaning_id,
      wordId: row.word_id,
      wordText: row.word_text,
      title: row.title,
      languageId: row.language_id,
      languageName: row.language_name,
      languageColor: row.language_color,
      languageKind: languageKindFromRow(row.language_kind, row.language_is_tool),
    },
  };
}

function mapWordLink(row: WordLinkRow): WordLink {
  const meaningA: LinkedMeaning = {
    id: row.a_id,
    wordId: row.a_word_id,
    wordText: row.a_word_text,
    title: row.a_title,
    languageId: row.a_language_id,
    languageName: row.a_language_name,
    languageColor: row.a_language_color,
    languageKind: languageKindFromRow(
      row.a_language_kind,
      row.a_language_is_tool,
    ),
  };
  const meaningB: LinkedMeaning = {
    id: row.b_id,
    wordId: row.b_word_id,
    wordText: row.b_word_text,
    title: row.b_title,
    languageId: row.b_language_id,
    languageName: row.b_language_name,
    languageColor: row.b_language_color,
    languageKind: languageKindFromRow(
      row.b_language_kind,
      row.b_language_is_tool,
    ),
  };
  // Preserve card creation order so LangA/LangB match the meaning cards left-to-right.
  const aBeforeB =
    row.a_created_at < row.b_created_at ||
    (row.a_created_at === row.b_created_at && row.a_id <= row.b_id);

  return {
    id: row.id,
    relation: row.relation,
    note: row.note ?? null,
    meaningA: aBeforeB ? meaningA : meaningB,
    meaningB: aBeforeB ? meaningB : meaningA,
  };
}

function normalizeNote(note: string | null | undefined): string | null {
  const normalized = note?.trim() || null;
  return normalized;
}

function assertRelation(relation: string): asserts relation is MeaningRelation {
  if (relation !== "confused_with" && relation !== "similar_to") {
    throw new ValidationError("Link relation must be 'confused_with' or 'similar_to'.");
  }
}

function assertId(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

async function getLinkForMeaning(linkId: number, meaningId: number): Promise<MeaningLink> {
  const database = await getDatabase();
  const rows = await database.select<LinkRow[]>(
    `${LINK_SELECT}
     WHERE ml.id = $2`,
    [meaningId, linkId],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Link #${linkId} was not found.`);
  }
  return mapLink(rows[0]);
}

export const linksRepository = {
  async add(input: AddMeaningLinkInput): Promise<MeaningLink> {
    assertId(input.meaningAId, "meaningAId");
    assertId(input.meaningBId, "meaningBId");
    assertRelation(input.relation);
    if (input.meaningAId === input.meaningBId) {
      throw new ValidationError("A meaning cannot be linked to itself.");
    }

    // Store one canonical direction. The schema's expression index also blocks
    // the reverse order if a row is ever inserted by other code.
    const meaningAId = Math.min(input.meaningAId, input.meaningBId);
    const meaningBId = Math.max(input.meaningAId, input.meaningBId);
    const note = normalizeNote(input.note);

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `INSERT INTO meaning_links (meaning_a_id, meaning_b_id, relation, note)
         VALUES ($1, $2, $3, $4)`,
        [meaningAId, meaningBId, input.relation, note],
      );
      if (result.lastInsertId === undefined) {
        throw new Error("SQLite did not return the new link id.");
      }
      return await getLinkForMeaning(result.lastInsertId, input.meaningAId);
    } catch (error) {
      throw translateDatabaseError(error, "Could not add meaning link");
    }
  },

  async remove(linkId: number): Promise<void> {
    assertId(linkId, "linkId");
    const database = await getDatabase();
    try {
      const result = await database.execute(`DELETE FROM meaning_links WHERE id = $1`, [
        linkId,
      ]);
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Link #${linkId} was not found.`);
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not remove link #${linkId}`);
    }
  },

  /** Returns links where the meaning is either meaning_a or meaning_b. */
  async listForMeaning(meaningId: number): Promise<MeaningLink[]> {
    assertId(meaningId, "meaningId");
    const database = await getDatabase();
    try {
      const rows = await database.select<LinkRow[]>(
        `${LINK_SELECT}
         WHERE ml.meaning_a_id = $1 OR ml.meaning_b_id = $1
         ORDER BY other_word.text COLLATE NOCASE ASC,
                  other_language.name COLLATE NOCASE ASC,
                  ml.id ASC`,
        [meaningId],
      );
      return rows.map(mapLink);
    } catch (error) {
      throw translateDatabaseError(error, `Could not list links for meaning #${meaningId}`);
    }
  },

  /** Returns deduplicated links between meanings belonging to the same word. */
  async listForWord(wordId: number): Promise<WordLink[]> {
    assertId(wordId, "wordId");
    const database = await getDatabase();
    try {
      const rows = await database.select<WordLinkRow[]>(
        `SELECT
           ml.id,
           ml.relation,
           ml.note,
           ma.id AS a_id,
           ma.word_id AS a_word_id,
           wa.text AS a_word_text,
           ma.title AS a_title,
           la.id AS a_language_id,
           la.name AS a_language_name,
           la.color AS a_language_color,
           la.kind AS a_language_kind,
           la.is_tool AS a_language_is_tool,
           ma.created_at AS a_created_at,
           mb.id AS b_id,
           mb.word_id AS b_word_id,
           wb.text AS b_word_text,
           mb.title AS b_title,
           lb.id AS b_language_id,
           lb.name AS b_language_name,
           lb.color AS b_language_color,
           lb.kind AS b_language_kind,
           lb.is_tool AS b_language_is_tool,
           mb.created_at AS b_created_at
         FROM meaning_links AS ml
         JOIN meanings AS ma ON ma.id = ml.meaning_a_id
         JOIN words AS wa ON wa.id = ma.word_id
         JOIN languages AS la ON la.id = ma.language_id
         JOIN meanings AS mb ON mb.id = ml.meaning_b_id
         JOIN words AS wb ON wb.id = mb.word_id
         JOIN languages AS lb ON lb.id = mb.language_id
         WHERE ma.word_id = $1 AND mb.word_id = $1
         ORDER BY ml.id ASC`,
        [wordId],
      );
      return rows.map(mapWordLink);
    } catch (error) {
      throw translateDatabaseError(error, `Could not list links for word #${wordId}`);
    }
  },
};
