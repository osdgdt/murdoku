// «Condivide una colonna con una botte. Ogni altra colonna con una botte è vuota»: la frase e il predicato.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { placeObject, resizeGrid } from "../src/model/grid.js";
import { objectTypeTargetId } from "../src/model/icons.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

// 5×5, botti nelle colonne 1 e 3
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  placeObject(puzzle.grid, "barrel", 1, 1);
  placeObject(puzzle.grid, "barrel", 3, 3);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, people };
}
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

export const tests = [
  {
    name: "onlyLineWith: la frase",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = (negate = false) => ({
        id: "x",
        type: "onlyLineWith",
        characterId: people[0].id,
        params: { axis: "col", targetId: objectTypeTargetId("barrel") },
        negate,
      });
      assertEqual(describeClue(clue(), puzzle), "Condivide una colonna con una botte. Ogni altra colonna con una botte è vuota.");
      assertEqual(
        describeClue(clue(true), puzzle),
        "Non è vero che condivide una colonna con una botte e che ogni altra colonna con una botte è vuota."
      );
    },
  },
  {
    name: "onlyLineWith: in una colonna con una botte e nessuno nelle altre colonne con una botte",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const predicate = buildPredicate(
        { id: "x", type: "onlyLineWith", characterId: p.id, params: { axis: "col", targetId: objectTypeTargetId("barrel") } },
        puzzle
      );
      assertEqual(predicate(mapOf([[p.id, 0, 1], [q.id, 2, 0], [r.id, 4, 2]]), true), true, "P in colonna 1, la 3 è vuota"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 1], [q.id, 2, 3], [r.id, 4, 2]]), true), false, "Q è nell'altra colonna con una botte"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 4], [q.id, 2, 0], [r.id, 4, 2]]), true), false, "P non è in una colonna con una botte"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 1], [q.id, 2, 0]]), false), undefined, "R ancora da piazzare"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 1], [q.id, 2, 3]]), false), false, "falso già con R da piazzare"); // prettier-ignore
    },
  },
];
