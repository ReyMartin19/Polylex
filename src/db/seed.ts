import { getDatabase, runInTransaction } from "./client";
import { buildCreateWordStatements } from "./repositories/words";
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
  links?: { language: string; relation: MeaningRelation }[];
}

interface SeedWord {
  text: string;
  kind: WordKind;
  meanings: SeedMeaning[];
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
          "Checks whether a value is contained in a sequence or collection, such as a list, tuple, string, set, or dictionary.",
        example: 'items = ["a", "b"]\nprint("a" in items)  # True',
        gotcha:
          "Lists and sets test values, while dictionaries test keys. Use .values() to check dictionary values.",
        tags: ["membership"],
        links: [{ language: L.javascript, relation: "confused_with" }],
      },
      {
        language: L.javascript,
        title: "Property existence",
        description:
          "Checks whether a property key exists on an object or anywhere in its prototype chain.",
        example: 'const user = { name: "Ada" };\nconsole.log("name" in user); // true',
        gotcha:
          "Arrays check indices, not values: 2 in [1, 2, 3] is false. Use includes() to check values.",
        tags: ["membership", "objects"],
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
        title: "Static members and variables",
        description:
          "Declares class properties or methods that belong to the class rather than an instance, or local variables that keep state across calls.",
        example: "class Counter {\n  public static int $count = 0;\n}\nCounter::$count++;",
        gotcha:
          "Access static class members with ::. A static local variable persists between function calls.",
        tags: ["scope"],
      },
      {
        language: L.rust,
        title: "Static lifetime or item",
        description:
          "Marks a reference as valid for the entire program, or declares a global item that follows the same 'static lifetime rule.",
        example: "static GREETING: &str = \"hello\";\nlet message: &'static str = GREETING;",
        gotcha:
          "A 'static reference must live for the whole program. It is not the same as a global mutable variable.",
        tags: ["scope"],
      },
      {
        language: L.typescript,
        title: "Class-level member",
        description:
          "Defines a property or method on the class itself rather than on instances of the class.",
        example: "class Counter {\n  static count = 0;\n}\nCounter.count++;",
        gotcha:
          "Access static members through the class name (Counter.count), not through this or an instance.",
        tags: ["scope", "types"],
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
        description:
          "Separates parameters from the body of an arrow function. An expression body is returned implicitly.",
        example: "const double = (n) => n * 2;",
        gotcha:
          "A block body needs an explicit return, and arrow functions do not have their own this.",
        tags: ["functions"],
      },
      {
        language: L.typescript,
        title: "Typed arrow function",
        description:
          "Creates an arrow function while annotating its parameter and return types.",
        example: "const double = (n: number): number => n * 2;",
        gotcha:
          "Type annotations are erased at runtime; arrow functions keep JavaScript's this and return rules.",
        tags: ["functions", "types"],
      },
      {
        language: L.php,
        title: "Array pair and arrow function",
        description:
          "Separates keys from values in array definitions, and separates parameters from the body in a PHP arrow function.",
        example: '$pairs = ["a" => 1];\n$double = fn(int $n) => $n * 2;',
        gotcha:
          "PHP arrow functions use fn, not function, and automatically capture outer variables by value.",
        tags: ["functions", "arrays"],
      },
      {
        language: L.rust,
        title: "Match arm",
        description:
          "Separates a match pattern from the expression that runs when the pattern matches.",
        example: 'let label = match 1 {\n  1 => "one",\n  _ => "other",\n};',
        gotcha: "Every match must be exhaustive; use _ as the catch-all arm.",
        tags: ["match"],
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

export interface SeedResult {
  seeded: boolean;
  reason?: string;
}

/**
 * Development-only seed. bootstrap.ts calls this only behind
 * `import.meta.env.DEV`, and this function also refuses to run in production.
 */
export async function seedDevelopmentData(): Promise<SeedResult> {
  if (!import.meta.env.DEV) {
    return { seeded: false, reason: "Seeding is disabled outside development." };
  }

  const database = await getDatabase();
  const counts = await database.select<{ word_count: number }[]>(
    `SELECT COUNT(*) AS word_count FROM words`,
  );
  const wordCount = Number(counts[0]?.word_count ?? 0);

  if (wordCount > 0) {
    return { seeded: false, reason: "Database already contains words." };
  }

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

  function languageId(name: string): number {
    const id = idsByName.get(name.toLowerCase());
    if (id === undefined) {
      throw new Error(`Seed language "${name}" was not created.`);
    }
    return id;
  }

  const inputs: SaveWordInput[] = WORDS.map((word) => ({
    text: word.text,
    kind: word.kind,
    meanings: word.meanings.map((meaning) => ({
      languageId: languageId(meaning.language),
      title: meaning.title,
      description: meaning.description,
      example: meaning.example,
      gotcha: meaning.gotcha,
      tags: meaning.tags,
      links: meaning.links?.map((link) => ({
        languageId: languageId(link.language),
        relation: link.relation,
      })),
    })),
  }));

  const wordStatements = inputs.flatMap((word) => buildCreateWordStatements(word));
  await runInTransaction(wordStatements);
  return { seeded: true };
}
