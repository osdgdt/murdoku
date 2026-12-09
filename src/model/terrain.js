import { t } from "../i18n/i18n.js";
import { isNobleZone } from "./roles.js";
import { zoneDisplayName } from "./placeNames.js";
import { isOccupiable } from "./grid.js";

// Sea and land (Pirates). The rule of the book: every ship is an area of its own; "at sea" is a ship OR the Water;
// "on land" is any other place. The Water is always ONE area, even when ships cut it in pieces. So a room only needs to
// say what it is: `zone.terrain` is "water" (the Water), "ship" (a ship), or absent (land, the default). Both
// «in mare» and «a terra» are the same clue, one the opposite of the other.
export const TERRAINS = ["water", "ship"];
export const TERRAIN_LABELS = { land: t("Terra"), water: t("Acqua (mare)"), ship: t("Nave (mare)") };

export const isWaterZone = (zone) => zone?.terrain === "water";
export const isShipZone = (zone) => zone?.terrain === "ship";
export const isSeaZone = (zone) => isWaterZone(zone) || isShipZone(zone);

export function terrainOf(zone) {
  return TERRAINS.includes(zone?.terrain) ? zone.terrain : "land";
}

// "land" (or nothing) takes the field away, so that a case without ships and water stays exactly as it was.
export function setZoneTerrain(grid, zoneId, terrain) {
  const zone = grid.zones.find((z) => z.id === zoneId);
  if (!zone) return false;
  if (TERRAINS.includes(terrain)) zone.terrain = terrain;
  else delete zone.terrain;
  return true;
}

export const hasTerrain = (grid) => grid.zones.some((z) => TERRAINS.includes(z.terrain));

// The zone a position is in (or null), read from the fixed map.
export function zoneObjectAt(puzzle, pos) {
  if (!pos) return null;
  const zoneId = puzzle.grid.cells[pos.row]?.[pos.col]?.zoneId;
  return zoneId ? (puzzle.grid.zones.find((z) => z.id === zoneId) ?? null) : null;
}

// The marks written before a room's name on the board: ♛ a noble area, ≈ the Water, ⚓ a ship.
export function zoneTitle(zone) {
  const marks = `${isNobleZone(zone) ? "♛ " : ""}${isWaterZone(zone) ? "≈ " : ""}${isShipZone(zone) ? "⚓ " : ""}`;
  return `${marks}${zoneDisplayName(zone)}`;
}

export function terrainProblems(puzzle) {
  const errors = [];
  const zones = puzzle.grid?.zones || [];
  for (const zone of zones)
    if (zone.terrain !== undefined && !TERRAINS.includes(zone.terrain)) errors.push(t("Il terreno di una stanza non è valido."));
  for (const zone of zones.filter(isFloatingShip)) {
    const f = zone.floating;
    const size = (n) => Number.isInteger(n) && n >= 1 && n <= 12;
    if (!isShipZone(zone) || !size(f.width) || !size(f.height))
      errors.push(t("Una nave di posizione ignota deve essere una nave con larghezza e altezza."));
    else if (!zones.some(isWaterZone)) errors.push(t("Una nave di posizione ignota ha bisogno dell'Acqua su cui stare."));
    else if (floatingShipCells(puzzle.grid, zone).length !== f.width * f.height)
      errors.push(
        t("La nave di posizione ignota deve occupare un rettangolo di {w}×{h} caselle (la posizione della soluzione).", {
          w: f.width,
          h: f.height,
        })
      );
  }
  if (zones.filter(isWaterZone).length > 1)
    errors.push(t("L'acqua è un'area unica: può esserci una sola stanza «Acqua», anche se le navi la interrompono."));
  return errors;
}

// A ship of unknown position (Pirates, "Fregata Fantasma"): the book gives only its size and says it floats entirely on the
// Water, never over a rock or another thing nobody can stand on, and cannot be turned. The player has to find where it is.
// The case is saved with the ship at its real place (the solution's), so everything that reads the rooms keeps working;
// `zone.floating = { width, height }` says that it is not known to the player: the solver tries every place it could be
// (solver/ships.js) and the player's board draws it as plain Water (`hideFloatingShips`).
export const isFloatingShip = (zone) => isShipZone(zone) && zone.floating && typeof zone.floating === "object";
export const floatingShipZones = (grid) => grid.zones.filter(isFloatingShip);
export const hasFloatingShips = (puzzle) => floatingShipZones(puzzle.grid).length > 0;

// The cells a ship zone has now, in reading order.
export function floatingShipCells(grid, zone) {
  const cells = [];
  grid.cells.forEach((line, row) => line.forEach((cell, col) => cell.zoneId === zone.id && !cell.blocked && cells.push({ row, col })));
  return cells;
}

// Every place a floating ship could be: a rectangle of its size made only of Water (or of the ship's own cells now), where
// people can stand or that holds nothing but low things, and not yet taken by another ship in `taken` (Set of "row,col").
export function floatingShipPlacements(puzzle, zone, taken = new Set()) {
  const grid = puzzle.grid;
  const water = grid.zones.find(isWaterZone);
  const { width, height } = zone.floating;
  const { rows, cols } = grid.size;
  const fits = (row, col) => {
    const cell = grid.cells[row]?.[col];
    if (!cell || cell.blocked || taken.has(`${row},${col}`)) return false;
    if (cell.zoneId !== zone.id && cell.zoneId !== water?.id) return false;
    return isOccupiable(grid, row, col);
  };
  const found = [];
  for (let row = 0; row + height <= rows; row++)
    for (let col = 0; col + width <= cols; col++) {
      const cells = [];
      for (let i = 0; i < height; i++) for (let j = 0; j < width; j++) cells.push({ row: row + i, col: col + j });
      if (cells.every((cell) => fits(cell.row, cell.col))) found.push(cells);
    }
  return found;
}

// The case with the ship (zone id) at `cells`, and no longer floating: the ordinary search can read it as any other.
// The cells it leaves become Water again.
export function withShipAt(puzzle, zoneId, cells) {
  const water = puzzle.grid.zones.find(isWaterZone);
  const now = new Set(cells.map((c) => `${c.row},${c.col}`));
  const grid = {
    ...puzzle.grid,
    zones: puzzle.grid.zones.map((z) => {
      if (z.id !== zoneId) return z;
      const { floating, ...rest } = z; // eslint-disable-line no-unused-vars
      return rest;
    }),
    cells: puzzle.grid.cells.map((line, row) =>
      line.map((cell, col) => {
        if (now.has(`${row},${col}`)) return { ...cell, zoneId };
        return cell.zoneId === zoneId ? { ...cell, zoneId: water.id } : cell;
      })
    ),
  };
  return { ...puzzle, grid };
}

// What the player sees: the floating ships are plain Water (and are not rooms of the map), so the board does not tell where
// they are. A grid without floating ships is returned as it is.
export function hideFloatingShips(grid) {
  const ships = floatingShipZones(grid);
  const water = grid.zones.find(isWaterZone);
  if (!ships.length || !water) return grid;
  const hidden = new Set(ships.map((z) => z.id));
  return {
    ...grid,
    zones: grid.zones.filter((z) => !hidden.has(z.id)),
    cells: grid.cells.map((line) => line.map((cell) => (hidden.has(cell.zoneId) ? { ...cell, zoneId: water.id } : cell))),
  };
}
