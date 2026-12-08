import { getDatabase, runInTransaction } from "../client";
import {
  NotFoundError,
  ValidationError,
  translateDatabaseError,
} from "../errors";
import {
  languageKindFromRow,
  type LanguageKindColumn,
} from "../../lib/languageKind";
import type {
  CommandDetail,
  CommandFilters,
  CommandLanguage,
  CommandStep,
  CommandSummary,
  CreateCommandInput,
  SaveCommandStepInput,
  SqlStatement,
  SqlValue,
  Tag,
  UpdateCommandInput,
} from "../../types/models";

interface CommandRow {
  id: number;
  title: string;
  description: string | null;
  language_id: number | null;
  language_name: string | null;
  language_color: string | null;
  language_kind: LanguageKindColumn | null;
  language_is_tool: number | null;
  created_at: string;
  updated_at: string;
}

interface CommandStepRow {
  id: number;
  position: number;
  command: string;
  note: string | null;
}

interface CommandStepStatRow {
  command_id: number;
  step_count: number;
  first_command: string | null;
}

interface CommandTagRow {
  command_id: number;
  id: number;
  name: string;
}

interface CommandSearchExpression {
  sql: string;
  order: string;
  values: string[];
}

interface NormalizedStep {
  command: string;
  note: string | null;
}

function assertId(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

/**
 * The single place where command search SQL is built. Search is a
 * case-insensitive substring match over the title, description, tag names,
 * every step command, and the framework name. Results are ranked so a title
 * match is always easier to find than a match that only occurs elsewhere.
 *
 * The expression expects the commands table to use the `c` alias and the
 * languages table to use the `l` alias.
 */
function buildCommandSearchExpression(
  search: string | undefined,
  parameterStart = 1,
): CommandSearchExpression | null {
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
      c.title COLLATE NOCASE = ${exactParameter}
      OR c.title COLLATE NOCASE LIKE ${prefixParameter} ESCAPE '\\'
      OR c.title COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\'
      OR c.description COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\'
      OR l.name COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM command_tags AS search_command_tags
        JOIN tags AS search_tags ON search_tags.id = search_command_tags.tag_id
        WHERE search_command_tags.command_id = c.id
          AND search_tags.name LIKE ${containsParameter} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM command_steps AS search_steps
        WHERE search_steps.command_id = c.id
          AND search_steps.command LIKE ${containsParameter} ESCAPE '\\'
      )
    )`,
    order: `CASE
              WHEN c.title COLLATE NOCASE = ${exactParameter} THEN 0
              WHEN c.title COLLATE NOCASE LIKE ${prefixParameter} ESCAPE '\\' THEN 1
              WHEN c.title COLLATE NOCASE LIKE ${containsParameter} ESCAPE '\\' THEN 2
              ELSE 3
            END,
            c.title COLLATE NOCASE ASC,
            c.id ASC`,
    values: [term, `${escaped}%`, `%${escaped}%`],
  };
}

function normalizeTitle(title: string): string {
  const normalized = title.trim();
  if (!normalized) {
    throw new ValidationError("Command title cannot be empty.");
  }
  if (normalized.length > 80) {
    throw new ValidationError("Command title must be 80 characters or fewer.");
  }
  return normalized;
}

function normalizeDescription(
  description: string | null | undefined,
): string | null {
  if (description === undefined || description === null) {
    return null;
  }
  const normalized = description.trim();
  if (!normalized) {
    return null;
  }
  if (normalized.length > 200) {
    throw new ValidationError("Command description must be 200 characters or fewer.");
  }
  return normalized;
}

function normalizeLanguageId(languageId: number | null | undefined): number | null {
  if (languageId === undefined || languageId === null) {
    return null;
  }
  assertId(languageId, "languageId");
  return languageId;
}

function normalizeSteps(steps: SaveCommandStepInput[]): NormalizedStep[] {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new ValidationError("A command needs at least one step.");
  }
  if (steps.length > 30) {
    throw new ValidationError("A command can have at most 30 steps.");
  }

  return steps.map((step, index) => {
    const label = `Step ${index + 1}`;
    const command = step.command.trim();
    if (!command) {
      throw new ValidationError(`${label} needs a command.`);
    }
    if (command.length > 500) {
      throw new ValidationError(`${label} command must be 500 characters or fewer.`);
    }

    const note = step.note?.trim() || null;
    if (note && note.length > 160) {
      throw new ValidationError(`${label} note must be 160 characters or fewer.`);
    }

    return { command, note };
  });
}

function normalizeCommandTags(tags: string[] | undefined): string[] {
  if (!tags) {
    return [];
  }

  const normalized = [
    ...new Set(
      tags
        .map((tag) => tag.trim().replace(/^#+/, "").trim().toLowerCase())
        .filter(Boolean),
    ),
  ];

  if (normalized.length > 10) {
    throw new ValidationError("A command can have at most 10 tags.");
  }

  for (const tag of normalized) {
    if (tag.length > 24) {
      throw new ValidationError(`Tag "${tag}" must be 24 characters or fewer.`);
    }
  }

  return normalized;
}

function mapLanguage(row: CommandRow): CommandLanguage | null {
  if (
    row.language_id === null ||
    row.language_name === null ||
    row.language_color === null ||
    row.language_kind === null ||
    row.language_is_tool === null
  ) {
    return null;
  }

  return {
    id: row.language_id,
    name: row.language_name,
    color: row.language_color,
    kind: languageKindFromRow(row.language_kind, row.language_is_tool),
  };
}

function mapStep(row: CommandStepRow): CommandStep {
  return {
    id: row.id,
    position: row.position,
    command: row.command,
    note: row.note,
  };
}

async function loadStepStats(
  commandIds: number[],
): Promise<Map<number, { stepCount: number; firstCommand: string | null }>> {
  const result = new Map<number, { stepCount: number; firstCommand: string | null }>();
  if (commandIds.length === 0) {
    return result;
  }

  const placeholders = commandIds.map((_, index) => `$${index + 1}`).join(", ");
  const database = await getDatabase();
  const rows = await database.select<CommandStepStatRow[]>(
    `SELECT
       steps.command_id,
       COUNT(*) AS step_count,
       (
         SELECT first_step.command
         FROM command_steps AS first_step
         WHERE first_step.command_id = steps.command_id
         ORDER BY first_step.position ASC
         LIMIT 1
       ) AS first_command
     FROM command_steps AS steps
     WHERE steps.command_id IN (${placeholders})
     GROUP BY steps.command_id`,
    commandIds,
  );

  for (const row of rows) {
    result.set(row.command_id, {
      stepCount: Number(row.step_count),
      firstCommand: row.first_command,
    });
  }
  return result;
}

async function loadTagsForCommands(
  commandIds: number[],
): Promise<Map<number, Tag[]>> {
  const result = new Map<number, Tag[]>();
  if (commandIds.length === 0) {
    return result;
  }

  const placeholders = commandIds.map((_, index) => `$${index + 1}`).join(", ");
  const database = await getDatabase();
  const rows = await database.select<CommandTagRow[]>(
    `SELECT ct.command_id, t.id, t.name
     FROM command_tags AS ct
     JOIN tags AS t ON t.id = ct.tag_id
     WHERE ct.command_id IN (${placeholders})
     ORDER BY t.name COLLATE NOCASE ASC`,
    commandIds,
  );

  for (const row of rows) {
    const tags = result.get(row.command_id) ?? [];
    tags.push({ id: row.id, name: row.name });
    result.set(row.command_id, tags);
  }
  return result;
}

async function getCommandRow(id: number): Promise<CommandRow> {
  const database = await getDatabase();
  const rows = await database.select<CommandRow[]>(
    `SELECT
       c.id,
       c.title,
       c.description,
       c.language_id,
       l.name AS language_name,
       l.color AS language_color,
       l.kind AS language_kind,
       l.is_tool AS language_is_tool,
       c.created_at,
       c.updated_at
     FROM commands AS c
     LEFT JOIN languages AS l ON l.id = c.language_id
     WHERE c.id = $1`,
    [id],
  );
  if (rows.length === 0) {
    throw new NotFoundError(`Command #${id} was not found.`);
  }
  return rows[0];
}

async function loadSteps(commandId: number): Promise<CommandStep[]> {
  const database = await getDatabase();
  const rows = await database.select<CommandStepRow[]>(
    `SELECT id, position, command, note
     FROM command_steps
     WHERE command_id = $1
     ORDER BY position ASC`,
    [commandId],
  );
  return rows.map(mapStep);
}

/** Appends tag upserts and command_tags links to a transaction. */
function appendTagLinkStatements(
  statements: SqlStatement[],
  tags: string[],
  target: { kind: "new" } | { kind: "id"; id: number },
): void {
  for (const tag of tags) {
    statements.push({
      sql: `INSERT OR IGNORE INTO tags (name) VALUES ($1)`,
      values: [tag],
    });

    if (target.kind === "new") {
      statements.push({
        sql: `INSERT OR IGNORE INTO command_tags (command_id, tag_id)
              SELECT (SELECT id FROM commands ORDER BY id DESC LIMIT 1), id
              FROM tags WHERE name = $1`,
        values: [tag],
      });
    } else {
      statements.push({
        sql: `INSERT OR IGNORE INTO command_tags (command_id, tag_id)
              SELECT $1, id FROM tags WHERE name = $2`,
        values: [target.id, tag],
      });
    }
  }
}

export const commandsRepository = {
  /**
   * Lists command summaries ordered by search rank (or alphabetically when
   * there is no query). Step counts, the first step, tags, and the framework
   * are loaded in batches so the main query stays a single statement.
   */
  async list(filters: CommandFilters = {}): Promise<CommandSummary[]> {
    const database = await getDatabase();
    const values: SqlValue[] = [];
    const conditions: string[] = [];

    const search = buildCommandSearchExpression(filters.search, values.length + 1);
    if (search) {
      conditions.push(search.sql);
      values.push(...search.values);
    }

    if (filters.languageId !== undefined) {
      assertId(filters.languageId, "languageId");
      values.push(filters.languageId);
      conditions.push(`c.language_id = $${values.length}`);
    }

    const orderBy = search ? search.order : `c.title COLLATE NOCASE ASC, c.id ASC`;

    try {
      const rows = await database.select<CommandRow[]>(
        `SELECT
           c.id,
           c.title,
           c.description,
           c.language_id,
           l.name AS language_name,
           l.color AS language_color,
           l.kind AS language_kind,
           l.is_tool AS language_is_tool,
           c.created_at,
           c.updated_at
         FROM commands AS c
         LEFT JOIN languages AS l ON l.id = c.language_id
         WHERE ${conditions.length > 0 ? conditions.join(" AND ") : "1 = 1"}
         ORDER BY ${orderBy}`,
        values,
      );

      const ids = rows.map((row) => row.id);
      const [stepStats, tagsByCommand] = await Promise.all([
        loadStepStats(ids),
        loadTagsForCommands(ids),
      ]);

      return rows.map((row) => {
        const stats = stepStats.get(row.id);
        return {
          id: row.id,
          title: row.title,
          language: mapLanguage(row),
          stepCount: stats?.stepCount ?? 0,
          firstCommand: stats?.firstCommand ?? null,
          tags: tagsByCommand.get(row.id) ?? [],
        };
      });
    } catch (error) {
      throw translateDatabaseError(error, "Could not list commands");
    }
  },

  /** Returns the full command with ordered steps, tags, and framework. */
  async get(id: number): Promise<CommandDetail | null> {
    assertId(id, "commandId");
    try {
      const database = await getDatabase();
      const rows = await database.select<CommandRow[]>(
        `SELECT
           c.id,
           c.title,
           c.description,
           c.language_id,
           l.name AS language_name,
           l.color AS language_color,
           l.kind AS language_kind,
           l.is_tool AS language_is_tool,
           c.created_at,
           c.updated_at
         FROM commands AS c
         LEFT JOIN languages AS l ON l.id = c.language_id
         WHERE c.id = $1`,
        [id],
      );

      if (rows.length === 0) {
        return null;
      }

      const row = rows[0];
      const [steps, tagsByCommand] = await Promise.all([
        loadSteps(id),
        loadTagsForCommands([id]),
      ]);

      return {
        id: row.id,
        title: row.title,
        language: mapLanguage(row),
        description: row.description,
        steps,
        tags: tagsByCommand.get(id) ?? [],
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    } catch (error) {
      throw translateDatabaseError(error, `Could not load command #${id}`);
    }
  },

  /**
   * Case-insensitive exact-title lookup for the editor's duplicate hint. A
   * command is a duplicate only when it also uses the same framework (or also
   * has no framework). `excludeId` keeps an edited command from matching
   * itself.
   */
  async findByTitle(
    title: string,
    languageId: number | null,
    excludeId?: number | null,
  ): Promise<{ id: number; title: string } | null> {
    const normalized = title.trim();
    if (!normalized) {
      return null;
    }

    const values: SqlValue[] = [normalized];
    const conditions = ["title = $1 COLLATE NOCASE"];

    if (languageId === null) {
      conditions.push("language_id IS NULL");
    } else {
      assertId(languageId, "languageId");
      values.push(languageId);
      conditions.push(`language_id = $${values.length}`);
    }

    if (excludeId !== undefined && excludeId !== null) {
      assertId(excludeId, "commandId");
      values.push(excludeId);
      conditions.push(`id <> $${values.length}`);
    }

    const database = await getDatabase();
    try {
      const rows = await database.select<{ id: number; title: string }[]>(
        `SELECT id, title
         FROM commands
         WHERE ${conditions.join(" AND ")}
         ORDER BY id ASC
         LIMIT 1`,
        values,
      );
      return rows[0] ?? null;
    } catch (error) {
      throw translateDatabaseError(
        error,
        `Could not look up command "${normalized}"`,
      );
    }
  },

  /**
   * Creates the command, its steps, and its tag links in one transaction.
   * The command insert runs first; the tag links reference it by the newest
   * id inside the same serialized SQLite transaction.
   */
  async create(input: CreateCommandInput): Promise<CommandDetail> {
    const title = normalizeTitle(input.title);
    const languageId = normalizeLanguageId(input.languageId);
    const description = normalizeDescription(input.description);
    const steps = normalizeSteps(input.steps);
    const tags = normalizeCommandTags(input.tags);

    const statements: SqlStatement[] = [
      {
        sql: `INSERT INTO commands (title, language_id, description)
              VALUES ($1, $2, $3)`,
        values: [title, languageId, description],
      },
    ];

    const commandReference = `(SELECT id FROM commands ORDER BY id DESC LIMIT 1)`;

    steps.forEach((step, index) => {
      statements.push({
        sql: `INSERT INTO command_steps (command_id, position, command, note)
              VALUES (${commandReference}, $1, $2, $3)`,
        values: [index + 1, step.command, step.note],
      });
    });

    appendTagLinkStatements(statements, tags, { kind: "new" });

    try {
      const results = await runInTransaction(statements);
      const commandId = results[0]?.lastInsertId;
      if (!commandId) {
        throw new Error("SQLite did not return the new command id.");
      }
      const created = await this.get(commandId);
      if (!created) {
        throw new Error("The new command could not be reloaded.");
      }
      return created;
    } catch (error) {
      throw translateDatabaseError(error, `Could not create command "${title}"`);
    }
  },

  /**
   * Updates the command and optionally replaces its steps and tag links in one
   * transaction. Omitted step or tag fields keep the existing data.
   */
  async update(id: number, input: UpdateCommandInput): Promise<CommandDetail> {
    assertId(id, "commandId");

    try {
      const current = await getCommandRow(id);
      const title =
        input.title === undefined ? current.title : normalizeTitle(input.title);
      const languageId =
        input.languageId === undefined
          ? current.language_id
          : normalizeLanguageId(input.languageId);
      const description =
        input.description === undefined
          ? current.description
          : normalizeDescription(input.description);

      const statements: SqlStatement[] = [
        {
          sql: `UPDATE commands
                SET title = $1,
                    language_id = $2,
                    description = $3,
                    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE id = $4`,
          values: [title, languageId, description, id],
        },
      ];

      if (input.steps !== undefined) {
        const steps = normalizeSteps(input.steps);
        statements.push({
          sql: `DELETE FROM command_steps WHERE command_id = $1`,
          values: [id],
        });
        steps.forEach((step, index) => {
          statements.push({
            sql: `INSERT INTO command_steps (command_id, position, command, note)
                  VALUES ($1, $2, $3, $4)`,
            values: [id, index + 1, step.command, step.note],
          });
        });
      }

      if (input.tags !== undefined) {
        const tags = normalizeCommandTags(input.tags);
        statements.push({
          sql: `DELETE FROM command_tags WHERE command_id = $1`,
          values: [id],
        });
        appendTagLinkStatements(statements, tags, { kind: "id", id });
      }

      await runInTransaction(statements);
      const updated = await this.get(id);
      if (!updated) {
        throw new NotFoundError(`Command #${id} was not found.`);
      }
      return updated;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not update command #${id}`);
    }
  },

  /**
   * Removes the command, its steps, and its tag links. Tag rows themselves are
   * left in place and remain available to other entries.
   */
  async delete(id: number): Promise<void> {
    assertId(id, "commandId");
    const database = await getDatabase();
    try {
      const result = await database.execute(`DELETE FROM commands WHERE id = $1`, [id]);
      if (result.rowsAffected === 0) {
        throw new NotFoundError(`Command #${id} was not found.`);
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw translateDatabaseError(error, `Could not delete command #${id}`);
    }
  },

  /** Number of commands per language id. Commands without a framework are omitted. */
  async countsByLanguage(): Promise<Map<number, number>> {
    const database = await getDatabase();
    const rows = await database.select<{ language_id: number; count: number }[]>(
      `SELECT language_id, COUNT(*) AS count
       FROM commands
       WHERE language_id IS NOT NULL
       GROUP BY language_id`,
    );
    const result = new Map<number, number>();
    for (const row of rows) {
      result.set(row.language_id, Number(row.count));
    }
    return result;
  },
};
