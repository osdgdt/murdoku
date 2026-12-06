// «Condivide la colonna con un masso, ma in un'altra stanza»: «che si trova in un'altra stanza» in «condivide… con un bersaglio».
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { objectTypeTargetId } from "../src/model/icons.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

// 4×4: stanza A nelle righe 0-1, B nelle righe 2-3; un masso in (0,0) [A] e uno in (3,3) [B]
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const rooms = ["A", "B"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, rooms[r < 2 ? 0 : 1].id);
  placeObject(puzzle.grid, "rock", 0, 0);
  placeObject(puzzle.grid, "rock", 3, 3);
  const people = ["P", "Q"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, people };
}
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));
const params = { axis: "col", targetId: objectTypeTargetId("rock"), where: "otherRoom" };

export const tests = [
  {
    name: "sharesWith «in un'altra stanza»: le frasi",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = (extra = {}, negate = false) => ({
        id: "x",
        type: "sharesWith",
        characterId: people[0].id,
        params: { ...params, ...extra },
        negate,
      });
      assertEqual(describeClue(clue(), puzzle), "È nella stessa colonna di un masso che si trova in un'altra stanza.");
      assertEqual(describeClue(clue({}, true), puzzle), "Non è mai nella stessa colonna di un masso che si trova in un'altra stanza.");
      assertEqual(
        describeClue(clue({ relation: "notSame" }), puzzle),
        "Non è nella stessa colonna di un masso che si trova in un'altra stanza."
      );
    },
  },
  {
    name: "sharesWith «in un'altra stanza»: conta solo il masso di un'altra stanza",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q] = people;
      const predicate = buildPredicate({ id: "x", type: "sharesWith", characterId: p.id, params }, puzzle);
      // P in colonna 0, stanza B (riga 2): il masso della colonna 0 è in A, un'altra stanza
      assertEqual(predicate(mapOf([[p.id, 2, 0], [q.id, 1, 2]]), true), true, "il masso della colonna è in un'altra stanza"); // prettier-ignore
      // P in colonna 0 ma in A (riga 1): il masso è nella sua stanza
      assertEqual(predicate(mapOf([[p.id, 1, 0], [q.id, 2, 2]]), true), false, "il masso è nella sua stanza"); // prettier-ignore
      // P in colonna 1: nessun masso in quella colonna
      assertEqual(predicate(mapOf([[p.id, 2, 1], [q.id, 1, 2]]), true), false, "nessun masso nella colonna 1"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 3], [q.id, 1, 2]]), true), true, "colonna 3: il masso è in B, P è in A"); // prettier-ignore
    },
  },
];
