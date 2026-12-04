import type { Theme } from "../types/models";

const WHITE = "#ffffff";

/**
 * Exact light-theme colors for the six seeded languages. The database stores
 * the dark-theme value, so this map is keyed by that value.
 */
const SEEDED_LIGHT_COLORS: Record<string, string> = {
  "#9ec8ff": "#245a94",
  "#f5d480": "#755508",
  "#d3b9ff": "#6544a0",
  "#ffa986": "#943e26",
  "#85daf2": "#14627e",
  "#8de2ae": "#216a45",
};

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function normalizeHex(value: string): string | null {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  return match ? `#${match[1].toLowerCase()}` : null;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.slice(1);
  return [
    Number.parseInt(normalized.slice(0, 2), 16) / 255,
    Number.parseInt(normalized.slice(2, 4), 16) / 255,
    Number.parseInt(normalized.slice(4, 6), 16) / 255,
  ];
}

function rgbToHsl(red: number, green: number, blue: number): Hsl {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return { h: 0, s: 0, l: lightness };
  }

  const saturation =
    lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);

  let hue: number;
  if (max === red) {
    hue = (green - blue) / delta + (green < blue ? 6 : 0);
  } else if (max === green) {
    hue = (blue - red) / delta + 2;
  } else {
    hue = (red - green) / delta + 4;
  }

  return { h: hue / 6, s: saturation, l: lightness };
}

function hueToRgb(p: number, q: number, t: number): number {
  let value = t;
  if (value < 0) value += 1;
  if (value > 1) value -= 1;
  if (value < 1 / 6) return p + (q - p) * 6 * value;
  if (value < 1 / 2) return q;
  if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
  return p;
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  let red: number;
  let green: number;
  let blue: number;

  if (saturation === 0) {
    red = lightness;
    green = lightness;
    blue = lightness;
  } else {
    const q =
      lightness < 0.5
        ? lightness * (1 + saturation)
        : lightness + saturation - lightness * saturation;
    const p = 2 * lightness - q;
    red = hueToRgb(p, q, hue + 1 / 3);
    green = hueToRgb(p, q, hue);
    blue = hueToRgb(p, q, hue - 1 / 3);
  }

  const channel = (value: number): string =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");

  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

function relativeLuminance(hex: string): number {
  const channels = hexToRgb(hex).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function darkenForLightTheme(hex: string): string {
  if (contrastRatio(hex, WHITE) >= 4.5) {
    return hex;
  }

  const [red, green, blue] = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(red, green, blue);
  let lightness = l;

  while (lightness > 0) {
    lightness = Math.max(0, Math.round((lightness - 0.01) * 1000) / 1000);
    const candidate = hslToHex(h, s, lightness);
    if (contrastRatio(candidate, WHITE) >= 4.5) {
      return candidate;
    }
  }

  return "#000000";
}

/**
 * Returns the language color for the active theme.
 *
 * Seeded languages use the exact light-theme values from the design. Unknown
 * colors are darkened in light theme until they reach 4.5:1 contrast on white.
 */
export function themedLanguageColor(hex: string, theme: Theme): string {
  const normalized = normalizeHex(hex);
  if (!normalized) {
    return hex;
  }

  if (theme === "dark") {
    return hex;
  }

  const seeded = SEEDED_LIGHT_COLORS[normalized];
  return seeded ?? darkenForLightTheme(normalized);
}
