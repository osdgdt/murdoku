// «Era nella riga in fondo della sua stanza»: la riga/colonna più esterna della sua stanza, di una stanza scelta o della mappa.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { assertEqual } from "./assert.js";

// 4×4: «Sala» nelle righe 0-1, «Studio» nelle righe 2-3; A.
function scene() {
  const puzzle = createPuzzle("Bordi");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const hall = addZone(puzzle.grid, "Sala", "#cfe");
  const study = addZone(puzzle.grid, "Studio", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? hall : study).id);
  const a = addCharacter(puzzle, "A", "person1", false);
  return { puzzle, a, hall, study };
}
const clueOf = (a, params) => ({ id: "x", type: "edgeLine", characterId: a.id, params });
const at = (a, row, col) => new Map([[a.id, { row, col }]]);

export const tests = [
  {
    name: "riga/colonna più esterna: le frasi",
    fn: () => {
      const { puzzle, a, study } = scene();
      assertEqual(describeClue(clueOf(a, { side: "south", of: "ownRoom" }), puzzle), "È nella riga più a sud della sua stanza.");
      assertEqual(describeClue(clueOf(a, { side: "west", of: "map" }), puzzle), "È nella colonna più a ovest della mappa.");
      assertEqual(
        describeClue(clueOf(a, { side: "vertical", of: "room", zoneId: study.id }), puzzle),
        'È nella prima o nell\'ultima riga della stanza "Studio".'
      );
    },
  },
  {
    name: "riga/colonna più esterna: della sua stanza, di una stanza scelta, della mappa",
    fn: () => {
      const { puzzle, a, study } = scene();
      const own = buildPredicate(clueOf(a, { side: "south", of: "ownRoom" }), puzzle);
      assertEqual(own(at(a, 1, 2), true), true); // in fondo alla Sala
      assertEqual(own(at(a, 3, 0), true), true); // in fondo allo Studio
      assertEqual(own(at(a, 2, 0), true), false);
      assertEqual(own(new Map(), false), undefined);
      const room = buildPredicate(clueOf(a, { side: "north", of: "room", zoneId: study.id }), puzzle);
      assertEqual(room(at(a, 2, 1), true), true);
      assertEqual(room(at(a, 0, 1), true), false); // in cima alla Sala, non allo Studio
      const map = buildPredicate(clueOf(a, { side: "horizontal", of: "map" }), puzzle);
      assertEqual(map(at(a, 1, 3), true), true);
      assertEqual(map(at(a, 1, 1), true), false);
      assertEqual([...dependenciesOf(clueOf(a, { side: "south", of: "ownRoom" }), puzzle).ids].join(), a.id); // solo la sua posizione
    },
  },
];
