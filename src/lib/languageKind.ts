import type { LanguageKind } from "../types/models";

/**
 * The database stores tools as kind 'framework' with is_tool = 1 because
 * SQLite cannot alter the original kind CHECK constraint. These two helpers
 * are the only place that translation happens.
 */
export type LanguageKindColumn = "language" | "framework";

export function languageKindFromRow(
  kind: LanguageKindColumn,
  isTool: number | boolean | null | undefined,
): LanguageKind {
  return isTool ? "tool" : kind;
}

export function languageKindToColumns(kind: LanguageKind): {
  kind: LanguageKindColumn;
  isTool: 0 | 1;
} {
  return kind === "tool"
    ? { kind: "framework", isTool: 1 }
    : { kind, isTool: 0 };
}
