import { floatingShipZones, floatingShipPlacements, withShipAt, hasFloatingShips } from "../model/terrain.js";
import { solveOverAssignments } from "./assignments.js";

// Searching a case with a ship of unknown position (model/terrain.js `floating`). Where the ship is, is a second unknown:
// for every place it could be (every rectangle of its size on the Water, clear of rocks), the ordinary search runs with the
// ship there, as a fixed room. Solutions are counted over the PLACES of the people (see assignments.js): the same places
// reached with the ship in two spots are one solution, and a case is unique only if all of them together give one.
//
// `solveWithShips(puzzle, options, solve)` takes the plain search as `solve` (solver.js passes itself: this module must not
// import it back).

// Every list [{ zoneId, cells }] that puts each floating ship somewhere, no two over the same cell.
export function* shipAssignments(puzzle) {
  const zones = floatingShipZones(puzzle.grid);
  const chosen = [];
  const taken = new Set();
  function* place(index) {
    if (index === zones.length) {
      yield chosen.map((c) => ({ ...c }));
      return;
    }
    for (const cells of floatingShipPlacements(puzzle, zones[index], taken)) {
      const keys = cells.map((c) => `${c.row},${c.col}`);
      keys.forEach((k) => taken.add(k));
      chosen.push({ zoneId: zones[index].id, cells });
      yield* place(index + 1);
      chosen.pop();
      keys.forEach((k) => taken.delete(k));
    }
  }
  yield* place(0);
}

export function solveWithShips(puzzle, options, solve) {
  if (!hasFloatingShips(puzzle)) return solve(puzzle, options);
  return solveOverAssignments({
    options,
    solve,
    assignments: () => shipAssignments(puzzle),
    attach: (ships) => ships.reduce((p, ship) => withShipAt(p, ship.zoneId, ship.cells), puzzle),
  });
}
