// Nave di posizione ignota (Pirati, «Fregata Fantasma»): il libro dà solo la misura; il solver prova ogni posto possibile,
// il giocatore vede la nave come semplice acqua.
import { createPuzzle, addCharacter, addClue, validatePuzzleShape } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import {
  setZoneTerrain,
  floatingShipPlacements,
  hideFloatingShips,
  hasFloatingShips,
  terrainProblems,
  withShipAt,
} from "../src/model/terrain.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { assert, assertEqual } from "./assert.js";

// 3×4: tutta acqua tranne la colonna 3 (terra). La nave è larga 2 e alta 1; la stampata è in riga 0, colonne 0-1.
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 4);
  const water = addZone(puzzle.grid, "Acqua", "#cde");
  const ship = addZone(puzzle.grid, "Fregata", "#fec");
  const land = addZone(puzzle.grid, "Spiaggia", "#efc");
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, c === 3 ? land.id : r === 0 && c < 2 ? ship.id : water.id);
  setZoneTerrain(puzzle.grid, water.id, "water");
  setZoneTerrain(puzzle.grid, ship.id, "ship");
  ship.floating = { width: 2, height: 1 };
  const v = addCharacter(puzzle, "V", "person1", true);
  const a = addCharacter(puzzle, "A", "person2");
  const b = addCharacter(puzzle, "B", "person3");
  return { puzzle, water, ship, land, v, a, b };
}

export const tests = [
  {
    name: "nave ignota: i posti possibili sono i rettangoli tutti in acqua (non sulla terra)",
    fn: () => {
      const { puzzle, ship } = scene();
      assert(hasFloatingShips(puzzle));
      // 3 righe × (colonne 0-2: 2 posti per riga) = 6
      assertEqual(floatingShipPlacements(puzzle, ship).length, 6);
      assertEqual(terrainProblems(puzzle).length, 0);
      assert(!validatePuzzleShape(puzzle).errors.some((e) => /nave/i.test(e)));
      ship.floating = { width: 3, height: 1 };
      assert(terrainProblems(puzzle).length > 0, "la nave salvata non ha la misura dichiarata");
    },
  },
  {
    name: "nave ignota: il giocatore la vede come acqua",
    fn: () => {
      const { puzzle, ship, water } = scene();
      const seen = hideFloatingShips(puzzle.grid);
      assert(!seen.zones.some((z) => z.id === ship.id), "la stanza della nave non c'è");
      assert(seen.cells[0][0].zoneId === water.id && seen.cells[0][1].zoneId === water.id, "le sue caselle sono acqua");
      assertEqual(puzzle.grid.cells[0][0].zoneId, ship.id); // il caso salvato non cambia
    },
  },
  {
    name: "nave ignota: le soluzioni sono quelle di tutte le posizioni della nave, contate per casella",
    fn: () => {
      const { puzzle, ship, a, b } = scene();
      puzzle.solution = { placements: [] };
      addClue(puzzle, a.id, "onShip", {});
      addClue(puzzle, b.id, "inSea", {});
      const key = (solution) =>
        solution
          .map((p) => `${p.characterId}:${p.row},${p.col}`)
          .sort()
          .join("|");
      const everything = new Set(solvePuzzle(puzzle, { maxSolutions: 1000 }).map(key));
      const byHand = new Set();
      for (const cells of floatingShipPlacements(puzzle, ship))
        for (const solution of solvePuzzle(withShipAt(puzzle, ship.id, cells), { maxSolutions: 1000 })) byHand.add(key(solution));
      assert(everything.size > 1, "con la nave ignota ci sono più soluzioni");
      assertEqual([...everything].sort().join(";"), [...byHand].sort().join(";"));
      // spostare la nave non cambia il caso salvato
      assertEqual(puzzle.grid.cells[0][0].zoneId, ship.id);
    },
  },
];
