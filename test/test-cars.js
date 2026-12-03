// L'auto: due caselle vicine nella stessa stanza (parte anteriore e posteriore, un solo `carId`), piazzata e cancellata insieme;
// gli indizi «è in un'auto» / «nella parte posteriore»; la validazione del caso.
import { createPuzzle, addCharacter, validatePuzzleShape } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, removeObject, resizeGrid } from "../src/model/grid.js";
import { placeCar, carFacing, carPartner, carProblems } from "../src/model/cars.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { migratePuzzle, CURRENT_SCHEMA_VERSION } from "../src/model/migrations.js";
import { assert, assertEqual } from "./assert.js";

// 4×4, two rooms: the office (rows 0-1) and the yard (rows 2-3).
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const office = addZone(puzzle.grid, "Ufficio", "#cfe");
  const yard = addZone(puzzle.grid, "Cortile", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? office : yard).id);
  const people = [addCharacter(puzzle, "V", "person1", true), addCharacter(puzzle, "A", "person2"), addCharacter(puzzle, "B", "person3")];
  return { puzzle, people, office, yard };
}
const clueOf = (owner, params, negate = false) => ({ id: "x", type: "onObjectType", characterId: owner.id, params, negate });
const at = (entries) => new Map(entries.map(([c, row, col]) => [c.id, { row, col }]));

export const tests = [
  {
    name: "auto: si piazza su due caselle vicine della stessa stanza, con la direzione giusta",
    fn: () => {
      const { puzzle } = scene();
      const placed = placeCar(puzzle.grid, { row: 0, col: 1 }, { row: 1, col: 1 });
      assert(placed.ok, "due caselle vicine nella stessa stanza");
      const [front, back] = placed.objects;
      assertEqual(`${front.typeId},${back.typeId}`, "car_front,car_back");
      assertEqual(front.carId, back.carId);
      assertEqual(puzzle.grid.cells[0][1].objectId, front.id);
      assertEqual(puzzle.grid.cells[1][1].objectId, back.id);
      assertEqual(carPartner(puzzle.grid, front).id, back.id);
      assertEqual(carFacing(puzzle.grid, front), "north", "la parte anteriore è a nord di quella posteriore");
      assertEqual(carFacing(puzzle.grid, back), "north");
      const east = placeCar(puzzle.grid, { row: 3, col: 2 }, { row: 3, col: 1 });
      assertEqual(carFacing(puzzle.grid, east.objects[0]), "east", "anteriore a est della posteriore: guarda a est");
      assertEqual(carProblems(puzzle.grid).length, 0);
    },
  },
  {
    name: "auto: non si piazza in diagonale, su una stessa casella, in due stanze o su una casella bloccata",
    fn: () => {
      const { puzzle } = scene();
      assert(!placeCar(puzzle.grid, { row: 0, col: 0 }, { row: 1, col: 1 }).ok, "in diagonale");
      assert(!placeCar(puzzle.grid, { row: 0, col: 0 }, { row: 0, col: 0 }).ok, "sulla stessa casella");
      assert(!placeCar(puzzle.grid, { row: 1, col: 0 }, { row: 2, col: 0 }).ok, "a cavallo di due stanze");
      assert(!placeCar(puzzle.grid, { row: 0, col: 0 }, { row: 0, col: 2 }).ok, "non vicine");
      puzzle.grid.cells[0][3].blocked = true;
      assert(!placeCar(puzzle.grid, { row: 0, col: 2 }, { row: 0, col: 3 }).ok, "casella bloccata");
      assertEqual(puzzle.grid.objects.length, 0, "un rifiuto non lascia mezze auto");
    },
  },
  {
    name: "auto: togliendo una metà va via anche l'altra, e una metà sola è segnalata",
    fn: () => {
      const { puzzle } = scene();
      const { objects } = placeCar(puzzle.grid, { row: 0, col: 0 }, { row: 0, col: 1 });
      removeObject(puzzle.grid, objects[1].id);
      assertEqual(puzzle.grid.objects.length, 0);
      assertEqual(puzzle.grid.cells[0][0].objectId, null);

      const second = placeCar(puzzle.grid, { row: 2, col: 0 }, { row: 2, col: 1 });
      puzzle.grid.objects = puzzle.grid.objects.filter((o) => o.id !== second.objects[1].id); // a half left alone (a broken file)
      assertEqual(carProblems(puzzle.grid).length, 1);
      // piazzare un mobile sulla casella di una metà toglie l'auto intera
      const third = placeCar(puzzle.grid, { row: 3, col: 0 }, { row: 3, col: 1 });
      placeObject(puzzle.grid, "table", 3, 1);
      assert(!puzzle.grid.objects.some((o) => o.id === third.objects[0].id), "l'auto se ne va");
    },
  },
  {
    name: "auto: le frasi dell'indizio «su un'auto» (intera, anteriore, posteriore) e la negazione",
    fn: () => {
      const { puzzle, people } = scene();
      const [, a] = people;
      assertEqual(describeClue(clueOf(a, { objectTypeId: ["car_front", "car_back"] }), puzzle), "È in un'auto.");
      assertEqual(describeClue(clueOf(a, { objectTypeId: "car_back" }), puzzle), "È nella parte posteriore di un'auto.");
      assertEqual(describeClue(clueOf(a, { objectTypeId: ["car_front"] }), puzzle), "È nella parte anteriore di un'auto.");
      const negated = describeClue(clueOf(a, { objectTypeId: "car_back" }, true), puzzle);
      assert(/non/i.test(negated) && /posteriore/.test(negated), negated);
    },
  },
  {
    name: "auto: «è in un'auto» / «nella parte posteriore» come predicati",
    fn: () => {
      const { puzzle, people } = scene();
      const [, a] = people;
      placeCar(puzzle.grid, { row: 0, col: 0 }, { row: 1, col: 0 }); // front (0,0), back (1,0)
      const holds = (params, pos, negate = false) => buildPredicate(clueOf(a, params, negate), puzzle)(at([[a, pos[0], pos[1]]]), true);
      const both = { objectTypeId: ["car_front", "car_back"] };
      assertEqual(holds(both, [0, 0]), true);
      assertEqual(holds(both, [1, 0]), true);
      assertEqual(holds(both, [2, 2]), false);
      assertEqual(holds({ objectTypeId: "car_back" }, [1, 0]), true);
      assertEqual(holds({ objectTypeId: "car_back" }, [0, 0]), false, "davanti non è dietro");
      assertEqual(holds({ objectTypeId: "car_front" }, [0, 0]), true);
    },
  },
  {
    name: "auto: un caso con un'auto è valido, vecchio formato lasciato com'era, le metà senza carId no",
    fn: () => {
      const { puzzle } = scene();
      placeCar(puzzle.grid, { row: 0, col: 0 }, { row: 0, col: 1 });
      puzzle.schemaVersion = 11;
      migratePuzzle(puzzle);
      assertEqual(puzzle.schemaVersion, CURRENT_SCHEMA_VERSION);
      assert(CURRENT_SCHEMA_VERSION >= 12);
      const errors = validatePuzzleShape(puzzle).errors.filter((e) => /auto|collegamento/i.test(e));
      assertEqual(errors.length, 0, errors.join(" / "));
      delete puzzle.grid.objects[0].carId;
      assert(carProblems(puzzle.grid).length === 1, "una metà senza carId è un'auto non completa");
    },
  },
];
