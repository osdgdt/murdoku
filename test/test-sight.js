// Cosa «vede» un pezzo degli scacchi (model/sight.js): le celle di cavallo, re, pedone, alfiere, torre e regina, gli ostacoli
// (persone e mobili su cui nessuno sta in piedi), le celle bloccate, le mappe divise e le persone non ancora piazzate.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { resizeGrid, placeObject, setBlocked } from "../src/model/grid.js";
import { setSectors } from "../src/model/sectors.js";
import { seenCells } from "../src/model/sight.js";
import { assert, assertEqual } from "./assert.js";

// size×size, with `n` people besides the owner (id "me"). `where` places the others: [[row, col], ...] (null: not placed).
function scene(size, others = []) {
  const puzzle = createPuzzle("Vista");
  puzzle.grid = resizeGrid(puzzle.grid, size, size);
  const me = addCharacter(puzzle, "Io", "person1");
  const people = others.map((_, i) => addCharacter(puzzle, `P${i}`, "person2"));
  const pm = new Map();
  others.forEach((pos, i) => pos && pm.set(people[i].id, { row: pos[0], col: pos[1] }));
  return { puzzle, me, people, pm };
}
const keys = (cells) =>
  cells
    .map((c) => `${c.row},${c.col}`)
    .sort()
    .join(" ");
const sees = (s, piece, from, facing = "north") => seenCells(s.puzzle, s.pm, s.me.id, piece, facing, { row: from[0], col: from[1] });

export const tests = [
  {
    name: "vista: il cavallo salta sulle 8 celle (2 in un angolo) e nessuno lo ferma",
    fn: () => {
      const s = scene(5, [
        [2, 1],
        [3, 2],
      ]); // persone proprio sulla strada: il cavallo salta lo stesso
      assertEqual(keys(sees(s, "knight", [2, 2])), "0,1 0,3 1,0 1,4 3,0 3,4 4,1 4,3");
      assertEqual(keys(sees(scene(5), "knight", [0, 0])), "1,2 2,1");
      assert(sees(s, "knight", [2, 2]).every((c) => c.sure));
    },
  },
  {
    name: "vista: il re vede le 8 vicine; il pedone le 2 diagonali davanti (nord o sud), nessuna se è sul bordo",
    fn: () => {
      const s = scene(5);
      assertEqual(keys(sees(s, "king", [2, 2])), "1,1 1,2 1,3 2,1 2,3 3,1 3,2 3,3");
      assertEqual(keys(sees(s, "king", [0, 0])), "0,1 1,0 1,1");
      assertEqual(keys(sees(s, "pawn", [2, 2], "north")), "1,1 1,3");
      assertEqual(keys(sees(s, "pawn", [2, 2], "south")), "3,1 3,3");
      assertEqual(keys(sees(s, "pawn", [0, 2], "north")), "");
      assertEqual(keys(sees(s, "pawn", [4, 2], "south")), "");
      assertEqual(keys(sees(s, "pawn", [2, 0], "north")), "1,1");
    },
  },
  {
    name: "vista: torre, alfiere e regina scorrono fino al bordo su mappa vuota",
    fn: () => {
      const s = scene(5);
      assertEqual(keys(sees(s, "rook", [2, 2])), "0,2 1,2 2,0 2,1 2,3 2,4 3,2 4,2");
      assertEqual(keys(sees(s, "bishop", [2, 2])), "0,0 0,4 1,1 1,3 3,1 3,3 4,0 4,4");
      assertEqual(sees(s, "queen", [2, 2]).length, 16);
      assertEqual(sees(s, "queen", [0, 0]).length, 12); // 4 + 4 + 4
    },
  },
  {
    name: "vista: una persona ferma la vista ma viene vista; dietro non si vede",
    fn: () => {
      const s = scene(5, [[2, 2]]);
      const cells = sees(s, "bishop", [0, 0]);
      assertEqual(keys(cells), "1,1 2,2");
      assertEqual(cells.find((c) => c.row === 2).person, "yes");
      assertEqual(cells.find((c) => c.row === 1).person, "no");
      assert(cells.every((c) => c.sure));
      // il proprietario non vede sé stesso e non ferma la propria vista
      assertEqual(keys(sees(s, "rook", [2, 2])), "0,2 1,2 2,0 2,1 2,3 2,4 3,2 4,2");
    },
  },
  {
    name: "vista: un mobile su cui non si sta in piedi ferma la vista ed è visto; una sedia no",
    fn: () => {
      const s = scene(5);
      placeObject(s.puzzle.grid, "shelf", 2, 2);
      placeObject(s.puzzle.grid, "chair", 1, 1);
      assertEqual(keys(sees(s, "bishop", [0, 0])), "1,1 2,2"); // la sedia non ferma: 1,1 visto, poi 2,2 (scaffale) fermo
      assertEqual(keys(sees(s, "rook", [2, 0])), "0,0 1,0 2,1 2,2 3,0 4,0");
      assertEqual(keys(sees(s, "knight", [2, 0])), "0,1 1,2 3,2 4,1"); // lo scaffale in 2,2 non è a un salto di cavallo: non cambia nulla
    },
  },
  {
    name: "vista: le celle bloccate non fermano la vista e non si vedono (nemmeno con il cavallo)",
    fn: () => {
      const s = scene(5);
      setBlocked(s.puzzle.grid, 1, 1, true);
      assertEqual(keys(sees(s, "bishop", [0, 0])), "2,2 3,3 4,4");
      setBlocked(s.puzzle.grid, 1, 2, true);
      assertEqual(keys(sees(s, "knight", [0, 0])), "2,1");
    },
  },
  {
    name: "vista: con persone non ancora piazzate le celle dopo una possibile fermata sono «non sicure»",
    fn: () => {
      const s = scene(5, [null]);
      const cells = sees(s, "bishop", [0, 0]);
      assertEqual(keys(cells), "1,1 2,2 3,3 4,4");
      const bySure = Object.fromEntries(cells.map((c) => [c.row, c.sure]));
      assertEqual(JSON.stringify(bySure), JSON.stringify({ 1: true, 2: false, 3: false, 4: false }));
      assertEqual(cells[0].person, "maybe");
      // senza persone da piazzare nessuno può stare lì
      assertEqual(sees(scene(5), "bishop", [0, 0])[0].person, "no");
      // una cella dove nessuno può stare (scaffale) ferma di sicuro, anche con persone da piazzare
      const t = scene(5, [null]);
      placeObject(t.puzzle.grid, "shelf", 1, 1);
      const behind = sees(t, "bishop", [0, 0]);
      assertEqual(keys(behind), "1,1");
      assertEqual(behind[0].person, "no");
    },
  },
  {
    name: "vista: in una mappa divisa (vagoni) la vista non esce dal vagone di chi guarda",
    fn: () => {
      const s = scene(4);
      s.puzzle.grid = resizeGrid(s.puzzle.grid, 4, 8);
      setSectors(s.puzzle.grid, [4, 4]);
      assertEqual(keys(sees(s, "rook", [1, 1])), "0,1 1,0 1,2 1,3 2,1 3,1");
      assertEqual(keys(sees(s, "knight", [0, 3])), "1,1 2,2"); // 1,5 e 2,4 sono nell'altro vagone
    },
  },
];
