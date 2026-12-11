// Cases in the dark: everybody carries a light (a lantern, a glow stick) that lights the cells around them. `grid.lights =
// { radius }`; without the field nothing changes. A light reaches the cells at most `radius` steps away (diagonals count) and
// never crosses a wall: only the cells of the same room. Where two lights meet the cell is «purple»: a person stands in the
// purple when somebody else's light reaches them (their own light is the first of the two).
import { t } from "../i18n/i18n.js";
import { cellAt } from "./grid.js";

export const MIN_LIGHT_RADIUS = 1;
export const MAX_LIGHT_RADIUS = 3;

export const hasLights = (grid) => Number.isInteger(grid?.lights?.radius);
export const lightRadius = (grid) => (hasLights(grid) ? grid.lights.radius : 0);

// Does the light of whoever stands in `from` reach `to`? (Never their own cell: that is not somebody else's light.)
export function lightReaches(grid, from, to) {
  if (!hasLights(grid) || (from.row === to.row && from.col === to.col)) return false;
  if (Math.max(Math.abs(from.row - to.row), Math.abs(from.col - to.col)) > grid.lights.radius) return false;
  const zone = cellAt(grid, from.row, from.col)?.zoneId ?? null;
  return zone !== null && zone === (cellAt(grid, to.row, to.col)?.zoneId ?? null);
}

// The cells of the light of a person standing in `from`, their own cell included (what the board draws).
export function litCells(grid, from) {
  const out = [];
  if (!hasLights(grid)) return out;
  const radius = grid.lights.radius;
  for (let row = from.row - radius; row <= from.row + radius; row++)
    for (let col = from.col - radius; col <= from.col + radius; col++) {
      if (row < 0 || col < 0 || row >= grid.size.rows || col >= grid.size.cols) continue;
      if ((row === from.row && col === from.col) || lightReaches(grid, from, { row, col })) out.push({ row, col });
    }
  return out;
}

export function setLights(grid, radius) {
  if (Number.isInteger(radius) && radius >= MIN_LIGHT_RADIUS && radius <= MAX_LIGHT_RADIUS) grid.lights = { radius };
  else delete grid.lights;
}

export function lightProblems(grid) {
  if (grid?.lights === undefined) return [];
  const radius = grid.lights?.radius;
  if (Number.isInteger(radius) && radius >= MIN_LIGHT_RADIUS && radius <= MAX_LIGHT_RADIUS) return [];
  return [t("Le luci del caso non sono valide.")];
}
