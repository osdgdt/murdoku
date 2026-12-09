// Clue types about rooms: which room, who shares it, who is alone in it.
// Each builder: ({ clue, puzzle, ownerId, params }) -> predicate (pm, isComplete) -> true|false|undefined.
import {
  isNextTo,
  objectPositions,
  posOfCharacter,
  positionsInZone,
  resolveTargetPositions,
  zoneAt,
  zonesAreAdjacent,
  isRoomCorner,
  characterHasProperty,
  personHasProperty,
  createWitnessCheck,
  countVerdict,
} from "./helpers.js";
import { sameFloor, floorOf } from "../../model/sectors.js";
import { carPartOf } from "../../model/icons.js";
import { idsOf } from "../../model/targetSets.js";

// The positions of a target that count for a «shares with» clue: with `where: "ownRoom"` only those in the owner's room.
function lineCandidates(puzzle, pm, a, params) {
  const targets = resolveTargetPositions(pm, puzzle, params.targetId);
  if (targets === null) return null;
  if ((params.where !== "ownRoom" && params.where !== "otherRoom") || (params.axis !== "row" && params.axis !== "col")) return targets;
  const za = zoneAt(puzzle, a);
  if (za === null) return [];
  // «in un'altra stanza»: a room other than the person's own (a target outside any room is in none)
  if (params.where === "otherRoom") return targets.filter((tp) => zoneAt(puzzle, tp) !== null && zoneAt(puzzle, tp) !== za);
  return targets.filter((tp) => zoneAt(puzzle, tp) === za);
}
function sharesLine(puzzle, a, tp, axis) {
  if (axis === "row") return a.row === tp.row;
  if (axis === "col") return a.col === tp.col && sameFloor(puzzle.grid, a, tp);
  if (axis === "floor") return floorOf(puzzle.grid, a.row) >= 0 && floorOf(puzzle.grid, a.row) === floorOf(puzzle.grid, tp.row);
  const za = zoneAt(puzzle, a);
  return za !== null && za === zoneAt(puzzle, tp);
}

export const builders = {
  sharesWith: ({ puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const candidates = lineCandidates(puzzle, pm, a, params);
      if (candidates === null) return undefined;
      const wanted = params.relation !== "notSame";
      return candidates.some((tp) => sharesLine(puzzle, a, tp, params.axis) === wanted);
    };
  },
  // «Condivide una colonna con una botte. Ogni altra colonna con una botte è vuota»: the owner is in a line that has a target, and
  // nobody else is in any other line that has one. Somebody already in such another line: false at once; true when all are placed.
  onlyLineWith: ({ puzzle, ownerId, params }) => {
    const key = (pos) => (params.axis === "row" ? `${pos.row}` : `${floorOf(puzzle.grid, pos.row)}:${pos.col}`);
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      const lines = new Set(targets.map(key));
      const own = key(a);
      if (!lines.has(own)) return false;
      let unplaced = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) unplaced = true;
        else if (lines.has(key(pos)) && key(pos) !== own) return false;
      }
      return unplaced ? undefined : true;
    };
  },
  // In one of the rooms; with a count, exactly that many people (the owner included) are in them. Too many already: false early.
  inRooms: ({ puzzle, ownerId, params }) => {
    const rooms = new Set(params.zoneIds || []);
    const count = params.count || null;
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      if (!rooms.has(zoneAt(puzzle, a))) return false;
      if (!count) return true;
      let inside = 1;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (pos && rooms.has(zoneAt(puzzle, pos))) inside++;
      }
      return countVerdict(inside, isComplete ? inside : Infinity, count, params.countCompare);
    };
  },
  inRoom: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      return zoneAt(puzzle, a) === params.zoneId;
    };
  },

  // The rooms that hold an object of that type are fixed by the map: the verdict is "is the owner in one of them". A door or window
  // lies in the wall between two cells, so it counts for the rooms of both (like "next to a window"). Outside any room: false.
  objectInRoom: ({ clue, puzzle, ownerId, params }) => {
    const rooms = new Set();
    const types = idsOf(params.objectTypeId);
    for (const obj of puzzle.grid.objects) {
      if (!types.includes(obj.typeId)) continue;
      for (const pos of objectPositions(puzzle, obj)) {
        const zone = zoneAt(puzzle, pos);
        if (zone !== null && zone !== undefined) rooms.add(zone);
      }
    }
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      return rooms.has(zoneAt(puzzle, a));
    };
  },

  onlyPersonNear: ({ clue, puzzle, ownerId, params }) => {
    // Needs every character placed to be certain "no one else" holds.
    // With a generic type target (e.g. "a door"), it's enough for the owner
    // to be alone next to at least one instance of that type. With a ROOM as
    // target the whole room counts: nobody else may be next to ANY of its cells
    // (otherwise "the only person next to the garden" could be true while
    // someone else stands beside another corner of it).
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const targets = resolveTargetPositions(pm, puzzle, params.targetId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      const nearTargets = targets.filter((t) => isNextTo(puzzle, a, t));
      if (nearTargets.length === 0) return false;
      if (!isComplete) return undefined;
      // an object on a crossing is one thing: its other three cells count too
      const near = new Set(nearTargets.map((t) => t.group).filter(Boolean));
      const others = targets.some((t) => t.room === true) ? targets : targets.filter((t) => nearTargets.includes(t) || near.has(t.group));
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (pos && others.some((t) => isNextTo(puzzle, pos, t))) return false;
      }
      return true;
    };
  },

  zoneAdjacentTo: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false;
      // resolveTargetPositions already resolves a zone id to every cell in
      // that zone, so a direct room target falls out of the same generic
      // path as a character/object target resolved to its own room.
      const targets = resolveTargetPositions(pm, puzzle, params.zoneId);
      if (targets === null) return undefined;
      if (targets.length === 0) return false;
      return targets.some((t) => zonesAreAdjacent(puzzle.grid, za, zoneAt(puzzle, t)));
    };
  },

  // «È accanto a una stanza vuota»: una casella accanto alla sua (dall'altra parte del muro, sullo stesso piano) è di una stanza
  // dove alla fine non c'è nessuno. Le stanze si riempiono soltanto: se tutte quelle che tocca hanno già qualcuno è falso per
  // sempre; se ne restano più di quante persone mancano, almeno una resterà vuota ed è vero già ora.
  nextToEmptyRoom: ({ puzzle, ownerId }) => {
    const rooms = puzzle.grid.zones.map((z) => ({ id: z.id, cells: positionsInZone(puzzle, z.id) }));
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const near = rooms.filter((z) => z.cells.some((p) => isNextTo(puzzle, a, { ...p, room: true, zoneId: z.id })));
      if (near.length === 0) return false;
      const occupied = new Set();
      let unplaced = 0;
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (pos) occupied.add(zoneAt(puzzle, pos));
        else unplaced++;
      }
      const empty = near.filter((z) => !occupied.has(z.id)).length;
      if (empty === 0) return false;
      if (isComplete || empty > unplaced) return true;
      return undefined;
    };
  },

  neighbourRoom: ({ puzzle, ownerId, params }) => {
    const [dr, dc] = { north: [-1, 0], south: [1, 0], west: [0, -1], east: [0, 1] }[params.direction] || [0, 0];
    // for each room, the rooms that have a cell right on that side of one of its cells (never across floors)
    const beyond = new Map();
    for (const zone of puzzle.grid.zones) {
      const found = new Set();
      for (const cell of positionsInZone(puzzle, zone.id)) {
        const next = { row: cell.row + dr, col: cell.col + dc };
        const other = zoneAt(puzzle, next);
        if (other !== null && other !== zone.id && sameFloor(puzzle.grid, cell, next)) found.add(other);
      }
      beyond.set(zone.id, found);
    }
    const wantsEmpty = params.state === "empty";
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const rooms = beyond.get(zoneAt(puzzle, a));
      if (!rooms || rooms.size === 0) return false; // no room on that side: neither occupied nor empty
      let unplaced = 0;
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (!pos) unplaced++;
        else if (rooms.has(zoneAt(puzzle, pos))) return !wantsEmpty;
      }
      return isComplete || unplaced === 0 ? wantsEmpty : undefined;
    };
  },

  splitRooms: ({ puzzle, ownerId, params }) => {
    const first = new Set(idsOf(params.zoneId));
    const second = new Set(idsOf(params.otherZoneId));
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      const b = posOfCharacter(pm, params.targetId);
      // one of the two outside both groups: it can no longer hold, whatever the other does
      for (const pos of [a, b]) if (pos && !first.has(zoneAt(puzzle, pos)) && !second.has(zoneAt(puzzle, pos))) return false;
      if (!a || !b) return undefined;
      const za = zoneAt(puzzle, a);
      const zb = zoneAt(puzzle, b);
      return (first.has(za) && second.has(zb)) || (second.has(za) && first.has(zb));
    };
  },

  nextToEmptyCar: ({ puzzle, ownerId }) => {
    // the cars of the map: the cells of the two halves of each (a half without partner counts as a car of its own)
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
      const near = list.filter((halves) => halves.some((h) => isNextTo(puzzle, a, h)));
      if (near.length === 0) return false;
      let unplaced = 0;
      const taken = new Set();
      for (const c of puzzle.characters) {
        const pos = posOfCharacter(pm, c.id);
        if (pos) taken.add(pos.row * 1000 + pos.col);
        else unplaced++;
      }
      const empty = near.filter((halves) => !halves.some((h) => taken.has(h.row * 1000 + h.col))).length;
      if (empty === 0) return false;
      if (isComplete || unplaced === 0) return true;
      return undefined;
    };
  },

  aloneWithPersonProperty: ({ clue, puzzle, ownerId, params }) => {
    // Same shape as aloneWithPerson, but instead of checking the lone
    // companion's identity against one chosen character, checks their
    // PERSON_PROPERTY (gender, posture...) once they're known.
    const witnessPossible = createWitnessCheck(puzzle, ownerId, params);
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false;
      if (!witnessPossible(za, a)) return false; // nobody could ever be that companion here
      const others = [];
      let anyUndetermined = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          anyUndetermined = true;
          continue;
        }
        if (zoneAt(puzzle, pos) === za) others.push(c.id);
      }
      if (others.length > 1) return false; // already at least two others there
      // The one person already here can only stay (anybody else arriving makes two): if they do not have the property
      // the clue is lost, with or without the rest of the board.
      if (others.length === 1 && characterHasProperty(puzzle, pm, others[0], params, isComplete) === false) return false;
      if (!isComplete || anyUndetermined) return undefined;
      if (others.length !== 1) return false; // no one else there at all
      return characterHasProperty(puzzle, pm, others[0], params, isComplete) === true;
    };
  },

  onlyOneWithProperty: ({ clue, puzzle, ownerId, params }) => {
    // The owner has the property and no other character does, anywhere on the map. A gender is fixed on the character, so it
    // settles the verdict without waiting for any position; any other property needs the person to be placed.
    return (pm, isComplete) => {
      let undetermined = false;
      for (const c of puzzle.characters) {
        const has = personHasProperty(puzzle, pm, c, params, isComplete);
        if (c.id === ownerId) {
          if (has === false) return false;
        } else if (has === true) {
          return false;
        }
        if (has === undefined) undetermined = true;
      }
      return undetermined ? undefined : true;
    };
  },

  aloneInRoom: ({ clue, puzzle, ownerId, params }) => {
    // With no zoneId, "alone" means in whatever room the owner turns out to
    // be in; with one set, it also requires that specific room.
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false; // not in any room at all
      const only = idsOf(params.zoneId); // one room, or several: in any of them
      if (only.length > 0 && !only.includes(za)) return false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (pos && zoneAt(puzzle, pos) === za) return false;
      }
      return isComplete ? true : undefined;
    };
  },

  // «Tutti nella sua stanza erano X, lui compreso»: everybody in the owner's room has the property (the owner too if `includeSelf`).
  // One person who has not: false at once; unplaced people or unknown properties: undetermined.
  allInOwnRoom: ({ puzzle, ownerId, params }) => {
    const withSelf = params.includeSelf !== false;
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false;
      let undetermined = false;
      for (const c of puzzle.characters) {
        const isOwner = c.id === ownerId;
        if (isOwner && !withSelf) continue;
        const pos = isOwner ? a : posOfCharacter(pm, c.id);
        if (!pos) {
          undetermined = true; // could still join this room
          continue;
        }
        if (zoneAt(puzzle, pos) !== za) continue;
        const has = personHasProperty(puzzle, pm, c, params, isComplete);
        if (has === false) return false;
        if (has === undefined) undetermined = true;
      }
      return undetermined ? undefined : true;
    };
  },

  // Everybody else in the owner's room is in the set. Someone outside it there: false at once; all placed and none: true.
  onlyTheseInRoom: ({ puzzle, ownerId, params }) => {
    const allowed = new Set(params.personIds || []);
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null || za === undefined) return false; // not in any room at all
      for (const c of puzzle.characters) {
        if (c.id === ownerId || allowed.has(c.id)) continue;
        const pos = posOfCharacter(pm, c.id);
        if (pos && zoneAt(puzzle, pos) === za) return false;
      }
      return isComplete ? true : undefined;
    };
  },

  // Alone in the room with that person (or, with a set, with ONE person of the set): nobody else is there. Somebody outside the set
  // in the room, two of the set, or all of the set placed elsewhere: false at once; all placed and one of the set there: true.
  aloneWithPerson: ({ clue, puzzle, ownerId, params }) => {
    const set = new Set(idsOf(params.targetId).filter((id) => id !== ownerId));
    return (pm, isComplete) => {
      if (set.size === 0) return undefined;
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false;
      let members = 0;
      let notYetPlaced = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        const member = set.has(c.id);
        if (!pos) {
          if (member) notYetPlaced = true;
          continue;
        }
        if (zoneAt(puzzle, pos) !== za) continue;
        if (!member) return false;
        members++;
      }
      if (members > 1) return false;
      if (members === 0 && !notYetPlaced) return false;
      return isComplete ? members === 1 : undefined;
    };
  },

  inRoomCorner: ({ clue, puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const z = zoneAt(puzzle, a);
      if (z === null) return false; // not in any room at all
      return isRoomCorner(puzzle.grid, a, z);
    };
  },

  // «Nella sua stanza ci sono esattamente N uomini accanto a uno scaffale»: the people of the owner's room (the owner too) that
  // have the property (and the gender, if one is asked), counted exactly.
  peopleInOwnRoom: ({ puzzle, ownerId, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 1;
    const gender = params.property === "male" || params.property === "female" ? params.property : params.onlyGender;
    const filtered = params.property && params.property !== "male" && params.property !== "female";
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false;
      let yes = 0;
      let undetermined = 0;
      for (const c of puzzle.characters) {
        if (gender && c.gender !== gender) continue; // fixed on the record: an unplaced person of the other gender never counts
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          undetermined++; // could still join this room
          continue;
        }
        if (zoneAt(puzzle, pos) !== za) continue;
        const has = filtered ? personHasProperty(puzzle, pm, c, params, isComplete) : true;
        if (has === true) yes++;
        else if (has === undefined) undetermined++;
      }
      return countVerdict(yes, yes + undetermined, wanted, params.countCompare); // too many already, or not enough left: false
    };
  },

  someoneInRoomWithProperty: ({ clue, puzzle, ownerId, params }) => {
    const witnessPossible = createWitnessCheck(puzzle, ownerId, params);
    return (pm, isComplete) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const za = zoneAt(puzzle, a);
      if (za === null) return false;
      if (!witnessPossible(za, a)) return false; // nobody could ever be that someone in this room
      let anyUndetermined = false;
      for (const c of puzzle.characters) {
        if (c.id === ownerId) continue;
        const pos = posOfCharacter(pm, c.id);
        if (!pos) {
          anyUndetermined = true;
          continue;
        } // could still join this room
        if (zoneAt(puzzle, pos) !== za) continue;
        const has = characterHasProperty(puzzle, pm, c.id, params, isComplete);
        if (has === true) return true;
        if (has === undefined) anyUndetermined = true;
      }
      if (anyUndetermined) return undefined;
      return isComplete ? false : undefined;
    };
  },
};
