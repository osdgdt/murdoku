import { hasRoles, roleAllowsCell, withRoles, hasRoleCells } from "../model/roles.js";
import { isOccupiable } from "../model/grid.js";
import { buildPredicates } from "./predicates/index.js";
import { solveOverAssignments } from "./assignments.js";

// Searching a case with hidden roles. The roles are a second unknown beside the places, but they do not change how
// the places are searched: for every way of giving a role to each person that respects the declared numbers (and that
// no clue about roles alone rules out), the ordinary search runs with that assignment known (`puzzle.roleOf`, read by
// the predicates in predicates/roles.js). What the caller wants to know is where the people stand, so solutions are
// counted over the PLACES: the same places reached with two different assignments are one solution.
//
// `solveWithRoles(puzzle, options, solve)` takes the plain search as `solve` (solver.js passes itself: this module
// must not import it back). The result has the same shape as solve()'s, with a `role` on every placement.

// The roles a person may be given, in order: every role, then "no role" unless everybody must have one.
function roleChoices(puzzle) {
  const ids = puzzle.roles.defs.map((d) => d.id);
  return puzzle.roles.everyone ? ids : [...ids, null];
}

// Clues whose truth depends on the roles of PEOPLE OTHER than their owner (or of nobody in particular): any of them in the
// case makes everybody's role matter.
const ABOUT_EVERYBODY = new Set(["roleDirection", "roleOnObjectType", "roleAllInRoom", "roleSatisfies", "onlyOfOwnRole"]);
// Clues that read the role of their own owner only.
const ABOUT_OWNER = new Set(["hasRole", "hasPiece", "seesCount", "seesTarget"]);

// Whose role can change anything about the case: a person's role matters through the clues about the role of its owner,
// through the clues about everybody's, through the rules of the role (where they may stand, numbers, one per wagon). When no
// rule of the case reads it, a person's role is free: whichever they get, the places that satisfy the case are the same, so
// the search tries a single one for them instead of all (the pieces of chess give a case a lot of roles: 7 roles for 6
// people are 117,649 assignments, nearly all of them the same case to the search). Returns the ids of the people whose role matters
// (null: everybody's does).
function peopleWhoseRoleMatters(puzzle) {
  const roles = puzzle.roles;
  const plainRoles = roles.defs.every((d) => d.rule === "none") && Object.keys(roles.counts || {}).length === 0;
  if (!plainRoles || hasRoleCells(puzzle.grid)) return null;
  const owners = new Set();
  let everybody = false;
  const visit = (spec, owner) => {
    if (!spec || typeof spec !== "object") return;
    if (ABOUT_EVERYBODY.has(spec.type)) everybody = true;
    if (ABOUT_OWNER.has(spec.type) && owner) owners.add(owner);
    const params = spec.params || {};
    // a clue made of other clues (or about "someone who...") may read anybody's role: stay safe, everybody's matters
    if (spec.type === "orGeneral" || params.customClue) everybody = true;
    // the conditions of «più condizioni» are about whoever the clue speaks of: one that nests a clue may read anybody's role
    if (Array.isArray(params.conditions) && params.conditions.some((c) => c?.params?.customClue)) everybody = true;
    for (const key of ["a", "b"]) visit(params[key], spec.characterId ?? owner);
  };
  for (const clue of puzzle.clues) visit(clue, clue.characterId);
  return everybody ? null : owners;
}

// The assignments Map<characterId, roleId|null> worth searching: the declared numbers hold, every person can stand
// somewhere (a cell their role allows), and no clue is false by the roles alone.
export function* roleAssignments(puzzle) {
  const characters = puzzle.characters;
  const choices = roleChoices(puzzle);
  const counts = puzzle.roles.counts || {};

  // Cells each role could use at all (a role whose squares are all reserved for others cannot be given to anyone).
  const usable = new Map();
  for (const role of choices) {
    let any = false;
    for (let r = 0; r < puzzle.grid.size.rows && !any; r++) {
      for (let c = 0; c < puzzle.grid.size.cols && !any; c++) {
        if (isOccupiable(puzzle.grid, r, c) && roleAllowsCell(puzzle, role, r, c)) any = true;
      }
    }
    usable.set(role, any);
  }

  // Judged with the roles known so far and nobody placed: only a clue that the roles alone contradict says false.
  const live = new Map();
  const judge = buildPredicates(withRoles(puzzle, live));
  const empty = new Map();
  const contradicted = () => judge.some(({ predicate }) => predicate(empty, false) === false);

  const matters = peopleWhoseRoleMatters(puzzle);
  const used = new Map(choices.map((role) => [role, 0]));
  const capacityOf = (role) => (role !== null && Number.isInteger(counts[role]) ? counts[role] : Infinity);

  function* assign(index) {
    if (index === characters.length) {
      for (const role of choices) {
        if (role !== null && Number.isInteger(counts[role]) && used.get(role) !== counts[role]) return;
      }
      yield new Map(live);
      return;
    }
    // The people still to get a role must be enough to fill the numbers still missing.
    let missing = 0;
    for (const role of choices) if (role !== null && Number.isInteger(counts[role])) missing += Math.max(0, counts[role] - used.get(role));
    if (missing > characters.length - index) return;

    const character = characters[index];
    // a person whose role nobody reads gets one role only: "no role" when that is allowed, else the first
    const free = matters !== null && !matters.has(character.id);
    for (const role of free && !puzzle.roles.everyone ? [null] : choices) {
      if (!usable.get(role) || used.get(role) >= capacityOf(role)) continue;
      used.set(role, used.get(role) + 1);
      live.set(character.id, role);
      if (!contradicted()) yield* assign(index + 1);
      live.delete(character.id);
      used.set(role, used.get(role) - 1);
      if (free) break;
    }
  }
  yield* assign(0);
}

// A clue that has anything to do with roles or pieces (also nested in another clue): the places search leaves it out.
const ROLE_CLUE = /role|piece|sees/i;
// The most places the first search may find before the roles are put to it; beyond it the roles are searched the old way.
const PLACES_LIMIT = 2000;

// Roles after places. Trying every assignment of roles with a full search of the places each (4,096 of them for 12 people and one
// role) repeats the same search: the places that satisfy the clues about places do not depend on the roles. So the places are searched
// ONCE, without the clues about roles, and each solution found is then asked whether SOME assignment of roles makes all the clues
// true (every clue is judged again, on the complete placement). Same answer as the old way, the search paid once. Returns null when
// this cannot be used (the roles have rules about where they may stand, or the first search found too many places): the caller
// searches the old way.
function solveRolesAfterPlaces(puzzle, options, solve) {
  if (hasRoleCells(puzzle.grid) || puzzle.roles.defs.some((d) => d.rule !== "none")) return null;
  const maxSolutions = options.maxSolutions ?? 2;
  const placesOnly = { ...puzzle, roles: undefined, clues: puzzle.clues.filter((clue) => !ROLE_CLUE.test(JSON.stringify(clue))) };
  const own = {};
  const places = solve(placesOnly, { ...options, stats: own, maxSolutions: PLACES_LIMIT, onProgress: null });
  if (places.length >= PLACES_LIMIT) return null;

  const found = [];
  const pending = places.map((solution) => ({ solution, map: new Map(solution.map((p) => [p.characterId, { row: p.row, col: p.col }])) }));
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let timedOut = !!own.timedOut;
  let tried = 0;
  for (const roleOf of pending.length > 0 ? roleAssignments(puzzle) : []) {
    if (
      (++tried & 255) === 0 &&
      ((options.deadline != null && now() >= options.deadline) || (options.shouldStop && options.shouldStop()))
    ) {
      timedOut = true;
      break;
    }
    const judge = buildPredicates(withRoles(puzzle, roleOf));
    for (let i = pending.length - 1; i >= 0 && found.length < maxSolutions; i--) {
      if (judge.some(({ predicate }) => predicate(pending[i].map, true) === false)) continue;
      found.push(pending[i].solution.map((p) => ({ ...p, role: roleOf.get(p.characterId) ?? null })));
      pending.splice(i, 1);
    }
    if (pending.length === 0 || found.length >= maxSolutions) break;
  }
  if (options.stats) Object.assign(options.stats, { ...own, timedOut });
  return found;
}

export function solveWithRoles(puzzle, options, solve) {
  if (!hasRoles(puzzle)) return solve(puzzle, options);
  const late = solveRolesAfterPlaces(puzzle, options, solve);
  if (late) return late;
  return solveOverAssignments({
    options,
    solve,
    assignments: () => roleAssignments(puzzle),
    attach: (roleOf) => withRoles(puzzle, roleOf),
    annotate: (solution, roleOf) => solution.map((p) => ({ ...p, role: roleOf.get(p.characterId) ?? null })),
  });
}
