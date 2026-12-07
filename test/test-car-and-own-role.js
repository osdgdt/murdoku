// «È accanto a un'auto vuota» e «È l'unico del suo ruolo che…»: le frasi e i predicati.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { resizeGrid, placeObject } from "../src/model/grid.js";
import { placeCar } from "../src/model/cars.js";
import { addRole, withRoles } from "../src/model/roles.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  placeCar(puzzle.grid, { row: 0, col: 3 }, { row: 0, col: 4 });
  placeObject(puzzle.grid, "chair", 1, 1);
  placeObject(puzzle.grid, "chair", 3, 3);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, people };
}

export const tests = [
  {
    name: "nextToEmptyCar: la frase, anche negata",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = { id: "x", type: "nextToEmptyCar", characterId: people[0].id, params: {} };
      assertEqual(describeClue(clue, puzzle), "È accanto a un'auto vuota.");
      assertEqual(describeClue({ ...clue, negate: true }, puzzle), "Non è accanto a nessuna auto vuota.");
    },
  },
  {
    name: "nextToEmptyCar: accanto a una metà, e nessuno sull'auto",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const predicate = buildPredicate({ id: "x", type: "nextToEmptyCar", characterId: p.id, params: {} }, puzzle);
      assertEqual(predicate(mapOf([[p.id, 1, 3], [q.id, 3, 0], [r.id, 4, 4]]), true), true, "accanto e vuota"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 2, 2], [q.id, 3, 0], [r.id, 4, 4]]), true), false, "lontano"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 1, 3], [q.id, 0, 4], [r.id, 4, 0]]), true), false, "qualcuno sull'auto"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 1, 3]]), false), undefined, "altri non ancora piazzati");
    },
  },
  {
    name: "onlyOfOwnRole: l'unico con quel ruolo che ha la proprietà",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const knight = addRole(puzzle, "Cavaliere");
      const roles = withRoles(puzzle, new Map([[p.id, knight.id], [q.id, knight.id], [r.id, null]])); // prettier-ignore
      const clue = { id: "x", type: "onlyOfOwnRole", characterId: p.id, params: { property: "sittingOn", objectTypeId: "chair" } };
      assertEqual(describeClue(clue, puzzle), "È l'unico del suo ruolo che è seduto su una sedia.");
      const predicate = buildPredicate(clue, roles);
      assertEqual(predicate(mapOf([[p.id, 1, 1], [q.id, 2, 0], [r.id, 3, 3]]), true), true, "R siede ma ha un altro ruolo"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 1, 1], [q.id, 3, 3], [r.id, 4, 4]]), true), false, "anche Q siede"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 2, 0], [q.id, 2, 1], [r.id, 4, 4]]), true), false, "P non siede"); // prettier-ignore
      const unknown = buildPredicate(clue, puzzle);
      assertEqual(unknown(mapOf([[p.id, 1, 1], [q.id, 2, 0], [r.id, 3, 3]]), true), undefined, "ruoli non noti"); // prettier-ignore
    },
  },
];
