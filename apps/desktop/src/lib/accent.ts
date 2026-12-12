/** Turns one user-picked #rrggbb into the accent tokens the stylesheet uses. null = built-in cyan. */
const VARS = ["--accent", "--accent-strong", "--accent-fg", "--accent-soft"] as const;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mix = ([r, g, b]: number[], to: number, t: number) => `rgb(${[r, g, b].map((c) => Math.round(c + (to - c) * t)).join(" ")})`;

export function applyAccent(hex: string | null | undefined, light: boolean) {
  const root = document.documentElement.style;
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    VARS.forEach((v) => root.removeProperty(v));
    return;
  }
  const c = rgb(hex);
  const luminance = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  root.setProperty("--accent", hex);
  root.setProperty("--accent-strong", light ? mix(c, 0, 0.25) : mix(c, 255, 0.35));
  root.setProperty("--accent-fg", luminance > 0.55 ? "#04121a" : "#ffffff"); // readable text on accent buttons
  root.setProperty("--accent-soft", `rgb(${c.join(" ")} / ${light ? 0.1 : 0.14})`);
}

/** Accent presets; the first one is the built-in default. */
export const ACCENT_PRESETS = ["#22d3ee", "#60a5fa", "#a78bfa", "#f472b6", "#34d399", "#fbbf24"] as const;
