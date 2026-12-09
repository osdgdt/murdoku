// «È accanto a esattamente due oggetti o animali uguali»: la frase e il predicato.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { resizeGrid, placeObject } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

// piante in (0,0) e (2,0); un cavallo in (1,1); una pianta lontana in (4,4). La persona sta in (1,0): ha due piante e un cavallo accanto.
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  placeObject(puzzle.grid, "plant", 0, 0);
  placeObject(puzzle.grid, "plant", 2, 0);
  placeObject(puzzle.grid, "horse", 1, 1);
  placeObject(puzzle.grid, "plant", 4, 4);
  const [p] = ["P"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, id: p.id };
}

const clueOf = (id, count, extra = {}) => ({ id: "x", type: "nextToSameKind", characterId: id, params: { count, ...extra } });
const at = (id, row, col) => new Map([[id, { row, col }]]);

export const tests = [
  {
    name: "nextToSameKind: la frase, anche con «almeno» e negata",
    fn: () => {
      const { puzzle, id } = scene();
      assertEqual(describeClue(clueOf(id, 2), puzzle), "È accanto a esattamente 2 oggetti o animali uguali.");
      assertEqual(describeClue(clueOf(id, 2, { countCompare: "atLeast" }), puzzle), "È accanto a almeno 2 oggetti o animali uguali.");
      assertEqual(describeClue({ ...clueOf(id, 2), negate: true }, puzzle), "Non è accanto a esattamente 2 oggetti o animali uguali.");
    },
  },
  {
    name: "nextToSameKind: vale se un solo tipo ne ha il numero giusto, e i tipi diversi non si sommano",
    fn: () => {
      const { puzzle, id } = scene();
      const two = buildPredicate(clueOf(id, 2), puzzle);
      assertEqual(two(at(id, 1, 0), true), true, "due piante accanto");
      assertEqual(two(at(id, 4, 3), true), false, "una sola pianta accanto");
      assertEqual(two(at(id, 0, 1), true), false, "una pianta e un cavallo non fanno due uguali");
      assertEqual(buildPredicate(clueOf(id, 1), puzzle)(at(id, 0, 1), true), true, "una sola pianta (e un cavallo)");
      assertEqual(two(new Map(), false), undefined, "finché non è piazzata, non si sa");
    },
  },
];
