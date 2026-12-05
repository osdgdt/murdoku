// The repair of a case the network wrote (or any case that is nearly right): it comes out a valid case — one solution, of the
// level asked for, keeping the house rules (src/solver/houseRules.js) — changed as little as it can, with a report of every
// change. The network writes everything (map, people, solution path, clues); the map is never touched here.
//
//   repairCase(puzzle, options) -> { status: "ok", puzzle, level, changes, cost }
//                                | { status: "failed", reason, problems?, puzzle, changes }
//   options: level        the level asked for ("easy" … "expert"); null: the case's own `difficulty`, else whatever it measures
//            seed         for the choices made at random (the clues tried first), so a repair can be repeated
//            timeMs       the time of each search for clues and of each uniqueness check
//            maxWork      the work of each judgement of the human solver
//            deductions   true: the solution path is checked (kept when every step is proved), else made by the human solver
//                         (src/solver/deductions/); false: a path is dropped as soon as the case changed (checking it takes time)
//
// The steps, in order:
//   1. cleaning: clues of unknown types, incomplete, naming what does not exist, against the house rules, repeated; a path that
//      cites what is gone; one victim; placements of nobody
//   2. the solution: who stands where nobody can, or shares a row or a column with somebody, is moved to the free cell nearest
//      to where they were; the victim's rule and the seals are then mended by exchanging people (or the places of two of them)
//   3. the clues the solution does not keep are dropped
//   4. more than one solution: true clues are added, chosen as the editor's composer does (src/solver/composer.js)
//   5. the level: too hard, a true clue that makes it easier is added; too easy, a clue it can do without is dropped; when
//      that does not get there, the clues are made anew by the composer
//   6. the solution path, see `deductions`
//   7. the final checks: shape, house rules, solution, one solution, level
const { CLUE_TYPES } = await import("../../src/model/clueTypes.js");
const { clonePuzzle, validatePuzzleShape, pruneDanglingClueReferences, addClue } = await import("../../src/model/puzzle.js");
const { missingParams } = await import("../../src/editor/clueDraft.js");
const { isOccupiable } = await import("../../src/model/grid.js");
const { lineTracker } = await import("../../src/model/sectors.js");
const { withDeclared } = await import("../../src/model/declared.js");
const { deductionsProblems } = await import("../../src/model/deductions.js");
const { buildPredicates } = await import("../../src/solver/predicates/index.js");
const { validateSolution, checkUniqueness } = await import("../../src/solver/validator.js");
const { solvePuzzle } = await import("../../src/solver/solver.js");
const { proposeClueSet, holdsIn, rng, MODES } = await import("../../src/solver/composer.js");
const { suggestClues } = await import("../../src/solver/suggestions.js");
const { humanSolve } = await import("../../src/solver/techniques/engine.js");
const { LEVELS, levelIndex } = await import("../../src/solver/techniques/catalog.js");
const { houseRuleProblems, clueBreaksHouseRules } = await import("../../src/solver/houseRules.js");
const { verifyDeductions } = await import("../../src/solver/deductions/verify.js");
const { deductionsFromSolver } = await import("../../src/solver/deductions/fromSolver.js");

const HUMAN_WORK = 6_000_000;
// The people placed again are tried in every free cell, nearest first; past this many tries the nearest found so far is taken.
const PLACE_NODES = 200_000;
const MOVE_COST = 100;
// How many true clues are tried when the case is too hard, and how many rounds the level is adjusted for.
const EASE_SAMPLE = 30;
const LEVEL_ROUNDS = 8;
// How many clues `rework` drops, and how many draws it tries for each.
const REWORK_DROPS = [1, 2];
const REWORK_ATTEMPTS = 2;

const key = ({ row, col }) => `${row}:${col}`;
const distance = (a, b) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
const signature = (clue) => JSON.stringify([clue.characterId ?? null, clue.type, clue.params ?? {}, !!clue.negate]);

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The first free id among k1, k2… (the ids the network gives its clues).
function freeClueId(puzzle) {
  const used = new Set(puzzle.clues.map((c) => c.id));
  for (let n = 1; ; n++) if (!used.has(`k${n}`)) return `k${n}`;
}

const placementMap = (puzzle) => new Map(puzzle.solution.placements.map((p) => [p.characterId, { row: p.row, col: p.col }]));

// "yes" one solution, "no" more than one (or none), "unknown" the time ran out first.
function uniqueness(puzzle, timeMs) {
  const check = checkUniqueness(puzzle, { maxSolutions: 2, forwardCheck: true, timeMs });
  if (check.solutionCount >= 2) return "no";
  if (!check.exhausted) return "unknown";
  return check.solutionCount === 1 ? "yes" : "no";
}

// ---- 1. cleaning -----------------------------------------------------------------------------------------------------------
function clean(p, changes) {
  const characterIds = new Set(p.characters.map((c) => c.id));
  const seen = new Set();
  const kept = [];
  for (const clue of p.clues) {
    const def = CLUE_TYPES[clue?.type];
    let why = null;
    if (!def || def.internal) why = "type";
    else if (def.scope === "generic" ? clue.characterId != null : !characterIds.has(clue.characterId)) why = "owner";
    else if (missingParams(clue).length > 0) why = "incomplete";
    else if (clueBreaksHouseRules(clue, p)) why = "house-rule";
    else if (seen.has(signature(clue))) why = "repeated";
    if (why) {
      changes.push({ what: "clue-removed", clueId: clue?.id ?? null, why });
      continue;
    }
    seen.add(signature(clue));
    kept.push(clue);
  }
  p.clues = kept;
  // two clues with the same id: the second gets another
  const ids = new Set();
  for (const clue of p.clues) {
    if (typeof clue.id === "string" && clue.id && !ids.has(clue.id)) {
      ids.add(clue.id);
      continue;
    }
    const before = clue.id;
    clue.id = null;
    clue.id = freeClueId({ clues: p.clues.filter((c) => c.id) });
    ids.add(clue.id);
    changes.push({ what: "clue-renamed", from: before ?? null, clueId: clue.id });
  }
  const before = new Set(p.clues.map((c) => c.id));
  pruneDanglingClueReferences(p);
  const after = new Set(p.clues.map((c) => c.id));
  for (const id of before) if (!after.has(id)) changes.push({ what: "clue-removed", clueId: id, why: "dangling" });

  // exactly one victim (the network lists her last: the last one marked, else the last person)
  const victims = p.characters.filter((c) => c.isVictim);
  if (victims.length !== 1 && p.characters.length > 0) {
    const victim = victims.at(-1) ?? p.characters.at(-1);
    for (const c of p.characters) c.isVictim = c === victim;
    changes.push({ what: "victim", characterId: victim.id });
  }

  // placements of people that do not exist, or a second one for the same person
  const placed = new Set();
  p.solution.placements = p.solution.placements.filter((pl) => {
    const keep = characterIds.has(pl.characterId) && !placed.has(pl.characterId) && Number.isInteger(pl.row) && Number.isInteger(pl.col);
    if (keep) placed.add(pl.characterId);
    else changes.push({ what: "placement-dropped", characterId: pl.characterId ?? null });
    return keep;
  });

  if (p.deductions !== undefined && deductionsProblems(p).length > 0) {
    delete p.deductions;
    changes.push({ what: "deductions", action: "dropped", why: "shape" });
  }
}

// ---- 2. the solution -------------------------------------------------------------------------------------------------------
// The rules of the game alone (victim, seals, roles: what the solver never breaks besides the lines), as predicates.
function gameRules(p) {
  const rules = buildPredicates(withDeclared({ ...p, clues: [] }));
  return (map, complete) => rules.every(({ predicate }) => predicate(map, complete) !== false);
}

// Everybody placed, one per line, the rules of the game kept (when `rules` is given), moving as few people as possible from
// where they were (`wanted`), and those as little as possible: staying costs nothing, a move MOVE_COST plus the distance. A
// branch and bound search, the people who have a place first (each tries their own cell first, then the nearest ones); past
// PLACE_NODES tries the best placement found so far is taken. Returns a Map, or null.
function placeAll(p, people, wanted, cells, rules) {
  const cost = (id, cell) => (!wanted.has(id) ? 0 : key(wanted.get(id)) === key(cell) ? 0 : MOVE_COST + distance(wanted.get(id), cell));
  const options = people
    .map((id) => ({ id, cells: cells.map((cell) => ({ cell, cost: cost(id, cell) })).sort((a, b) => a.cost - b.cost) }))
    .sort((a, b) => (wanted.has(b.id) ? 1 : 0) - (wanted.has(a.id) ? 1 : 0));
  const taken = lineTracker(p.grid);
  const map = new Map();
  let best = null;
  let bestCost = Infinity;
  let nodes = 0;
  const go = (i, total) => {
    if (nodes++ > PLACE_NODES && best) return;
    if (rules && !rules(map, i === options.length)) return;
    if (i === options.length) {
      best = new Map(map);
      bestCost = total;
      return;
    }
    const { id, cells: list } = options[i];
    for (const { cell, cost: step } of list) {
      if (total + step >= bestCost) break;
      if (taken.has(cell.row, cell.col)) continue;
      taken.add(cell.row, cell.col);
      map.set(id, cell);
      go(i + 1, total + step);
      map.delete(id);
      taken.delete(cell.row, cell.col);
      if (nodes > PLACE_NODES * 5) return; // nothing found in a long while: give up
    }
  };
  go(0, 0);
  return best;
}

// The rules mended by exchanging two people, or the columns of two of them ((r1,c1),(r2,c2) -> (r1,c2),(r2,c1)), one or two
// such moves; every cell the people end in must be one somebody can stand on. Returns the new Map or null.
function mendByMoves(p, map, rules) {
  const ids = [...map.keys()];
  const moves = [];
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      moves.push({ kind: "swap", a: ids[i], b: ids[j] });
      moves.push({ kind: "cross", a: ids[i], b: ids[j] });
    }
  const apply = (from, move) => {
    const out = new Map(from);
    const a = from.get(move.a);
    const b = from.get(move.b);
    if (move.kind === "swap") {
      out.set(move.a, b);
      out.set(move.b, a);
    } else {
      const na = { row: a.row, col: b.col };
      const nb = { row: b.row, col: a.col };
      if (!isOccupiable(p.grid, na.row, na.col) || !isOccupiable(p.grid, nb.row, nb.col)) return null;
      out.set(move.a, na);
      out.set(move.b, nb);
    }
    // the lines of a building or a train are not plain rows and columns: the move must keep them apart
    const lines = lineTracker(p.grid);
    for (const cell of out.values()) {
      if (lines.has(cell.row, cell.col)) return null;
      lines.add(cell.row, cell.col);
    }
    return out;
  };
  for (const first of moves) {
    const one = apply(map, first);
    if (one && rules(one, true)) return one;
  }
  for (const first of moves) {
    const one = apply(map, first);
    if (!one) continue;
    for (const second of moves) {
      const two = apply(one, second);
      if (two && rules(two, true)) return two;
    }
  }
  return null;
}

function fixSolution(p, changes, timeMs) {
  const cells = [];
  const { rows, cols } = p.grid.size;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (isOccupiable(p.grid, r, c)) cells.push({ row: r, col: c });
  const where = placementMap(p);
  const inside = (cell) => cell && cell.row >= 0 && cell.row < rows && cell.col >= 0 && cell.col < cols;
  const wanted = new Map([...where].filter(([, cell]) => inside(cell)));
  const people = p.characters.map((c) => c.id);
  const rules = gameRules(p);
  let final = placeAll(p, people, wanted, cells, rules);
  if (!final) {
    const lines = placeAll(p, people, wanted, cells, null);
    if (lines) final = rules(lines, true) ? lines : mendByMoves(p, lines, rules);
  }
  if (!final) {
    // nothing near works: any placement that keeps the rules of the game
    const any = solvePuzzle({ ...p, clues: [] }, { maxSolutions: 1, timeMs });
    if (any.length > 0) final = new Map(any[0].map((pl) => [pl.characterId, { row: pl.row, col: pl.col }]));
  }
  if (!final) return false;
  for (const c of p.characters) {
    const from = where.get(c.id) ?? null;
    const to = final.get(c.id);
    if (!from || key(from) !== key(to)) changes.push({ what: "person-moved", characterId: c.id, from, to });
  }
  p.solution = { ...p.solution, placements: p.characters.map((c) => ({ characterId: c.id, ...final.get(c.id) })) };
  return true;
}

// ---- 4. and 5. the clues and the level -------------------------------------------------------------------------------------
function addClues(p, clues, why, changes) {
  for (const c of clues) {
    const clue = addClue(p, c.characterId ?? null, c.type, c.params);
    clue.id = freeClueId({ clues: p.clues.filter((x) => x !== clue) });
    if (c.negate) clue.negate = true;
    changes.push({ what: "clue-added", clueId: clue.id, why });
  }
}

// The human solver's verdict: rank 0 exactly the level, -1 easier, 1 harder (or not solved within the work).
function judge(p, wanted, maxWork) {
  const h = humanSolve(p, { maxWork });
  if (h.status !== "solved") return { rank: 1, level: null };
  if (!wanted) return { rank: 0, level: h.level };
  const diff = levelIndex(h.level) - levelIndex(wanted);
  return { rank: Math.sign(diff), level: h.level };
}

// Too hard: the true clue (in the style of the level) after which the human solver goes furthest within the level.
function ease(p, wanted, random, maxWork, changes) {
  const map = placementMap(p);
  const present = new Set(p.clues.map(signature));
  const { clues } = suggestClues(p, map, { limit: 60000, maxEvaluations: 600000 });
  const usable = clues.filter((c) => !present.has(signature(c)) && !clueBreaksHouseRules(c, p) && holdsIn(c, p, map));
  const styled = usable.filter((c) => MODES[wanted].allowType(c));
  const pool = shuffled(styled.length > 0 ? styled : usable, random).slice(0, EASE_SAMPLE);
  let best = null;
  for (const c of pool) {
    const q = { ...p, clues: [...p.clues, { id: "candidate", ...c }] };
    const h = humanSolve(q, { maxLevel: wanted, maxWork });
    const score = h.status === "solved" ? (h.level === wanted ? 3 : 2) * 1000 : h.placements.size;
    if (!best || score > best.score) best = { clue: c, score };
    if (score >= 3000) break;
  }
  if (!best) return false;
  addClues(p, [best.clue], "level", changes);
  return true;
}

// Too easy: a clue the case can do without (still one solution) whose absence makes it harder, but not too hard.
function harden(p, wanted, random, timeMs, maxWork, changes) {
  for (const clue of shuffled(p.clues, random)) {
    const q = { ...p, clues: p.clues.filter((c) => c !== clue) };
    if (uniqueness(q, timeMs) !== "yes") continue;
    if (judge(q, wanted, maxWork).rank > 0) continue;
    p.clues = q.clues;
    changes.push({ what: "clue-removed", clueId: clue.id, why: "level" });
    return true;
  }
  return false;
}

// New clues from the composer, of the level asked for (`keep`: the ones already there stay).
function compose(p, mode, seed, timeMs, keep) {
  return proposeClueSet(p, { mode, seed, victimFree: false, keepExisting: keep, timeMs });
}

// Neither adding nor dropping one clue gets to the level: one or two clues are dropped, and the composer adds clues of the level
// to the others until the case is unique again and of exactly that level. Most of the clues stay.
function rework(p, wanted, seed, timeMs, random, changes) {
  for (const drop of REWORK_DROPS) {
    if (p.clues.length <= drop) break;
    for (let attempt = 0; attempt < REWORK_ATTEMPTS; attempt++) {
      const gone = shuffled(p.clues, random).slice(0, drop);
      const q = { ...p, clues: p.clues.filter((c) => !gone.includes(c)) };
      const proposal = compose(q, wanted, seed + 101 * (drop * REWORK_ATTEMPTS + attempt), timeMs, true);
      if (proposal.status !== "ok" || !proposal.exact) continue;
      for (const clue of gone) changes.push({ what: "clue-removed", clueId: clue.id, why: "level" });
      p.clues = q.clues;
      addClues(p, proposal.clues, "level", changes);
      return true;
    }
  }
  return false;
}

// ---- the repair ------------------------------------------------------------------------------------------------------------
export function repairCase(input, { level = null, seed = 1, timeMs = 60_000, maxWork = HUMAN_WORK, deductions = true } = {}) {
  const p = clonePuzzle(input);
  const changes = [];
  const fail = (reason, problems) => ({ status: "failed", reason, ...(problems ? { problems } : {}), puzzle: p, changes });
  const { rows, cols } = p.grid?.size ?? {};
  if (!Array.isArray(p.grid?.cells) || p.grid.cells.length !== rows || p.grid.cells.some((row) => row.length !== cols))
    return fail("shape");
  if (!Array.isArray(p.characters) || !Array.isArray(p.clues)) return fail("shape");
  if (!p.solution || !Array.isArray(p.solution.placements)) p.solution = { ...(p.solution ?? {}), placements: [] };
  const wanted = LEVELS.includes(level) ? level : LEVELS.includes(p.difficulty) ? p.difficulty : null;
  const target = wanted ?? "expert"; // the style of the clues added when any level will do
  const random = rng(seed);

  // 1. cleaning
  clean(p, changes);
  const rules = houseRuleProblems(p);
  if (rules.length > 0) return fail("house-rules", rules);

  // 2. the solution
  const standable = p.solution.placements.every(
    (pl) => pl.row >= 0 && pl.row < rows && pl.col >= 0 && pl.col < cols && isOccupiable(p.grid, pl.row, pl.col)
  );
  const solutionOk = standable && p.solution.placements.length === p.characters.length && validateSolution({ ...p, clues: [] }).valid;
  if (!solutionOk && !fixSolution(p, changes, timeMs)) return fail("solution");
  const shape = validatePuzzleShape(p);
  if (!shape.valid) return fail("shape", shape.errors);

  // 3. the clues the solution does not keep
  const map = placementMap(p);
  p.clues = p.clues.filter((clue) => {
    if (holdsIn(clue, p, map)) return true;
    changes.push({ what: "clue-removed", clueId: clue.id, why: "false" });
    return false;
  });

  // 4. one solution
  const mode = wanted ?? "hard";
  if (uniqueness(p, timeMs) !== "yes") {
    let proposal = compose(p, mode, seed, timeMs, true);
    if (proposal.status === "ok") addClues(p, proposal.clues, "unique", changes);
    else {
      proposal = compose(p, mode, seed, timeMs, false);
      if (proposal.status !== "ok") return fail(`unique:${proposal.reason}`);
      changes.push({ what: "clues-replaced", removed: p.clues.map((c) => c.id) });
      p.clues = [];
      addClues(p, proposal.clues, "unique", changes);
    }
    if (uniqueness(p, timeMs) !== "yes") return fail("unique");
  }

  // 5. the level
  let verdict = judge(p, wanted, maxWork);
  for (let round = 0; round < LEVEL_ROUNDS && verdict.rank !== 0; round++) {
    const moved = verdict.rank > 0 ? ease(p, target, random, maxWork, changes) : harden(p, wanted, random, timeMs, maxWork, changes);
    if (!moved) break;
    verdict = judge(p, wanted, maxWork);
  }
  if (verdict.rank !== 0 && rework(p, target, seed, timeMs, random, changes)) verdict = judge(p, wanted, maxWork);
  if (verdict.rank !== 0) {
    const proposal = compose(p, target, seed + 1, timeMs, false);
    if (proposal.status !== "ok" || (wanted && !proposal.exact)) return fail(`level:${verdict.level ?? "?"}`);
    changes.push({ what: "clues-replaced", removed: p.clues.map((c) => c.id) });
    p.clues = [];
    addClues(p, proposal.clues, "level", changes);
    verdict = judge(p, wanted, maxWork);
    if (verdict.rank !== 0) return fail(`level:${verdict.level ?? "?"}`);
  }
  if (p.difficulty !== verdict.level) changes.push({ what: "difficulty", from: p.difficulty ?? null, to: verdict.level });
  p.difficulty = verdict.level;

  // 6. the solution path
  const changed = changes.some((c) => c.what !== "deductions");
  if (!deductions) {
    if (p.deductions !== undefined && changed) {
      delete p.deductions;
      changes.push({ what: "deductions", action: "dropped", why: "changed" });
    }
  } else {
    const present = p.deductions !== undefined;
    if (present && verifyDeductions(p, p.deductions, {}).valid) changes.push({ what: "deductions", action: "kept" });
    else {
      const made = deductionsFromSolver(p, {});
      if (made.status !== "solved") return fail("deductions");
      p.deductions = made.deductions;
      changes.push({ what: "deductions", action: present ? "replaced" : "made" });
    }
  }

  // 7. the final checks
  const problems = [...validatePuzzleShape(p).errors, ...houseRuleProblems(p), ...validateSolution(p).violations.map((v) => v.message)];
  if (problems.length > 0) return fail("final", problems);
  if (uniqueness(p, timeMs) !== "yes") return fail("final", ["la soluzione non è unica"]);

  const count = (what, why = null) => changes.filter((c) => c.what === what && (why === null || c.why === why)).length;
  const replaced = changes.filter((c) => c.what === "clues-replaced").reduce((sum, c) => sum + c.removed.length, 0);
  return {
    status: "ok",
    puzzle: p,
    level: verdict.level,
    changes,
    cost: { cluesRemoved: count("clue-removed") + replaced, cluesAdded: count("clue-added"), peopleMoved: count("person-moved") },
  };
}

// One change in words (Italian, for the command's report).
export function describeChange(change, puzzle) {
  const who = (id) => puzzle.characters.find((c) => c.id === id)?.name ?? id ?? "?";
  const cell = (c) => (c ? `R${c.row + 1} C${c.col + 1}` : "nessuna casella");
  const WHY = {
    type: "tipo sconosciuto",
    owner: "persona sbagliata",
    incomplete: "incompleto",
    "house-rule": "contro le regole di casa",
    repeated: "ripetuto",
    dangling: "nomina qualcosa che non c'è",
    false: "falso nella soluzione",
    level: "per il livello",
    unique: "per l'unicità",
  };
  switch (change.what) {
    case "clue-removed":
      return `tolto l'indizio ${change.clueId} (${WHY[change.why] ?? change.why})`;
    case "clue-renamed":
      return `l'indizio ${change.from ?? "senza id"} ora è ${change.clueId}`;
    case "clue-added":
      return `aggiunto l'indizio ${change.clueId} (${WHY[change.why] ?? change.why})`;
    case "clues-replaced":
      return `indizi rifatti da capo (tolti ${change.removed.length})`;
    case "victim":
      return `la vittima è ${who(change.characterId)}`;
    case "placement-dropped":
      return `tolta una posizione di ${change.characterId ?? "nessuno"}`;
    case "person-moved":
      return `${who(change.characterId)} da ${cell(change.from)} a ${cell(change.to)}`;
    case "difficulty":
      return `livello: ${change.from ?? "nessuno"} → ${change.to}`;
    case "deductions":
      return {
        kept: "percorso di soluzione verificato e tenuto",
        replaced: "percorso di soluzione rifatto dal solver",
        made: "percorso di soluzione fatto dal solver",
        dropped: "percorso di soluzione tolto",
      }[change.action];
    default:
      return JSON.stringify(change);
  }
}
