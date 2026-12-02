// What a chess piece "sees" (hidden roles that are pieces, see model/roles.js).
//
// From the cell of a person with a piece role:
//   knight         the 8 cells a knight jumps to; nothing in between ever stops it
//   king           the 8 cells around it
//   pawn           the 2 diagonal cells in front of it (`facing` "north": the row above; "south": the row below)
//   bishop / rook / queen   along the diagonals / the rows and columns / both, cell after cell, up to the first thing that stops
//                  the sight: another PERSON or a piece of furniture nobody can stand on (a table, a shelf). The cell of
//                  that first obstacle IS seen; whatever lies behind it is not. Walls, doors, windows and blocked cells
//                  neither stop the sight nor are seen (a blocked cell is not part of the map).
// A person never sees themselves, and the sight never leaves the strip of the map it starts in (a wagon of the train, a floor
// of the skyscraper).
//
// The search places people one at a time, so a sight is often asked while somebody is not placed yet: each cell comes with
// `sure` (it is seen whoever is placed where) and `person` ("yes" / "no" / "maybe": a placed person stands there, nobody can,
// or an unplaced person might). The clues turn that into a lowest and a highest number (see solver/predicates/sight.js).

import { cellAt, isUsable, isOccupiable } from "./grid.js";
import { sectorIndexAt, hasSectors } from "./sectors.js";

const KNIGHT_STEPS = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];
const ORTHOGONAL = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const DIAGONAL = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

// The directions a sliding piece looks along (empty for the others).
export const SLIDING_DIRECTIONS = {
  rook: ORTHOGONAL,
  bishop: DIAGONAL,
  queen: [...ORTHOGONAL, ...DIAGONAL],
};

// Squares a piece reaches without sliding, as [row, col] steps from its own cell.
export function stepsOf(piece, facing) {
  if (piece === "knight") return KNIGHT_STEPS;
  if (piece === "king") return [...ORTHOGONAL, ...DIAGONAL];
  if (piece === "pawn") {
    const dr = facing === "south" ? 1 : -1;
    return [
      [dr, -1],
      [dr, 1],
    ];
  }
  return [];
}

// The cells a piece standing on `from` sees.
//   puzzle   the case (its grid)
//   pm       Map<characterId, {row, col}>: who is where so far
//   ownerId  the person who sees (never counted as seen)
// Returns [{ row, col, sure, person }] in no particular order, each cell once. A cell that is not part of the map (outside or
// blocked) is never in the list.
export function seenCells(puzzle, pm, ownerId, piece, facing, from) {
  const grid = puzzle.grid;
  const strip = hasSectors(grid) ? sectorIndexAt(grid, from.row, from.col) : -1;
  const onMap = (r, c) => isUsable(grid, r, c) && (strip < 0 || sectorIndexAt(grid, r, c) === strip);

  const placedAt = new Map(); // "r,c" -> true for the people (other than the owner) already placed
  let unplaced = 0;
  for (const c of puzzle.characters) {
    if (c.id === ownerId) continue;
    const pos = pm.get(c.id);
    if (pos) placedAt.set(`${pos.row},${pos.col}`, true);
    else unplaced++;
  }

  // "yes": a placed person; "maybe": somebody not placed yet could stand there (any cell a person can stand on, a rough but
  // never wrong guess: it ignores the rows and columns already taken); "no": nobody can.
  const personAt = (r, c) => {
    if (placedAt.has(`${r},${c}`)) return "yes";
    return unplaced > 0 && isOccupiable(grid, r, c) ? "maybe" : "no";
  };
  // What stops a sliding sight on a cell: a person for certain, a thing nobody stands on for certain, or possibly an
  // unplaced person.
  const stopAt = (r, c, person) => {
    if (person === "yes") return "sure";
    if (cellAt(grid, r, c)?.objectId && !isOccupiable(grid, r, c)) return "sure";
    return person === "maybe" ? "maybe" : null;
  };

  const out = [];
  const seen = new Set();
  const add = (r, c, sure, person) => {
    const key = `${r},${c}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ row: r, col: c, sure, person });
  };

  for (const [dr, dc] of stepsOf(piece, facing)) {
    const r = from.row + dr;
    const c = from.col + dc;
    if (onMap(r, c)) add(r, c, true, personAt(r, c));
  }

  for (const [dr, dc] of SLIDING_DIRECTIONS[piece] || []) {
    let sure = true;
    for (let r = from.row + dr, c = from.col + dc; cellAt(grid, r, c); r += dr, c += dc) {
      if (strip >= 0 && sectorIndexAt(grid, r, c) !== strip) break;
      if (!isUsable(grid, r, c)) continue; // not part of the map: the sight goes over it
      const person = personAt(r, c);
      add(r, c, sure, person);
      const stop = stopAt(r, c, person);
      if (stop === "sure") break;
      if (stop === "maybe") sure = false;
    }
  }
  return out;
}
