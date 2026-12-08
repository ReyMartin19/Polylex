import type { LanguageKind, LanguageWithMeaningCount } from "../types/models";

export interface LanguageGroup {
  kind: LanguageKind;
  label: string;
  languages: LanguageWithMeaningCount[];
}

const GROUP_ORDER: LanguageKind[] = ["language", "framework", "tool"];

const GROUP_LABELS: Record<LanguageKind, string> = {
  language: "Languages",
  framework: "Frameworks",
  tool: "Tools",
};

/**
 * Splits an already-sorted language list into the three command categories.
 * Empty groups are skipped so the UI never renders a heading with nothing
 * under it.
 */
export function groupLanguages(
  languages: LanguageWithMeaningCount[],
): LanguageGroup[] {
  return GROUP_ORDER.map((kind) => ({
    kind,
    label: GROUP_LABELS[kind],
    languages: languages.filter((language) => language.kind === kind),
  })).filter((group) => group.languages.length > 0);
}
