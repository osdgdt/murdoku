// «Fra sé e Kim, uno è all'aperto e l'altro al chiuso»: la frase e il predicato.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { resizeGrid, addZone } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

// una stanza per colonna: A | B | C
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const zones = ["A", "B", "C"].map((n) => addZone(puzzle.grid, n, "#cccccc").id);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) puzzle.grid.cells[r][c].zoneId = zones[c];
  const [p, q] = ["P", "Kim"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  const [a, b, c] = zones;
  const clue = { id: "x", type: "splitRooms", characterId: p.id, params: { targetId: q.id, zoneId: [a], otherZoneId: [b] } };
  return { puzzle, p, q, c, clue };
}

export const tests = [
  {
    name: "splitRooms: la frase",
    fn: () => {
      const { puzzle, clue } = scene();
      assertEqual(describeClue(clue, puzzle), 'Fra sé e Kim, uno è in "A" e l\'altro in "B".');
    },
  },
  {
    name: "splitRooms: uno di qua e uno di là, in un verso o nell'altro",
    fn: () => {
      const { puzzle, p, q, clue } = scene();
      const holds = buildPredicate(clue, puzzle);
      assertEqual(holds(mapOf([[p.id, 0, 0], [q.id, 1, 1]]), true), true, "P in A, Kim in B"); // prettier-ignore
      assertEqual(
        holds(
          mapOf([
            [p.id, 0, 1],
            [q.id, 1, 0],
          ]),
          true
        ),
        true,
        "al contrario"
      );
      assertEqual(
        holds(
          mapOf([
            [p.id, 0, 0],
            [q.id, 1, 0],
          ]),
          true
        ),
        false,
        "tutti e due in A"
      );
      assertEqual(holds(mapOf([[p.id, 0, 2]]), false), false, "P fuori dai due gruppi: già falso");
      assertEqual(holds(mapOf([[p.id, 0, 0]]), false), undefined, "Kim non ancora piazzata");
    },
  },
];
