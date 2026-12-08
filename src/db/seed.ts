import { getDatabase, runInTransaction } from "./client";
import { commandsRepository } from "./repositories/commands";
import { buildCreateWordStatements } from "./repositories/words";
import { LANGUAGE_COLOR_OPTIONS } from "../lib/languagePalette";
import type {
  LanguageKind,
  MeaningRelation,
  SaveMeaningInput,
  SaveWordInput,
  SqlStatement,
  WordKind,
} from "../types/models";

interface SeedLanguage {
  name: string;
  color: string;
  kind: LanguageKind;
  sortOrder: number;
}

interface SeedMeaning
  extends Omit<SaveMeaningInput, "languageId" | "links"> {
  language: string;
  links?: { language: string; relation: MeaningRelation; note?: string }[];
}

interface SeedWord {
  text: string;
  kind: WordKind;
  meanings: SeedMeaning[];
}

interface SeedCommand {
  title: string;
  language: string;
  description?: string;
  tags: string[];
  steps: { command: string; note?: string }[];
}

// The starter languages always exist after the first-launch migration, but the
// seed still creates any missing language before attaching sample meanings.
// Colors are the dark-theme values from the design. The UI derives the
// light-theme variant through themedLanguageColor().
const LANGUAGES: SeedLanguage[] = [
  { name: "Python", color: "#9EC8FF", kind: "language", sortOrder: 10 },
  { name: "JavaScript", color: "#F5D480", kind: "language", sortOrder: 20 },
  { name: "PHP", color: "#D3B9FF", kind: "language", sortOrder: 30 },
  { name: "Rust", color: "#FFA986", kind: "language", sortOrder: 40 },
  { name: "TypeScript", color: "#85DAF2", kind: "language", sortOrder: 50 },
  { name: "Vue", color: "#8DE2AE", kind: "framework", sortOrder: 60 },
];

const L = {
  python: "Python",
  javascript: "JavaScript",
  php: "PHP",
  rust: "Rust",
  typescript: "TypeScript",
  vue: "Vue",
} as const;

const WORDS: SeedWord[] = [
  {
    text: "in",
    kind: "Keyword",
    meanings: [
      {
        language: L.python,
        title: "Membership test",
        description:
          "Tests whether a value is present in a sequence or set. In a dictionary, it tests keys.",
        example: '3 in [1, 2, 3]\n"id" in {"id": 7}',
        gotcha: "Lists check values; dictionaries check keys.",
        tags: ["membership"],
        links: [
          {
            language: L.javascript,
            relation: "confused_with",
            note: "Python checks membership. JavaScript checks property keys.",
          },
        ],
      },
      {
        language: L.javascript,
        title: "Property existence",
        description:
          "Tests whether a property key exists on an object or its prototype chain.",
        example: '"id" in { id: 7 }\n0 in [42]',
        gotcha:
          "Arrays check indices, not values. Use includes() for values.",
        tags: ["objects"],
      },
    ],
  },
  {
    text: "::",
    kind: "Operator",
    meanings: [
      {
        language: L.php,
        title: "Static and class access",
        description:
          "The scope resolution operator accesses static members, class constants, and parent-class members.",
        example: 'class User {\n  public const ROLE = "admin";\n}\necho User::ROLE;',
        gotcha:
          "Use -> for instance members and :: for static or class-level members.",
        tags: ["scope", "paths"],
      },
      {
        language: L.rust,
        title: "Path separator",
        description:
          "Separates segments of a path, including modules, associated functions, constants, and enum variants.",
        example: 'let value = String::from("hello");\nlet item = Option::Some(value);',
        gotcha: "Rust uses :: for paths; method calls use a dot, as in value.len().",
        tags: ["paths"],
      },
    ],
  },
  {
    text: "$",
    kind: "Symbol",
    meanings: [
      {
        language: L.php,
        title: "Variable prefix",
        description:
          "Prefixes every PHP variable name; the dollar sign is part of the variable syntax.",
        example: "$count = 3;\necho $count;",
        gotcha:
          "The $ is not an operator. $$name is a variable variable, which reads the name stored in $name.",
        tags: ["scope"],
      },
      {
        language: L.javascript,
        title: "Template interpolation",
        description:
          "Inside a template literal, ${expression} embeds the expression's value into the resulting string.",
        example: 'const name = "Ada";\nconsole.log(`Hello, ${name}!`);',
        gotcha:
          "Dollar signs in ordinary quoted strings are literal; interpolation only happens inside backticks.",
        tags: ["strings"],
      },
    ],
  },
  {
    text: "static",
    kind: "Keyword",
    meanings: [
      {
        language: L.php,
        title: "Class-level member",
        description:
          "Declares a property or method that belongs to the class, not an instance.",
        example: "public static int $count = 0;",
        tags: ["classes"],
      },
      {
        language: L.rust,
        title: "Program lifetime",
        description:
          "Declares a static item that lives for the entire program.",
        example: 'static NAME: &str = "Polylex";',
        tags: ["lifetime"],
      },
      {
        language: L.typescript,
        title: "Class-level member",
        description:
          "Declares a member accessed through the class, not an instance.",
        example: "static count = 0;",
        tags: ["classes"],
      },
    ],
  },
  {
    text: "=>",
    kind: "Operator",
    meanings: [
      {
        language: L.javascript,
        title: "Arrow function",
        description: "Defines a function expression with lexical this.",
        example: "const double = x => x * 2;",
        tags: ["functions"],
      },
      {
        language: L.typescript,
        title: "Function type",
        description: "Separates parameter types from the return type.",
        example: "type Map = (x: number) => number;",
        tags: ["types"],
      },
      {
        language: L.php,
        title: "Array key/value pair",
        description:
          "Separates an explicit key from its value in an array literal.",
        example: '$labels = ["id" => 7];',
        tags: ["arrays"],
      },
      {
        language: L.rust,
        title: "Match arm",
        description:
          "Separates a match pattern from its result expression.",
        example: '0 => "zero",',
        tags: ["patterns"],
      },
    ],
  },
  {
    text: "v-model",
    kind: "Directive",
    meanings: [
      {
        language: L.vue,
        // The phase 3 acceptance check searches "in" with the Vue filter and
        // expects the language-empty state. Search covers meaning titles and
        // descriptions, so this copy deliberately avoids the "in" substring.
        title: "Two-way value sync",
        description:
          "Keeps a form control or component value synced both ways: user edits update state, and state edits update the control.",
        example:
          '<script setup>\nimport { ref } from "vue";\nconst name = ref("");\n</script>\n\n<input v-model="name" />',
        gotcha:
          "v-model is shorthand for a value prop plus an update event. Custom components must define both.",
        tags: ["binding"],
      },
    ],
  },
];

// Frameworks required by the sample commands. Vue normally arrives with the
// starter languages; the other three are added on first command seed.
const COMMAND_LANGUAGES: { name: string; sortOrder: number }[] = [
  { name: "Vue", sortOrder: 60 },
  { name: "Laravel", sortOrder: 70 },
  { name: "Flutter", sortOrder: 80 },
  { name: "Tauri", sortOrder: 90 },
];

// Tools are stored as kind 'framework' with is_tool = 1 because SQLite cannot
// alter the original kind CHECK constraint.
const COMMAND_TOOLS: { name: string; color: string; sortOrder: number }[] = [
  { name: "Windows", color: "#68D8BF", sortOrder: 100 },
  { name: "Networking", color: "#F5D480", sortOrder: 101 },
];

const COMMANDS: SeedCommand[] = [
  {
    title: "Run a Laravel project",
    language: "Laravel",
    description: "First-time setup after cloning",
    tags: ["setup"],
    steps: [
      { command: "composer install" },
      { command: "cp .env.example .env", note: "First time only" },
      { command: "php artisan key:generate" },
      { command: "php artisan migrate" },
      { command: "composer run dev" },
    ],
  },
  {
    title: "Start the dev server",
    language: "Vue",
    tags: ["dev"],
    steps: [{ command: "npm run dev" }],
  },
  {
    title: "Create a database migration",
    language: "Laravel",
    tags: ["database"],
    steps: [
      { command: "php artisan make:migration create_posts_table" },
      { command: "php artisan migrate" },
    ],
  },
  {
    title: "Build the desktop app",
    language: "Tauri",
    tags: ["build"],
    steps: [
      {
        command: "npm run tauri build",
        note: "The installer ends up in src-tauri\\target\\release\\bundle",
      },
    ],
  },
  {
    title: "Run a Flutter app",
    language: "Flutter",
    tags: ["dev"],
    steps: [{ command: "flutter pub get" }, { command: "flutter run" }],
  },
  {
    title: "Reset network connection",
    language: "Networking",
    tags: ["network"],
    steps: [
      { command: "ipconfig /release", note: "Run in Command Prompt" },
      { command: "ipconfig /renew" },
      { command: "ipconfig /flushdns" },
    ],
  },
  {
    title: "Check and repair Windows system files",
    language: "Windows",
    tags: ["windows", "diagnostics"],
    steps: [
      { command: "sfc /scannow", note: "Run as administrator" },
      {
        command: "DISM /Online /Cleanup-Image /RestoreHealth",
        note: "Run as administrator if sfc finds problems",
      },
    ],
  },
];

export interface SeedResult {
  seeded: boolean;
  reason?: string;
}

function languageIdFrom(
  idsByName: Map<string, number>,
  name: string,
): number {
  const id = idsByName.get(name.toLowerCase());
  if (id === undefined) {
    throw new Error(`Seed language "${name}" was not created.`);
  }
  return id;
}

async function seedWords(): Promise<void> {
  const database = await getDatabase();

  // The first-launch migration normally supplies these languages. This insert
  // covers a development database whose languages were removed and keeps the
  // seed usable on its own. INSERT OR IGNORE is safe because names are unique
  // case-insensitively.
  const languageStatements: SqlStatement[] = LANGUAGES.map((language) => ({
    sql: `INSERT OR IGNORE INTO languages (name, color, kind, sort_order)
          VALUES ($1, $2, $3, $4)`,
    values: [language.name, language.color, language.kind, language.sortOrder],
  }));
  await runInTransaction(languageStatements);

  const languageRows = await database.select<{ id: number; name: string }[]>(
    `SELECT id, name FROM languages`,
  );
  const idsByName = new Map(
    languageRows.map((language) => [language.name.toLowerCase(), language.id]),
  );

  const inputs: SaveWordInput[] = WORDS.map((word) => ({
    text: word.text,
    kind: word.kind,
    meanings: word.meanings.map((meaning) => ({
      languageId: languageIdFrom(idsByName, meaning.language),
      title: meaning.title,
      description: meaning.description,
      example: meaning.example,
      gotcha: meaning.gotcha,
      tags: meaning.tags,
      links: meaning.links?.map((link) => ({
        languageId: languageIdFrom(idsByName, link.language),
        relation: link.relation,
        note: link.note,
      })),
    })),
  }));

  const wordStatements = inputs.flatMap((word) => buildCreateWordStatements(word));
  await runInTransaction(wordStatements);
}

/**
 * Picks a preset color with the lowest current usage. This keeps the sample
 * frameworks visually distinct without hard-coding colors that the user may
 * already have assigned elsewhere.
 */
function createColorPicker(
  presetUsage: Map<string, number>,
): () => string {
  return () => {
    let selected = LANGUAGE_COLOR_OPTIONS[0].hex;
    let selectedCount = Number.POSITIVE_INFINITY;

    for (const option of LANGUAGE_COLOR_OPTIONS) {
      const key = option.hex.toUpperCase();
      const count = presetUsage.get(key) ?? 0;
      if (count < selectedCount) {
        selected = option.hex;
        selectedCount = count;
      }
    }

    const key = selected.toUpperCase();
    presetUsage.set(key, (presetUsage.get(key) ?? 0) + 1);
    return selected;
  };
}

async function seedCommands(): Promise<boolean> {
  const database = await getDatabase();
  const existing = await database.select<
    { id: number; name: string; color: string }[]
  >(`SELECT id, name, color FROM languages`);

  const existingNames = new Set(
    existing.map((language) => language.name.toLowerCase()),
  );
  const presetUsage = new Map<string, number>();
  for (const option of LANGUAGE_COLOR_OPTIONS) {
    presetUsage.set(option.hex.toUpperCase(), 0);
  }
  for (const language of existing) {
    const key = language.color.toUpperCase();
    if (presetUsage.has(key)) {
      presetUsage.set(key, (presetUsage.get(key) ?? 0) + 1);
    }
  }

  const nextColor = createColorPicker(presetUsage);
  const languageStatements: SqlStatement[] = [];
  for (const language of COMMAND_LANGUAGES) {
    if (existingNames.has(language.name.toLowerCase())) {
      continue;
    }
    languageStatements.push({
      sql: `INSERT OR IGNORE INTO languages (name, color, kind, sort_order, is_tool)
            VALUES ($1, $2, 'framework', $3, 0)`,
      values: [language.name, nextColor(), language.sortOrder],
    });
  }
  for (const tool of COMMAND_TOOLS) {
    if (existingNames.has(tool.name.toLowerCase())) {
      continue;
    }
    languageStatements.push({
      sql: `INSERT OR IGNORE INTO languages (name, color, kind, sort_order, is_tool)
            VALUES ($1, $2, 'framework', $3, 1)`,
      values: [tool.name, tool.color, tool.sortOrder],
    });
  }
  if (languageStatements.length > 0) {
    await runInTransaction(languageStatements);
  }

  const languageRows = await database.select<{ id: number; name: string }[]>(
    `SELECT id, name FROM languages`,
  );
  const idsByName = new Map(
    languageRows.map((language) => [language.name.toLowerCase(), language.id]),
  );

  // Only add sample commands that are missing, so an existing development
  // database picks up new samples without duplicating or changing user data.
  const commandRows = await database.select<{ title: string }[]>(
    `SELECT title FROM commands`,
  );
  const existingTitles = new Set(
    commandRows.map((command) => command.title.toLowerCase()),
  );

  let created = false;
  for (const command of COMMANDS) {
    if (existingTitles.has(command.title.toLowerCase())) {
      continue;
    }
    await commandsRepository.create({
      title: command.title,
      languageId: languageIdFrom(idsByName, command.language),
      description: command.description ?? null,
      steps: command.steps,
      tags: command.tags,
    });
    created = true;
  }

  return created;
}

/**
 * Development-only seed. bootstrap.ts calls this only behind
 * `import.meta.env.DEV`, and this function also refuses to run in production.
 * Words are seeded once, while commands are seeded idempotently so an existing
 * development database receives newly added samples without duplicates.
 */
export async function seedDevelopmentData(): Promise<SeedResult> {
  if (!import.meta.env.DEV) {
    return { seeded: false, reason: "Seeding is disabled outside development." };
  }

  const database = await getDatabase();
  const counts = await database.select<{ word_count: number }[]>(
    `SELECT (SELECT COUNT(*) FROM words) AS word_count`,
  );
  const wordCount = Number(counts[0]?.word_count ?? 0);

  let seeded = false;
  if (wordCount === 0) {
    await seedWords();
    seeded = true;
  }
  if (await seedCommands()) {
    seeded = true;
  }

  if (!seeded) {
    return {
      seeded: false,
      reason: "Database already contains the development seed.",
    };
  }

  return { seeded: true };
}
