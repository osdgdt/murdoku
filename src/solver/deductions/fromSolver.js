// The way the human solver (techniques/engine.js) solves a case, written as formal deductions (model/deductions.js).
//
//   deductionsFromSolver(puzzle, options) -> { status, deductions?, report }
//
// 1. humanSolve with `proofs: true`: every step, and for every cell a hypothesis rules out the chain of steps that led from
//    «suppose the person is there» to a contradiction.
// 2. Each step becomes a deduction: its conclusion is what the step found («P is in none of these cells», «P is here»); a
//    hypothesis becomes one step per cell ruled out, with its proof inside; the exhaustive search at the end, if any, is ONE
//    step that puts everybody left in their place.
// 3. Its premises: the solver records the clues it read but not which earlier findings it used, so they are worked out.
//    Start from the clues recorded and every fact found so far (all the clues if those are not enough), then take out
//    whatever is not needed, checking each time with the strict check (entails.js) that the conclusion still follows:
//    first all the facts at once, then the facts about one person at a time, then single facts, then single clues.
//    The result is a set from which nothing more can be taken out (not always the smallest one there is).
//
// Options: `maxWork` the budget of the check that proves a step, `trialWork` that of a try at taking a premise out (see
// TRIAL_MAX_WORK), `solveOptions` passed to humanSolve, `onProgress(done, total)`, `onCheck(info)` after every check.
// `report`: how many steps, how many checks, and the steps whose conclusion could not be proved within the budget (they keep
// all the clues and all the facts as premises, and are listed in `report.unproved`).
import { humanSolve } from "../techniques/engine.js";
import { entails, entailmentContext, ENTAILS_MAX_WORK } from "./entails.js";
import { DEDUCTIONS_VERSION } from "../../model/deductions.js";

// The budget of a try at taking a premise out (the first check of a step, which proves it, has the full one): with only a few
// premises left the exact search can need seconds to answer, and an undecided try only means the premise stays. Counted in
// `report.trialsUndecided`.
export const TRIAL_MAX_WORK = 30_000;

const cellOf = ({ row, col }) => ({ row, col });

// The trace of the human solver as a tree of steps (premises not yet known): [{ rule, conclusion, hintClues, hypothesis?, proof? }]
function treeOf(steps) {
  const out = [];
  let exhaustive = null;
  for (const step of steps) {
    if (step.technique === "exhaustive") {
      if (!exhaustive) {
        exhaustive = { rule: "exhaustive", conclusion: { type: "solution", placements: [] }, hintClues: [] };
        out.push(exhaustive);
      }
      exhaustive.conclusion.placements.push({ characterId: step.characterId, cell: cellOf(step.placed) });
      continue;
    }
    if (step.proofs) {
      // a hypothesis: one step per cell it rules out
      for (const proof of step.proofs) {
        out.push({
          rule: step.technique,
          hypothesis: { type: "at", characterId: step.characterId, cell: cellOf(proof.cell) },
          conclusion: { type: "not", characterId: step.characterId, cells: [cellOf(proof.cell)] },
          hintClues: [],
          proof: [
            ...treeOf(proof.steps),
            // a contradiction found by placing the person in a cell a clue forbids, with the others where they are
            {
              rule: proof.deadBy === "place" || !proof.deadBy ? "relationalKnown" : proof.deadBy,
              conclusion: { type: "false" },
              hintClues: [],
            },
          ],
        });
      }
      continue;
    }
    const hintClues = (step.clueIds ?? []).filter((id) => id !== null);
    if (step.placed)
      out.push({ rule: step.technique, conclusion: { type: "at", characterId: step.characterId, cell: cellOf(step.placed) }, hintClues });
    if (step.eliminated?.length > 0)
      out.push({
        rule: step.technique,
        conclusion: { type: "not", characterId: step.characterId, cells: step.eliminated.map(cellOf) },
        hintClues,
      });
    // a step that only narrows the roles (roleDeduction) concludes nothing about cells: what it found is read again,
    // when needed, from the clues about roles by the steps after it
  }
  return out;
}

// The people a fact speaks of.
const peopleOf = (fact) =>
  fact.type === "solution" ? fact.placements.map((p) => p.characterId) : fact.characterId ? [fact.characterId] : [];

// The smallest set of premises (see the header), or null when the conclusion does not follow even from everything. `check(facts,
// clueIds, conclusion, trial)` answers whether it follows; `scope`: [{ id, fact }] the facts the step may cite; `hintClues`: the
// clues to try first (all of them are tried when those are not enough).
function minimizePremises(check, allClues, conclusion, hintClues, scope) {
  let clues = [...new Set(hintClues)];
  let facts = scope;
  if (!check(facts, clues, conclusion)) {
    clues = allClues;
    if (!check(facts, clues, conclusion, false)) return null;
  }
  if (check([], clues, conclusion)) facts = [];
  else {
    // the facts about one person at a time (the people the conclusion is about last: they are the likeliest to be needed)
    const about = new Set(peopleOf(conclusion));
    const people = [...new Set(facts.flatMap((f) => peopleOf(f.fact)))].sort((a, b) => about.has(a) - about.has(b));
    for (const person of people) {
      const without = facts.filter((f) => !peopleOf(f.fact).includes(person));
      if (without.length < facts.length && check(without, clues, conclusion)) facts = without;
    }
    // a person who is placed: their place alone may be enough
    for (const person of people) {
      const placed = facts.find((f) => f.fact.type === "at" && f.fact.characterId === person);
      if (!placed) continue;
      const without = facts.filter((f) => f === placed || !(f.fact.type === "not" && f.fact.characterId === person));
      if (without.length < facts.length && check(without, clues, conclusion)) facts = without;
    }
    // single facts, the oldest first (the newer say more)
    for (const f of [...facts]) {
      const without = facts.filter((g) => g !== f);
      if (check(without, clues, conclusion)) facts = without;
    }
  }
  for (const id of [...clues]) {
    const without = clues.filter((c) => c !== id);
    if (check(facts, without, conclusion)) clues = without;
  }
  return { clues, steps: facts.map((f) => f.id) };
}

// The premises of one conclusion written by hand (the path editor's «find the premises»): the smallest set, as above, among the
// facts of `scope` ([{ id, fact }]) and the clues of the case, trying `clueIds` first. null: it does not follow even from all
// of them (or the budget ended first).
export function findPremises(puzzle, { conclusion, scope = [], clueIds = [], maxWork = ENTAILS_MAX_WORK, trialWork = TRIAL_MAX_WORK }) {
  const context = entailmentContext(puzzle);
  const check = (facts, clues, c, trial = true) =>
    entails(puzzle, {
      facts: facts.map((f) => f.fact),
      clueIds: clues,
      conclusion: c,
      maxWork: trial ? Math.min(trialWork, maxWork) : maxWork,
      context,
    }) === "yes";
  return minimizePremises(
    check,
    puzzle.clues.map((c) => c.id),
    conclusion,
    clueIds,
    scope
  );
}

export function deductionsFromSolver(
  puzzle,
  { maxWork = ENTAILS_MAX_WORK, trialWork = TRIAL_MAX_WORK, solveOptions = {}, onProgress = null, onCheck = null } = {}
) {
  const solved = humanSolve(puzzle, { ...solveOptions, proofs: true });
  if (solved.status !== "solved") return { status: solved.status, report: { level: solved.level } };
  const allClues = puzzle.clues.map((c) => c.id);
  const tree = treeOf(solved.steps);
  let total = 0;
  const count = (list) => list.forEach((s) => (total++, s.proof && count(s.proof)));
  count(tree);
  const report = { level: solved.level, steps: total, checks: 0, unproved: [], trialsUndecided: 0 };
  let done = 0;
  let nextId = 1;

  const context = entailmentContext(puzzle);
  let current = null; // the step being worked on (for onCheck)
  // `trial`: a try at taking premises out, with the small budget (undecided: the premises stay); otherwise the full budget
  const check = (facts, clueIds, conclusion, trial = true) => {
    report.checks++;
    const stats = {};
    const started = onCheck ? Date.now() : 0;
    const budget = trial ? Math.min(trialWork, maxWork) : maxWork;
    const answer = entails(puzzle, { facts: facts.map((f) => f.fact), clueIds, conclusion, maxWork: budget, stats, context });
    if (trial && answer === "unknown") report.trialsUndecided++;
    if (onCheck)
      onCheck({ step: current, answer, facts: facts.length, clueIds, evaluations: stats.evaluations ?? 0, ms: Date.now() - started });
    return answer === "yes";
  };

  // Numbers the steps and finds their premises. `scope` grows as the steps are written; a proof sees the scope of its
  // hypothesis plus the assumption. Returns the steps, and (for a proof) the premises it takes from outside.
  function build(list, scope) {
    const out = [];
    for (const node of list) {
      const id = nextId++;
      let step;
      if (node.proof) {
        const inner = [...scope, { id, fact: node.hypothesis }];
        const before = new Set(inner.map((f) => f.id));
        const proof = build(node.proof, inner);
        // what the proof cites from outside it (not the assumption, not its own steps) is what the hypothesis rests on
        const clues = new Set();
        const steps = new Set();
        const collect = (steps_) =>
          steps_.forEach((s) => {
            s.premises.clues.forEach((c) => clues.add(c));
            s.premises.steps.forEach((n) => before.has(n) && n !== id && steps.add(n));
            if (s.proof) collect(s.proof);
          });
        collect(proof);
        step = {
          id,
          rule: node.rule,
          premises: { clues: allClues.filter((c) => clues.has(c)), steps: [...steps].sort((a, b) => a - b) },
          conclusion: node.conclusion,
          hypothesis: node.hypothesis,
          proof,
        };
      } else {
        current = node;
        const premises = minimizePremises(check, allClues, node.conclusion, node.hintClues, scope);
        if (!premises) report.unproved.push(id);
        step = {
          id,
          rule: node.rule,
          premises: premises ?? { clues: allClues, steps: scope.map((f) => f.id) },
          conclusion: node.conclusion,
        };
      }
      done++;
      if (onProgress) onProgress(done, total);
      out.push(step);
      scope = [...scope, { id, fact: step.conclusion }];
    }
    return out;
  }

  const steps = build(tree, []);
  return { status: "solved", deductions: { version: DEDUCTIONS_VERSION, source: "solver", steps }, report };
}
