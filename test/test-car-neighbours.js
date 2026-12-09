// «Era in un'auto, accanto a cui c'era esattamente un fuorilegge»: la frase e il predicato.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { resizeGrid } from "../src/model/grid.js";
import { placeCar } from "../src/model/cars.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

// un'auto in (1,1)-(1,2); Anna (A), Bruno (B) e Carla (C): le persone sono uomini e donne
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  placeCar(puzzle.grid, { row: 1, col: 1 }, { row: 1, col: 2 });
  const [a, b, c] = ["A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  b.gender = "male";
  c.gender = "female";
  return { puzzle, ids: [a.id, b.id, c.id] };
}

const clueOf = (id, extra = {}) => ({ id: "x", type: "carNeighbours", characterId: id, params: { count: 1, ...extra } });
const at = (...cells) => new Map(cells.map(([id, row, col]) => [id, { row, col }]));

export const tests = [
  {
    name: "carNeighbours: la frase, anche con una proprietà e negata",
    fn: () => {
      const { puzzle, ids } = scene();
      assertEqual(describeClue(clueOf(ids[0]), puzzle), "È in un'auto. Accanto a quell'auto: esattamente una persona.");
      assertEqual(
        describeClue({ ...clueOf(ids[0], { count: 2 }), negate: true }, puzzle),
        "Non è vero che è in un'auto con accanto: esattamente 2 persone."
      );
      assertEqual(describeClue(clueOf(ids[0], { property: "male" }), puzzle), "È in un'auto. Accanto a quell'auto: esattamente un uomo.");
    },
  },
  {
    name: "carNeighbours: conta solo chi sta accanto all'auto su cui è, non chi ci sta sopra né altrove",
    fn: () => {
      const { puzzle, ids } = scene();
      const [a, b, c] = ids;
      const one = buildPredicate(clueOf(a), puzzle);
      assertEqual(one(at([a, 1, 1], [b, 0, 2], [c, 4, 0]), true), true, "Bruno accanto alla metà dietro, Carla lontana");
      assertEqual(one(at([a, 1, 1], [b, 4, 4], [c, 4, 0]), true), false, "nessuno accanto");
      assertEqual(one(at([a, 1, 1], [b, 1, 2], [c, 4, 0]), true), false, "Bruno è sull'auto: non è accanto");
      assertEqual(one(at([a, 3, 3], [b, 0, 2], [c, 4, 0]), true), false, "non è su un'auto");
      assertEqual(
        buildPredicate(clueOf(a, { property: "male" }), puzzle)(at([a, 1, 1], [b, 0, 1], [c, 2, 2]), true),
        true,
        "un uomo e una donna accanto: un solo uomo"
      );
      assertEqual(
        buildPredicate(clueOf(a, { property: "female" }), puzzle)(at([a, 1, 1], [b, 0, 1], [c, 4, 4]), true),
        false,
        "nessuna donna accanto"
      );
      assertEqual(one(at([a, 1, 1]), false), undefined, "gli altri non sono ancora piazzati");
    },
  },
];
