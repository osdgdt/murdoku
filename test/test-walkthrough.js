import { walkthroughState, walkthroughSteps } from "../src/player/walkthrough.js";
import { createGrid } from "../src/model/grid.js";
import { assert, assertEqual } from "./assert.js";

const puzzle = (steps) => ({
  grid: createGrid(3, 3),
  characters: [{ id: "a" }, { id: "b" }, { id: "v" }],
  solution: {
    placements: [
      { characterId: "a", row: 0, col: 0 },
      { characterId: "b", row: 1, col: 1 },
      { characterId: "v", row: 2, col: 2 },
    ],
  },
  walkthrough: { steps },
});

export const tests = [
  {
    name: "soluzione passo per passo: note, X, nomi barrati e pedine con riga e colonna chiuse",
    fn: () => {
      const p = puzzle([
        {
          text: "uno",
          maybe: [
            {
              who: "b",
              cells: [
                [1, 1],
                [2, 2],
                [0, 1],
              ],
            },
          ],
          exclude: [{ who: null, cells: [[2, 0]] }],
        },
        { text: "due", exclude: [{ who: "b", cells: [[2, 2]] }] },
        { text: "tre", place: ["a"] },
      ]);
      assertEqual(walkthroughState(p, 0).state.placements.size, 0);
      const one = walkthroughState(p, 1);
      assert(one.state.xMarks.has("2,0"), "la X per tutti");
      assertEqual(one.state.candidates.size, 3);
      const two = walkthroughState(p, 2);
      assert(!two.state.candidates.has("2,2"), "la nota barrata sparisce");
      assertEqual(two.struck.get("2,2").join(), "b");
      const three = walkthroughState(p, 3);
      assertEqual(three.added.join(), "a");
      assert(three.state.xMarks.has("0,1") && three.state.xMarks.has("1,0"), "riga e colonna della pedina");
      assert(!three.state.candidates.has("0,1") && three.state.candidates.get("1,1").has("b"), "restano solo le note libere");
    },
  },
  {
    name: "soluzione passo per passo: un percorso che non va con il caso non si mostra",
    fn: () => {
      assertEqual(walkthroughSteps(puzzle([])), null);
      assertEqual(walkthroughSteps({ ...puzzle([]), walkthrough: undefined }), null);
      assertEqual(walkthroughSteps(puzzle([{ text: "x", place: ["nessuno"] }])), null);
      assertEqual(walkthroughSteps(puzzle([{ text: "x", exclude: [{ who: null, cells: [[9, 0]] }] }])), null);
      assertEqual(walkthroughSteps(puzzle([{ text: "x", maybe: [{ who: null, cells: [] }] }])), null);
      assertEqual(walkthroughSteps(puzzle([{ text: "x" }])).length, 1);
    },
  },
];
