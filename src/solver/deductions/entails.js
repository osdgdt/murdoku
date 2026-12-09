// Does a conclusion follow from the given premises ALONE? (the strict check of a formal deduction, see model/deductions.js)
//
//   entails(puzzle, { facts, clueIds, conclusion, maxWork }) -> "yes" | "no" | "unknown"
//
// `facts` are the facts the premises state (type "at", "not" or "solution"), `clueIds` the clues they cite; the rules of the
// game always hold (one person per row and per column, people only where one can stand, the victim's room, the seals, the
// roles…): they are what the exact solver (solver.js) never breaks. The answer is "yes" when NO complete placement of the
// people keeps the cited clues and the facts and breaks the conclusion — a counterexample is looked for with the exact search,
// on the case with only the cited clues; "no" when one is found; "unknown" when the work budget ends first.
//
// Premises that contradict each other entail anything ("yes"): that is the case inside a hypothesis that is about to fail.
// `witness` (an object, optional): when the answer is "no", its `placements` is set to the counterexample found —
// [{ characterId, row, col }], everybody placed, the premises kept and the conclusion broken (what the path editor shows).
import { solvePuzzle, unaryDomains } from "../solver.js";
import { humanSolve } from "../techniques/engine.js";
import { buildPredicates } from "../predicates/index.js";
import { isOccupiable } from "../../model/grid.js";
import { hasRoles } from "../../model/roles.js";
import { lineKeyFns } from "../../model/sectors.js";
import { hasHiddenNames } from "../../model/placeNames.js";
import { hasFloatingShips } from "../../model/terrain.js";

// Enough for every step the human solver takes on the book cases (a few thousand evaluations each, the hard ones a few
// hundred thousand); a step that needs more is reported as "unknown", never as true.
export const ENTAILS_MAX_WORK = 20_000_000;
// The human solver's quick try before the search (see entails).
const QUICK_MAX_WORK = 2_000_000;

const key = (cell) => `${cell.row}:${cell.col}`;

// The cells each person can take given the facts, or null when the facts contradict each other.
function domainsFrom(puzzle, facts, cells) {
  const fixed = new Map();
  const out = new Map();
  const conflict = (id, cell) => fixed.has(id) && key(fixed.get(id)) !== key(cell);
  for (const fact of facts) {
    if (fact.type === "at") {
      if (conflict(fact.characterId, fact.cell)) return null;
      fixed.set(fact.characterId, fact.cell);
    } else if (fact.type === "solution") {
      for (const p of fact.placements) {
        if (conflict(p.characterId, p.cell)) return null;
        fixed.set(p.characterId, p.cell);
      }
    } else if (fact.type === "not") {
      if (!out.has(fact.characterId)) out.set(fact.characterId, new Set());
      for (const cell of fact.cells) out.get(fact.characterId).add(key(cell));
    } else if (fact.type === "false") {
      return null;
    }
  }
  const domains = new Map();
  for (const character of puzzle.characters) {
    const gone = out.get(character.id);
    const at = fixed.get(character.id);
    let list;
    if (at) list = isOccupiable(puzzle.grid, at.row, at.col) ? [{ row: at.row, col: at.col }] : [];
    else list = cells;
    if (gone) list = list.filter((cell) => !gone.has(key(cell)));
    if (list.length === 0) return null;
    domains.set(character.id, list);
  }
  return domains;
}

// When there are as many people as rows (as columns), every row (column) holds somebody: the cells taken make a matching of the
// rows with the columns that covers every row. A cell that is in no such matching can hold nobody — the map alone forbids it,
// and the exact search is slow to find that out (it tries every way of placing the others first). Cells are taken out of the
// domains in place; returns false when somebody is left with none.
function matchingFilter(puzzle, domains) {
  const { rowKey, colKey } = lineKeyFns(puzzle.grid);
  const people = domains.size;
  const edges = new Map(); // "rk|ck" -> [rk, ck]
  for (const list of domains.values())
    for (const { row, col } of list) edges.set(`${rowKey(row, col)}|${colKey(row, col)}`, [rowKey(row, col), colKey(row, col)]);
  const rows = new Set([...edges.values()].map((e) => e[0]));
  const cols = new Set([...edges.values()].map((e) => e[1]));
  const sides = [];
  if (people === rows.size) sides.push(0);
  if (people === cols.size) sides.push(1);
  if (people > rows.size || people > cols.size) return false;
  if (sides.length === 0) return true;
  const viable = new Set(edges.keys());
  for (const side of sides) {
    const other = 1 - side;
    const adjacency = new Map();
    for (const e of edges.values()) {
      if (!adjacency.has(e[side])) adjacency.set(e[side], []);
      adjacency.get(e[side]).push(e[other]);
    }
    const lines = [...adjacency.keys()];
    // can every line of `side` but `skip` be matched, without the line `banned` of the other side?
    const saturates = (skip, banned) => {
      const owner = new Map();
      const augment = (line, seen) => {
        for (const to of adjacency.get(line)) {
          if (to === banned || seen.has(to)) continue;
          seen.add(to);
          if (!owner.has(to) || augment(owner.get(to), seen)) {
            owner.set(to, line);
            return true;
          }
        }
        return false;
      };
      return lines.every((line) => line === skip || augment(line, new Set()));
    };
    for (const [k, e] of edges) if (viable.has(k) && !saturates(e[side], e[other])) viable.delete(k);
  }
  if (viable.size === edges.size) return true;
  for (const [id, list] of domains) {
    const kept = list.filter(({ row, col }) => viable.has(`${rowKey(row, col)}|${colKey(row, col)}`));
    if (kept.length === 0) return false;
    domains.set(id, kept);
  }
  return true;
}

// The people nothing tells apart (see `interchangeable` in solver.js): not the victim, named by none of the cited clues, alike
// in everything a clue can read (gender…), with the same cells left. Without clues most people are such, and the search
// would otherwise try every way of swapping them.
function interchangeableGroups(sub, domains) {
  const named = JSON.stringify(sub.clues);
  const groups = new Map();
  for (const character of sub.characters) {
    if (character.isVictim || named.includes(JSON.stringify(character.id))) continue;
    const { id, name, iconId, color, bio, ...rest } = character; // eslint-disable-line no-unused-vars
    const signature = JSON.stringify(rest) + "|" + domains.get(id).map(key).join(",");
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(id);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

// The case with only the cited clues (the rest of it untouched).
export function withClues(puzzle, clueIds) {
  const keep = clueIds instanceof Set ? clueIds : new Set(clueIds);
  return { ...puzzle, clues: puzzle.clues.filter((clue) => keep.has(clue.id)) };
}

// What many checks on the same case share (pass it as `context` to `entails`; without it every check makes its own): the
// occupiable cells, each clue's predicate (and the rules of the game, id null), and the counterexamples found so far —
// complete placements that keep the rules. A counterexample found for one check often answers the next ones (taking premises
// out one at a time asks nearly the same question again and again), and trying it costs a few clue evaluations instead of a
// search. Made for a case that does not change: after any change to it, make a new one.
const POOL_SIZE = 1000;
export function entailmentContext(puzzle) {
  const cells = [];
  const { rows, cols } = puzzle.grid.size;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (isOccupiable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
  const plain = !hasRoles(puzzle) && !hasHiddenNames(puzzle) && !hasFloatingShips(puzzle);
  return { puzzle, cells, plain, predicates: plain ? buildPredicates(puzzle) : null, pool: [] };
}

// Keeps a counterexample (a complete placement: [{ characterId, row, col }]) for the next checks.
function remember(ctx, placements) {
  if (!ctx.plain) return;
  ctx.pool.push(new Map(placements.map((p) => [p.characterId, { row: p.row, col: p.col }])));
  if (ctx.pool.length > POOL_SIZE) ctx.pool.shift();
}

// A counterexample already known that fits (its Map, or null): inside the domains (the facts, the conclusion broken) and keeping
// the cited clues.
function knownCounterexample(ctx, domains, predicates) {
  const allowed = [...domains].map(([id, list]) => [id, new Set(list.map(key))]);
  search: for (let i = ctx.pool.length - 1; i >= 0; i--) {
    const placement = ctx.pool[i];
    for (const [id, set] of allowed) if (!set.has(key(placement.get(id)))) continue search;
    for (const { predicate } of predicates) if (predicate(placement, true) === false) continue search;
    return placement;
  }
  return null;
}

const listOf = (map) => [...map].map(([characterId, cell]) => ({ characterId, row: cell.row, col: cell.col }));

export function entails(
  puzzle,
  { facts = [], clueIds = [], conclusion, maxWork = ENTAILS_MAX_WORK, stats = null, context = null, witness = null }
) {
  // «these people are there»: each of them is, one by one
  if (conclusion.type === "solution") {
    let answer = "yes";
    for (const p of conclusion.placements) {
      const one = entails(puzzle, {
        facts,
        clueIds,
        conclusion: { type: "at", characterId: p.characterId, cell: p.cell },
        maxWork,
        stats,
        context,
        witness,
      });
      if (one === "no") return "no";
      if (one === "unknown") answer = "unknown";
    }
    return answer;
  }
  const ctx = context?.puzzle === puzzle ? context : entailmentContext(puzzle);
  const { cells } = ctx;
  const domains = domainsFrom(puzzle, facts, cells);
  if (!domains) return "yes";
  const sub = withClues(puzzle, clueIds);
  const cited = new Set(clueIds);
  const predicates = ctx.plain ? ctx.predicates.filter(({ clue }) => clue.id === null || cited.has(clue.id)) : null;
  // the cells each person keeps under the cited clues alone (sound: a clue only says «false» when nothing can make it true);
  // with roles or names to deduce the clues are judged on each assignment, by the search itself
  if (ctx.plain) {
    const unary = unaryDomains(sub, sub.characters, predicates, cells);
    for (const [id, list] of domains) {
      const allowed = new Set(unary.get(id).map(key));
      const kept = list.filter((cell) => allowed.has(key(cell)));
      if (kept.length === 0) return "yes";
      domains.set(id, kept);
    }
  }
  if (!matchingFilter(puzzle, domains)) return "yes";
  // the conclusion broken: where the counterexample must be
  switch (conclusion.type) {
    case "at": {
      const list = domains.get(conclusion.characterId).filter((cell) => key(cell) !== key(conclusion.cell));
      if (list.length === 0) return "yes";
      domains.set(conclusion.characterId, list);
      break;
    }
    case "not": {
      const inside = new Set(conclusion.cells.map(key));
      const list = domains.get(conclusion.characterId).filter((cell) => inside.has(key(cell)));
      if (list.length === 0) return "yes";
      domains.set(conclusion.characterId, list);
      break;
    }
    case "false":
      break;
    default:
      throw new Error(`unknown fact type ${conclusion.type}`);
  }
  if (!matchingFilter(puzzle, domains)) return "yes";
  const known = ctx.plain ? knownCounterexample(ctx, domains, predicates) : null;
  if (known) {
    if (witness) witness.placements = listOf(known);
    return "no";
  }
  // The human solver's own reasonings, without hypotheses, on the premises: they are what most steps were made of, so they
  // usually settle the question at once — a contradiction means no placement exists, everybody placed is a counterexample.
  // The exact search is left for what they cannot settle (it would try every way of placing everybody, even for a step about two).
  const quick = humanSolve(sub, { maxLevel: "hard", domains, maxWork: Math.min(QUICK_MAX_WORK, maxWork) });
  if (stats) stats.evaluations = (stats.evaluations ?? 0) + (quick.work ?? 0);
  if (quick.status === "contradiction") return "yes";
  if (quick.status === "solved") {
    const found = listOf(quick.placements);
    remember(ctx, found);
    if (witness) witness.placements = found;
    return "no";
  }
  const searchStats = {};
  const symmetric = ctx.plain ? interchangeableGroups(sub, domains) : [];
  const solutions = solvePuzzle(sub, { maxSolutions: 1, domains, interchangeable: symmetric, maxWork, stats: searchStats });
  if (stats) stats.evaluations = (stats.evaluations ?? 0) + (searchStats.evaluations ?? 0);
  if (solutions.length > 0) {
    remember(ctx, solutions[0]);
    if (witness) witness.placements = solutions[0].map(({ characterId, row, col }) => ({ characterId, row, col }));
    return "no";
  }
  if (searchStats.workCapHit || searchStats.nodeCapHit || searchStats.timedOut) return "unknown";
  return "yes";
}
