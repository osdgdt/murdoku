// Ruoli dopo le posizioni (solver/roles.js, solveRolesAfterPlaces): cercare le posizioni una volta sola e poi chiedere se esiste
// un'assegnazione di ruoli dà le stesse soluzioni del modo di prima (una ricerca completa per ogni assegnazione di ruoli).
import { createPuzzle, addCharacter, addClue } from "../src/model/puzzle.js";
import { placeObject, resizeGrid, addZone, paintCellZone } from "../src/model/grid.js";
import { addRole, withRoles } from "../src/model/roles.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { roleAssignments } from "../src/solver/roles.js";
import { solveOverAssignments } from "../src/solver/assignments.js";
import { assertEqual, assert } from "./assert.js";

function scene(addClues) {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const hall = addZone(puzzle.grid, "Sala", "#cfe");
  const square = addZone(puzzle.grid, "Piazza", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? hall : square).id);
  placeObject(puzzle.grid, "tiger", 2, 2);
  placeObject(puzzle.grid, "chair", 0, 3);
  const [v, a, b] = [["V", true], ["A"], ["B"]].map(([name, victim], i) => addCharacter(puzzle, name, `person${i + 1}`, !!victim));
  const tamer = addRole(puzzle, "Domatore", "none");
  addClues(puzzle, { v, a, b, tamer });
  return puzzle;
}

const keys = (solutions) =>
  solutions
    .map((s) =>
      s
        .map((p) => `${p.characterId}:${p.row},${p.col}`)
        .sort()
        .join("|")
    )
    .sort();

function theOldWay(puzzle) {
  return solveOverAssignments({
    options: { maxSolutions: 100000 },
    solve: solvePuzzle,
    assignments: () => roleAssignments(puzzle),
    attach: (roleOf) => withRoles(puzzle, roleOf),
  });
}

export const tests = [
  {
    name: "ruoli dopo le posizioni: stesse soluzioni del modo di prima, con indizi sui ruoli di ogni genere",
    fn: () => {
      const cases = [
        ({ a, tamer }, puzzle) => addClue(puzzle, a.id, "hasRole", { roleId: tamer.id }),
        ({ a, b, tamer }, puzzle) => {
          addClue(puzzle, b.id, "roleDirection", { direction: "south", roleId: tamer.id });
          addClue(puzzle, a.id, "adjacent", { targetId: "objtype:tiger" });
        },
        ({ b, tamer }, puzzle) => {
          addClue(puzzle, null, "roleSatisfies", { roleId: tamer.id, quantifier: "none", customClue: { type: "nextToWall", params: {} } });
          addClue(puzzle, b.id, "onObjectType", { objectTypeId: "chair" });
        },
        ({ a, b, tamer }, puzzle) => {
          addClue(puzzle, a.id, "hasRole", { roleId: tamer.id });
          addClue(puzzle, b.id, "onlyOfOwnRole", { property: "sittingOn", objectTypeId: ["chair"] });
        },
        // «a est dell'unica persona con quel ruolo»: la condizione è annidata, e va riletta per ogni assegnazione di ruoli
        ({ b, tamer }, puzzle) =>
          addClue(puzzle, b.id, "directionOfOnlyOne", {
            direction: "east",
            property: "custom",
            customClue: { type: "hasRole", params: { roleId: [tamer.id] } },
          }),
      ];
      for (const [i, add] of cases.entries()) {
        const puzzle = scene((p, who) => add(who, p));
        const before = keys(theOldWay(puzzle));
        const after = keys(solvePuzzle(puzzle, { maxSolutions: 100000 }));
        assert(before.length > 0, `caso ${i}: ci sono soluzioni`);
        assertEqual(after.join("\n"), before.join("\n"), `caso ${i}`);
      }
    },
  },
];
