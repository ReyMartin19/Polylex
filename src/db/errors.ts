import { formatUsageCounts } from "../lib/languageUsage";

export class RepositoryError extends Error {
  readonly detail?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "RepositoryError";
    this.detail = cause;
  }
}

export class NotFoundError extends RepositoryError {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends RepositoryError {
  constructor(message: string, cause?: unknown) {
    super(message, cause);
    this.name = "ConflictError";
  }
}

export class ValidationError extends RepositoryError {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class DuplicateWordError extends RepositoryError {
  readonly wordText: string;

  constructor(wordText: string) {
    super(`\u201C${wordText}\u201D is already in your library.`);
    this.name = "DuplicateWordError";
    this.wordText = wordText;
  }
}

export class LanguageInUseError extends RepositoryError {
  readonly languageId: number;
  readonly meaningCount: number;
  readonly commandCount: number;

  constructor(languageId: number, meaningCount: number, commandCount: number) {
    super(
      `Cannot delete language #${languageId}: used by ${formatUsageCounts(
        meaningCount,
        commandCount,
      )}. Change or remove them first.`,
    );
    this.name = "LanguageInUseError";
    this.languageId = languageId;
    this.meaningCount = meaningCount;
    this.commandCount = commandCount;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unknown database error";
}

/**
 * Converts tauri-plugin-sql's string errors into repository errors with
 * messages that are useful to the UI layer.
 */
export function translateDatabaseError(error: unknown, fallback: string): RepositoryError {
  if (error instanceof RepositoryError) {
    return error;
  }

  const message = errorMessage(error);
  const lower = message.toLowerCase();

  if (lower.includes("unique constraint failed")) {
    return new ConflictError(`${fallback}: that value already exists.`, error);
  }
  if (lower.includes("foreign key constraint failed")) {
    return new ConflictError(
      `${fallback}: a referenced record is missing or still in use.`,
      error,
    );
  }
  if (lower.includes("check constraint failed")) {
    return new ValidationError(`${fallback}: a database constraint was not satisfied.`);
  }
  if (lower.includes("not null constraint failed")) {
    return new ValidationError(`${fallback}: a required value is missing.`);
  }

  return new RepositoryError(`${fallback}: ${message}`, error);
}
