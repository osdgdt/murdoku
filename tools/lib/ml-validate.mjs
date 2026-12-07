// The judge of the machine-learning pipeline (ml/): given a case (and, if known, the solution printed in the source), says
// whether it is a valid Murdoku case, whether its solution is unique, whether it is the printed one, who the culprit is and
// what the human solver makes of it (level, hardest reasoning, steps). The same functions back `tools/ml-validate.mjs`,
// which Python calls as a subprocess (ml/murdoku_ml/validate.py), and the tests.
//
//   input   { puzzle, printed?: { placements: [{ name, row, col }] }, maxNodes?, timeMs? }     (row and col from 0)
//     timeMs   a wall-clock cap on the search too (the review tool: a draft still open must not keep it waiting)
//   output  { ok, stage, problems, solutionCount, unique, solution, solutions, matchesPrinted, mismatches, culprit, human, declared,
//             printedFails, varying, hints }
//     printedFails  the clues (as sentences) that the printed solution does not satisfy: each one alone is enough to explain it
//     varying       when there are several solutions: the people who stand somewhere else in some of them
//     hints         true clues (as sentences) that would tell the solutions apart, the ones that rule out the most
//     solutions  when there are several: the first ones (up to MAX_LISTED), each { culprit, placements: [{ name, row, col }] }
//     stage    where it stopped: "shape" (not a valid case), "printed" (the printed solution breaks the clues), "search" (no / several / unknown solutions), "done"
//     ok       true only for a valid case with ONE solution that (when given) is the printed one
import { validatePuzzleShape } from "../../src/model/puzzle.js";
import { migratePuzzle } from "../../src/model/migrations.js";
import { analyzePuzzle } from "../../src/solver/analysis.js";
import { solvePuzzle } from "../../src/solver/solver.js";
import { zoneAt, victimId } from "../../src/solver/predicates/helpers.js";
import { buildPredicate } from "../../src/solver/predicates/index.js";
import { suggestClues } from "../../src/solver/suggestions.js";
import { describeClue } from "../../src/model/clueTypes.js";

const clone = (value) => JSON.parse(JSON.stringify(value));
const MAX_LISTED = 8;

// Who shares the victim's room in a solution (the base rule says there is exactly one), or null.
function culpritOf(puzzle, placements) {
  const victim = victimId(puzzle);
  const where = new Map(placements.map((p) => [p.characterId, p]));
  if (!victim || !where.has(victim)) return null;
  const room = zoneAt(puzzle, where.get(victim));
  const others = placements.filter((p) => p.characterId !== victim && room !== null && zoneAt(puzzle, p) === room);
  return others.length === 1 ? (puzzle.characters.find((c) => c.id === others[0].characterId)?.name ?? others[0].characterId) : null;
}

// Several solutions: who changes place, and which true clues (about the printed solution, else the first one found) would rule
// the others out. Clues about roles are left out: they need the roles, and the places are what is compared.
function explainAmbiguity(puzzle, out, printedMap, sentence) {
  const id = new Map(puzzle.characters.map((c) => [c.name, c.id]));
  const mapOf = (solution) => new Map(solution.placements.map((p) => [id.get(p.name), { row: p.row, col: p.col }]));
  const maps = out.solutions.map(mapOf);
  const same = (a, b) => [...a].every(([k, v]) => b.get(k)?.row === v.row && b.get(k)?.col === v.col);
  const truth = printedMap ?? maps[0];
  const others = maps.filter((m) => !same(truth, m));
  if (others.length === 0) return;
  out.varying = puzzle.characters
    .filter((c) => others.some((m) => m.get(c.id).row !== truth.get(c.id).row || m.get(c.id).col !== truth.get(c.id).col))
    .map((c) => c.name);
  const { clues } = suggestClues(puzzle, truth, { limit: 3000, maxEvaluations: 200000 });
  const scored = [];
  for (const clue of clues) {
    if (/role|piece|sees/i.test(JSON.stringify(clue))) continue;
    let predicate;
    try {
      predicate = buildPredicate({ id: "x", ...clue }, puzzle);
    } catch {
      continue;
    }
    const kills = others.filter((m) => predicate(m, true) === false).length;
    if (kills > 0) scored.push({ clue, kills });
  }
  scored.sort((a, b) => b.kills - a.kills);
  const seenOwner = new Set();
  for (const { clue, kills } of scored) {
    if (out.hints.length >= 5) break;
    const key = clue.characterId ?? "";
    if (seenOwner.has(key) && scored[0].kills === others.length) continue; // one per person while there are clues that rule out all of them
    seenOwner.add(key);
    out.hints.push(`${sentence(clue)} (esclude ${kills} di ${others.length} altre soluzioni)`);
  }
}

export function validateForMl(input) {
  const out = {
    ok: false,
    stage: "shape",
    problems: [],
    solutionCount: 0,
    unique: false,
    solution: null,
    solutions: [],
    matchesPrinted: null,
    mismatches: [],
    culprit: null,
    human: null,
    declared: null,
    printedFails: [],
    varying: [],
    hints: [],
  };
  let puzzle;
  try {
    puzzle = migratePuzzle(clone(input.puzzle));
  } catch (error) {
    out.problems.push(`il caso non si legge: ${error.message}`);
    return out;
  }
  const shape = validatePuzzleShape(puzzle);
  if (!shape.valid) {
    out.problems.push(...shape.errors);
    return out;
  }
  out.declared = puzzle.difficulty || null;
  if (puzzle.characters.length < 2) out.problems.push("servono almeno due personaggi");
  if (puzzle.clues.length === 0) out.problems.push("non ci sono indizi");
  if (out.problems.length > 0) return out;

  const nameOf = (id) => puzzle.characters.find((c) => c.id === id)?.name ?? id;
  const sentence = (clue) => (clue.characterId ? nameOf(clue.characterId) + ": " : "") + describeClue({ id: "x", ...clue }, puzzle);
  // The printed solution against the clues, before any search (it takes a moment): when it breaks some, the clue is named, so the
  // fault (a clue or an object read wrong, a pawn on the wrong cell) is found on the photo without waiting for the solver.
  const byName = new Map(puzzle.characters.map((c) => [c.name, c.id]));
  const printedList = input.printed?.placements;
  let printedMap = null;
  if (printedList && printedList.length === puzzle.characters.length && printedList.every((p) => byName.has(p.name))) {
    printedMap = new Map(printedList.map((p) => [byName.get(p.name), { row: p.row, col: p.col }]));
    const fits = (p) => solvePuzzle(p, { fixedPlacements: printedMap, maxSolutions: 1 }).length > 0;
    if (!fits(puzzle)) {
      out.stage = "printed";
      out.matchesPrinted = false;
      for (const clue of puzzle.clues)
        if (fits({ ...puzzle, clues: puzzle.clues.filter((c) => c !== clue) })) out.printedFails.push(sentence(clue));
      out.problems.push(
        out.printedFails.length > 0
          ? "la soluzione stampata non soddisfa: " + out.printedFails.join(" · ")
          : "la soluzione stampata non rispetta le regole del gioco (una persona per riga e colonna, la vittima) o più indizi insieme"
      );
      return out;
    }
  }

  out.stage = "search";
  const maxNodes = input.maxNodes ?? 3_000_000;
  // timeMs is the cap of the whole check, not of each search: the first search (with forward checking) gets a fifth, and the plain
  // one and the list of solutions share the rest
  const started = performance.now();
  const left = () => (input.timeMs == null ? null : Math.max(1, input.timeMs - (performance.now() - started)));
  const deadline = input.timeMs == null ? null : started + input.timeMs;
  let analysis = analyzePuzzle(puzzle, { maxNodes, timeMs: input.timeMs == null ? null : input.timeMs * 0.2 });
  // the forward-checking search can be slower than the plain one (big board, weak clues): before giving up, try the plain one
  // with more nodes (it needs more but each is much cheaper), so a second solution is still found and shown
  if (analysis.status === "limit") {
    const plain = analyzePuzzle(puzzle, { maxNodes: maxNodes * 10, timeMs: left(), forwardCheck: false });
    if (plain.status !== "limit") analysis = plain;
  }
  out.solutionCount = analysis.solutionCount ?? 0;
  if (analysis.status === "contradiction" || analysis.status === "none")
    out.problems.push("nessuna soluzione: gli indizi si contraddicono");
  else if (analysis.status === "ambiguous") out.problems.push("più di una soluzione: servono altri indizi");
  else if (analysis.status === "limit") out.problems.push("la ricerca non è finita entro il limite: non so se la soluzione è unica");
  if (analysis.status === "ambiguous") {
    out.solutions = solvePuzzle(puzzle, { maxSolutions: MAX_LISTED, deadline }).map((placements) => ({
      culprit: culpritOf(puzzle, placements),
      placements: placements.map((p) => ({ name: nameOf(p.characterId), row: p.row, col: p.col })),
    }));
    out.solutionCount = Math.max(out.solutionCount, out.solutions.length);
    explainAmbiguity(puzzle, out, printedMap, sentence);
  }
  if (analysis.status !== "unique") return out;

  out.stage = "done";
  out.unique = true;
  const name = (id) => puzzle.characters.find((c) => c.id === id)?.name ?? id;
  const [placements] = solvePuzzle(puzzle, { maxSolutions: 1 });
  out.solution = placements.map((p) => ({ name: name(p.characterId), row: p.row, col: p.col }));
  out.human = analysis.human ?? null;

  out.culprit = culpritOf(puzzle, placements);

  if (input.printed?.placements) {
    const printed = new Map(input.printed.placements.map((p) => [p.name, p]));
    out.matchesPrinted = true;
    for (const p of out.solution) {
      const q = printed.get(p.name);
      if (!q || q.row !== p.row || q.col !== p.col) {
        out.matchesPrinted = false;
        out.mismatches.push({ name: p.name, found: [p.row, p.col], printed: q ? [q.row, q.col] : null });
      }
    }
    for (const name of printed.keys())
      if (!out.solution.some((p) => p.name === name))
        out.mismatches.push({ name, found: null, printed: [printed.get(name).row, printed.get(name).col] });
    if (out.mismatches.length > 0) out.matchesPrinted = false;
  }
  out.ok = out.matchesPrinted !== false;
  return out;
}
