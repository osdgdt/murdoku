import { idsOf } from "../../model/targetSets.js";
import { roleAllowsCell } from "../../model/roles.js";
import { hasSectors, sectorIndexAt, localRow } from "../../model/sectors.js";
import { isDirection } from "../../util/geometry.js";
import { posOfCharacter, zoneAt, characterHasProperty, personHasProperty } from "./helpers.js";
import { buildPredicate } from "./index.js";

// Hidden roles in the predicates. A role is not part of a position: it travels in `puzzle.roleOf`, a runtime-only
// Map<characterId, roleId|null> (see model/roles.js `withRoles`), so the search keeps placing {row, col} as always and the
// solver only has to try the possible assignments of roles around it (solver/roles.js). Where the map has no entry for a
// character (or there is no map at all: the board of a player, the human solver) the role is UNKNOWN and every
// predicate here answers `undefined` — never a guess.

// Who has which role: the roleId, null (no role) or undefined (not known).
export function roleOfCharacter(puzzle, characterId) {
  const map = puzzle.roleOf;
  return map && map.has(characterId) ? map.get(characterId) : undefined;
}

// Base rule of the cases with roles, always on like the victim and seal rules (see predicates/index.js): a person
// stands only where their role allows (noble areas, task squares). It judges a person as soon as both the cell and the
// role are known, and never prunes anything that could still be completed.
//
// A role with the rule "onePerSector" (the train's outlaw) also needs exactly one person in each map of the case (each
// wagon, each floor): two in one break it as soon as they are known, and a finished board with one that has none breaks it too.
export function roleRulePredicate(puzzle) {
  const perWagon = hasSectors(puzzle.grid) ? (puzzle.roles?.defs || []).filter((d) => d.rule === "onePerSector").map((d) => d.id) : [];
  return (pm, isComplete) => {
    let undecided = false;
    const inWagon = new Map(); // roleId -> how many people of that role are in each wagon
    for (const roleId of perWagon)
      inWagon.set(
        roleId,
        puzzle.grid.sectors.map(() => 0)
      );
    for (const c of puzzle.characters) {
      const pos = posOfCharacter(pm, c.id);
      const role = roleOfCharacter(puzzle, c.id);
      if (!pos || role === undefined) {
        undecided = true;
        continue;
      }
      if (!roleAllowsCell(puzzle, role, pos.row, pos.col)) return false;
      if (role && inWagon.has(role) && ++inWagon.get(role)[sectorIndexAt(puzzle.grid, pos.row, pos.col)] > 1) return false;
    }
    if (undecided) return isComplete ? true : undefined;
    for (const counts of inWagon.values()) if (counts.some((n) => n === 0)) return false;
    return true;
  };
}

// "<owner> è un <ruolo>" / with `roleId: "*"`: has any role at all (a task, an outlaw's mark). Needs no position: it is
// settled by the role alone.
function hasRole({ ownerId, puzzle, params }) {
  return () => {
    const roles = idsOf(params.roleId); // one role, or several: any of them
    if (roles.length === 0) return undefined;
    const role = roleOfCharacter(puzzle, ownerId);
    if (role === undefined) return undefined;
    return roles.includes("*") ? role !== null : roles.includes(role);
  };
}

// "<owner> ha lo stesso ruolo di <persona>" (or a different one). "The same" needs a role: two people without one do not share it.
// Settled by the two roles alone.
function sameRole({ ownerId, puzzle, params }) {
  return () => {
    if (!params.targetId) return undefined;
    const own = roleOfCharacter(puzzle, ownerId);
    const other = roleOfCharacter(puzzle, params.targetId);
    if (own === undefined || other === undefined) return undefined;
    const same = own !== null && own === other;
    return params.relation === "notSame" ? !same : same;
  };
}

// "Tutti i <ruolo> erano in <stanza>": every person with the role stands in that room. A person already placed outside
// settles it (false); true only when everybody's role is known and the board is complete.
function roleAllInRoom({ puzzle, params }) {
  return (pm, isComplete) => {
    const zones = idsOf(params.zoneId); // one room, or several: in any of them
    if (!params.roleId || zones.length === 0) return undefined;
    let undecided = false;
    for (const c of puzzle.characters) {
      const role = roleOfCharacter(puzzle, c.id);
      if (role === undefined) {
        undecided = true;
        continue;
      }
      if (role !== params.roleId) continue;
      const pos = posOfCharacter(pm, c.id);
      if (!pos) {
        undecided = true;
        continue;
      }
      if (!zones.includes(zoneAt(puzzle, pos))) return false;
    }
    return undecided && !isComplete ? undefined : true;
  };
}

// "<owner> era a nord di tutti i <ruolo>": owner is on that side of every OTHER person with the role (and there is at
// least one such person). One who is not on that side settles it (false); true needs every role known and the board complete.
function roleDirection({ ownerId, puzzle, params }) {
  return (pm) => {
    if (!params.roleId || !params.direction) return undefined;
    const a = posOfCharacter(pm, ownerId);
    if (!a) return undefined;
    let found = 0;
    let undecided = false;
    for (const c of puzzle.characters) {
      if (c.id === ownerId) continue;
      const role = roleOfCharacter(puzzle, c.id);
      if (role === undefined) {
        undecided = true;
        continue;
      }
      if (role !== params.roleId) continue;
      const pos = posOfCharacter(pm, c.id);
      if (!pos) {
        undecided = true;
        continue;
      }
      // on a skyscraper every floor is compared by the row of its own floor (and the column): «north of all the knights» takes in every floor
      if (
        !isDirection(
          params.direction,
          { row: localRow(puzzle.grid, a.row), col: a.col },
          { row: localRow(puzzle.grid, pos.row), col: pos.col }
        )
      )
        return false;
      found++;
    }
    if (undecided) return undefined;
    return found > 0;
  };
}

// «Una persona con il ruolo X è su un oggetto di quel tipo» (quantifier "some") / «Tutte le persone con il ruolo X sono su …»
// ("all", e ce n'è almeno una). Una persona già sull'oggetto basta a dire vero per "some"; una fuori dice falso per "all".
function roleOnObjectType({ puzzle, params }) {
  return (pm) => {
    if (!params.roleId || idsOf(params.objectTypeId).length === 0) return undefined;
    const all = params.quantifier === "all";
    let found = 0;
    let undecided = false;
    for (const c of puzzle.characters) {
      const role = roleOfCharacter(puzzle, c.id);
      if (role === undefined) {
        undecided = true;
        continue;
      }
      if (role !== params.roleId) continue;
      const on = characterHasProperty(puzzle, pm, c.id, { property: "sittingOn", objectTypeId: params.objectTypeId });
      if (on === undefined) {
        undecided = true;
        continue;
      }
      if (on) {
        if (!all) return true;
        found++;
      } else if (all) {
        return false;
      }
    }
    if (undecided) return undefined;
    return all ? found > 0 : false;
  };
}

// «Una persona con il ruolo X [qualsiasi indizio su una persona]» / «Tutte le persone con il ruolo X …»: the nested clue is judged for each
// person with the role as if it were about them. "some": true as soon as one does; "all": false as soon as one does not, true when the
// roles are all known, the people judged and there is at least one.
function roleSatisfies({ puzzle, params }) {
  const nested = params.customClue;
  const parts = new Map(); // characterId -> predicate of the nested clue for that person (built when first needed)
  const partFor = (id) => {
    if (!parts.has(id))
      parts.set(id, buildPredicate({ characterId: id, type: nested.type, params: nested.params || {}, negate: nested.negate }, puzzle));
    return parts.get(id);
  };
  return (pm, isComplete) => {
    if (!params.roleId || !nested?.type) return undefined;
    const all = params.quantifier === "all";
    const none = params.quantifier === "none";
    let found = 0;
    let undecided = false;
    for (const c of puzzle.characters) {
      const role = roleOfCharacter(puzzle, c.id);
      if (role === undefined) {
        undecided = true;
        continue;
      }
      if (role !== params.roleId) continue;
      const verdict = partFor(c.id)(pm, isComplete);
      if (verdict === undefined) {
        undecided = true;
        continue;
      }
      if (verdict) {
        if (none) return false;
        if (!all) return true;
        found++;
      } else if (all) {
        return false;
      }
    }
    if (undecided) return undefined;
    return none ? true : all ? found > 0 : false;
  };
}

// «È l'unico del suo ruolo che…»: the owner has the property and nobody else with the owner's role does. Needs the roles.
function onlyOfOwnRole({ puzzle, ownerId, params }) {
  return (pm, isComplete) => {
    const mine = roleOfCharacter(puzzle, ownerId);
    if (mine === undefined) return undefined;
    if (mine === null) return false; // no role: nobody to be the only one of
    let undetermined = false;
    for (const c of puzzle.characters) {
      const role = roleOfCharacter(puzzle, c.id);
      if (role === undefined) {
        undetermined = true;
        continue;
      }
      if (role !== mine) continue;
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
}

export const builders = { hasRole, sameRole, roleAllInRoom, roleDirection, roleOnObjectType, roleSatisfies, onlyOfOwnRole };
