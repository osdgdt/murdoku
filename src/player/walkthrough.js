// The solution of a case told step by step (optional field `puzzle.walkthrough`, used by private collections): what the
// board looks like after each step. It is only shown: the solver and the hints never read it.
//
//   walkthrough = { steps: [{ text, place?: [characterId], exclude?: [{ who, cells }], maybe?: [{ who, cells }], unsure? }] }
//
// `cells` are [row, col] pairs. `exclude` with `who: null` means nobody can be there (a cross); with a person it takes their
// note away. `maybe` says where a person can still be: it replaces the notes they had.
import { autoMarkRowCol, createBoardState, key } from "./board.js";

const isCell = (cell, { rows, cols }) =>
  Array.isArray(cell) &&
  Number.isInteger(cell[0]) &&
  Number.isInteger(cell[1]) &&
  cell[0] >= 0 &&
  cell[1] >= 0 &&
  cell[0] < rows &&
  cell[1] < cols;

// The steps of the case when they can be shown, else null (no walkthrough, or one that does not fit the board).
export function walkthroughSteps(puzzle) {
  const steps = puzzle?.walkthrough?.steps;
  if (!Array.isArray(steps) || steps.length === 0) return null;
  const people = new Set(puzzle.characters.map((c) => c.id));
  const marks = (list, needsPerson) =>
    list === undefined ||
    (Array.isArray(list) &&
      list.every(
        (m) =>
          m &&
          (people.has(m.who) || (!needsPerson && m.who === null)) &&
          Array.isArray(m.cells) &&
          m.cells.every((c) => isCell(c, puzzle.grid.size))
      ));
  const fits = steps.every(
    (step) =>
      step &&
      typeof step.text === "string" &&
      (step.place === undefined || (Array.isArray(step.place) && step.place.every((id) => people.has(id)))) &&
      marks(step.exclude, false) &&
      marks(step.maybe, true)
  );
  return fits ? steps : null;
}

function dropNote(state, k, characterId) {
  const notes = state.candidates.get(k);
  if (!notes) return;
  notes.delete(characterId);
  if (notes.size === 0) state.candidates.delete(k);
}

const dropAllNotes = (state, characterId) => {
  for (const k of [...state.candidates.keys()]) dropNote(state, k, characterId);
};

// The board after the first `count` steps (0: empty), and what the last of them changed: `added` (people just placed) and
// `struck` (cell -> the people just ruled out there; an empty list when the cell is closed to everybody).
export function walkthroughState(puzzle, count) {
  const steps = walkthroughSteps(puzzle) ?? [];
  const solution = new Map(puzzle.solution.placements.map((p) => [p.characterId, { row: p.row, col: p.col }]));
  const state = createBoardState();
  state.showLineSummary = false;
  let added = [];
  let struck = new Map();
  for (const step of steps.slice(0, count)) {
    added = [];
    struck = new Map();
    for (const { who, cells } of step.maybe ?? []) {
      dropAllNotes(state, who);
      for (const [row, col] of cells) {
        if (state.xMarks.has(key(row, col))) continue;
        if (!state.candidates.has(key(row, col))) state.candidates.set(key(row, col), new Set());
        state.candidates.get(key(row, col)).add(who);
      }
    }
    for (const { who, cells } of step.exclude ?? []) {
      for (const [row, col] of cells) {
        const k = key(row, col);
        if (!struck.has(k)) struck.set(k, []);
        if (who === null) {
          state.xMarks.add(k);
          state.candidates.delete(k);
        } else {
          struck.get(k).push(who);
          dropNote(state, k, who);
        }
      }
    }
    for (const characterId of step.place ?? []) {
      const at = solution.get(characterId);
      if (!at || state.placements.has(characterId)) continue;
      dropAllNotes(state, characterId);
      state.placements.set(characterId, at);
      state.xMarks.delete(key(at.row, at.col));
      state.candidates.delete(key(at.row, at.col));
      autoMarkRowCol(state, puzzle.grid, at.row, at.col);
      added.push(characterId);
    }
  }
  for (const k of state.xMarks) state.candidates.delete(k);
  return { state, added, struck };
}
