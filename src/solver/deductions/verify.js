// The strict check of a whole solution path (model/deductions.js): every step must follow from the premises it declares.
//
//   verifyDeductions(puzzle, deductions = puzzle.deductions, options) -> {
//     valid,            every step proved, and the path places everybody
//     problems,         what is wrong with the shape (then nothing else is checked)
//     steps,            [{ id, status, note? }] for every step, depth first:
//                         "proved"     no placement keeps the premises and breaks the conclusion
//                         "refuted"    one does (the step does not follow from what it cites)
//                         "unknown"    the work budget ended first
//                         "open"       a hypothesis whose proof has a step that is not proved
//     complete,         every person is placed by a step of the path (not inside a proof)
//     matchesSolution,  ... in the place the case's solution gives (null when the case has none)
//   }
//
// A hypothesis step is proved when every step of its proof is, the proof ends in a contradiction, and what the proof cites
// from outside is among the step's own premises: the hypothesis rests on nothing else. A proof that does not reach the
// contradiction (yet: one being written by hand) leaves the hypothesis "open".
// Options: `maxWork` the budget of one check (entails.js), `onProgress(done, total)`.
import { deductionsProblems } from "../../model/deductions.js";
import { entails, entailmentContext, ENTAILS_MAX_WORK } from "./entails.js";

export function verifyDeductions(puzzle, deductions = puzzle.deductions, { maxWork = ENTAILS_MAX_WORK, onProgress = null } = {}) {
  const problems = deductionsProblems({ ...puzzle, deductions });
  if (deductions === undefined) problems.push("nessun percorso");
  if (problems.length > 0) return { valid: false, problems, steps: [], complete: false, matchesSolution: null };
  let total = 0;
  const count = (list) => list.forEach((s) => (total++, s.proof && count(s.proof)));
  count(deductions.steps);
  let done = 0;
  const results = [];
  const context = entailmentContext(puzzle);
  const factOf = new Map(); // step id -> the fact it stands for where it is cited (its assumption inside its proof)

  // Checks `list`; returns whether every step was proved, and fills `cited` with what the steps cite (clues and step ids).
  function check(list, cited) {
    let all = true;
    for (const step of list) {
      const result = { id: step.id, status: "proved" };
      results.push(result);
      step.premises.clues.forEach((id) => cited.clues.add(id));
      step.premises.steps.forEach((id) => cited.steps.add(id));
      if (step.proof) {
        factOf.set(step.id, step.hypothesis);
        const inner = { clues: new Set(), steps: new Set() };
        const ok = check(step.proof, inner);
        const own = new Set();
        const collect = (steps) => steps.forEach((s) => (own.add(s.id), s.proof && collect(s.proof)));
        collect(step.proof);
        const clues = new Set(step.premises.clues);
        const steps = new Set(step.premises.steps);
        const outside = [...inner.steps].filter((id) => id !== step.id && !own.has(id));
        if ([...inner.clues].some((id) => !clues.has(id)) || outside.some((id) => !steps.has(id))) {
          result.status = "refuted";
          result.note = "la dimostrazione usa premesse che il passo non dichiara";
        } else if (step.proof.at(-1)?.conclusion?.type !== "false") {
          result.status = "open";
          result.note = "la dimostrazione non arriva a una contraddizione";
        } else if (!ok) result.status = "open";
        inner.clues.forEach((id) => cited.clues.add(id));
        outside.forEach((id) => cited.steps.add(id));
      } else {
        const answer = entails(puzzle, {
          facts: step.premises.steps.map((id) => factOf.get(id)),
          clueIds: step.premises.clues,
          conclusion: step.conclusion,
          maxWork,
          context,
        });
        result.status = answer === "yes" ? "proved" : answer === "no" ? "refuted" : "unknown";
      }
      factOf.set(step.id, step.conclusion);
      if (result.status !== "proved") all = false;
      done++;
      if (onProgress) onProgress(done, total);
    }
    return all;
  }

  const allProved = check(deductions.steps, { clues: new Set(), steps: new Set() });
  // where the path puts everybody (the steps outside the proofs)
  const placed = new Map();
  for (const step of deductions.steps) {
    const c = step.conclusion;
    if (c.type === "at") placed.set(c.characterId, c.cell);
    if (c.type === "solution") for (const p of c.placements) placed.set(p.characterId, p.cell);
  }
  const complete = puzzle.characters.every((c) => placed.has(c.id));
  const solution = puzzle.solution?.placements ?? [];
  const matchesSolution =
    solution.length === 0
      ? null
      : complete && solution.every((p) => placed.get(p.characterId)?.row === p.row && placed.get(p.characterId)?.col === p.col);
  return { valid: allProved && complete && matchesSolution !== false, problems, steps: results, complete, matchesSolution };
}
