export interface WordSearchExpression {
  sql: string;
  order: string;
  values: string[];
}

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

/**
 * The single place where word search SQL is built. The search is a
 * case-insensitive substring match over the word text and every meaning
 * title/description. Results are ranked so direct word matches are always
 * easier to find than matches that only occur inside a meaning.
 *
 * The expression expects the words table to use the `w` alias.
 */
export function buildWordSearchExpression(
  search: string | undefined,
  parameterStart = 1,
): WordSearchExpression | null {
  const term = search?.trim();
  if (!term) {
    return null;
  }

  const escaped = escapeLike(term);
  const exactParameter = `$${parameterStart}`;
  const prefixParameter = `$${parameterStart + 1}`;
  const containsParameter = `$${parameterStart + 2}`;

  return {
    sql: `(
      w.text COLLATE NOCASE = ${exactParameter}
      OR w.text COLLATE NOCASE LIKE ${prefixParameter} ESCAPE '\\'
      OR w.text COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM meanings AS search_meanings
        WHERE search_meanings.word_id = w.id
          AND (
            search_meanings.title COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\'
            OR search_meanings.description COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\'
          )
      )
    )`,
    order: `CASE
      WHEN w.text COLLATE NOCASE = ${exactParameter} THEN 0
      WHEN w.text COLLATE NOCASE LIKE ${prefixParameter} ESCAPE '\\' THEN 1
      WHEN w.text COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\' THEN 2
      ELSE 3
    END ASC, w.text COLLATE NOCASE ASC, w.id ASC`,
    values: [term, `${escaped}%`, `%${escaped}%`],
  };
}
