/**
 * Preset colors offered by the "Create a language or framework" dialog.
 * These are data values (stored in the database), not component design colors.
 */
export interface LanguageColorOption {
  name: string;
  hex: string;
}

export const LANGUAGE_COLOR_OPTIONS: LanguageColorOption[] = [
  { name: "Sky blue", hex: "#9EC8FF" },
  { name: "Honey", hex: "#F5D480" },
  { name: "Lavender", hex: "#D3B9FF" },
  { name: "Peach", hex: "#FFA986" },
  { name: "Sea glass", hex: "#68D8BF" },
  { name: "Mint", hex: "#8DE2AE" },
];
