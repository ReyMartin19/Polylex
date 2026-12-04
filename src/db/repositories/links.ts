import { getDatabase } from "../client";
import {
  NotFoundError,
  ValidationError,
  translateDatabaseError,
} from "../errors";
import type {
  AddMeaningLinkInput,
  LanguageKind,
  MeaningLink,
  MeaningRelation,
} from "../../types/models";

interface LinkRow {
  id: number;
  relation: MeaningRelation;
  other_meaning_id: number;
  word_id: number;
  word_text: string;
  title: string;
  language_id: number;
  language_name: string;
  language_color: string;
  language_kind: LanguageKind;
}

const LINK_SELECT = `
  SELECT
    ml.id,
    ml.relation,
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
    other_language.kind AS language_kind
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
    otherMeaning: {
      id: row.other_meaning_id,
      wordId: row.word_id,
      wordText: row.word_text,
      title: row.title,
      languageId: row.language_id,
      languageName: row.language_name,
      languageColor: row.language_color,
      languageKind: row.language_kind,
    },
  };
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

    const database = await getDatabase();
    try {
      const result = await database.execute(
        `INSERT INTO meaning_links (meaning_a_id, meaning_b_id, relation)
         VALUES ($1, $2, $3)`,
        [meaningAId, meaningBId, input.relation],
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
};
