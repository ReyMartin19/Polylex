/**
 * Copies text through the webview clipboard API. Returns false instead of
 * throwing so callers can show an inline failure message.
 */
export async function writeTextToClipboard(text: string): Promise<boolean> {
  if (!text) {
    return false;
  }

  try {
    if (!navigator.clipboard?.writeText) {
      return false;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
