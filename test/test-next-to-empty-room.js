// «È accanto a una stanza vuota»: la frase, il predicato (conta la casella, non la stanza) e la potatura sui piazzamenti parziali.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { assertEqual } from "./assert.js";

// 3×4: «A» nelle colonne 0-1, «B» nella colonna 2, «C» nella colonna 3; P, Q, R.
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 4);
  const rooms = ["A", "B", "C"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, rooms[c < 2 ? 0 : c - 1].id);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, rooms, people };
}
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

export const tests = [
  {
    name: "nextToEmptyRoom: la frase, anche negata",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = { id: "x", type: "nextToEmptyRoom", characterId: people[0].id, params: {} };
      assertEqual(describeClue(clue, puzzle), "È accanto a una stanza vuota.");
      assertEqual(describeClue({ ...clue, negate: true }, puzzle), "Non è accanto a nessuna stanza vuota.");
    },
  },
  {
    name: "nextToEmptyRoom: conta la casella accanto (dall'altra parte del muro), non la stanza",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const predicate = buildPredicate({ id: "x", type: "nextToEmptyRoom", characterId: p.id, params: {} }, puzzle);
      // P in A (1,1), accanto a B; Q e R in C: B è vuota
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 1],
            [q.id, 0, 3],
            [r.id, 2, 3],
          ]),
          true
        ),
        true,
        "accanto a B vuota"
      );
      // P in A ma in (1,0): non tocca nessun'altra stanza, anche se B (vuota) confina con A
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 0],
            [q.id, 0, 3],
            [r.id, 2, 3],
          ]),
          true
        ),
        false,
        "lontano dal muro"
      );
      // P in A (1,1), Q in B: l'unica stanza che tocca è piena
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 1],
            [q.id, 0, 2],
            [r.id, 2, 3],
          ]),
          true
        ),
        false,
        "B è piena"
      );
      // P in B (1,2): tocca A e C; Q in A, R in C: entrambe piene
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 0],
            [r.id, 2, 3],
          ]),
          true
        ),
        false,
        "A e C piene"
      );
      // P in B (1,2), Q in A, R non ancora piazzato: C potrebbe restare vuota oppure no
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 0],
          ]),
          false
        ),
        undefined,
        "ancora da decidere"
      );
      // P in B (1,2), nessun altro piazzato: A e C sono due, le persone che mancano due: ancora da decidere
      assertEqual(predicate(mapOf([[p.id, 1, 2]]), false), undefined, "due stanze, due persone");
      assertEqual(predicate(mapOf([]), false), undefined, "P non ancora piazzato");
    },
  },
  {
    name: "nextToEmptyRoom: se le stanze vuote che tocca sono più delle persone che mancano, è già vero",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q] = people;
      puzzle.characters = [p, q]; // solo P e Q
      const predicate = buildPredicate({ id: "x", type: "nextToEmptyRoom", characterId: p.id, params: {} }, puzzle);
      // P in B tocca A e C; manca solo Q: una delle due resta vuota
      assertEqual(predicate(mapOf([[p.id, 1, 2]]), false), true);
    },
  },
  {
    name: "nextToEmptyRoom: il solver trova solo le disposizioni dove l'indizio vale",
    fn: () => {
      const { puzzle, people } = scene();
      const [p] = people;
      puzzle.clues.push({ id: "k", type: "nextToEmptyRoom", characterId: p.id, params: {} });
      const solutions = solvePuzzle(puzzle, { maxSolutions: 500 });
      const predicate = buildPredicate(puzzle.clues[0], puzzle);
      for (const s of solutions) {
        const pm = new Map(s.map((x) => [x.characterId, { row: x.row, col: x.col }]));
        assertEqual(predicate(pm, true), true);
      }
      assertEqual(solutions.length > 0, true, "ce n'è almeno una");
    },
  },
];
