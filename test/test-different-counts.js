// «In queste stanze c'era un numero diverso di persone»: la frase, il predicato e la potatura sui piazzamenti parziali.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { missingParams } from "../src/editor/clueDraft.js";
import { assert, assertEqual } from "./assert.js";

// 3×3: una stanza per riga (A, B, C); quattro persone.
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const rooms = ["A", "B", "C"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, rooms[r].id);
  const people = ["P", "Q", "R", "S"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, rooms, people };
}
const clueOf = (rooms) => ({ id: "x", type: "differentPeopleCounts", characterId: null, params: { zoneId: rooms.map((z) => z.id) } });
const at = (people, cells) =>
  new Map(
    cells
      .map((cell, i) => [cell, people[i]])
      .filter(([cell]) => cell)
      .map(([[row, col], p]) => [p.id, { row, col }])
  );

export const tests = [
  {
    name: "lo stesso numero di persone: la frase, vero con 1/1/1, falso con 2/1/0; a metà decide solo quando non si può più",
    fn: () => {
      const { puzzle, rooms, people } = scene();
      const same = { ...clueOf(rooms), params: { zoneId: rooms.map((z) => z.id), mode: "same" } };
      assertEqual(describeClue(same, puzzle), `Nelle stanze "A", "B" e "C" c'è lo stesso numero di persone.`);
      const p = buildPredicate(same, puzzle);
      assertEqual(p(at(people, [[0, 0], [1, 0], [2, 0], null]), false), undefined); // 1/1/1, ma S può ancora rompere la parità
      assertEqual(p(at(people, [[0, 0], [0, 1], [1, 0], null]), false), false); // 2/1/0: con una persona sola non si pareggia
      assertEqual(
        p(
          at(people, [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ]),
          true
        ),
        false
      ); // 2/2/0
      // due stanze: 2 e 2
      const two = buildPredicate({ ...same, params: { zoneId: [rooms[0].id, rooms[1].id], mode: "same" } }, puzzle);
      assertEqual(
        two(
          at(people, [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ]),
          true
        ),
        true
      );
    },
  },
  {
    name: "numero diverso di persone: la frase e almeno due stanze",
    fn: () => {
      const { puzzle, rooms } = scene();
      assertEqual(describeClue(clueOf(rooms), puzzle), 'Nelle stanze "A", "B" e "C" c\'è un numero diverso di persone.');
      assert(missingParams(clueOf(rooms.slice(0, 1))).length > 0, "una stanza sola non basta");
      assertEqual(missingParams(clueOf(rooms.slice(0, 2))).length, 0);
    },
  },
  {
    name: "numero diverso di persone: vero con 2/1/0 (o 3/1/0), falso con due stanze pari; a metà decide solo quando non si può più",
    fn: () => {
      const { puzzle, rooms, people } = scene();
      const p = buildPredicate(clueOf(rooms), puzzle);
      assertEqual(
        p(
          at(people, [
            [0, 0],
            [0, 1],
            [1, 0],
            [0, 2],
          ]),
          true
        ),
        true
      ); // A 3, B 1, C 0
      assertEqual(
        p(
          at(people, [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ]),
          true
        ),
        false
      ); // A 2, B 2
      assertEqual(p(at(people, [[0, 0], [1, 0], [2, 0], null]), false), false); // 1/1/1 con una persona sola da piazzare: ne servono 2
      assertEqual(p(at(people, [[0, 0], [1, 0], null, null]), false), undefined); // 1/1/0: con due ancora da piazzare si può
      assertEqual(p(at(people, [[0, 0], [0, 1], [1, 0], null]), false), undefined); // 2/1/0 ora, ma S può ancora pareggiare
      // due stanze sole: la terza non conta
      const two = buildPredicate(clueOf(rooms.slice(0, 2)), puzzle);
      assertEqual(
        two(
          at(people, [
            [0, 0],
            [1, 0],
            [1, 1],
            [2, 0],
          ]),
          true
        ),
        true
      ); // A 1, B 2 (C non conta)
    },
  },
  {
    name: "numero diverso di persone: la potatura non scarta mai un parziale che si può completare (esaustivo su 4 persone)",
    fn: () => {
      const { puzzle, rooms, people } = scene();
      const p = buildPredicate(clueOf(rooms), puzzle);
      const cells = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push([r, c]);
      const options = [null, ...cells];
      // a partial placement is rejected only if no completion of it holds
      const holdsSomeday = (partial) => {
        const free = partial.map((c, i) => (c ? null : i)).filter((i) => i !== null);
        if (free.length === 0) return p(at(people, partial), true) === true;
        const [i] = free;
        return cells.some((c) => holdsSomeday(partial.map((x, j) => (j === i ? c : x))));
      };
      for (const a of options)
        for (const b of options) {
          const partial = [a, b, [2, 2], null];
          if (p(at(people, partial), false) === false) assertEqual(holdsSomeday(partial), false, JSON.stringify(partial));
        }
    },
  },
];
