/**
 * Formats the two usage counts shared by the language delete guard and the
 * edit dialog hint. Zero parts are omitted so the sentence stays readable.
 */
export function formatUsageCounts(meaningCount: number, commandCount: number): string {
  const parts: string[] = [];

  if (meaningCount > 0) {
    parts.push(`${meaningCount} meaning${meaningCount === 1 ? "" : "s"}`);
  }
  if (commandCount > 0) {
    parts.push(`${commandCount} command${commandCount === 1 ? "" : "s"}`);
  }

  return parts.join(" and ");
}

export function languageUsageHint(
  meaningCount: number,
  commandCount: number,
): string | null {
  const counts = formatUsageCounts(meaningCount, commandCount);
  if (!counts) {
    return null;
  }
  return `Used by ${counts}. Change or remove them first.`;
}
