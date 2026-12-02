import { idsOf } from "../../model/targetSets.js";
import { rolePiece, roleFacing } from "../../model/roles.js";
import { seenCells } from "../../model/sight.js";
import { objectsAtCell } from "../../model/grid.js";
import { roleOfCharacter } from "./roles.js";
import { posOfCharacter, zoneAt, resolveTargetPositions } from "./helpers.js";

// Chess pieces (see model/roles.js `piece`, model/sight.js). A piece role is a hidden role, so the same contract holds: while
// the owner's role is not known (`puzzle.roleOf`) every predicate here answers `undefined`, never a guess.

// "<owner> è un <pezzo>": settled by the role alone.
function hasPiece({ ownerId, puzzle, params }) {
  return () => {
    const wanted = idsOf(params.piece);
    if (wanted.length === 0) return undefined;
    const role = roleOfCharacter(puzzle, ownerId);
    if (role === undefined) return undefined;
    return wanted.includes(rolePiece(puzzle, role));
  };
}

// What the owner sees, or why that is not known yet: { piece, cells } / false (the owner is not a piece: sees nothing, the
// clue is false) / undefined (the role or the place of the owner is not known yet).
function sightOf(puzzle, pm, ownerId) {
  const role = roleOfCharacter(puzzle, ownerId);
  if (role === undefined) return undefined;
  const piece = rolePiece(puzzle, role);
  if (!piece) return false;
  const from = posOfCharacter(pm, ownerId);
  if (!from) return undefined;
  return { piece, cells: seenCells(puzzle, pm, ownerId, piece, roleFacing(puzzle, role), from), from };
}

// The lowest and the highest number of people / objects / other rooms / free cells the owner can end up seeing, given who is
// placed where so far. They meet (and the clue is settled) once everybody is placed.
function bounds(puzzle, pm, ownerId, what, { cells, from }) {
  const unplaced = puzzle.characters.filter((c) => c.id !== ownerId && !pm.has(c.id)).length;
  let min = 0;
  let maxMaybe = 0; // cells that an unplaced person might stand on (at most `unplaced` of them will)
  let max = 0;
  if (what === "rooms") {
    const own = zoneAt(puzzle, from);
    const sure = new Set();
    const all = new Set();
    for (const c of cells) {
      const zone = zoneAt(puzzle, c);
      if (!zone || zone === own) continue;
      all.add(zone);
      if (c.sure) sure.add(zone);
    }
    return { min: sure.size, max: all.size };
  }
  for (const c of cells) {
    const things = objectsAtCell(puzzle.grid, c.row, c.col).length;
    if (what === "people") {
      if (c.person === "yes") {
        max++;
        if (c.sure) min++;
      } else if (c.person === "maybe") maxMaybe++;
    } else if (what === "objects") {
      max += things;
      if (c.sure) min += things;
    } else if (things === 0 && c.person !== "yes") {
      // a free cell: nothing on it and nobody (an unplaced person might still be there)
      max++;
      if (c.sure && c.person === "no") min++;
    }
  }
  if (what === "people") max += Math.min(maxMaybe, unplaced);
  return { min, max };
}

// «Vede esattamente / almeno / al massimo N …»
function seesCount({ ownerId, puzzle, params }) {
  return (pm) => {
    const { what, comparison, count } = params;
    if (!Number.isInteger(count) || count < 0) return undefined;
    const sight = sightOf(puzzle, pm, ownerId);
    if (sight === undefined || sight === false) return sight;
    const { min, max } = bounds(puzzle, pm, ownerId, what, sight);
    if (comparison === "atLeast") return min >= count ? true : max < count ? false : undefined;
    if (comparison === "atMost") return max <= count ? true : min > count ? false : undefined;
    if (count < min || count > max) return false;
    return min === max ? true : undefined;
  };
}

// «Vede <persona o oggetto>»: any of the targets is among the cells seen. Doors and windows are in a wall, not in a cell: they are
// never seen.
function seesTarget({ ownerId, puzzle, params }) {
  return (pm) => {
    if (idsOf(params.targetId).length === 0) return undefined;
    const sight = sightOf(puzzle, pm, ownerId);
    if (sight === undefined || sight === false) return sight;
    const positions = resolveTargetPositions(pm, puzzle, params.targetId);
    if (positions === null) return undefined; // a person not placed yet
    const seen = new Map(sight.cells.map((c) => [`${c.row},${c.col}`, c]));
    let possible = false;
    for (const p of positions) {
      if (p.edge || p.room) continue;
      const cell = seen.get(`${p.row},${p.col}`);
      if (!cell) continue;
      if (cell.sure) return true;
      possible = true;
    }
    // an unplaced person among the targets might still be seen
    const unknownPerson = idsOf(params.targetId).some((id) => puzzle.characters.some((c) => c.id === id) && !pm.has(id));
    return possible || unknownPerson ? undefined : false;
  };
}

export const builders = { hasPiece, seesCount, seesTarget };
