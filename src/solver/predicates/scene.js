// Puzzle-wide scene facts not owned by any character (clue.characterId === null).
// Each builder: ({ clue, puzzle, ownerId, params }) -> predicate (pm, isComplete) -> true|false|undefined.
import { isEdgeObjectType, carPartOf } from "../../model/icons.js";
import { idsOf } from "../../model/targetSets.js";
import { localRow } from "../../model/sectors.js";
import {
  anyOf,
  isNextTo,
  objectPositions,
  posOfCharacter,
  resolveTargetPositions,
  zoneAt,
  zoneCellCount,
  characterHasProperty,
  personHasProperty,
  targetGroups,
  countVerdict,
} from "./helpers.js";

// A clue about a PAIR of people (`targetAId`, `targetBId`), each one a person or a set: it holds when some pair (one of each side,
// never the same person twice) does; a pair with someone not placed yet is undecided.
function pairVerdict(pm, params, test) {
  const as = idsOf(params.targetAId);
  const bs = idsOf(params.targetBId);
  if (as.length === 0 || bs.length === 0) return undefined;
  const verdicts = [];
  for (const x of as) {
    for (const y of bs) {
      if (x === y) continue;
      const a = posOfCharacter(pm, x);
      const b = posOfCharacter(pm, y);
      verdicts.push(a && b ? test(a, b) : undefined);
    }
  }
  return verdicts.length === 0 ? undefined : anyOf(verdicts);
}

export const builders = {
  // «Quante persone…» with what no internal form says (a property in a row or a column, or in rooms with N ≥ 1; the others are
  // narrowed to peopleIn / exactlyNWithProperty / noOneWithProperty, clueUpgrade.js): exactly `count` people in the place that have
  // the property. A gender (or «una fra queste persone») is settled at once, so a person who can never count never waits.
  peopleCount: ({ puzzle, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 1;
    const axis = params.axis || "room"; // the default choice
    const rooms = idsOf(params.zoneId);
    const index = params.index - 1;
    const inside = (pos) =>
      axis === "room"
        ? rooms.includes(zoneAt(puzzle, pos))
        : axis === "row"
          ? localRow(puzzle.grid, pos.row) === index
          : axis === "col"
            ? pos.col === index
            : true;
    return (pm, isComplete) => {
      let yes = 0;
      let undetermined = 0;
      for (const c of puzzle.characters) {
        const has = params.property ? personHasProperty(puzzle, pm, c, params, isComplete) : true;
        if (has === false) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          undetermined++; // could still come here
          continue;
        }
        if (!inside(pos)) continue;
        if (has === true) yes++;
        else undetermined++;
      }
      return countVerdict(yes, yes + undetermined, wanted, params.countCompare); // too many already, or not enough left: false
    };
  },

  // Exactly `count` people in a room, row or column (count 0: nobody). Too many already: false early.
  peopleIn: ({ clue, puzzle, ownerId, params }) => {
    const room = params.axis !== "row" && params.axis !== "col";
    const index = params.index - 1;
    const wanted = params.count;
    const rooms = idsOf(params.zoneId); // one room, or several: the people in all of them are counted together
    const inside = (pos) =>
      room ? rooms.includes(zoneAt(puzzle, pos)) : params.axis === "row" ? localRow(puzzle.grid, pos.row) === index : pos.col === index;
    return (pm, isComplete) => {
      let count = 0;
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (pos && inside(pos)) count++;
      }
      return countVerdict(count, isComplete ? count : Infinity, wanted, params.countCompare);
    };
  },

  // «Anna, Bruno e Carla were in rows 1, 3 and 5»: each of the people is in one of the places, and every place has one of them.
  peopleAmong: ({ puzzle, params }) => {
    const people = idsOf(params.personIds);
    const rooms = params.axis === "room" ? idsOf(params.zoneId) : [];
    const lines = params.axis === "room" ? [] : (Array.isArray(params.lineNumbers) ? params.lineNumbers : []).map((n) => Number(n) - 1);
    const places = params.axis === "room" ? rooms : lines;
    const placeOf = (pos) =>
      params.axis === "room" ? zoneAt(puzzle, pos) : params.axis === "col" ? pos.col : localRow(puzzle.grid, pos.row);
    return (pm) => {
      if (people.length === 0 || places.length === 0) return undefined;
      if (places.length > people.length) return false; // a place would stay empty
      const covered = new Set();
      let unplaced = 0;
      for (const id of people) {
        const pos = posOfCharacter(pm, id);
        if (!pos) {
          unplaced++;
          continue;
        }
        const place = placeOf(pos);
        if (!places.includes(place)) return false;
        covered.add(place);
      }
      const missing = places.length - covered.size;
      if (missing > unplaced) return false; // not enough people left to fill the rest
      return unplaced === 0 ? true : undefined;
    };
  },

  // «In un'auto, accanto a cui ci sono esattamente N persone (con una proprietà)»: the car the owner is on, both halves; the people
  // on the car itself and the owner do not count. Fewer than wanted can still be made up by whoever is not placed yet.
  carNeighbours: ({ puzzle, ownerId, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 1;
    const cars = new Map();
    for (const obj of puzzle.grid.objects) {
      if (!carPartOf(obj.typeId)) continue;
      const key = obj.carId ?? obj.id;
      if (!cars.has(key)) cars.set(key, []);
      cars.get(key).push({ row: obj.row, col: obj.col });
    }
    const list = [...cars.values()];
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const mine = list.find((halves) => halves.some((h) => h.row === a.row && h.col === a.col));
      if (!mine) return false;
      let lo = 0;
      let hi = 0;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          if (!isComplete) hi++;
          continue;
        }
        if (mine.some((h) => h.row === pos.row && h.col === pos.col) || !mine.some((h) => isNextTo(puzzle, pos, h))) continue;
        const has = params.property ? personHasProperty(puzzle, pm, c, params, isComplete) : true;
        if (has === false) continue;
        hi++;
        if (has === true) lo++;
      }
      return countVerdict(lo, hi, wanted, params.countCompare);
    };
  },

  peopleNear: ({ clue, puzzle, ownerId, params }) => {
    const wanted = params.count;
    const same = params.together === "same" && wanted > 1;
    // with "the same one": the cells of each object of the type are a target of their own (otherwise all of them make one)
    const groupsOf = (pm) => targetGroups(pm, puzzle, params.targetId);
    return (pm, isComplete) => {
      if (!same) {
        const targets = resolveTargetPositions(pm, puzzle, params.targetId);
        if (targets === null) return undefined;
        if (targets.length === 0) return countVerdict(0, 0, wanted, params.countCompare); // nothing to be near: only «nobody» holds (vacuously); «exactly N» is existential
        let count = 0;
        for (const c of puzzle.characters) {
          const pos = posOfCharacter(pm, c.id);
          if (pos && targets.some((t) => isNextTo(puzzle, pos, t))) count++;
        }
        return countVerdict(count, isComplete ? count : Infinity, wanted, params.countCompare);
      }
      const groups = groupsOf(pm);
      if (groups === null) return undefined;
      if (groups.length === 0) return false;
      // people around each target: one of them must end up with exactly `wanted`
      let allOver = true;
      let someExact = false;
      for (const group of groups) {
        let count = 0;
        for (const c of puzzle.characters) {
          const pos = posOfCharacter(pm, c.id);
          if (pos && group.some((t) => isNextTo(puzzle, pos, t))) count++;
        }
        if (count <= wanted) allOver = false; // the counts only grow while people are placed
        if (count === wanted) someExact = true;
      }
      if (allOver) return false;
      return isComplete ? someExact : undefined;
    };
  },

  everyObjectTypeNear: ({ clue, puzzle, ownerId, params }) => {
    // doors/windows are wall pieces, not things to stand next to: only furniture, props and animals count
    const typeIds = [...new Set(puzzle.grid.objects.filter((o) => !isEdgeObjectType(o.typeId)).map((o) => o.typeId))];
    return (pm, isComplete) => {
      if (!isComplete) return undefined; // people only add "next to"s, so nothing can be ruled out early
      if (typeIds.length === 0) return false;
      const positions = puzzle.characters.map((c) => posOfCharacter(pm, c.id)).filter(Boolean);
      return typeIds.every((typeId) =>
        puzzle.grid.objects
          .filter((o) => o.typeId === typeId)
          .some((o) => objectPositions(puzzle, o).some((target) => positions.some((pos) => isNextTo(puzzle, pos, target))))
      );
    };
  },

  roomsWithStateCount: ({ clue, puzzle, ownerId, params }) => {
    // `zoneIds`: count only among these rooms (none chosen = every room of the map)
    const among = new Set(params.zoneIds || []);
    return (pm, isComplete) => {
      const considered = puzzle.grid.zones.map((z) => z.id).filter((id) => among.size === 0 || among.has(id));
      const totalZones = considered.length;
      const occupiedZones = new Set();
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (!pos) continue;
        const z = zoneAt(puzzle, pos);
        if (z !== null && considered.includes(z)) occupiedZones.add(z);
      }
      if (params.state === "empty") {
        const guaranteedEmpty = totalZones - occupiedZones.size;
        // the rooms empty now can only fill up: at most `guaranteedEmpty` in the end
        return countVerdict(isComplete ? guaranteedEmpty : -Infinity, guaranteedEmpty, params.count, params.countCompare);
      }
      // "occupied": occupiedZones.size only ever grows, so overshooting the
      // target now is definite — it can't come back down.
      return countVerdict(occupiedZones.size, isComplete ? occupiedZones.size : Infinity, params.count, params.countCompare);
    };
  },

  // «In ogni stanza esattamente N persone (che sono…)»: each room (or each chosen one) counted on its own. A person not placed yet
  // could still go to any of them; and a person can fill the gap of one room only, so the rooms still short of N together need
  // at most as many as are left to place.
  peoplePerRoom: ({ puzzle, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 1;
    const cmp = params.countCompare;
    const chosen = Array.isArray(params.zoneIds) && params.zoneIds.length ? params.zoneIds : puzzle.grid.zones.map((z) => z.id);
    const rooms = [...new Set(chosen)];
    return (pm, isComplete) => {
      const yes = new Map(rooms.map((id) => [id, 0]));
      const maybe = new Map(rooms.map((id) => [id, 0]));
      let floating = 0;
      for (const c of puzzle.characters) {
        const has = params.property ? personHasProperty(puzzle, pm, c, params, isComplete) : true;
        if (has === false) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          floating++;
          continue;
        }
        const z = zoneAt(puzzle, pos);
        if (!yes.has(z)) continue;
        if (has === true) yes.set(z, yes.get(z) + 1);
        else maybe.set(z, maybe.get(z) + 1);
      }
      let undecided = false;
      let short = 0;
      for (const id of rooms) {
        const lo = yes.get(id);
        const hi = lo + maybe.get(id) + floating;
        const verdict = countVerdict(lo, hi, wanted, cmp);
        if (verdict === false) return false;
        if (verdict === undefined) undecided = true;
        if (cmp !== "atMost" && cmp !== "any") short += Math.max(0, wanted - lo - maybe.get(id));
      }
      if (short > floating) return false;
      return undecided ? undefined : true;
    };
  },

  // Two of the rooms with the same number of people is final only when nobody is left to place: until then one of them can still
  // get one more. With `left` people still to place, the rooms can still all differ only if the ties can be broken: sorting the
  // counts, every room needs at least as many as the one before plus one, and the missing people must be at most `left`.
  differentPeopleCounts: ({ clue, puzzle, ownerId, params }) => {
    const rooms = idsOf(params.zoneId);
    return (pm, isComplete) => {
      const counts = new Map(rooms.map((id) => [id, 0]));
      let left = 0;
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          left++;
          continue;
        }
        const z = zoneAt(puzzle, pos);
        if (counts.has(z)) counts.set(z, counts.get(z) + 1);
      }
      const sorted = [...counts.values()].sort((x, y) => x - y);
      if (params.mode === "same") {
        // the people still to place can only raise the smaller counts up to the largest one
        const needed = sorted.reduce((sum, n) => sum + (sorted[sorted.length - 1] - n), 0);
        if (needed > left) return false;
        return isComplete || left === 0 ? needed === 0 : undefined;
      }
      let needed = 0;
      let floor = -1;
      for (const n of sorted) {
        floor = Math.max(n, floor + 1);
        needed += floor - n;
      }
      if (needed > left) return false;
      if (needed === 0) return isComplete || left === 0 ? true : undefined;
      return isComplete ? false : undefined;
    };
  },

  emptyRoomsSameSize: ({ clue, puzzle, ownerId, params }) => {
    const zones = puzzle.grid.zones;
    const { rows, cols } = puzzle.grid.size;
    // computed once, not on every call: this predicate runs hundreds of thousands of times in a hard search
    const sizes = zones.map((z) => zoneCellCount(puzzle.grid, z.id));
    const distinctSizes = [...new Set(sizes)];
    const sizeIndex = sizes.map((size) => distinctSizes.indexOf(size));
    const cellZone = new Int16Array(rows * cols).fill(-1); // cell -> index in `zones`, -1 outside any room
    zones.forEach((z, i) => {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (puzzle.grid.cells[r][c].zoneId === z.id) cellZone[r * cols + c] = i;
    });
    const occupied = new Uint8Array(zones.length); // scratch space, reset on every call
    const freeBySize = new Int32Array(distinctSizes.length);
    const total = puzzle.characters.length;
    return (pm, isComplete) => {
      occupied.fill(0);
      let occupiedCount = 0;
      let placed = 0;
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (!pos) continue;
        placed++;
        if (pos.row < 0 || pos.row >= rows || pos.col < 0 || pos.col >= cols) continue;
        const z = cellZone[pos.row * cols + pos.col];
        if (z >= 0 && !occupied[z]) {
          occupied[z] = 1;
          occupiedCount++;
        }
      }
      // Same early-prune shape as roomsWithStateCount: confirmed-occupied
      // zones only ever grow, so a bound that's already too tight to reach
      // `count` empty zones stays too tight regardless of what follows.
      const guaranteedEmpty = zones.length - occupiedCount;
      if (guaranteedEmpty < params.count) return false;
      // The clue says EXACTLY `count` rooms stay empty, so exactly `zones.length - count` rooms must end up occupied.
      // Every character still to place fills at most one more room: if the rooms still to fill outnumber them, no
      // completion can work. (Before this the check only fired once the placement was complete, so a case whose other
      // clues leave many solutions made the search visit hundreds of thousands of nodes.)
      if (guaranteedEmpty - params.count > total - placed) return false;
      if (!isComplete) {
        // The rooms that end up empty are among the ones still unoccupied and must all have the same size: some size
        // has to be shared by at least `count` of them (this is the check that prunes most).
        if (params.count > 1) {
          freeBySize.fill(0);
          let enough = false;
          for (let i = 0; i < zones.length && !enough; i++) {
            if (!occupied[i] && ++freeBySize[sizeIndex[i]] >= params.count) enough = true;
          }
          if (!enough) return false;
        }
        return undefined;
      }
      let emptyCount = 0;
      let firstSize = -1;
      for (let i = 0; i < zones.length; i++) {
        if (occupied[i]) continue;
        emptyCount++;
        if (firstSize === -1) firstSize = sizeIndex[i];
        else if (sizeIndex[i] !== firstSize) return false; // the empty rooms differ in size
      }
      return emptyCount === params.count;
    };
  },

  sameRoomSizeAs: ({ clue, puzzle, ownerId, params }) => {
    const sizeOf = new Map(puzzle.grid.zones.map((z) => [z.id, zoneCellCount(puzzle.grid, z.id)])); // once, not per call
    return (pm) =>
      pairVerdict(pm, params, (a, b) => {
        const za = zoneAt(puzzle, a);
        const zb = zoneAt(puzzle, b);
        if (za === null || zb === null) return false;
        return sizeOf.get(za) === sizeOf.get(zb);
      });
  },

  noOneWithProperty: ({ clue, puzzle, ownerId, params }) => {
    return (pm, isComplete) => {
      let anyUndetermined = false;
      for (const c of puzzle.characters) {
        // Gender is fixed on the character record itself, known from the
        // start regardless of placement — filtering on it first (before
        // touching position) means an excluded character never marks the
        // result "undetermined" just for being unplaced.
        if (params.onlyGender && c.gender !== params.onlyGender) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          anyUndetermined = true;
          continue;
        }
        if (idsOf(params.zoneId).length > 0 && !idsOf(params.zoneId).includes(zoneAt(puzzle, pos))) continue;
        const has = characterHasProperty(puzzle, pm, c.id, params, isComplete);
        if (has === true) return false;
        if (has === undefined) anyUndetermined = true;
      }
      if (anyUndetermined) return undefined;
      return isComplete ? true : undefined;
    };
  },

  // «Esattamente N persone hanno questa proprietà» (sedute su una sedia, uomini, accanto a una finestra…), in tutta la mappa.
  // «In tutto N persone sono…, ma lui/lei non è tra queste»: the count over everybody, and the owner's own verdict
  countAndSelf: ({ clue, puzzle, ownerId, params }) => {
    const count = builders.exactlyNWithProperty({ clue, puzzle, ownerId: null, params });
    const owner = puzzle.characters.find((c) => c.id === ownerId);
    return (pm, isComplete) => {
      const mine = owner ? personHasProperty(puzzle, pm, owner, params, isComplete) : false;
      const selfOk = mine === undefined ? undefined : mine === (params.self === "in");
      const counted = count(pm, isComplete);
      if (selfOk === false || counted === false) return false;
      return selfOk === true && counted === true ? true : undefined;
    };
  },

  exactlyNWithProperty: ({ clue, puzzle, ownerId, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 1;
    return (pm, isComplete) => {
      let yes = 0;
      let undetermined = 0;
      for (const c of puzzle.characters) {
        const has = personHasProperty(puzzle, pm, c, params, isComplete);
        if (has === true) yes++;
        else if (has === undefined) undetermined++;
      }
      return countVerdict(yes, yes + undetermined, wanted, params.countCompare); // too many already, or not enough left: false
    };
  },

  sameRoomTogether: ({ clue, puzzle, ownerId, params }) => {
    return (pm) =>
      pairVerdict(pm, params, (a, b) => {
        const za = zoneAt(puzzle, a);
        return za !== null && za === zoneAt(puzzle, b);
      });
  },
};
