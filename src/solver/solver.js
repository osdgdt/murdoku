import { buildPredicates } from "./predicates/index.js";
import { dependenciesOf } from "./predicates/dependencies.js";
import { buildLinks } from "./links.js";
import { isOccupiable } from "../model/grid.js";
import { lineKeyFns, capacityOf } from "../model/sectors.js";
import { hasRoles } from "../model/roles.js";
import { solveWithRoles } from "./roles.js";
import { hasHiddenNames } from "../model/placeNames.js";
import { hasFloatingShips } from "../model/terrain.js";
import { solveWithShips } from "./ships.js";
import { solveWithNames } from "./names.js";
import { propagate, FORWARD_CHECK_MAX_ROUNDS, FORWARD_CHECK_MAX_EVALUATIONS, FORWARD_CHECK_MAX_SUBSET_OPS } from "./propagation.js";

// Backtracking search over row/column-distinct placements of every character
// on the grid, pruned by clue predicates. Stops once `maxSolutions` solutions
// are found (default 2, enough to answer "is it unique?").
//
// `fixedPlacements` (Map<characterId,{row,col}>) pins some characters to a
// known cell instead of searching their row/col from scratch — used by the
// hint system to search only the space consistent with what the player has
// already confirmed. `solvePuzzle` only reads from it, never mutates it.
//
// `maxNodes` is a work budget independent of `maxSolutions`: some predicates
// (onlyPersonNear, aloneWithPerson) don't prune until the board is complete,
// so a lightly-clued puzzle could otherwise force near-exhaustive traversal
// before the solver even determines "few or no solutions." When the optional
// `stats` out-param is passed, it's filled with `{ nodesVisited, nodeCapHit }`
// so callers can tell whether the returned solutions are the complete set.
//
// `maxWork` is a second, deterministic budget: clue evaluations plus WORK_NODE_WEIGHT per node (see stats.evaluations).
// Unlike `maxNodes` it means the same effort whatever the search strategy (a node with forward checking costs ~15
// times one without), so it is the budget to use when the strategy may change. `stats.workCapHit` says it ended the search.
//
// `forwardCheckMinRemaining` (default 0 = forward-check at every node): skip the forward check when fewer characters than
// this are still to place. Near the leaves a subtree is small and the check costs more than it saves; on a hard 9x9 case
// 4 is ~25% faster in time although it visits 4x more nodes (so judge it by `maxWork`, not by `maxNodes`).
//
// `slice` ({ index, count }, default null = the whole search): explore only the index-th of `count` parts of the search tree,
// so that `count` workers can each take one and, together, visit every node exactly once. The parts are cut at the second
// level of the tree (every free cell of the second character, over every first move, is dealt out in turn), which is
// deterministic because the search is: every worker makes the same choices up to that level and only descends into its
// own share. `stats.nodesVisited` etc. then count the work of that part alone.
//
// `forwardCheck` (opt-in, default false — every existing caller/test is
// completely unaffected unless it explicitly asks for this) makes the search
// propagation-aware: after a tentative placement passes its own
// `violatesAny()` check, also run propagate() on everyone still unplaced. A
// DEFINITE contradiction from propagate() (never a merely-capped/inconclusive
// result — see tryPlace below) means this whole branch can never lead to a
// valid solution, so it's pruned immediately instead of being explored
// node-by-node down to wherever `violatesAny()` would eventually catch it (or
// exhausting the node budget without ever catching it at all). This is the
// standard CSP "forward checking" technique — it can only ever prune
// branches that were already dead, so it changes how FAST a search finds its
// answer, never WHICH solutions it finds.
//
// `domains` (opt-in, Map<characterId, Array<{row,col}>>, default null —
// every existing caller/test is unaffected unless it explicitly passes
// this) restricts a character's cell enumeration to a precomputed candidate
// list instead of scanning the whole grid, and drives a static
// most-constrained-variable ordering (see `order` below) — typically seeded
// from propagate()'s own domain-narrowing fixed point (deriveSolution.js,
// hints.js's computeWave). A character with no entry in `domains` still
// gets the full scan (safe fallback). This can only prune cells already
// proven impossible by the same predicate contract forwardCheck relies on
// — same "changes speed, never the answer" guarantee.
//
// Search strategy (this is where the 16x16 grids are won or lost):
//  1. Unary domains: before searching, every character's cells are filtered by the clues that
//     can be judged with that character alone on the board (a clue like "is in the Kitchen" or
//     "is in a corner" removes cells at no search cost). Skipped when the caller supplies its
//     own `domains` (propagate()'s fixed point already contains this and more).
//  2. Dynamic most-constrained-variable ordering: at every node the character with the fewest
//     cells still free (rows/columns already used are not free) is placed next, and a character
//     left with none ends the branch at once (domain wipe-out).
// Both are pure pruning: the SET of solutions found never changes (test-solver-differential.js
// checks it against a plain reference search); only how fast, and in what order, they come.
//
// Incremental checking (`incremental`, default true): after a placement, only the clues whose
// verdict can depend on THAT character (predicates/dependencies.js) are re-evaluated, plus the
// ones that watch everybody; with `incremental: false` every clue is checked every time (the
// differential test runs both and compares).
//
// `onProgress(fraction)` (default none) is called now and then (at most every `progressIntervalMs`, 100 by default; checked
// every 256 nodes) with an ESTIMATE of how much of the search tree has been explored, from 0 to 1: at every level of
// the current path, the children already finished are weighed by the share of the tree they stand for. It never goes
// back (the search is a depth-first walk in a fixed order), but it is only an estimate: the branches are not all the
// same size, so the bar can crawl or leap. With `slice` the fraction is the position in the WHOLE tree, so every slice
// of one search reports about the same number. It is not called again at the end: the caller knows when the search ends.
//
// `deadline` (a performance.now() time in ms) and `shouldStop()` are wall-clock/cooperative
// `interchangeable` (opt-in, default null): groups of characters (arrays of ids) that nothing tells apart — no clue names them,
// they can take the same cells and every clue treats them alike. Any solution stays a solution when they swap places, so
// only the ones where each group's cells come in the group's order (row by row) are looked for: up to k! times less work for a
// group of k. Only for "is there a solution?" questions (formal deductions, deductions/entails.js): the solutions it skips are
// those swaps, so it must not be used to count solutions or to judge uniqueness.
//
// `deadline` (a performance.now() time in ms) and `shouldStop()` are wall-clock/cooperative
// limits, polled every few hundred nodes: when either fires the search stops like a node cap
// and `stats.timedOut` says so. Without them a pathological case can run for minutes.
// A node weighs this many clue evaluations when work is added up (measured: ~1 us per node and ~0.33 us per evaluation).
export const WORK_NODE_WEIGHT = 3;

// A case with hidden roles (model/roles.js) is searched with the roles chosen along the way (`roleSearch`, from
// solver/roles.js): placing a person also gives them one of the roles that may stand on that cell, in `puzzle.roleOf`. The same for the places whose
// name is to be deduced (model/placeNames.js, solver/names.js: `puzzle.nameOf`). Everything else is untouched.
export function solvePuzzle(puzzle, options = {}) {
  if (hasFloatingShips(puzzle)) return solveWithShips(puzzle, options, solvePuzzle);
  if (hasHiddenNames(puzzle) && !puzzle.nameOf) return solveWithNames(puzzle, options, solvePuzzle);
  if (hasRoles(puzzle) && !puzzle.roleOf) return solveWithRoles(puzzle, options, solvePuzzle);
  return solvePlacements(puzzle, options);
}

function solvePlacements(
  puzzle,
  {
    maxSolutions = 2,
    fixedPlacements = null,
    maxNodes = Infinity,
    maxWork = Infinity,
    stats = null,
    forwardCheck = false,
    forwardCheckMinRemaining = 0,
    slice = null,
    domains = null,
    deadline = null,
    shouldStop = null,
    incremental = true,
    onProgress = null,
    progressIntervalMs = 100,
    interchangeable = null,
    // { live, choicesFor(characterId), counts }: `live` is the puzzle.roleOf Map this search fills and empties
    roleSearch = null,
    maintain = true,
  } = {}
) {
  const characters = puzzle.characters;
  const { rows, cols } = puzzle.grid.size;
  const { rowKey, colKey, pillarKey } = lineKeyFns(puzzle.grid); // a line is its number, or (map, number) in a case with several maps
  const predicates = buildPredicates(puzzle);
  const solutions = [];

  // MRV (most-constrained-variable), static ordering, opt-in via `domains`
  // (typically seeded from propagate()'s own fixed point — see
  // deriveSolution.js/hints.js). A character absent from `domains` sorts
  // LAST, tied with every other absent character — "unknown size" must
  // never be treated as "small," or a possibly-huge search gets
  // front-loaded. Ties (including the all-absent case, i.e. `domains`
  // omitted) fall through to the ORIGINAL rule: placing the victim first
  // tends to prune "aloneWithPerson"-style clues earlier.
  //
  // `sizeA - sizeB` is NOT used directly when both are Infinity (Infinity -
  // Infinity === NaN, and a comparator that can return NaN has unreliable
  // sort behavior) — the equality check below sidesteps that, and also
  // means: when `domains` is omitted, every pair compares Infinity===Infinity,
  // this branch is never taken, and `order` is byte-identical to before this
  // option existed for every existing caller.
  //
  // Static only (computed once, not re-ranked at each recursion depth): a
  // full dynamic MRV would need backtrack/tryPlace to re-rank the remaining
  // characters after every placement, a materially bigger restructure. This
  // static pass already captures most of the value here, since `domains` is
  // normally seeded from propagate()'s own fixed point — all the free
  // cross-character narrowing propagation could find is already baked into
  // the sizes being sorted on; only search-time row/col consumption is left
  // dynamic, and that's already handled per-node by forwardCheck.
  const domainSize = (character) => domains?.get(character.id)?.length ?? Infinity;
  const order = [...characters].sort((a, b) => {
    const sizeA = domainSize(a);
    const sizeB = domainSize(b);
    if (sizeA !== sizeB) return sizeA - sizeB;
    return (b.isVictim ? 1 : 0) - (a.isVictim ? 1 : 0);
  });

  const usedRows = new Set();
  const usedCols = new Set();
  const usedPillars = new Set(); // skyscraper only: the vertical lines
  const placementMap = new Map();
  let nodesVisited = 0;
  // The work done, in clue evaluations (every predicate call, the search's own and the forward checks'): unlike the
  // node count it stays comparable when the search strategy changes (a node can cost 2 µs or 30 µs), and unlike
  // the time it does not depend on the machine. Reported in `stats.evaluations`.
  let evaluations = 0;
  let nodeCapHit = false;
  let workCapHit = false;
  let timedOut = false;
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const stopped = () => nodeCapHit || workCapHit || timedOut;
  // Polled every 256 nodes (a node is cheap, a clock read is not free).
  function timeIsUp() {
    if ((nodesVisited & 255) !== 0) return false;
    if ((deadline != null && now() >= deadline) || (shouldStop && shouldStop())) timedOut = true;
    if (onProgress && !timedOut) {
      const at = now();
      if (at - lastProgressAt >= progressIntervalMs) {
        lastProgressAt = at;
        onProgress(progressEstimate());
      }
    }
    return timedOut;
  }

  // Progress: for each level of the path being explored, how many of the node's children (free cells of the character
  // placed there) there are, and how many were finished before the one under way.
  const pathChildren = new Int32Array(order.length + 1);
  const pathDone = new Int32Array(order.length + 1);
  let lastProgressAt = onProgress ? now() : 0;
  function progressEstimate() {
    let fraction = 0;
    let share = 1; // the part of the whole tree one child of the current level stands for
    for (let depth = 0; depth <= placementMap.size && depth < pathChildren.length; depth++) {
      const children = pathChildren[depth];
      if (children === 0) break;
      fraction += (share * pathDone[depth]) / children;
      share /= children;
    }
    return Math.min(1, fraction);
  }

  // Each character's candidate cells: the caller's `domains`, else the unary domains (see the
  // header), else every occupiable cell. Cells that cannot hold anyone are dropped once, here.
  const allCells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (isOccupiable(puzzle.grid, r, c)) allCells.push({ row: r, col: c });
  const unaryWork = { n: 0 };
  // with roles, a cell stays when SOME role may be there; `rolesAt` remembers which (character -> cell index -> roles)
  const rolesAt = roleSearch ? new Map() : null;
  const given = roleSearch
    ? roleDomains(characters, predicates, domains, allCells, roleSearch, cols, rolesAt, unaryWork)
    : (domains ?? unaryDomains(puzzle, characters, predicates, allCells, unaryWork));
  evaluations += unaryWork.n;
  const candidates = new Map();
  for (const character of characters) {
    const fixed = fixedPlacements && fixedPlacements.get(character.id);
    const list = fixed ? [fixed] : (given.get(character.id) ?? allCells);
    candidates.set(
      character.id,
      list.filter(({ row, col }) => isOccupiable(puzzle.grid, row, col))
    );
  }

  // each character of an interchangeable group: the group, and its place in it
  const groupOf = new Map();
  for (const group of interchangeable ?? []) group.forEach((id, index) => groupOf.set(id, { group, index }));
  const cellIndex = ({ row, col }) => row * cols + col;
  // `character` at `cell` keeps the order of its group (the members placed before it in the group lower, after it higher)
  const keepsOrder = (character, cell) => {
    const member = groupOf.get(character.id);
    if (!member) return true;
    const here = cellIndex(cell);
    for (let i = 0; i < member.group.length; i++) {
      if (i === member.index) continue;
      const at = placementMap.get(member.group[i]);
      if (!at) continue;
      if (i < member.index ? cellIndex(at) > here : cellIndex(at) < here) return false;
    }
    return true;
  };

  const sliceDepth = order.length >= 2 ? 1 : 0; // the level of the tree at which a slice's share is dealt out
  let sliceCounter = 0;
  const isFree = ({ row, col }) =>
    !usedRows.has(rowKey(row, col)) && !usedCols.has(colKey(row, col)) && !(pillarKey && usedPillars.has(pillarKey(row, col)));

  // How many cells `character` still has (stops counting at `limit`).
  function countFree(character, limit) {
    let n = 0;
    for (const cell of candidates.get(character.id)) {
      if (isFree(cell) && ++n >= limit) return n;
    }
    return n;
  }

  function violatesAny() {
    const complete = placementMap.size === order.length;
    for (const { predicate } of predicates) {
      evaluations++;
      const result = predicate(placementMap, complete);
      if (result === false) return true;
    }
    return false;
  }

  // Which clues to re-check after placing a given character: those that depend on it and those
  // that watch everybody. (A clue with a fixed set of dependencies cannot change otherwise: its
  // verdict was already not "violated" when the branch got here.)
  const alwaysChecked = [];
  const checkedAfter = new Map(); // characterId -> predicates
  const entryDependencies = predicates.map((entry) => dependenciesOf(entry.clue, puzzle));
  for (const [index, entry] of predicates.entries()) {
    const deps = entryDependencies[index];
    if (deps.all) {
      alwaysChecked.push(entry.predicate);
      continue;
    }
    for (const id of deps.ids) {
      if (!checkedAfter.has(id)) checkedAfter.set(id, []);
      checkedAfter.get(id).push(entry.predicate);
    }
  }
  function violatesAfterPlacing(characterId) {
    const complete = placementMap.size === order.length;
    for (const predicate of alwaysChecked) {
      evaluations++;
      if (predicate(placementMap, complete) === false) return true;
    }
    const own = checkedAfter.get(characterId);
    if (own) {
      for (const predicate of own) {
        evaluations++;
        if (predicate(placementMap, complete) === false) return true;
      }
    }
    return false;
  }

  // Looks further if what was just placed (a cell, and with roles a role) breaks nothing.
  function explore(character) {
    if (!(incremental ? violatesAfterPlacing(character.id) : violatesAny())) {
      // Forward-check: does everyone still unplaced after this placement
      // still have at least one viable candidate cell? A CAPPED propagate()
      // result is treated exactly like "found nothing" — it must never be
      // read as a green light to prune, only a definite `contradiction` may
      // prune, so an inconclusive check degrades gracefully to plain
      // backtracking for that one node instead of risking unsoundness.
      let stillPromising = true;
      let trail = null;
      if (maintain && order.length - placementMap.size >= 2) {
        const narrowed = narrow(character);
        trail = narrowed.trail;
        stillPromising = narrowed.ok && settleLinks(trail) && settleLines(trail);
      }
      if (
        stillPromising &&
        forwardCheck &&
        placementMap.size < order.length &&
        order.length - placementMap.size >= forwardCheckMinRemaining
      ) {
        const checked = propagate(puzzle, placementMap, {
          predicates,
          dependencies: incremental ? entryDependencies : null,
          incremental,
          maxRounds: FORWARD_CHECK_MAX_ROUNDS,
          maxEvaluations: FORWARD_CHECK_MAX_EVALUATIONS,
          maxSubsetOps: FORWARD_CHECK_MAX_SUBSET_OPS,
          contradictionOnly: true,
          startDomains: candidates,
        });
        evaluations += checked.evaluationsUsed ?? 0;
        stillPromising = !checked.contradiction;
      }
      if (stillPromising) backtrack();
      if (trail) restore(trail);
    }
  }

  const roleCounts = Object.entries(roleSearch?.counts ?? {}).filter(([, n]) => Number.isInteger(n));
  const roleUsed = new Map();
  // the people still to place must be enough to fill the numbers still missing
  const numbersReachable = () => {
    let missing = 0;
    for (const [role, n] of roleCounts) missing += Math.max(0, n - (roleUsed.get(role) ?? 0));
    return missing <= order.length - placementMap.size;
  };

  // ---- the live domains -----------------------------------------------------------------------------------------------
  // After each placement the cells of the people still to place are narrowed, and stay narrowed down that branch: a cell goes
  // when a clue is already false with its person tried there (sound, since false never turns true again). Which clues to
  // try is only a matter of speed:
  //  - a clue about a few named people narrows the others of them as soon as one is placed;
  //  - a clue that watches everybody narrows everybody when its own person is placed, and afterwards (like the general rules)
  //    the cells of the room just entered, the only ones whose verdict about rooms can have changed.
  const globalEntries = predicates.map((entry, i) => ({ ...entry, deps: entryDependencies[i] })).filter((e) => e.deps.all);
  const namedOf = new Map(characters.map((c) => [c.id, []])); // id -> [{ predicate, others }]
  for (const [index, entry] of predicates.entries()) {
    const deps = entryDependencies[index];
    if (deps.all) continue;
    const ids = [...deps.ids];
    for (const id of ids) namedOf.get(id)?.push({ predicate: entry.predicate, others: ids.filter((other) => other !== id) });
  }
  const zoneOf = ({ row, col }) => puzzle.grid.cells[row][col].zoneId;
  const characterById = new Map(characters.map((c) => [c.id, c]));

  function narrow(placed) {
    const zone = zoneOf(placementMap.get(placed.id));
    const trail = [];
    const complete = placementMap.size + 1 === order.length;
    // false: somebody is left with no cell
    const filter = (character, predicate, onlyZone) => {
      const list = candidates.get(character.id);
      const kept = [];
      for (const cell of list) {
        if (!isFree(cell)) continue;
        if (onlyZone === undefined || zoneOf(cell) === onlyZone) {
          placementMap.set(character.id, cell);
          evaluations++;
          const verdict = predicate(placementMap, complete);
          placementMap.delete(character.id);
          if (verdict === false) continue;
        }
        kept.push(cell);
      }
      if (kept.length !== list.length) {
        trail.push([character.id, list]);
        candidates.set(character.id, kept);
      }
      return kept.length > 0;
    };
    let ok = true;
    for (const { predicate, others } of namedOf.get(placed.id)) {
      for (const id of others) {
        const character = characterById.get(id);
        if (!character || placementMap.has(id)) continue;
        ok = filter(character, predicate);
        if (!ok) break;
      }
      if (!ok) break;
    }
    for (let i = 0; ok && i < globalEntries.length; i++) {
      const { clue, predicate } = globalEntries[i];
      const own = clue?.characterId === placed.id;
      if (!own && clue?.characterId && !placementMap.has(clue.characterId)) continue;
      for (const character of order) {
        if (placementMap.has(character.id)) continue;
        ok = filter(character, predicate, own ? undefined : zone);
        if (!ok) break;
      }
    }
    return { ok, trail };
  }
  // Everybody needs a row and a column of their own. So: who has one row only takes it from the others; when there are just as
  // many rows left as people, a row only one person can reach is theirs; and fewer rows than people is a dead end. Same for
  // columns. Each line is a bit, so this costs almost nothing next to judging the clues (left out on maps with over 31 lines).
  const lineBits = (keyOf) => {
    const index = new Map();
    for (let row = 0; row < puzzle.grid.size.rows; row++) {
      for (let col = 0; col < puzzle.grid.size.cols; col++) {
        const key = keyOf(row, col);
        if (!index.has(key)) index.set(key, index.size);
      }
    }
    return index.size > 31 ? null : (cell) => 1 << index.get(keyOf(cell.row, cell.col));
  };
  const axes = [lineBits(rowKey), lineBits(colKey)].filter(Boolean);
  const single = (mask) => (mask & (mask - 1)) === 0;
  function settleLines(trail) {
    const waiting = order.filter((c) => !placementMap.has(c.id));
    const k = waiting.length;
    let changed = true;
    while (changed) {
      changed = false;
      for (const bitOf of axes) {
        const masks = waiting.map((c) => {
          let mask = 0;
          for (const cell of candidates.get(c.id)) if (isFree(cell)) mask |= bitOf(cell);
          return mask;
        });
        const before = masks.slice();
        let again = true;
        while (again) {
          again = false;
          let once = 0;
          let twice = 0;
          for (let i = 0; i < k; i++) {
            if (masks[i] === 0) return false;
            twice |= once & masks[i];
            once |= masks[i];
            if (!single(masks[i])) continue;
            for (let j = 0; j < k; j++) {
              if (j === i || (masks[j] & masks[i]) === 0) continue;
              masks[j] &= ~masks[i];
              if (masks[j] === 0) return false;
              again = true;
            }
          }
          let lines = 0;
          for (let rest = once; rest; rest &= rest - 1) lines++;
          if (lines < k) return false;
          if (lines !== k) continue;
          for (let only = once & ~twice; only; only &= only - 1) {
            const bit = only & -only;
            const i = masks.findIndex((mask) => mask & bit);
            if (masks[i] !== bit) {
              masks[i] = bit;
              again = true;
            }
          }
        }
        for (let i = 0; i < k; i++) {
          if (masks[i] === before[i]) continue;
          const list = candidates.get(waiting[i].id);
          trail.push([waiting[i].id, list]);
          candidates.set(
            waiting[i].id,
            list.filter((cell) => isFree(cell) && bitOf(cell) & masks[i])
          );
          changed = true;
        }
      }
    }
    return true;
  }
  // The links between cells (links.js): a cell stays only while somebody can still stand where it asks.
  const links = maintain
    ? buildLinks(
        puzzle,
        predicates.map((entry, i) => ({ ...entry, deps: entryDependencies[i] }))
      )
    : [];
  function supported(link, cell) {
    const row = rowKey(cell.row, cell.col);
    const col = colKey(cell.row, cell.col);
    for (const partner of link.partners) {
      const at = placementMap.get(partner);
      if (at) {
        if (link.fits(cell, partner, at)) return true;
        continue;
      }
      for (const other of candidates.get(partner)) {
        if (rowKey(other.row, other.col) === row || colKey(other.row, other.col) === col || !isFree(other)) continue;
        if (link.fits(cell, partner, other)) return true;
      }
    }
    return false;
  }
  // false: a dead end; `trail` gets what was narrowed
  function settleLinks(trail) {
    for (const link of links) {
      const at = placementMap.get(link.id);
      if (at) {
        if (link.needed && !supported(link, at)) return false;
        continue;
      }
      const list = candidates.get(link.id);
      const kept = list.filter((cell) => isFree(cell) && supported(link, cell));
      if (kept.length === 0) return false;
      if (kept.length === list.length) continue;
      trail.push([link.id, list]);
      candidates.set(link.id, kept);
    }
    return true;
  }
  const restore = (trail) => {
    for (let i = trail.length - 1; i >= 0; i--) candidates.set(trail[i][0], trail[i][1]);
  };

  function tryPlace(character, r, c) {
    placementMap.set(character.id, { row: r, col: c });
    usedRows.add(rowKey(r, c));
    usedCols.add(colKey(r, c));
    if (pillarKey) usedPillars.add(pillarKey(r, c));
    if (!roleSearch) explore(character);
    else {
      for (const role of rolesAt.get(character.id).get(r * cols + c) ?? []) {
        const used = roleUsed.get(role) ?? 0;
        if (role !== null && used >= (roleSearch.counts[role] ?? Infinity)) continue;
        roleUsed.set(role, used + 1);
        roleSearch.live.set(character.id, role);
        if (numbersReachable()) explore(character);
        roleSearch.live.delete(character.id);
        roleUsed.set(role, used);
        if (solutions.length >= maxSolutions || stopped()) break;
      }
    }
    usedRows.delete(rowKey(r, c));
    usedCols.delete(colKey(r, c));
    if (pillarKey) usedPillars.delete(pillarKey(r, c));
    placementMap.delete(character.id);
  }

  // Solutions are counted over the PLACES: the same places reached with other roles are one solution.
  const seenPlaces = new Set();
  const solutionRoles = [];
  function addSolution() {
    if (roleSearch) {
      const key = order.map((c) => cellIndex(placementMap.get(c.id))).join();
      if (seenPlaces.has(key)) return;
      seenPlaces.add(key);
      solutionRoles.push(new Map(roleSearch.live));
    }
    solutions.push(new Map(placementMap));
  }

  function backtrack() {
    if (solutions.length >= maxSolutions || stopped()) return;
    if (placementMap.size === order.length) {
      if (!violatesAny()) addSolution();
      return;
    }
    // The most constrained character goes next; one with no free cell left ends the branch.
    // Ties keep the static `order` (victim first), so the choice is deterministic.
    let next = null;
    let fewest = Infinity;
    for (const character of order) {
      if (placementMap.has(character.id)) continue;
      const free = countFree(character, fewest);
      if (free === 0) return;
      if (free < fewest) {
        fewest = free;
        next = character;
      }
    }
    const depth = placementMap.size;
    pathChildren[depth] = fewest;
    let finishedChildren = 0;
    for (const cell of candidates.get(next.id)) {
      if (!isFree(cell)) continue;
      if (groupOf.size > 0 && !keepsOrder(next, cell)) continue;
      pathDone[depth] = finishedChildren++;
      if (slice && depth === sliceDepth && sliceCounter++ % slice.count !== slice.index) continue;
      nodesVisited++;
      if (nodesVisited >= maxNodes) {
        nodeCapHit = true;
        return;
      }
      if (evaluations + WORK_NODE_WEIGHT * nodesVisited >= maxWork) {
        workCapHit = true;
        return;
      }
      if (timeIsUp()) return;
      tryPlace(next, cell.row, cell.col);
      if (solutions.length >= maxSolutions || stopped()) return;
    }
  }

  if (order.length > 0 && order.length <= capacityOf(puzzle.grid)) {
    backtrack();
  }

  if (stats) {
    stats.nodesVisited = nodesVisited;
    stats.evaluations = evaluations;
    stats.nodeCapHit = nodeCapHit;
    stats.workCapHit = workCapHit;
    stats.timedOut = timedOut;
  }

  return solutions.map((sol, i) =>
    order.map((c) => ({
      characterId: c.id,
      row: sol.get(c.id).row,
      col: sol.get(c.id).col,
      ...(roleSearch ? { role: solutionRoles[i].get(c.id) ?? null } : {}),
    }))
  );
}

// unaryDomains for a case with roles: every cell with the roles that break nothing there, judged for that person alone.
function roleDomains(characters, predicates, domains, cells, { live, choicesFor }, cols, rolesAt, work) {
  const out = new Map();
  const alone = characters.length === 1;
  for (const character of characters) {
    const list = [];
    const byCell = new Map();
    for (const cell of domains?.get(character.id) ?? cells) {
      const map = new Map([[character.id, cell]]);
      const roles = choicesFor(character.id).filter((role) => {
        live.set(character.id, role);
        const ok = predicates.every(({ predicate }) => (work.n++, predicate(map, alone) !== false));
        live.delete(character.id);
        return ok;
      });
      if (roles.length === 0) continue;
      list.push(cell);
      byCell.set(cell.row * cols + cell.col, roles);
    }
    out.set(character.id, list);
    rolesAt.set(character.id, byCell);
  }
  return out;
}

// The cells each character can take judged ALONE: a cell goes if some clue is already false
// with just that character placed there. Sound by the predicates' own contract (a predicate
// never rejects a partial placement that can still be completed), so no solution is lost.
export function unaryDomains(puzzle, characters, predicates, cells, work = null) {
  const domains = new Map();
  const alone = characters.length === 1;
  for (const character of characters) {
    const list = [];
    for (const cell of cells) {
      const map = new Map([[character.id, cell]]);
      let ok = true;
      for (const { predicate } of predicates) {
        if (work) work.n++;
        if (predicate(map, alone) === false) {
          ok = false;
          break;
        }
      }
      if (ok) list.push(cell);
    }
    domains.set(character.id, list);
  }
  return domains;
}
