import { builders as placement } from "./placement.js";
import { builders as rooms } from "./rooms.js";
import { builders as scene } from "./scene.js";
import { builders as logic } from "./logic.js";
import { posOfCharacter, zoneAt, victimId } from "./helpers.js";
import { sealRulePredicate } from "./seals.js";
import { builders as roles, roleRulePredicate } from "./roles.js";
import { builders as terrain } from "./terrain.js";
import { builders as placeNames } from "./placeNames.js";
import { builders as floors } from "./floors.js";
import { builders as sight } from "./sight.js";
import { builders as lights } from "./lights.js";
import { hasRoles } from "../../model/roles.js";
import { hasSeals } from "../../model/grid.js";
import { currentClue, narrowClue } from "../../model/clueUpgrade.js";
import { looseNumbers } from "../../model/clueTypes.js";
import { compareName } from "../../model/clues/shared.js";

export { resolveTargetPositions, victimId } from "./helpers.js";

// type -> builder. Adding a clue type means adding one entry to the family
// module it belongs to; nothing here needs to change.
// The builders of the narrower types that were merged into general ones (inRooms, seated, sameDiagonal…) stay here: a merged clue
// is built by the one that does its job (see narrowClue), and an old clue met outside a document is brought up to date first.
const BUILDERS = { ...placement, ...rooms, ...scene, ...logic, ...roles, ...terrain, ...placeNames, ...floors, ...sight, ...lights };

// «Almeno N» is «esattamente N, o N+1, o…» up to what the map can hold, «al massimo N» is «esattamente il minimo, …, o N», «un numero
// qualsiasi» is any of them (or no number at all, when the number may be left out): each one the exact clue the builders know, so
// the verdict (and what it can already rule out on a partial board) is as sound as theirs.
// The counts that know «almeno / al massimo / un numero qualsiasi» themselves (their builder reads `countCompare`, helpers.js
// countVerdict): one predicate that counts once, instead of one per possible number. «Quante persone…» goes to the general
// builder (its narrow forms, like «nessuno che è…» for 0, say only «esattamente»).
function nativeCountClue(clue, loose) {
  if (loose.length !== 1 || loose[0].param.name !== "count") return null;
  const params = clue.params || {};
  const cmp = loose[0].cmp;
  if (clue.type === "peopleCount") return { ...clue, params: { ...params, countCompare: cmp } };
  const native =
    (clue.type === "inOwnRoom" && params.who === "count") ||
    (clue.type === "inRoom" && Number.isFinite(params.count)) ||
    (clue.type === "peopleNear" && !(params.together === "same" && params.count > 1)) ||
    clue.type === "roomsWithStateCount" ||
    clue.type === "peoplePerRoom" ||
    clue.type === "countAndSelf" ||
    clue.type === "lightsSeen";
  if (!native) return null;
  const narrow = narrowClue(clue);
  return { ...narrow, params: { ...narrow.params, countCompare: cmp } };
}

function looseNumberPredicate(original, puzzle) {
  const clue = currentClue(original);
  const loose = looseNumbers(clue);
  if (loose.length === 0) return null;
  const native = nativeCountClue(clue, loose);
  if (native) {
    const build = BUILDERS[native.type];
    return build ? build({ clue: native, puzzle, ownerId: native.characterId, params: native.params }) : () => undefined;
  }
  const [{ param, cmp }] = loose;
  const n = clue.params[param.name];
  const { rows, cols } = puzzle.grid.size;
  const top = Math.max(puzzle.characters.length, puzzle.grid.zones.length, rows, cols) + 1;
  const low = param.min ?? 0;
  const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
  const values =
    cmp === "atLeast" ? range(Math.max(n, low), top) : cmp === "atMost" ? range(low, n) : param.optional ? [null] : range(low, top);
  const variants = values.map((k) => {
    const params = { ...clue.params, [compareName(param.name)]: "exactly" };
    if (k === null) delete params[param.name];
    else params[param.name] = k;
    return buildPredicate({ ...clue, negate: false, params }, puzzle);
  });
  return (pm, isComplete) => {
    let undecided = false;
    for (const variant of variants) {
      const verdict = variant(pm, isComplete);
      if (verdict === true) return true;
      if (verdict === undefined) undecided = true;
    }
    return undecided ? undefined : false;
  };
}

function buildPositivePredicate(original, puzzle) {
  const loose = looseNumberPredicate(original, puzzle);
  if (loose) return loose;
  const clue = narrowClue(currentClue(original));
  const build = BUILDERS[clue.type];
  if (!build) return () => undefined;
  return build({ clue, puzzle, ownerId: clue.characterId, params: clue.params || {} });
}

// Wraps any clue type's predicate with its negation when clue.negate is set,
// instead of every "not X" needing its own registered type — sound because
// `undefined` (not yet decidable) stays `undefined` either way; only an
// already-settled true/false gets flipped.
export function buildPredicate(clue, puzzle) {
  const positive = buildPositivePredicate(clue, puzzle);
  if (!clue.negate) return positive;
  return (pm, isComplete) => {
    const result = positive(pm, isComplete);
    return result === undefined ? undefined : !result;
  };
}

// Base rule of Murdoku, always on — not a user-addable/removable clue (see
// CLUE_TYPES.victimRoomRule in clueTypes.js, kept `internal: true` purely so
// this has a describe() for validateSolution's violation messages): the
// victim must end up in a room together with EXACTLY one other character —
// that person is the murderer. Companions can only accumulate as more
// characters get placed, never un-accumulate, so ">1 already" is a sound
// prune at any point; "==1" only becomes final once nobody is left unplaced.
function victimRoomRulePredicate(puzzle) {
  return (pm, isComplete) => {
    const vId = victimId(puzzle);
    if (!vId) return undefined;
    const v = posOfCharacter(pm, vId);
    if (!v) return undefined;
    const zv = zoneAt(puzzle, v);
    if (zv === null) return false; // the victim must be inside an actual room
    let companions = 0;
    for (const c of puzzle.characters) {
      if (c.id === vId) continue;
      const pos = posOfCharacter(pm, c.id);
      if (pos && zoneAt(puzzle, pos) === zv) companions++;
    }
    if (companions > 1) return false;
    if (!isComplete) return undefined;
    return companions === 1;
  };
}

export function buildPredicates(puzzle) {
  const clueChecks = puzzle.clues.map((clue) => ({ clue, predicate: buildPredicate(clue, puzzle) }));
  const baseRuleClue = { id: null, type: "victimRoomRule", characterId: null, params: {}, negate: false };
  const rules = [...clueChecks, { clue: baseRuleClue, predicate: victimRoomRulePredicate(puzzle) }];
  // Only a map with seals pays for the seal rule: every other puzzle keeps exactly the predicates it always had.
  if (hasSeals(puzzle.grid)) {
    rules.push({
      clue: { id: null, type: "sealRule", characterId: null, params: {}, negate: false },
      predicate: sealRulePredicate(puzzle),
    });
  }
  // Same for the cases with hidden roles, and only once the roles are known (puzzle.roleOf, see solver/roles.js):
  // without them nobody can be judged.
  if (puzzle.roleOf && hasRoles(puzzle)) {
    rules.push({
      clue: { id: null, type: "roleRule", characterId: null, params: {}, negate: false },
      predicate: roleRulePredicate(puzzle),
    });
  }
  // roles read from the placement (solver/roles.js `rolesByPlace`) must be told which placement is being judged
  return puzzle.roleOf?.watch ? puzzle.roleOf.watch(rules) : rules;
}
