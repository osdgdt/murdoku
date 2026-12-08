// «La stanza direttamente a sud della sua è occupata»: le frasi e il predicato.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { resizeGrid, addZone } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

// AAB / AAB / CCB
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const zones = Object.fromEntries(["A", "B", "C"].map((n) => [n, addZone(puzzle.grid, n, "#cccccc").id]));
  ["AAB", "AAB", "CCB"].forEach((line, r) => [...line].forEach((n, c) => (puzzle.grid.cells[r][c].zoneId = zones[n])));
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, people };
}

const clueOf = (id, direction, state) => ({ id: "x", type: "neighbourRoom", characterId: id, params: { direction, state } });

export const tests = [
  {
    name: "neighbourRoom: la frase, anche vuota e negata",
    fn: () => {
      const { puzzle, people } = scene();
      const id = people[0].id;
      assertEqual(describeClue(clueOf(id, "south", "occupied"), puzzle), "La stanza direttamente a sud della sua è occupata.");
      assertEqual(describeClue(clueOf(id, "east", "empty"), puzzle), "La stanza direttamente a est della sua è vuota.");
      assertEqual(
        describeClue({ ...clueOf(id, "south", "occupied"), negate: true }, puzzle),
        "Non è vero che la stanza direttamente a sud della sua è occupata."
      );
    },
  },
  {
    name: "neighbourRoom: conta la stanza da quella parte, non la riga",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const south = buildPredicate(clueOf(p.id, "south", "occupied"), puzzle);
      assertEqual(south(mapOf([[p.id, 0, 0], [q.id, 2, 1], [r.id, 1, 2]]), true), true, "Q è in C, sotto A"); // prettier-ignore
      assertEqual(south(mapOf([[p.id, 0, 0], [q.id, 1, 1], [r.id, 2, 2]]), true), false, "R è più a sud ma in B"); // prettier-ignore
      assertEqual(south(mapOf([[p.id, 2, 0], [q.id, 0, 1], [r.id, 1, 2]]), true), false, "sotto C non c'è stanza"); // prettier-ignore
      assertEqual(south(mapOf([[p.id, 0, 0]]), false), undefined, "altri non ancora piazzati");
      const empty = buildPredicate(clueOf(p.id, "south", "empty"), puzzle);
      assertEqual(empty(mapOf([[p.id, 0, 0], [q.id, 1, 1], [r.id, 2, 2]]), true), true, "nessuno in C"); // prettier-ignore
      assertEqual(
        empty(
          mapOf([
            [p.id, 0, 0],
            [q.id, 2, 1],
          ]),
          false
        ),
        false,
        "C è già occupata"
      );
      assertEqual(empty(mapOf([[p.id, 2, 0], [q.id, 0, 1], [r.id, 1, 2]]), true), false, "senza stanza non è «vuota»"); // prettier-ignore
    },
  },
];
