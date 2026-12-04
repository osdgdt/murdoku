// «In tutto 2 persone erano su un tappeto, ma lui non era tra queste»: la frase e il predicato (il conteggio e la persona stessa).
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { assertEqual } from "./assert.js";

// 3×3 senza stanze; tappeti in (0,0), (1,1) e (2,2); A, B, C.
function scene() {
  const puzzle = createPuzzle("Tappeti");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  for (const [r, c] of [
    [0, 0],
    [1, 1],
    [2, 2],
  ])
    placeObject(puzzle.grid, "carpet", r, c);
  const people = ["A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, people };
}
const clueOf = (owner, count, self) => ({
  id: "x",
  type: "countAndSelf",
  characterId: owner.id,
  params: { count, property: "sittingOn", objectTypeId: ["carpet"], self },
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
    name: "in tutto N persone… e lui/lei: le frasi",
    fn: () => {
      const { puzzle, people } = scene();
      assertEqual(
        describeClue(clueOf(people[0], 2, "out"), puzzle),
        "In tutto 2 persone sono sedute su un tappeto, ma lui/lei non è tra queste."
      );
      assertEqual(describeClue(clueOf(people[0], 1, "in"), puzzle), "In tutto una persona è seduta su un tappeto, ed è lui/lei.");
      assertEqual(
        describeClue({ ...clueOf(people[0], 2, "out"), negate: true }, puzzle),
        "Non è vero che in tutto 2 persone sono sedute su un tappeto, ma lui/lei non è tra queste."
      );
    },
  },
  {
    name: "in tutto N persone… e lui/lei: servono il numero giusto e la persona dalla parte giusta",
    fn: () => {
      const { puzzle, people } = scene();
      const [a] = people;
      const out = buildPredicate(clueOf(a, 2, "out"), puzzle);
      const inside = buildPredicate(clueOf(a, 2, "in"), puzzle);
      assertEqual(
        out(
          at(people, [
            [0, 1],
            [0, 0],
            [1, 1],
          ]),
          true
        ),
        true
      ); // B e C sui tappeti, A no
      assertEqual(
        out(
          at(people, [
            [0, 0],
            [1, 1],
            [0, 2],
          ]),
          true
        ),
        false
      ); // due sui tappeti, ma A è fra loro
      assertEqual(
        inside(
          at(people, [
            [0, 0],
            [1, 1],
            [0, 2],
          ]),
          true
        ),
        true
      );
      assertEqual(
        out(
          at(people, [
            [0, 1],
            [0, 0],
            [1, 0],
          ]),
          true
        ),
        false
      ); // uno solo sui tappeti
      assertEqual(out(at(people, [[0, 0], null, null]), false), false); // A su un tappeto: già falso
      assertEqual(out(at(people, [[0, 1], [0, 0], null]), false), undefined); // C deve ancora arrivare
      assertEqual(dependenciesOf(clueOf(a, 2, "out"), puzzle).all, true);
    },
  },
];
