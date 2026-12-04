import hljs from "highlight.js/lib/core";
import python from "highlight.js/lib/languages/python";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import php from "highlight.js/lib/languages/php";
import rust from "highlight.js/lib/languages/rust";
import xml from "highlight.js/lib/languages/xml";

hljs.registerLanguage("python", python);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("php", php);
hljs.registerLanguage("rust", rust);
hljs.registerLanguage("xml", xml);

const LANGUAGE_MAP: Record<string, string> = {
  python: "python",
  javascript: "javascript",
  typescript: "typescript",
  php: "php",
  rust: "rust",
  vue: "xml",
};

export interface HighlightResult {
  html: string;
  highlighted: boolean;
}

/**
 * Highlights a code snippet offline using highlight.js core. Unknown languages
 * fall back to plain escaped rendering in the template.
 */
export function highlightCode(code: string, languageName: string): HighlightResult {
  const registered = LANGUAGE_MAP[languageName.trim().toLowerCase()];
  if (!registered) {
    return { html: "", highlighted: false };
  }

  return {
    html: hljs.highlight(code, { language: registered, ignoreIllegals: true }).value,
    highlighted: true,
  };
}
