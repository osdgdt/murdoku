// Room colors for the paper-cut skin. The editor stores a pastel per room; on
// the board each one is shown as a light floor, as in a printed puzzle book, so
// that objects, notes and people stand out on it (styles/board.css).
// Unknown colors (hand-edited files, older cases) are derived: same hue,
// brought to the palette's saturation and lightness.
const PAPER_ROOMS = {
  "#f4c2c2": "#f7cbc3", // pink
  "#c2e0f4": "#c9ddf6", // blue
  "#c9f4c2": "#d2ebbd", // green
  "#f4ecc2": "#f9e79f", // yellow
  "#e0c2f4": "#e2d0f3", // lilac
  "#f4d3c2": "#fbd5a8", // peach
  "#c2f4e8": "#bde9dd", // mint
  "#e8e8e8": "#e4e0d7", // grey
};

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return [(h * 60 + 360) % 360, s, l];
}

function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function roomColor(stored) {
  const key = String(stored || "").toLowerCase();
  if (PAPER_ROOMS[key]) return PAPER_ROOMS[key];
  if (!/^#[0-9a-f]{6}$/.test(key)) return "#e4e0d7";
  const [h, s] = hexToHsl(key);
  return hslToHex(h, Math.min(0.72, Math.max(0.35, s * 0.7 + 0.2)), 0.85);
}
