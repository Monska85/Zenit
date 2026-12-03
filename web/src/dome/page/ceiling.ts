// SPDX-License-Identifier: GPL-3.0-or-later

// The preview (docs/web/dome-generator-v1.md#preview): the ceiling as the dome lights it, 2 m above the LED, seen
// from below with north up and east on the left, drawn from the hole list alone.

import { MAX_ELEVATION, surfaceDistance } from "../geometry/dome";
import type { Hole } from "../holes/date";

const DEG = Math.PI / 180;
/** Ceiling height above the LED, meters. */
export const CEILING = 2.0;

export const COLORS = {
  ground: "#0b1633",
  star: "#fff1d0",
  figure: "#9fd4ff",
  planet: "#ffa94d",
  moon: "#cfe2ff",
  ring: "rgba(207, 226, 255, 0.35)",
  label: "#e8eefc",
};

/** One color per figure of a preset, light enough for the night-blue ground. */
const FIGURE_COLORS = [
  "#9fd4ff",
  "#ffd27f",
  "#b9f6a4",
  "#ffaad4",
  "#c8b6ff",
  "#7ff0e0",
  "#ffb38a",
  "#e6f58a",
  "#a8c7ff",
  "#f7a8a8",
];

/** Where a hole lights the ceiling, meters (x to the right of the picture, y up), and its spot's diameter in meters. */
export function spot(h: Pick<Hole, "alt" | "az" | "diam">): { x: number; y: number; d: number } {
  const rho = CEILING * Math.tan((90 - h.alt) * DEG);
  const d = (h.diam * ((CEILING * 1000) / Math.cos((90 - h.alt) * DEG))) / surfaceDistance(h.alt) / 1000;
  return { x: -rho * Math.sin(h.az * DEG), y: rho * Math.cos(h.az * DEG), d };
}

export interface CeilingLabels {
  north: string;
  south: string;
  east: string;
  west: string;
  /** The name of a planet, the Moon or a figure. */
  name: (key: string) => string;
}

/** Draws the ceiling on a square canvas of `size` CSS pixels. `side` is the square's side on the ceiling, meters. */
export function drawCeiling(
  ctx: CanvasRenderingContext2D,
  size: number,
  holes: readonly Hole[],
  options: { side: number; presetColors: boolean; figures: readonly string[]; labels: CeilingLabels },
): void {
  const scale = size / options.side;
  const c = size / 2;
  const px = (x: number): number => c + x * scale;
  const py = (y: number): number => c - y * scale;
  ctx.fillStyle = COLORS.ground;
  ctx.fillRect(0, 0, size, size);

  // The solid tip: no holes above 82 degrees, so the center stays dark
  const tip = CEILING * Math.tan((90 - MAX_ELEVATION) * DEG) * scale;
  ctx.strokeStyle = COLORS.ring;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.arc(c, c, tip, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.setLineDash([]);

  const figureColor = (figure: string): string => {
    const i = options.figures.indexOf(figure);
    return FIGURE_COLORS[(i < 0 ? 0 : i) % FIGURE_COLORS.length] as string;
  };
  const colorOf = (h: Hole): string => {
    if (h.type === "planet") return COLORS.planet;
    if (h.type === "moon") return COLORS.moon;
    if (h.figure === "") return COLORS.star;
    return options.presetColors ? figureColor(h.figure) : COLORS.figure;
  };
  const centers = new Map<string, { x: number; y: number; n: number }>();
  for (const h of holes) {
    const s = spot(h);
    ctx.fillStyle = colorOf(h);
    ctx.beginPath();
    ctx.arc(px(s.x), py(s.y), Math.max(0.75, (s.d * scale) / 2), 0, 2 * Math.PI);
    ctx.fill();
    if (h.figure !== "") {
      const m = centers.get(h.figure) ?? { x: 0, y: 0, n: 0 };
      centers.set(h.figure, { x: m.x + s.x, y: m.y + s.y, n: m.n + 1 });
    }
  }

  ctx.font = `${Math.max(11, Math.round(size / 40))}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // The planets and the Moon by name, just below their spot
  for (const h of holes) {
    if (h.type === "star") continue;
    const s = spot(h);
    ctx.fillStyle = colorOf(h);
    ctx.fillText(options.labels.name(h.name), px(s.x), py(s.y) + Math.max(10, (s.d * scale) / 2 + 9));
  }
  // The presets write each figure's name at the middle of its stars, as the published previews do
  if (options.presetColors) {
    for (const [figure, m] of centers) {
      ctx.fillStyle = figureColor(figure);
      ctx.fillText(options.labels.name(figure), px(m.x / m.n), py(m.y / m.n));
    }
  }
  // The four directions, at the edges
  ctx.fillStyle = COLORS.label;
  const edge = Math.max(12, size / 30);
  ctx.fillText(options.labels.north, c, edge);
  ctx.fillText(options.labels.south, c, size - edge);
  ctx.textAlign = "left";
  ctx.fillText(options.labels.east, edge / 2, c);
  ctx.textAlign = "right";
  ctx.fillText(options.labels.west, size - edge / 2, c);
}
