// «Era seduto su una sedia, come lo era una donna in un'altra stanza»: «Si trova su un oggetto» con «come anche…».
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { assertEqual } from "./assert.js";

// 2×4: «Sala» (colonne 0-1) e «Studio» (colonne 2-3); sedie in (0,0), (1,1), (0,3). A uomo, B donna, C uomo.
function scene() {
  const puzzle = createPuzzle("Sedie");
  puzzle.grid = resizeGrid(puzzle.grid, 2, 4);
  const [hall, study] = [addZone(puzzle.grid, "Sala", "#cfe"), addZone(puzzle.grid, "Studio", "#fec")];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (c < 2 ? hall : study).id);
  for (const [r, c] of [
    [0, 0],
    [1, 1],
    [0, 3],
  ])
    placeObject(puzzle.grid, "chair", r, c);
  const people = ["A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  people[0].gender = "male";
  people[1].gender = "female";
  people[2].gender = "male";
  return { puzzle, people };
}
const clueOf = (owner, also, alsoWho = "") => ({
  id: "x",
  type: "onObjectType",
  characterId: owner.id,
  params: { objectTypeId: "chair", also, alsoWho },
});
const at = (people, cells) =>
  new Map(
    cells
      .map((cell, i) => [cell, people[i]])
      .filter(([cell]) => cell)
      .map(([[row, col], p]) => [p.id, { row, col }])
  );

export const tests = [
  {
    name: "su un oggetto, come anche…: le frasi",
    fn: () => {
      const { puzzle, people } = scene();
      assertEqual(
        describeClue(clueOf(people[0], "otherRoom", "female"), puzzle),
        "Si trova su una sedia, come anche una donna in un'altra stanza."
      );
      assertEqual(describeClue(clueOf(people[0], "sameRoom"), puzzle), "Si trova su una sedia, come anche qualcun altro nella sua stanza.");
      assertEqual(describeClue(clueOf(people[0], ""), puzzle), "Si trova su una sedia.");
    },
  },
  {
    name: "su un oggetto, come anche una donna in un'altra stanza: chi, dove, e finché manca qualcuno non si decide",
    fn: () => {
      const { puzzle, people } = scene();
      const [a] = people;
      const other = buildPredicate(clueOf(a, "otherRoom", "female"), puzzle);
      const same = buildPredicate(clueOf(a, "sameRoom", "female"), puzzle);
      const anyone = buildPredicate(clueOf(a, "anywhere"), puzzle);
      assertEqual(
        other(
          at(people, [
            [0, 0],
            [0, 3],
            [1, 0],
          ]),
          true
        ),
        true
      ); // B sulla sedia dello Studio
      assertEqual(
        same(
          at(people, [
            [0, 0],
            [0, 3],
            [1, 0],
          ]),
          true
        ),
        false
      );
      assertEqual(
        other(
          at(people, [
            [0, 0],
            [1, 1],
            [0, 3],
          ]),
          true
        ),
        false
      ); // B nella Sala; nello Studio c'è C, che è un uomo
      assertEqual(
        same(
          at(people, [
            [0, 0],
            [1, 1],
            [0, 3],
          ]),
          true
        ),
        true
      );
      assertEqual(
        anyone(
          at(people, [
            [0, 0],
            [1, 0],
            [0, 3],
          ]),
          true
        ),
        true
      ); // C, un uomo qualsiasi va bene
      assertEqual(other(at(people, [[0, 1], [0, 3], null]), false), false); // A non è su una sedia
      assertEqual(other(at(people, [[0, 0], null, [1, 0]]), false), undefined); // B non ancora piazzata
      assertEqual(dependenciesOf(clueOf(a, "otherRoom", "female"), puzzle).all, true);
    },
  },
];
