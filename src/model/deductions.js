// The way a case is solved, written as formal deductions (no words): the optional field `puzzle.deductions`.
//
//   deductions = { version: 1, source: "solver" | "autore", steps: [Step] }
//
//   Step = {
//     id:         a positive integer, unique in the whole tree (the steps inside the proofs included)
//     rule:       the reasoning used: a technique of the catalogue (src/solver/techniques/catalog.js) or "libera"
//     premises:   { clues: [clue id], steps: [step id] }   what the conclusion follows from (the rules of the game always hold)
//     conclusion: Fact
//     hypothesis: Fact of type "at"         only in a hypothesis step: «suppose the person is there» ...
//     proof:      [Step]                    ... and what follows from it, the last step concluding "false" (a proof still being
//                                           written by hand may not have got there yet: its shape is fine, but the verifier
//                                           calls the hypothesis "open")
//   }
//
//   Fact = { type: "at", characterId, cell: { row, col } }          the person is in that cell
//        | { type: "not", characterId, cells: [{ row, col }] }      the person is in none of those cells
//        | { type: "false" }                                       a contradiction (only as the last step of a proof)
//        | { type: "solution", placements: [{ characterId, cell }] } the people are there (one step of exhaustive search)
//
// Which steps a step may cite (its scope): the steps before it in its own list, the steps before the hypothesis it is in
// (and before that hypothesis's own enclosing ones), and the hypotheses it is inside of — citing one of those means its
// assumption («suppose…»), citing a finished hypothesis step means its conclusion. A hypothesis step concludes that its
// assumption is false: `conclusion` is { type: "not", characterId, cells: [the assumed cell] }, and its `premises` list
// everything its proof cites from outside.
//
// This module checks the SHAPE only (what validatePuzzleShape needs); whether the deductions are true is checked by
// src/solver/deductions/verify.js, with the exact solver.
import { TECHNIQUES } from "../solver/techniques/catalog.js";

export const DEDUCTIONS_VERSION = 1;
export const DEDUCTION_SOURCES = ["solver", "autore"];
export const FREE_RULE = "libera";
export const DEDUCTION_RULES = [...TECHNIQUES.map((t) => t.id), FREE_RULE];
const RULES = new Set(DEDUCTION_RULES);
const MAX_STEPS = 200000;
const MAX_DEPTH = 8;

const isCell = (cell, size) =>
  !!cell &&
  typeof cell === "object" &&
  Number.isInteger(cell.row) &&
  Number.isInteger(cell.col) &&
  cell.row >= 0 &&
  cell.col >= 0 &&
  (!size || (cell.row < size.rows && cell.col < size.cols));

// What is wrong with a fact ("" when nothing). `characterIds`: the people of the case (null: not checked).
export function factProblem(fact, size = null, characterIds = null) {
  if (!fact || typeof fact !== "object") return "fatto mancante";
  const person = (id) => typeof id === "string" && (!characterIds || characterIds.has(id));
  switch (fact.type) {
    case "at":
      if (!person(fact.characterId)) return "persona sconosciuta";
      return isCell(fact.cell, size) ? "" : "casella non valida";
    case "not":
      if (!person(fact.characterId)) return "persona sconosciuta";
      if (!Array.isArray(fact.cells) || fact.cells.length === 0) return "nessuna casella";
      return fact.cells.every((cell) => isCell(cell, size)) ? "" : "casella non valida";
    case "false":
      return "";
    case "solution":
      if (!Array.isArray(fact.placements) || fact.placements.length === 0) return "nessuna posizione";
      for (const p of fact.placements) {
        if (!p || !person(p.characterId)) return "persona sconosciuta";
        if (!isCell(p.cell, size)) return "casella non valida";
      }
      return new Set(fact.placements.map((p) => p.characterId)).size === fact.placements.length ? "" : "persona ripetuta";
    default:
      return "tipo di fatto sconosciuto";
  }
}

// Calls visit(step, { depth, scope, parent }) for every step, depth first, in the order they are written. `scope` is the set of the
// step ids the step may cite (see the header); it is shared and changes as the walk goes on, so copy it to keep it.
export function walkDeductions(steps, visit) {
  const scope = new Set();
  const walk = (list, depth, parent) => {
    const added = [];
    for (const step of list) {
      visit(step, { depth, scope, parent });
      if (Array.isArray(step.proof)) {
        scope.add(step.id); // inside the proof the hypothesis step stands for its assumption
        walk(step.proof, depth + 1, step);
        scope.delete(step.id);
      }
      scope.add(step.id);
      added.push(step.id);
    }
    for (const id of added) scope.delete(id);
  };
  walk(steps, 0, null);
}

// Everything wrong with the shape of `puzzle.deductions` (an empty list when it is absent or well formed). Messages are short
// technical notes in Italian (the step id and what is wrong): validatePuzzleShape wraps them in a sentence.
export function deductionsProblems(puzzle) {
  const d = puzzle?.deductions;
  if (d === undefined) return [];
  if (!d || typeof d !== "object" || Array.isArray(d)) return ["non è un oggetto"];
  const problems = [];
  if (d.version !== DEDUCTIONS_VERSION) problems.push(`versione ${d.version}`);
  if (!DEDUCTION_SOURCES.includes(d.source)) problems.push("origine sconosciuta");
  if (!Array.isArray(d.steps)) return [...problems, "mancano i passi"];
  const size = puzzle.grid?.size ?? null;
  const characterIds = Array.isArray(puzzle.characters) ? new Set(puzzle.characters.map((c) => c.id)) : null;
  const clueIds = Array.isArray(puzzle.clues) ? new Set(puzzle.clues.map((c) => c?.id)) : null;
  const seen = new Set();
  let count = 0;
  let malformed = false;
  // a step that is not an object, or whose proof is not a list, stops the walk: it could not be read further
  const sane = (list, depth) =>
    Array.isArray(list) &&
    depth <= MAX_DEPTH &&
    list.every((s) => s && typeof s === "object" && (s.proof === undefined || sane(s.proof, depth + 1)));
  if (!sane(d.steps, 0)) return [...problems, "passi illeggibili o annidati troppo"];
  walkDeductions(d.steps, (step, { scope }) => {
    if (++count > MAX_STEPS) {
      malformed = true;
      return;
    }
    const at = `passo ${step.id}`;
    if (!Number.isInteger(step.id) || step.id < 1) problems.push(`${at}: numero non valido`);
    else if (seen.has(step.id)) problems.push(`${at}: numero ripetuto`);
    seen.add(step.id);
    if (!RULES.has(step.rule)) problems.push(`${at}: regola sconosciuta`);
    const premises = step.premises;
    if (!premises || !Array.isArray(premises.clues) || !Array.isArray(premises.steps)) {
      problems.push(`${at}: premesse mancanti`);
    } else {
      if (clueIds && premises.clues.some((id) => !clueIds.has(id))) problems.push(`${at}: indizio inesistente tra le premesse`);
      if (premises.steps.some((id) => !scope.has(id))) problems.push(`${at}: cita un passo che non può usare`);
    }
    const bad = factProblem(step.conclusion, size, characterIds);
    if (bad) problems.push(`${at}: conclusione, ${bad}`);
    if (step.proof !== undefined || step.hypothesis !== undefined) {
      const h = step.hypothesis;
      const badH = factProblem(h, size, characterIds);
      if (badH || h.type !== "at") problems.push(`${at}: ipotesi non valida`);
      else if (
        step.conclusion?.type !== "not" ||
        step.conclusion.characterId !== h.characterId ||
        step.conclusion.cells?.length !== 1 ||
        step.conclusion.cells[0].row !== h.cell.row ||
        step.conclusion.cells[0].col !== h.cell.col
      )
        problems.push(`${at}: la conclusione di un'ipotesi è che l'ipotesi è falsa`);
      if (!Array.isArray(step.proof)) problems.push(`${at}: ipotesi senza dimostrazione`);
    }
  });
  if (malformed) problems.push("troppi passi");
  // «false» only as the last step of a proof
  const lastOfProof = new Set();
  walkDeductions(d.steps, (step) => {
    if (Array.isArray(step.proof) && step.proof.length > 0) lastOfProof.add(step.proof.at(-1));
  });
  walkDeductions(d.steps, (step) => {
    if (step.conclusion?.type === "false" && !lastOfProof.has(step)) problems.push(`passo ${step.id}: contraddizione fuori posto`);
  });
  return problems;
}
