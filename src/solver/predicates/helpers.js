import { isAdjacent } from "../../util/geometry.js";
import { sameFloor } from "../../model/sectors.js";
import { joinedByWay } from "../../model/floors.js";
import { cornerCells, cellAt, edgeCells, isUsable, isOccupiable, objectsAtCell } from "../../model/grid.js";
import { isObjectTypeTarget, objectTypeIdsOf, isObjectTypeSeat, isObjectTypeMount, isEdgeObjectType } from "../../model/icons.js";
import { idsOf } from "../../model/targetSets.js";
import { isRoleTarget, parseRoleTarget } from "../../model/roleTargets.js";
import { buildPredicate } from "./index.js";

// A predicate is (placementMap, puzzle) -> true | false | undefined.
// undefined means "not enough information yet to decide" (used by the solver
// for partial-assignment pruning); solver treats undefined as "not violated yet".

// A count that is certainly at least `lo` and at most `hi` (Infinity: not known yet), against the clue's number: «esattamente»
// (the default), «almeno», «al massimo» or «un numero qualsiasi» (clues/shared.js withCompare). Decided as soon as it can be.
export function countVerdict(lo, hi, wanted, cmp) {
  if (cmp === "any") return true;
  if (cmp === "atLeast") return lo >= wanted ? true : hi < wanted ? false : undefined;
  if (cmp === "atMost") return hi <= wanted ? true : lo > wanted ? false : undefined;
  if (lo > wanted || hi < wanted) return false;
  return lo === hi ? lo === wanted : undefined;
}

export function posOfCharacter(placementMap, characterId) {
  return placementMap.get(characterId) || null;
}

// Where an object counts as being. Furniture is in its own cell. A door/window
// is a piece of a WALL, shared by the two cells it lies between (or one, on the
// border of the map): it counts as being in each of those cells that a person
// can stand in, so its positions are flagged `edge: true`. Always fresh objects —
// callers must never mutate the placement map's.
// An object on a crossing (`corner`) works the same way for its four cells; `sides` says where each lies from it, `group`
// that they are the four of one object.
export function objectPositions(puzzle, obj) {
  if (obj.corner === true) {
    return cornerCells(puzzle.grid, obj)
      .filter((c) => isUsable(puzzle.grid, c.row, c.col))
      .map((c) => ({
        row: c.row,
        col: c.col,
        corner: true,
        group: obj.id,
        sides: [c.row === obj.row ? "north" : "south", c.col === obj.col ? "west" : "east"],
      }));
  }
  if (!isEdgeObjectType(obj.typeId)) return [{ row: obj.row, col: obj.col }];
  return edgeCells(puzzle.grid, obj)
    .filter((c) => isUsable(puzzle.grid, c.row, c.col))
    .map((c) => ({ row: c.row, col: c.col, edge: true, wall: wallSideFrom(obj, c) }));
}

// Which wall of cell `c` the door/window `obj` is on: its own side for its own cell, the opposite one for the cell beyond.
function wallSideFrom(obj, c) {
  const side = obj.side || "N";
  if (c.row === obj.row && c.col === obj.col) return side;
  return { N: "S", S: "N", E: "W", W: "E" }[side];
}

// "Next to" a character or object: orthogonally adjacent AND in the same room
// as the target — standing across a wall, in the next room, doesn't count.
// (Doors and windows are the exception, see below.)
// (Two cells outside any room count as the same open area, like on the board.)
// A ROOM as the target is the opposite: "next to the kitchen" means touching
// one of its walls from OUTSIDE — standing inside the kitchen doesn't count.
// Those positions carry `room: true` and the room's `zoneId`.
export function isNextTo(puzzle, a, target) {
  // A door/window is next to whoever stands in either cell it lies between (they
  // may be in different rooms: the piece is in the wall between them).
  // The same for an object on a crossing and the four cells around it.
  if (target.edge === true || target.corner === true) return a.row === target.row && a.col === target.col;
  // across floors only the stairs and the lift lead: whoever stands on one end is next to the other ends (a person or the
  // stairs / the lift itself). A room is only touched from outside on the same floor.
  if (!sameFloor(puzzle.grid, a, target)) return target.room !== true && joinedByWay(puzzle.grid, a, target);
  if (!isAdjacent(a, target)) return false;
  if (target.room === true) return zoneAt(puzzle, a) !== target.zoneId;
  return zoneAt(puzzle, a) === zoneAt(puzzle, target);
}

export function positionsInZone(puzzle, zoneId) {
  const positions = [];
  for (let r = 0; r < puzzle.grid.size.rows; r++) {
    for (let c = 0; c < puzzle.grid.size.cols; c++) {
      const cell = puzzle.grid.cells[r][c];
      if (!cell.blocked && cell.zoneId === zoneId) positions.push({ row: r, col: c });
    }
  }
  return positions;
}

// Resolves a target-id param to a list of candidate positions, so clue types
// can treat "a specific character/object", "any object of a given type"
// (e.g. "a door"), and "a whole room" (every one of its cells) uniformly via
// an existential check over the list — this is also how "adjacent to a room"
// (and everything else built on this: facing, directionDistance, closerTo,
// rowOrColWith...) works without any extra code: true as soon as any one of
// the room's cells satisfies the geometric check.
// Returns null when the target is a character not yet placed (undetermined,
// distinct from a determined-but-empty list, which is a hard "no such object").
// A SET of targets (a list of ids) is the union of its members' positions: «next to A or B» holds as soon as one position
// of any of them does. One member not yet placed leaves the whole set undetermined (null): a verdict on the others alone
// could be wrong once that one lands.
// «Uno qualunque» over a list of verdicts (true | false | undefined): true as soon as one holds, undecided while one is and none
// holds, false when all are false (and for an empty list).
export function anyOf(verdicts) {
  let undecided = false;
  for (const v of verdicts) {
    if (v === true) return true;
    if (v === undefined) undecided = true;
  }
  return undecided ? undefined : false;
}

// The targets one by one, each as the list of its positions: every object of a type is a target of its own («the same plant»),
// a person or a room is one; a set of targets gives the groups of each of them. null while a person among them is not placed.
export function targetGroups(placementMap, puzzle, targetId) {
  const groups = [];
  for (const id of idsOf(targetId)) {
    if (isObjectTypeTarget(id)) {
      const typeIds = objectTypeIdsOf(id);
      groups.push(...puzzle.grid.objects.filter((o) => typeIds.includes(o.typeId)).map((o) => objectPositions(puzzle, o)));
      continue;
    }
    const positions = resolveTargetPositions(placementMap, puzzle, id);
    if (positions === null) return null;
    groups.push(positions);
  }
  return groups;
}

// Where the people with a role are («l'Acrobata»): null while a role or a position that matters is not known yet.
function rolePositions(placementMap, puzzle, roleId) {
  const roles = puzzle.roleOf; // runtime-only Map<characterId, roleId|null> (model/roles.js withRoles); none: the roles are unknown
  if (!roles) return null;
  const out = [];
  for (const c of puzzle.characters) {
    if (!roles.has(c.id)) return null;
    if (roles.get(c.id) !== roleId) continue;
    const pos = posOfCharacter(placementMap, c.id);
    if (!pos) return null;
    out.push(pos);
  }
  return out;
}

// Where a target that never moves is (an object, every object of a type, a room): looked up once while the same placement map is
// searched, since a search asks millions of times. Tied to the map like the cache of the nested clues below.
const STILL_TARGETS = new WeakMap(); // pm -> puzzle -> targetId -> positions (null: not a still target)
function stillPositions(placementMap, puzzle, targetId) {
  let byPuzzle = STILL_TARGETS.get(placementMap);
  if (!byPuzzle) STILL_TARGETS.set(placementMap, (byPuzzle = new WeakMap()));
  let byId = byPuzzle.get(puzzle);
  if (!byId) byPuzzle.set(puzzle, (byId = new Map()));
  let found = byId.get(targetId);
  if (found === undefined) byId.set(targetId, (found = lookUpStill(puzzle, targetId)));
  return found;
}

function lookUpStill(puzzle, targetId) {
  if (isObjectTypeTarget(targetId)) {
    const typeIds = objectTypeIdsOf(targetId);
    return puzzle.grid.objects.filter((o) => typeIds.includes(o.typeId)).flatMap((o) => objectPositions(puzzle, o));
  }
  if (puzzle.grid.zones.some((z) => z.id === targetId)) {
    return positionsInZone(puzzle, targetId).map((p) => ({ ...p, room: true, zoneId: targetId }));
  }
  if (puzzle.characters.some((c) => c.id === targetId)) return null;
  const obj = puzzle.grid.objects.find((o) => o.id === targetId);
  return obj ? objectPositions(puzzle, obj) : null;
}

// The positions of a target (null: a person not placed yet). The array may be shared: read it, never change it.
export function resolveTargetPositions(placementMap, puzzle, targetId) {
  if (Array.isArray(targetId)) {
    const all = [];
    for (const id of targetId) {
      const positions = resolveTargetPositions(placementMap, puzzle, id);
      if (positions === null) return null;
      all.push(...positions);
    }
    return all;
  }
  if (isRoleTarget(targetId)) return rolePositions(placementMap, puzzle, parseRoleTarget(targetId));
  const charPos = posOfCharacter(placementMap, targetId);
  if (charPos) return [charPos];
  return stillPositions(placementMap, puzzle, targetId);
}

export function zoneAt(puzzle, pos) {
  if (!pos) return null;
  const cell = cellAt(puzzle.grid, pos.row, pos.col);
  return cell ? cell.zoneId : null;
}

export function zoneCellCount(grid, zoneId) {
  let count = 0;
  for (const row of grid.cells) {
    for (const cell of row) {
      if (!cell.blocked && cell.zoneId === zoneId) count++;
    }
  }
  return count;
}

// Two zones are "adjacent" if some cell of one sits right next to some cell
// of the other (shares an edge) — the same relationship boardRender.js draws
// a wall for. A fresh grid scan each call is cheap at this app's grid sizes
// (≤9×9), so no need to cache it.
export function zonesAreAdjacent(grid, zoneIdA, zoneIdB) {
  if (!zoneIdA || !zoneIdB || zoneIdA === zoneIdB) return false;
  for (let r = 0; r < grid.size.rows; r++) {
    for (let c = 0; c < grid.size.cols; c++) {
      const cell = grid.cells[r][c];
      if (cell.blocked || cell.zoneId !== zoneIdA) continue;
      for (const [dr, dc] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ]) {
        const nr = r + dr,
          nc = c + dc;
        if (nr < 0 || nr >= grid.size.rows || nc < 0 || nc >= grid.size.cols) continue;
        if (!sameFloor(grid, { row: r }, { row: nr })) continue;
        const neighbor = grid.cells[nr][nc];
        if (!neighbor.blocked && neighbor.zoneId === zoneIdB) return true;
      }
    }
  }
  return false;
}

// A cell is a "corner" of its room if the room's boundary turns a right
// angle there — i.e. for at least one of the 4 orthogonal-pair orientations
// (north+west, north+east, south+west, south+east), NEITHER of those two
// neighbors belongs to the same zone. This generalizes past simple
// rectangles to any room shape (irregular, via blocked cells) without
// flagging plain edge/wall cells: a rectangular room's 4 true corners each
// satisfy exactly one orientation, while edge-middle and interior cells
// satisfy none (both neighbors on every orientation stay inside the room).
export function isRoomCorner(grid, pos, zoneId) {
  const inZone = (r, c) => {
    if (r < 0 || r >= grid.size.rows || c < 0 || c >= grid.size.cols) return false;
    if (!sameFloor(grid, pos, { row: r })) return false;
    const cell = grid.cells[r][c];
    return !cell.blocked && cell.zoneId === zoneId;
  };
  const north = inZone(pos.row - 1, pos.col);
  const south = inZone(pos.row + 1, pos.col);
  const west = inZone(pos.row, pos.col - 1);
  const east = inZone(pos.row, pos.col + 1);
  return (!north && !west) || (!north && !east) || (!south && !west) || (!south && !east);
}

// Strict betweenness: owner shares owner's row with both a and b and its
// column lies strictly inside [min(a.col,b.col), max(a.col,b.col)], or the
// same on the column axis. Used only by the "between" clue type.
export function isStrictlyBetween(owner, a, b) {
  if (a.row === b.row && owner.row === a.row) {
    const lo = Math.min(a.col, b.col),
      hi = Math.max(a.col, b.col);
    return owner.col > lo && owner.col < hi;
  }
  if (a.col === b.col && owner.col === a.col) {
    const lo = Math.min(a.row, b.row),
      hi = Math.max(a.row, b.row);
    return owner.row > lo && owner.row < hi;
  }
  return false;
}

export function victimId(puzzle) {
  return puzzle.characters.find((c) => c.isVictim)?.id || null;
}

// Checks one of the shared PERSON_PROPERTIES (clueTypes.js) for a single
// character — reused by "someone in the room was...", "the northernmost
// person who was...", "someone N rows north of them who was...", etc.,
// instead of duplicating the adjacency/gender/posture logic in each. Takes
// the whole params bag (property/targetId/objectTypeId/customClue) rather
// than separate arguments so a caller can just forward its own clue.params.
// `custom` nests an arbitrary other clue, built and evaluated against
// `characterId` via buildPredicate() — the same "any clue can be a
// sub-condition" trick orClue uses, applied here to filter WHO counts
// instead of combining two facts about the same person. Returns undefined
// only when the character itself isn't placed yet, or the nested/adjacentTo
// condition can't be resolved yet either.
// The nested clue of a «custom» property, built once per person while the same placement map is searched (a search fills one map,
// a hypothesis gets its own), not on every check: building is far slower than judging. Tied to the map, so a later solve, after
// the case or the clue changed, builds it anew; and to the puzzle, because the same places are judged again under other hidden
// roles (solver/roles.js), where the nested clue must read the new ones.
const CUSTOM_PREDICATES = new WeakMap(); // customClue -> { pm, puzzle, byPerson } of the latest search that judged it
function customPredicate(pm, puzzle, customClue, sub) {
  let kept = CUSTOM_PREDICATES.get(customClue);
  if (!kept || kept.pm !== pm || kept.puzzle !== puzzle) {
    CUSTOM_PREDICATES.set(customClue, (kept = { pm, puzzle, byPerson: new Map() }));
  }
  let predicate = kept.byPerson.get(sub.characterId);
  if (!predicate) kept.byPerson.set(sub.characterId, (predicate = buildPredicate(sub, puzzle)));
  return predicate;
}

export function characterHasProperty(puzzle, pm, characterId, params, isComplete) {
  const pos = posOfCharacter(pm, characterId);
  if (!pos) return undefined;
  switch (params.property) {
    case "male":
    case "female":
      return puzzle.characters.find((c) => c.id === characterId)?.gender === params.property;
    case "sittingOn": {
      // on a chair that stands on a rug, one is on both; a set of types: on any of them
      const types = idsOf(params.objectTypeId);
      return objectsAtCell(puzzle.grid, pos.row, pos.col).some((obj) => types.includes(obj.typeId));
    }
    case "seated": {
      // Any seat (a chair, a stool...), not just one specific type — but not
      // a rug: you stand on it, you don't sit on it (`seat` flag in icons.js).
      return objectsAtCell(puzzle.grid, pos.row, pos.col).some((obj) => isObjectTypeSeat(obj.typeId));
    }
    case "standing":
      // not on a seat and not riding: bare floor, a rug, a bed...
      return !objectsAtCell(puzzle.grid, pos.row, pos.col).some((obj) => isObjectTypeSeat(obj.typeId) || isObjectTypeMount(obj.typeId));
    case "adjacentTo": {
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      return targets.some((t) => isNextTo(puzzle, pos, t));
    }
    case "oneOf":
      // who they are, not where: settled for anybody placed
      return idsOf(params.personIds).includes(characterId);
    case "custom": {
      if (!params.customClue?.type) return true; // no condition configured yet
      const sub = {
        characterId,
        type: params.customClue.type,
        params: params.customClue.params || {},
        negate: params.customClue.negate,
      };
      return customPredicate(pm, puzzle, params.customClue, sub)(pm, isComplete);
    }
    case "several":
      return combineConditions(params, (condition) => characterHasProperty(puzzle, pm, characterId, condition, isComplete));
    default:
      return true; // no property filter ("chiunque")
  }
}

// «più condizioni»: each condition (a `hasProperty` clue: { params: { property, … }, negate }) judged by `judge(params)`, its
// «non» applied, and the verdicts joined: «e» false as soon as one is false, true when all are; «o» true as soon as one is,
// false when all are false; undecided otherwise. No condition yet: nothing to filter.
export function combineConditions(params, judge) {
  const conditions = Array.isArray(params.conditions) ? params.conditions.filter((c) => c?.params) : [];
  if (conditions.length === 0) return true;
  const any = params.conditionJoiner === "or";
  let undecided = false;
  for (const condition of conditions) {
    let verdict = judge(condition.params);
    if (verdict !== undefined && condition.negate) verdict = !verdict;
    if (verdict === any) return any;
    if (verdict === undefined) undecided = true;
  }
  return undecided ? undefined : !any;
}

// Like characterHasProperty for a CHARACTER RECORD, but a gender is settled at once (it is fixed on the record), without waiting
// for the person to be placed: lets the clues that count or compare people judge before the board is full.
export function personHasProperty(puzzle, pm, character, params, isComplete) {
  if (params.property === "male" || params.property === "female") return character.gender === params.property;
  if (params.property === "oneOf") return idsOf(params.personIds).includes(character.id); // who they are: settled at once too
  // a gender among the conditions is settled at once too: «una donna e accanto a un tavolo» is false for a man wherever he is
  if (params.property === "several")
    return combineConditions(params, (condition) => personHasProperty(puzzle, pm, character, condition, isComplete));
  return characterHasProperty(puzzle, pm, character.id, params, isComplete);
}

// True if `a` is strictly more extreme than `b` in the given compass direction.
export function isMoreExtreme(direction, a, b) {
  switch (direction) {
    case "north":
      return a.row < b.row;
    case "south":
      return a.row > b.row;
    case "east":
      return a.col > b.col;
    case "west":
      return a.col < b.col;
    default:
      return false;
  }
}

// Could somebody OTHER than `ownerId` still satisfy `params` (a PERSON_PROPERTY) inside the room the owner stands in?
// Judged on the fixed map and the cast alone, never on where people are (so it is as valid on a half-built board as on a
// finished one, and it never mistakes a player's wrong placement for a rule): a gender nobody else has, or a room with
// no seat/stool for another person to sit on, can never work, and the search can drop that placement at once instead
// of finding out when the board is complete. Returns (zoneId, ownerPosition) -> boolean, true whenever nothing is known.
export function createWitnessCheck(puzzle, ownerId, params) {
  const property = params.property;
  // the cast is read on every call, not captured: a character's gender can change after the predicate is built
  if (property === "male" || property === "female") return () => puzzle.characters.some((c) => c.id !== ownerId && c.gender === property);
  if (property === "oneOf") {
    const ids = idsOf(params.personIds);
    return () => puzzle.characters.some((c) => c.id !== ownerId && ids.includes(c.id));
  }
  if (property === "sittingOn" || property === "seated") {
    const types = idsOf(params.objectTypeId);
    const cellsByZone = new Map(); // zoneId -> the cells of that room where somebody could sit as asked
    const { rows, cols } = puzzle.grid.size;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = cellAt(puzzle.grid, r, c);
        if (!cell || !cell.zoneId || !cell.objectId || !isOccupiable(puzzle.grid, r, c)) continue;
        const matches = objectsAtCell(puzzle.grid, r, c).some((obj) =>
          property === "seated" ? isObjectTypeSeat(obj.typeId) : types.includes(obj.typeId)
        );
        if (!matches) continue;
        if (!cellsByZone.has(cell.zoneId)) cellsByZone.set(cell.zoneId, []);
        cellsByZone.get(cell.zoneId).push({ row: r, col: c });
      }
    }
    return (zoneId, ownerPos) =>
      puzzle.characters.length > 1 &&
      (cellsByZone.get(zoneId) ?? []).some((cell) => !ownerPos || cell.row !== ownerPos.row || cell.col !== ownerPos.col);
  }
  if (property === "several") {
    // «e»: every condition must be possible; «o»: one is enough. A «non» condition says nothing static.
    const conditions = (Array.isArray(params.conditions) ? params.conditions : []).filter((c) => c?.params && !c.negate);
    const checks = conditions.map((c) => createWitnessCheck(puzzle, ownerId, c.params));
    if (checks.length === 0 || (params.conditionJoiner === "or" && conditions.length < params.conditions.length)) return () => true;
    return params.conditionJoiner === "or"
      ? (zoneId, ownerPos) => checks.some((check) => check(zoneId, ownerPos))
      : (zoneId, ownerPos) => checks.every((check) => check(zoneId, ownerPos));
  }
  return () => true; // adjacentTo / custom / no filter: nothing static to say
}
