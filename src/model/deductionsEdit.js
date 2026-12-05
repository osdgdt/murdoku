// Changing a solution path (model/deductions.js) by hand: what the path editor (editor/deductionsEditor.js) does to it. Nothing
// here touches the page. Every change keeps the shape valid: a step that is removed is also taken out of the premises of the
// steps that cited it, and a hypothesis always declares, as its own premises, what its proof cites from outside.
import { DEDUCTIONS_VERSION, walkDeductions } from "./deductions.js";

export const emptyDeductions = () => ({ version: DEDUCTIONS_VERSION, source: "autore", steps: [] });

export const isHypothesis = (step) => Array.isArray(step?.proof);
// A proof is closed once its last step is the contradiction: nothing can be added after it.
export const isClosed = (step) => isHypothesis(step) && step.proof.at(-1)?.conclusion?.type === "false";

export function nextStepId(deductions) {
  let max = 0;
  walkDeductions(deductions?.steps ?? [], (step) => {
    if (step.id > max) max = step.id;
  });
  return max + 1;
}

// Where a step is: { step, list (the list it is in), index, ancestors (the hypotheses it is inside of, from the outermost) }, or null.
export function locate(deductions, id) {
  const search = (list, ancestors) => {
    for (let index = 0; index < list.length; index++) {
      const step = list[index];
      if (step.id === id) return { step, list, index, ancestors };
      if (isHypothesis(step)) {
        const found = search(step.proof, [...ancestors, step]);
        if (found) return found;
      }
    }
    return null;
  };
  return deductions ? search(deductions.steps, []) : null;
}

// What a step may cite when it stands at `index` of the proof of the last of `ancestors` (or of the path itself when there are
// none): [{ id, fact, assumption }] in the order they were written — the steps before it, the hypotheses it is inside of (their
// assumption: «suppose…»), the steps before those. `index` null: at the end of the list.
export function scopeOf(deductions, ancestors = [], index = null) {
  const out = [];
  let list = deductions.steps;
  for (const hypothesis of ancestors) {
    for (const step of list) {
      if (step === hypothesis) break;
      out.push({ id: step.id, fact: step.conclusion, assumption: false });
    }
    out.push({ id: hypothesis.id, fact: hypothesis.hypothesis, assumption: true });
    list = hypothesis.proof;
  }
  for (const step of index === null ? list : list.slice(0, index)) out.push({ id: step.id, fact: step.conclusion, assumption: false });
  return out;
}

// The scope of a new step at the end of the proof of `parentId` (null: at the end of the path).
export function scopeForNew(deductions, parentId = null) {
  if (parentId === null) return scopeOf(deductions, [], null);
  const where = locate(deductions, parentId);
  return where ? scopeOf(deductions, [...where.ancestors, where.step], null) : [];
}

// The scope of a step already in the path (what it may cite where it stands).
export function scopeForStep(deductions, id) {
  const where = locate(deductions, id);
  return where ? scopeOf(deductions, where.ancestors, where.index) : [];
}

// The facts a step's premises stand for (in the order of its premises), as the strict check reads them.
export function premiseFacts(deductions, step) {
  const scope = new Map(scopeForStep(deductions, step.id).map((entry) => [entry.id, entry.fact]));
  return step.premises.steps.map((id) => scope.get(id)).filter(Boolean);
}

// Every hypothesis declares what its proof cites from outside (deeper proofs first: they count for the ones around them).
export function syncHypotheses(deductions) {
  const visit = (list) => {
    for (const step of list) {
      if (!isHypothesis(step)) continue;
      visit(step.proof);
      const own = new Set();
      walkDeductions(step.proof, (s) => own.add(s.id));
      const clues = [];
      const steps = new Set();
      walkDeductions(step.proof, (s) => {
        for (const id of s.premises.clues) if (!clues.includes(id)) clues.push(id);
        for (const id of s.premises.steps) if (id !== step.id && !own.has(id)) steps.add(id);
      });
      step.premises = { clues, steps: [...steps].sort((a, b) => a - b) };
    }
  };
  visit(deductions.steps);
  return deductions;
}

// The premises a step may no longer cite (a step removed, or not in its scope any more) are dropped.
function dropOutOfScope(deductions) {
  walkDeductions(deductions.steps, (step, { scope }) => {
    if (!isHypothesis(step)) step.premises.steps = step.premises.steps.filter((id) => scope.has(id));
  });
  return syncHypotheses(deductions);
}

// A new step at the end of the proof of `parentId` (null: at the end of the path). The step gets the next free id; returned.
export function appendStep(deductions, parentId, step) {
  const added = { ...step, id: nextStepId(deductions) };
  const list = parentId === null ? deductions.steps : locate(deductions, parentId)?.step.proof;
  if (!list) return null;
  list.push(added);
  deductions.source = "autore";
  syncHypotheses(deductions);
  return added;
}

// Puts `step` (its id kept) in the place of the step with the same id; a hypothesis keeps its proof.
export function replaceStep(deductions, step) {
  const where = locate(deductions, step.id);
  if (!where) return false;
  where.list[where.index] = isHypothesis(where.step) ? { ...step, proof: where.step.proof, hypothesis: where.step.hypothesis } : step;
  deductions.source = "autore";
  dropOutOfScope(deductions);
  return true;
}

// Removes a step (a hypothesis with its whole proof); the steps that cited it no longer do.
export function removeStep(deductions, id) {
  const where = locate(deductions, id);
  if (!where) return false;
  where.list.splice(where.index, 1);
  deductions.source = "autore";
  dropOutOfScope(deductions);
  return true;
}

// A hypothesis «suppose `characterId` is in `cell`», with an empty proof, at the end of the proof of `parentId` (null: of the path).
export function appendHypothesis(deductions, parentId, characterId, cell) {
  const depth = parentId === null ? 0 : (locate(deductions, parentId)?.ancestors.length ?? 0) + 1;
  return appendStep(deductions, parentId, {
    rule: depth === 0 ? "hypothesis" : "nestedHypothesis",
    premises: { clues: [], steps: [] },
    conclusion: { type: "not", characterId, cells: [{ row: cell.row, col: cell.col }] },
    hypothesis: { type: "at", characterId, cell: { row: cell.row, col: cell.col } },
    proof: [],
  });
}

const key = ({ row, col }) => `${row}:${col}`;

// The cells each person can still be in according to `facts` (Map characterId -> Set of "row:col"), starting from `cells`.
export function domainsFrom(characters, cells, facts) {
  const all = cells.map(key);
  const out = new Map(characters.map((c) => [c.id, new Set(all)]));
  for (const fact of facts) {
    if (fact.type === "at") out.set(fact.characterId, new Set([key(fact.cell)]));
    if (fact.type === "not") for (const cell of fact.cells) out.get(fact.characterId)?.delete(key(cell));
    if (fact.type === "solution") for (const p of fact.placements) out.set(p.characterId, new Set([key(p.cell)]));
  }
  return out;
}

// Where the path (its steps outside the proofs) puts people: Map characterId -> cell.
export function placedByPath(deductions) {
  const placed = new Map();
  for (const step of deductions?.steps ?? []) {
    const c = step.conclusion;
    if (c.type === "at") placed.set(c.characterId, c.cell);
    if (c.type === "solution") for (const p of c.placements) placed.set(p.characterId, p.cell);
  }
  return placed;
}

// For every step, the facts its premises stand for (Map stepId -> [Fact]) in one walk: inside a proof a hypothesis stands for
// its assumption, after it for its conclusion.
export function factsOfPremises(deductions) {
  const factOf = new Map();
  const out = new Map();
  const walk = (list) => {
    for (const step of list) {
      out.set(step.id, step.premises.steps.map((id) => factOf.get(id)).filter(Boolean));
      if (isHypothesis(step)) {
        factOf.set(step.id, step.hypothesis);
        walk(step.proof);
      }
      factOf.set(step.id, step.conclusion);
    }
  };
  walk(deductions?.steps ?? []);
  return out;
}

// After the case changed under the path (a clue, a person removed, the map made smaller): the premises lose the clues that are
// gone, and the steps about people or cells that are gone are removed. Nothing is done to a path that cites nothing missing.
export function pruneDeductions(puzzle) {
  const d = puzzle.deductions;
  if (!d || !Array.isArray(d.steps)) return puzzle;
  const clueIds = new Set(puzzle.clues.map((c) => c.id));
  const people = new Set(puzzle.characters.map((c) => c.id));
  const { rows, cols } = puzzle.grid.size;
  const inside = (cell) => cell && cell.row >= 0 && cell.row < rows && cell.col >= 0 && cell.col < cols;
  const factOk = (fact) => {
    if (!fact) return true;
    if (fact.type === "at") return people.has(fact.characterId) && inside(fact.cell);
    if (fact.type === "not") return people.has(fact.characterId) && fact.cells.every(inside);
    if (fact.type === "solution") return fact.placements.every((p) => people.has(p.characterId) && inside(p.cell));
    return true;
  };
  let changed = false;
  const gone = [];
  walkDeductions(d.steps, (step) => {
    if (step.premises.clues.some((id) => !clueIds.has(id))) {
      step.premises.clues = step.premises.clues.filter((id) => clueIds.has(id));
      changed = true;
    }
    if (!factOk(step.conclusion) || !factOk(step.hypothesis)) gone.push(step.id);
  });
  for (const id of gone) if (locate(d, id)) removeStep(d, id);
  if (changed && gone.length === 0) syncHypotheses(d);
  return puzzle;
}
