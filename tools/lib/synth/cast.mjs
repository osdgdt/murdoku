// The people of a synthetic case and where they are: as many people as the map can hold (house rule: N people on an N×N map;
// a train or a building holds what its wagons or floors hold, capacityOf), one per row and per column (the lines of sectors.js),
// all on cells where a person can stand, and the victim in a room with exactly one other person, who is the murderer.
//
// The places come from a random maximum matching between the rows and the columns (the cells where one can stand are the edges),
// so a full placement is found whenever there is one; in a building the pillars are checked after, and another draw is tried.
const { addCharacter, setSolutionPlacement } = await import("../../../src/model/puzzle.js");
const { isOccupiable, cellAt } = await import("../../../src/model/grid.js");
const { capacityOf, lineKeyFns } = await import("../../../src/model/sectors.js");
const { SELECTABLE_CHARACTER_ICON_IDS } = await import("../../../src/model/icons.js");
const { validateSolution } = await import("../../../src/solver/validator.js");
import { castNames } from "./themes.mjs";
import { shuffle, pick } from "./map.mjs";

// `count` cells, no two on the same line, or null. Kuhn's algorithm on a shuffled graph (rows on one side, columns on the other).
function randomPlacement(grid, count, random) {
  const { rowKey, colKey, pillarKey } = lineKeyFns(grid);
  const byRow = new Map();
  for (let r = 0; r < grid.size.rows; r++) {
    for (let c = 0; c < grid.size.cols; c++) {
      if (!isOccupiable(grid, r, c) || !cellAt(grid, r, c).zoneId) continue;
      const rk = rowKey(r, c);
      if (!byRow.has(rk)) byRow.set(rk, []);
      byRow.get(rk).push({ r, c, ck: colKey(r, c) });
    }
  }
  const rows = shuffle([...byRow.keys()], random);
  for (const rk of rows) byRow.set(rk, shuffle(byRow.get(rk), random));
  const matchCol = new Map(); // column key -> { rk, cell }
  const tryRow = (rk, seen) => {
    for (const cell of byRow.get(rk)) {
      if (seen.has(cell.ck)) continue;
      seen.add(cell.ck);
      const holder = matchCol.get(cell.ck);
      if (!holder || tryRow(holder.rk, seen)) {
        matchCol.set(cell.ck, { rk, cell });
        return true;
      }
    }
    return false;
  };
  for (const rk of rows) tryRow(rk, new Set());
  let cells = [...matchCol.values()].map((m) => ({ row: m.cell.r, col: m.cell.c }));
  if (cells.length < count) return null;
  cells = shuffle(cells, random).slice(0, count);
  if (pillarKey) {
    const pillars = new Set(cells.map((p) => pillarKey(p.row, p.col)));
    if (pillars.size < cells.length) return null;
  }
  return cells;
}

// Adds the cast and the solution to `puzzle` (a map from map.mjs). Returns true, or false when no placement follows the rules.
export function castAndSolve(puzzle, themeId, random, { people = null, tries = 60 } = {}) {
  const grid = puzzle.grid;
  const count = people ?? capacityOf(grid);
  if (count < 3) return false;
  for (let attempt = 0; attempt < tries; attempt++) {
    const cells = randomPlacement(grid, count, random);
    if (!cells) continue;
    // the victim's room: one with exactly two people (the victim and the murderer)
    const byRoom = new Map();
    for (const p of cells) {
      const zoneId = cellAt(grid, p.row, p.col).zoneId;
      if (!byRoom.has(zoneId)) byRoom.set(zoneId, []);
      byRoom.get(zoneId).push(p);
    }
    const pairs = [...byRoom.values()].filter((list) => list.length === 2);
    if (pairs.length === 0) continue;
    const [victimCell, murdererCell] = shuffle(pick(pairs, random), random);
    const others = shuffle(
      cells.filter((p) => p !== victimCell),
      random
    );
    const genders = Array.from({ length: count - 1 }, () => (random() < 0.5 ? "female" : "male"));
    const names = castNames(themeId, genders, random() < 0.5 ? "female" : "male", random);
    const icons = shuffle(SELECTABLE_CHARACTER_ICON_IDS, random);
    const copy = JSON.parse(JSON.stringify(puzzle));
    names.suspects.forEach((s, i) => {
      const c = addCharacter(copy, s.name, icons[i % icons.length], false);
      c.gender = s.gender;
      const cell = others[i];
      setSolutionPlacement(copy, c.id, cell.row, cell.col);
    });
    const victim = addCharacter(copy, names.victim.name, "victim", true);
    victim.gender = names.victim.gender;
    setSolutionPlacement(copy, victim.id, victimCell.row, victimCell.col);
    // the rules of the map itself (the victim's room, the seals) must hold before any clue
    if (validateSolution({ ...copy, clues: [] }).valid === false) continue;
    if (!others.includes(murdererCell)) continue;
    Object.assign(puzzle, copy);
    return true;
  }
  return false;
}
