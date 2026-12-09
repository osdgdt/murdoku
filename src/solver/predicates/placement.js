// Clue types about WHERE a character stands relative to cells, objects, rows/columns and other characters.
// Each builder: ({ clue, puzzle, ownerId, params }) -> predicate (pm, isComplete) -> true|false|undefined.
import { sealOf, sealedCells, isWallEdge } from "../../model/grid.js";
import { sameFloor, floorBox, localRow } from "../../model/sectors.js";
import {
  DIRECTIONS,
  isDiagonal,
  isOnSameDiagonal,
  isDirection,
  isDirectionDistance,
  isSameRowOrCol,
  manhattan,
} from "../../util/geometry.js";
import {
  isNextTo,
  posOfCharacter,
  resolveTargetPositions,
  zoneAt,
  isStrictlyBetween,
  characterHasProperty,
  personHasProperty,
  isMoreExtreme,
  objectPositions,
  targetGroups,
  positionsInZone,
} from "./helpers.js";

// On which side of a target the person stands, when next to it: "north" (the person is north of the target), "south", "east",
// "west", or a pair — "vertical" (north or south: same column) / "horizontal" (east or west: same row) — on the same floor (the
// stairs and the lift, which join floors, are on no side). A door or a window is on a wall of the person's own cell: whoever has
// the window on the WEST wall of the cell is EAST of it.
const SIDES_OF = { vertical: ["north", "south"], horizontal: ["east", "west"] };
const OPPOSITE_OF_WALL = { N: "south", S: "north", E: "west", W: "east" };
function sideOf(a, target) {
  if (target.edge === true) return OPPOSITE_OF_WALL[target.wall];
  if (a.col === target.col) return a.row < target.row ? "north" : "south";
  return a.col < target.col ? "west" : "east";
}
function onSide(puzzle, a, target, side) {
  const allowed = SIDES_OF[side] || (DIRECTIONS.includes(side) ? [side] : null);
  if (!allowed) return true;
  if (target.edge !== true && !sameFloor(puzzle.grid, a, target)) return false;
  // around a crossing every cell is on two sides of it («north» and «west»)
  if (target.corner === true) return target.sides.some((s) => allowed.includes(s));
  return allowed.includes(sideOf(a, target));
}

export const builders = {
  // «Accanto a esattamente N oggetti o animali uguali»: some kind of object (the plant, the horse…) has exactly N of its pieces next
  // to the person. The objects never move, so this is settled as soon as the person is placed.
  nextToSameKind: ({ puzzle, ownerId, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 2;
    const byKind = new Map();
    for (const obj of puzzle.grid.objects) {
      if (!byKind.has(obj.typeId)) byKind.set(obj.typeId, []);
      byKind.get(obj.typeId).push(objectPositions(puzzle, obj));
    }
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      for (const pieces of byKind.values()) {
        if (pieces.filter((cells) => cells.some((t) => isNextTo(puzzle, a, t))).length === wanted) return true;
      }
      return false;
    };
  },

  adjacent: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      if (!params.withOther) return targets.some((t) => isNextTo(puzzle, a, t) && onSide(puzzle, a, t, params.side));
      // «…, insieme a qualcun altro»: someone else is next to the SAME target (the same plant, not any plant)
      const groups = targetGroups(pm, puzzle, params.targetId);
      if (groups === null) return undefined;
      const mine = groups.filter((g) => g.some((t) => isNextTo(puzzle, a, t) && onSide(puzzle, a, t, params.side)));
      if (mine.length === 0) return false;
      let unplaced = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId || (params.otherWho && c.gender !== params.otherWho)) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) unplaced = true;
        else if (mine.some((g) => g.some((t) => isNextTo(puzzle, pos, t)))) return true;
      }
      return unplaced ? undefined : false;
    };
  },

  diagonal: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      return targets.some((t) => sameFloor(puzzle.grid, a, t) && isDiagonal(a, t));
    };
  },

  // Along a diagonal, any distance, on the same floor; no obstacle stops it (it is a line on the grid, not a line of sight).
  sameDiagonal: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      return targets.some((t) => sameFloor(puzzle.grid, a, t) && isOnSameDiagonal(a, t));
    };
  },

  onObjectType: ({ clue, puzzle, ownerId, params }) => {
    const on = { property: "sittingOn", objectTypeId: params.objectTypeId };
    const also = ["anywhere", "sameRoom", "otherRoom"].includes(params.also) ? params.also : null;
    if (!also) return (pm) => characterHasProperty(puzzle, pm, ownerId, on);
    // «…, come anche una donna in un'altra stanza»: someone else (of that gender) on an object of the same type, there
    const others = puzzle.characters.filter((c) => c.id !== ownerId && (!params.alsoWho || c.gender === params.alsoWho));
    return (pm) => {
      const mine = characterHasProperty(puzzle, pm, ownerId, on);
      if (mine !== true) return mine;
      const room = zoneAt(puzzle, posOfCharacter(pm, ownerId));
      let unplaced = false;
      for (const c of others) {
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          unplaced = true;
          continue;
        }
        if (characterHasProperty(puzzle, pm, c.id, on) !== true) continue;
        const same = zoneAt(puzzle, pos) === room;
        if (also === "anywhere" || (also === "sameRoom") === same) return true;
      }
      return unplaced ? undefined : false;
    };
  },

  inFrontOfWindow: ({ clue, puzzle, ownerId, params }) => {
    // In one of the two cells a window lies between, or in its only cell when
    // the window is on the border of the map (see objectPositions).
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      return puzzle.grid.objects.some(
        (o) => o.typeId === "window" && objectPositions(puzzle, o).some((p) => p.row === a.row && p.col === a.col)
      );
    };
  },

  seated: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => characterHasProperty(puzzle, pm, ownerId, { property: "seated" });
  },

  between: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const owner = posOfCharacter(pm, ownerId);
      if (!owner) return undefined;
      const targetsA = resolveTargetPositions(pm, puzzle, params.targetAId);
      const targetsB = resolveTargetPositions(pm, puzzle, params.targetBId);
      if (targetsA === null || targetsB === null) return undefined;
      if (targetsA.length === 0 || targetsB.length === 0) return false;
      // A ROOM as a target is crossed, not entered: standing inside it never
      // counts as "between" it and something else.
      const ownerZone = zoneAt(puzzle, owner);
      const inside = (target) => target.room === true && ownerZone === target.zoneId;
      for (const a of targetsA) {
        if (inside(a)) continue;
        for (const b of targetsB) {
          if (inside(b)) continue;
          if (sameFloor(puzzle.grid, owner, a) && sameFloor(puzzle.grid, owner, b) && isStrictlyBetween(owner, a, b)) return true;
        }
      }
      return false;
    };
  },

  rowOrColAdjacentTo: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      return targets.some(
        (t) => sameFloor(puzzle.grid, a, t) && (params.axis === "row" ? Math.abs(a.row - t.row) === 1 : Math.abs(a.col - t.col) === 1)
      );
    };
  },

  // In the outermost row/column of its room, of a chosen room (being in it) or of the map (its own floor in a skyscraper).
  edgeLine: ({ clue, puzzle, ownerId, params }) => {
    const sides = { vertical: ["north", "south"], horizontal: ["west", "east"] }[params.side] ?? [params.side || "south"];
    const bounds = (cells) => ({
      north: Math.min(...cells.map((c) => c.row)),
      south: Math.max(...cells.map((c) => c.row)),
      west: Math.min(...cells.map((c) => c.col)),
      east: Math.max(...cells.map((c) => c.col)),
    });
    const roomBounds = new Map(puzzle.grid.zones.map((z) => [z.id, bounds(positionsInZone(puzzle, z.id))]));
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      let box;
      if (params.of === "map") {
        const { top, bottom, right } = floorBox(puzzle.grid, a.row);
        box = { north: top, south: bottom, west: 0, east: right };
      } else {
        const zone = zoneAt(puzzle, a);
        if (zone === null || (params.of === "room" && zone !== params.zoneId)) return false;
        box = roomBounds.get(zone);
        if (!box) return false;
      }
      return sides.some((s) => (s === "north" || s === "south" ? a.row : a.col) === box[s]);
    };
  },

  inCorner: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const { top, bottom, right } = floorBox(puzzle.grid, a.row); // the corner of its own floor in a skyscraper
      return (a.row === top || a.row === bottom) && (a.col === 0 || a.col === right);
    };
  },

  // A wall on any side of its cell: against another room or the outside, a blocked cell, or the border of the map (of its floor).
  nextToWall: ({ puzzle, ownerId }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      return ["N", "E", "S", "W"].some((side) => isWallEdge(puzzle.grid, a.row, a.col, side));
    };
  },

  onSeal: ({ puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const wanted = (seal) => !!seal && (!params.sealKind || params.sealKind === "any" || params.sealKind === seal);
      if (params.where === "next") return sealedCells(puzzle.grid).some((s) => wanted(s.seal) && isNextTo(puzzle, a, s));
      return wanted(sealOf(puzzle.grid, a.row, a.col));
    };
  },

  facing: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      return targets.some((t) => isSameRowOrCol(a, t) && sameFloor(puzzle.grid, a, t));
    };
  },

  directionDistance: ({ clue, puzzle, ownerId, params }) => {
    // No distance set means "any positive distance" instead of requiring an
    // exact one.
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      if (!params.distance) return targets.some((t) => sameFloor(puzzle.grid, a, t) && isDirection(params.direction, a, t));
      return targets.some((t) => sameFloor(puzzle.grid, a, t) && isDirectionDistance(params.direction, params.distance, a, t));
    };
  },

  // «È a 2 colonne a ovest dell'unica persona su un letto»: fra tutti (lui compreso) esattamente una persona ha la caratteristica,
  // e lui è da quella parte di lei. Due con la caratteristica: falso per sempre (non tornano indietro); una sola: decide la
  // posizione (se poi ne arrivasse un'altra sarebbe falso comunque); nessuna ancora: si aspetta.
  directionOfOnlyOne: ({ puzzle, ownerId, params }) => {
    const fits = (a, target) =>
      sameFloor(puzzle.grid, a, target) &&
      (params.distance ? isDirectionDistance(params.direction, params.distance, a, target) : isDirection(params.direction, a, target));
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const yes = [];
      let maybe = false;
      for (const c of puzzle.characters) {
        const has = characterHasProperty(puzzle, pm, c.id, params, isComplete);
        if (has === true) yes.push(posOfCharacter(pm, c.id));
        else if (has === undefined) maybe = true;
      }
      if (yes.length > 1) return false;
      if (yes.length === 1) {
        if (!fits(a, yes[0])) return false;
        return maybe ? undefined : true;
      }
      return maybe ? undefined : false;
    };
  },

  // «Era a nord di ogni uomo»: on that side of every OTHER person with the property, and there is at least one of them.
  directionOfAll: ({ puzzle, ownerId, params }) => {
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      let counted = 0;
      let undecided = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const has = personHasProperty(puzzle, pm, c, params, isComplete);
        if (has === false) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          undecided = true; // could still be placed where the owner is not on that side
          continue;
        }
        const fits = sameFloor(puzzle.grid, a, pos) && isDirection(params.direction, a, pos);
        if (has === true) {
          if (!fits) return false;
          counted++;
        } else {
          undecided = true;
        }
      }
      if (undecided) return undefined;
      return counted > 0;
    };
  },

  // «Era quattro colonne a ovest della persona nella stanza A»: the room has exactly one person, and the owner is on that side of them.
  directionOfRoomPerson: ({ puzzle, ownerId, params }) => {
    const fits = (a, target) =>
      sameFloor(puzzle.grid, a, target) &&
      (params.distance ? isDirectionDistance(params.direction, params.distance, a, target) : isDirection(params.direction, a, target));
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const inside = [];
      let unplaced = false;
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (!pos) unplaced = true;
        else if (zoneAt(puzzle, pos) === params.zoneId) inside.push(pos);
      }
      if (inside.length > 1) return false;
      if (inside.length === 1) {
        if (!fits(a, inside[0])) return false;
        return unplaced ? undefined : true;
      }
      return unplaced ? undefined : false;
    };
  },

  // «La riga direttamente sotto alla sua era vuota» / «La terza colonna a est della sua aveva un uomo»: a line (row or column) at a
  // distance from the owner's own, on the same floor; a line that is not on the map is not empty and has nobody.
  lineAtOffset: ({ puzzle, ownerId, params }) => {
    const dist = Number.isFinite(params.distance) ? params.distance : 1;
    const { rows, cols } = puzzle.grid.size;
    const step = { north: [-dist, 0], south: [dist, 0], east: [0, dist], west: [0, -dist] }[params.direction];
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a || !step) return undefined;
      const line = { row: a.row + step[0], col: a.col + step[1] };
      if (line.row < 0 || line.row >= rows || line.col < 0 || line.col >= cols || !sameFloor(puzzle.grid, a, line)) return false;
      const onLine = step[0] ? (pos) => pos.row === line.row : (pos) => pos.col === line.col;
      // «in un'altra stanza»: only somebody in a room other than the owner's counts
      const za = params.what === "someone" && params.where === "otherRoom" ? zoneAt(puzzle, a) : undefined;
      const elsewhere = (pos) => za === undefined || (zoneAt(puzzle, pos) !== null && zoneAt(puzzle, pos) !== za);
      let yes = 0;
      let maybe = 0;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const has = params.what === "someone" && params.property ? personHasProperty(puzzle, pm, c, params, isComplete) : true;
        if (has === false) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) maybe++;
        else if (onLine(pos) && sameFloor(puzzle.grid, a, pos) && elsewhere(pos)) has === true ? yes++ : maybe++;
      }
      if (params.what === "someone") return yes > 0 ? true : maybe > 0 ? undefined : false;
      return yes > 0 ? false : maybe > 0 ? undefined : true;
    };
  },

  someoneAtDirectionDistance: ({ clue, puzzle, ownerId, params }) => {
    // Existential counterpart of directionDistance: instead of the owner
    // being at that direction/distance from a chosen target, some
    // unspecified other character — optionally filtered by the shared
    // PERSON_PROPERTY system, e.g. "...who was in a room adjacent to the
    // bathroom" — is [direction] of the owner. The owner plays the
    // "target" role and the candidate the "pos" role in isDirection's
    // "pos is <direction> of target" convention (the reverse of how
    // directionDistance itself calls it).
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      let anyUndetermined = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          anyUndetermined = true;
          continue;
        }
        if (!sameFloor(puzzle.grid, a, pos)) continue; // north/south/east/west only count inside one floor
        const positionMatches = params.distance
          ? isDirectionDistance(params.direction, params.distance, pos, a)
          : isDirection(params.direction, pos, a);
        if (!positionMatches) continue;
        if (!params.property) return true; // position alone is enough
        const has = characterHasProperty(puzzle, pm, c.id, params, isComplete);
        if (has === true) return true;
        if (has === undefined) anyUndetermined = true;
        // has === false: this candidate is in position but fails the
        // property filter — it doesn't count, but someone else still might.
      }
      if (anyUndetermined) return undefined;
      return isComplete ? false : undefined;
    };
  },

  someoneAtOffset: ({ puzzle, ownerId, params }) => {
    // Like someoneAtDirectionDistance, but on both axes: each one may fix a side, an exact distance, both or neither.
    const axisOk = (delta, positiveDir, dir, dist) => {
      if (dir) {
        const sign = dir === positiveDir ? 1 : -1;
        if (delta * sign <= 0) return false; // wrong side (or the same line)
      }
      return dist ? Math.abs(delta) === dist : true;
    };
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      let anyUndetermined = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          anyUndetermined = true;
          continue;
        }
        if (!sameFloor(puzzle.grid, a, pos)) continue;
        if (!axisOk(pos.col - a.col, "east", params.colDirection, params.cols)) continue;
        if (!axisOk(pos.row - a.row, "south", params.rowDirection, params.rows)) continue;
        if (!params.property) return true;
        const has = characterHasProperty(puzzle, pm, c.id, params, isComplete);
        if (has === true) return true;
        if (has === undefined) anyUndetermined = true;
      }
      if (anyUndetermined) return undefined;
      return isComplete ? false : undefined;
    };
  },

  closerTo: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targetsA = resolveTargetPositions(pm, puzzle, params.targetAId);
      const targetsB = resolveTargetPositions(pm, puzzle, params.targetBId);
      if (targetsA === null || targetsB === null) return undefined;
      if (targetsA.length === 0 || targetsB.length === 0) return false;
      let distA = Infinity;
      for (const t of targetsA) if (sameFloor(puzzle.grid, a, t)) distA = Math.min(distA, manhattan(a, t));
      let distB = Infinity;
      for (const t of targetsB) if (sameFloor(puzzle.grid, a, t)) distB = Math.min(distB, manhattan(a, t));
      return distA < distB;
    };
  },

  inRowOrCol: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      // the rows count from the top of each floor, as the columns do from the left
      const value = (params.axis === "row" ? localRow(puzzle.grid, a.row) : a.col) + 1;
      if (params.parity !== "range") return value === Number(params.index);
      // both ends are included, in whichever order they were given
      return value >= Math.min(params.from, params.to) && value <= Math.max(params.from, params.to);
    };
  },

  rowOrColParity: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      // 1-indexed, matching the R1/C1... labels shown on the board.
      const value = (params.axis === "row" ? localRow(puzzle.grid, a.row) : a.col) + 1;
      const isOdd = value % 2 === 1;
      return params.parity === "odd" ? isOdd : !isOdd;
    };
  },

  extremeInDirection: ({ clue, puzzle, ownerId, params }) => {
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const ownProperty = characterHasProperty(puzzle, pm, ownerId, params, isComplete);
      if (ownProperty === undefined) return undefined;
      if (ownProperty === false) return false;
      const za = params.scope === "room" ? zoneAt(puzzle, a) : null;
      if (params.scope === "room" && za === null) return false;
      // on a skyscraper everybody is compared by the row of their own floor and the column: «of all» takes in every floor,
      // «of their floor» only the one they stand on
      const mine = { row: localRow(puzzle.grid, a.row), col: a.col };

      let anyUndetermined = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          anyUndetermined = true;
          continue;
        }
        if (params.scope === "room" && zoneAt(puzzle, pos) !== za) continue;
        if (params.scope === "floor" && !sameFloor(puzzle.grid, a, pos)) continue;
        const theirProperty = characterHasProperty(puzzle, pm, c.id, params, isComplete);
        if (theirProperty === undefined) {
          anyUndetermined = true;
          continue;
        }
        if (!theirProperty) continue;
        if (!isMoreExtreme(params.direction, mine, { row: localRow(puzzle.grid, pos.row), col: pos.col })) return false; // someone qualifying ties or beats the owner
      }
      if (anyUndetermined) return undefined;
      return isComplete ? true : undefined;
    };

    // --- Generic clues: no owner, quantify over every character instead ---
  },
};
