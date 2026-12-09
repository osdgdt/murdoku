// Gli oggetti sull'incrocio di quattro caselle (i gatti egizi): «accanto» vale in tutte e quattro, le caselle restano libere.
import { createPuzzle, addCharacter, validatePuzzleShape } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid, isOccupiable } from "../src/model/grid.js";
import { objectTypeTargetId } from "../src/model/icons.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { resolveClueHoverCells } from "../src/solver/hoverTargets.js";
import { assert, assertEqual } from "./assert.js";

// 4×4 in due stanze (colonne 0-1 e 2-3); il gatto sull'incrocio fra le righe 0-1 e le colonne 1-2, a cavallo del muro.
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const west = addZone(puzzle.grid, "Ovest", "#cfe");
  const east = addZone(puzzle.grid, "Est", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (c < 2 ? west : east).id);
  puzzle.grid.objects.push({ id: "obj_cat", typeId: "cat", row: 0, col: 1, corner: true });
  const people = [addCharacter(puzzle, "V", "person1", true), addCharacter(puzzle, "A", "person2"), addCharacter(puzzle, "B", "person3")];
  return { puzzle, people };
}
const AROUND = ["0,1", "0,2", "1,1", "1,2"];
const target = objectTypeTargetId("cat");
function cellsWhere(puzzle, clue) {
  const predicate = buildPredicate(clue, puzzle);
  const out = [];
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 4; col++) if (predicate(new Map([[clue.characterId, { row, col }]]), false)) out.push(`${row},${col}`);
  return out;
}

export const tests = [
  {
    name: "incrocio: «accanto a un gatto» e «accanto al gatto» valgono nelle quattro caselle, anche con un lato",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = (params) => ({ id: "c", characterId: people[1].id, type: "adjacent", params });
      assertEqual(cellsWhere(puzzle, clue({ targetId: target })).join(" "), AROUND.join(" "));
      assertEqual(cellsWhere(puzzle, clue({ targetId: "obj_cat" })).join(" "), AROUND.join(" "));
      assertEqual(cellsWhere(puzzle, clue({ targetId: target, side: "north" })).join(" "), "0,1 0,2");
      const hover = resolveClueHoverCells(clue({ targetId: target }), puzzle, new Map()).map((p) => `${p.row},${p.col}`);
      assertEqual(hover.sort().join(" "), AROUND.join(" "));
    },
  },
  {
    name: "incrocio: «l'unica persona accanto al gatto» guarda tutte e quattro le caselle",
    fn: () => {
      const { puzzle, people } = scene();
      const [v, a, b] = people;
      const predicate = buildPredicate({ id: "c", characterId: a.id, type: "onlyPersonNear", params: { targetId: target } }, puzzle);
      const at = (pb) =>
        new Map([
          [v.id, { row: 3, col: 3 }],
          [a.id, { row: 0, col: 1 }],
          [b.id, pb],
        ]);
      assertEqual(predicate(at({ row: 1, col: 2 }), true), false);
      assertEqual(predicate(at({ row: 2, col: 0 }), true), true);
    },
  },
  {
    name: "incrocio: le caselle restano libere, il ridimensionamento e la validazione",
    fn: () => {
      const { puzzle } = scene();
      assert(isOccupiable(puzzle.grid, 0, 1), "la casella sotto il gatto resta occupabile");
      assert(placeObject(puzzle.grid, "chair", 0, 1), "e può avere un oggetto");
      const message = (p) => validatePuzzleShape(p).errors.some((e) => e.includes("incrocio"));
      assert(!message(puzzle), "l'oggetto sull'incrocio è valido");
      assertEqual(resizeGrid(puzzle.grid, 2, 3).objects.filter((o) => o.corner).length, 1);
      assertEqual(resizeGrid(puzzle.grid, 4, 2).objects.filter((o) => o.corner).length, 0);
      puzzle.grid.objects.find((o) => o.corner).col = 3;
      assert(message(puzzle), "fuori griglia non è valido");
    },
  },
];
