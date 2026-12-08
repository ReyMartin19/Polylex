export type LanguageKind = "language" | "framework" | "tool";

export type WordKind = "Keyword" | "Operator" | "Symbol" | "Function" | "Directive";

export type MeaningRelation = "confused_with" | "similar_to";

export type Theme = "dark" | "light";

export interface Language {
  id: number;
  name: string;
  /** Six-digit hex color, including the leading #. */
  color: string;
  kind: LanguageKind;
  sortOrder: number;
  createdAt: string;
}

export interface LanguageWithMeaningCount extends Language {
  meaningCount: number;
  commandCount: number;
}

export interface WordLanguage {
  id: number;
  name: string;
  color: string;
  kind: LanguageKind;
}

export interface WordSummary {
  id: number;
  text: string;
  kind: WordKind;
  languages: WordLanguage[];
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: number;
  name: string;
}

export interface LinkedMeaning {
  id: number;
  wordId: number;
  wordText: string;
  title: string;
  languageId: number;
  languageName: string;
  languageColor: string;
  languageKind: LanguageKind;
}

export interface MeaningLink {
  id: number;
  relation: MeaningRelation;
  note: string | null;
  /** The meaning on the other end of this symmetric link. */
  otherMeaning: LinkedMeaning;
}

export interface WordLink {
  id: number;
  relation: MeaningRelation;
  note: string | null;
  meaningA: LinkedMeaning;
  meaningB: LinkedMeaning;
}

export interface Meaning {
  id: number;
  wordId: number;
  languageId: number;
  title: string;
  description: string;
  example: string;
  gotcha: string | null;
  createdAt: string;
  updatedAt: string;
  tags: Tag[];
  links: MeaningLink[];
}

export interface WordDetail {
  id: number;
  text: string;
  kind: WordKind;
  createdAt: string;
  updatedAt: string;
  meanings: Meaning[];
  links: WordLink[];
}

export interface WordFilters {
  /** Case-insensitive substring over the word text and meaning title/description. */
  search?: string;
  languageId?: number;
}

export interface CommandLanguage {
  id: number;
  name: string;
  color: string;
  kind: LanguageKind;
}

export interface CommandSummary {
  id: number;
  title: string;
  language: CommandLanguage | null;
  stepCount: number;
  firstCommand: string | null;
  tags: Tag[];
}

export interface CommandStep {
  id: number;
  position: number;
  command: string;
  note: string | null;
}

export interface CommandDetail {
  id: number;
  title: string;
  language: CommandLanguage | null;
  description: string | null;
  steps: CommandStep[];
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
}

export interface CommandFilters {
  /** Case-insensitive substring over the title, description, tags, steps, and framework. */
  search?: string;
  languageId?: number;
}

export interface SaveCommandStepInput {
  command: string;
  note?: string | null;
}

export interface CreateCommandInput {
  title: string;
  languageId?: number | null;
  description?: string | null;
  steps: SaveCommandStepInput[];
  tags?: string[];
}

export interface UpdateCommandInput {
  title?: string;
  languageId?: number | null;
  description?: string | null;
  steps?: SaveCommandStepInput[];
  tags?: string[];
}

export interface CreateLanguageInput {
  name: string;
  color: string;
  kind: LanguageKind;
  sortOrder?: number;
}

export interface UpdateLanguageInput {
  name?: string;
  color?: string;
  kind?: LanguageKind;
  sortOrder?: number;
}

export interface CreateWordInput {
  text: string;
  kind: WordKind;
}

export interface UpdateWordInput {
  text?: string;
  kind?: WordKind;
}

export interface CreateMeaningInput {
  languageId: number;
  title: string;
  description: string;
  example: string;
  gotcha?: string | null;
  tags?: string[];
}

export interface UpdateMeaningInput {
  languageId?: number;
  title?: string;
  description?: string;
  example?: string;
  gotcha?: string | null;
  tags?: string[];
}

/**
 * A link from a saved or new meaning to another saved meaning.
 *
 * `targetMeaningId` is the normal editor path and may point at any saved
 * meaning, including one in another word. `languageId` remains supported for
 * seed data and describes a target meaning in the same word.
 */
export interface SaveMeaningLinkInput {
  targetMeaningId?: number;
  languageId?: number;
  relation: MeaningRelation;
  note?: string | null;
}

export interface SaveMeaningInput {
  /** Existing meaning id when editing; omit to create a new meaning. */
  id?: number;
  languageId: number;
  title: string;
  description: string;
  example: string;
  gotcha?: string | null;
  tags?: string[];
  links?: SaveMeaningLinkInput[];
}

export interface SaveWordInput {
  text: string;
  kind: WordKind;
  meanings: SaveMeaningInput[];
}

export interface AddMeaningLinkInput {
  meaningAId: number;
  meaningBId: number;
  relation: MeaningRelation;
  note?: string | null;
}

export type SqlValue = string | number | null;

export interface SqlStatement {
  sql: string;
  values?: SqlValue[];
}

export interface SqlStatementResult {
  rowsAffected: number;
  lastInsertId: number | null;
}
