import { makeId } from "../util/id.js";
import { isObjectTypeOccupiable, isObjectTypeFloor, isEdgeObjectType } from "./icons.js";
import { fitSectors, syncFloorPadding, floorPadding, isFloorPadding, sameFloor } from "./sectors.js";
import { pruneWays } from "./floors.js";

export function createGrid(rows = 6, cols = 6) {
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push({ zoneId: null, objectId: null, blocked: false });
    }
    cells.push(row);
  }
  return { size: { rows, cols }, cells, zones: [], objects: [] };
}

export function resizeGrid(grid, rows, cols) {
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const existing = grid.cells[r] && grid.cells[r][c];
      row.push(existing ? { ...existing } : { zoneId: null, objectId: null, blocked: false });
    }
    cells.push(row);
  }
  // an object on a crossing needs the cell to its right and the one below too
  const objects = grid.objects.filter((o) => o.row < rows - (o.corner ? 1 : 0) && o.col < cols - (o.corner ? 1 : 0));
  // drop object refs on cells that fell out of range
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const objId = cells[r][c].objectId;
      if (objId && !objects.find((o) => o.id === objId)) cells[r][c].objectId = null;
      const rugId = cells[r][c].rugId;
      if (rugId && !objects.find((o) => o.id === rugId)) delete cells[r][c].rugId;
    }
  }
  const resized = { size: { rows, cols }, cells, zones: grid.zones, objects };
  if (grid.sectors) {
    resized.sectors = grid.sectors.map((s) => ({ ...s }));
    if (grid.sectorAxis) resized.sectorAxis = grid.sectorAxis;
    fitSectors(resized);
    syncFloorPadding(resized, floorPadding(grid)); // the empty cells of the narrow floors follow the new shape
  }
  if (grid.lights) resized.lights = { ...grid.lights };
  pruneWays(resized); // the stairs and the lift that lost an end go
  return resized;
}

export function inBounds(grid, row, col) {
  return row >= 0 && row < grid.size.rows && col >= 0 && col < grid.size.cols;
}

export function cellAt(grid, row, col) {
  if (!inBounds(grid, row, col)) return null;
  return grid.cells[row][col];
}

// A cell is usable (can hold a zone/object/person) only if it's in bounds and not blocked.
export function isUsable(grid, row, col) {
  const cell = cellAt(grid, row, col);
  return !!cell && !cell.blocked;
}

// A cell can hold a *person* (character or X mark) only if it's usable and
// either empty or holds furniture low/flat enough to stand on (a rug, a
// chair — see OBJECT_TYPES' `occupiable` flag); you still can't stand on top
// of a shelf or a table. Distinct from isUsable, which zone-painting and
// object-placement still key off of (placing an object on a cell doesn't
// require the cell to already be empty of objects, since placeObject()
// itself handles replacing whatever was there).
export function isOccupiable(grid, row, col) {
  const cell = cellAt(grid, row, col);
  if (!cell || !isUsable(grid, row, col)) return false;
  if (!cell.objectId) return true;
  const obj = grid.objects.find((o) => o.id === cell.objectId);
  return !!obj && isObjectTypeOccupiable(obj.typeId);
}

// Seals (Egypt / Rome): a cell can carry a seal that says who may stand on it, always counted within
// the cell's own room. Anubis: whoever is here must be alone in the room. Ra: whoever is here must NOT
// be alone. A seal is an optional `seal` property on the cell (absent = no seal), so every older
// puzzle is still valid as it is.
export const SEAL_KINDS = ["anubis", "ra"];

export function isSealKind(kind) {
  return SEAL_KINDS.includes(kind);
}

// The seal on a cell ("anubis" | "ra") or null.
export function sealOf(grid, row, col) {
  const seal = cellAt(grid, row, col)?.seal;
  return isSealKind(seal) ? seal : null;
}

// Does the map have any seal at all?
export function hasSeals(grid) {
  return grid.cells.some((row) => row.some((cell) => isSealKind(cell.seal)));
}

// Every sealed cell, row by row: [{ row, col, seal }].
export function sealedCells(grid) {
  const out = [];
  grid.cells.forEach((cells, row) => cells.forEach((cell, col) => isSealKind(cell.seal) && out.push({ row, col, seal: cell.seal })));
  return out;
}

// Puts a seal on a cell, or takes it off (kind null). A seal needs a place a person can stand: a blocked
// cell or one holding a tall piece of furniture takes none. Returns whether the cell now has `kind`.
export function setSeal(grid, row, col, kind) {
  const cell = cellAt(grid, row, col);
  if (!cell) return false;
  if (!isSealKind(kind)) {
    delete cell.seal;
    return true;
  }
  if (!isOccupiable(grid, row, col)) return false;
  cell.seal = kind;
  return true;
}

export function setBlocked(grid, row, col, blocked) {
  const cell = cellAt(grid, row, col);
  if (!cell) return;
  if (!blocked && isFloorPadding(grid, row, col)) return; // the empty cells of a narrow floor stay empty
  cell.blocked = blocked;
  if (blocked) {
    clearCellObjects(grid, row, col);
    cell.zoneId = null;
    delete cell.seal;
    delete cell.roleCell;
    // A door/window between this cell and a usable one stays (it is now on the
    // outer wall of that room); one left with no usable cell at all goes.
    for (const edge of edgeObjectsAt(grid, row, col)) {
      if (!edgeCells(grid, edge).some((c) => isUsable(grid, c.row, c.col))) removeObject(grid, edge.id);
    }
  }
}

export function addZone(grid, name, color, textureId = "hatch") {
  const zone = { id: makeId("zone"), name, color, textureId };
  grid.zones.push(zone);
  return zone;
}

// Longest room name the editor accepts (the name is shown on the board, in the legend and in clues).
export const MAX_ZONE_NAME = 40;

// Gives a room a new name. Only the name changes: the id (which clues, cells and
// saved cases refer to), the colour, the floor and the painted cells stay as they
// are. Returns false (and changes nothing) for an unknown room or a blank name.
export function renameZone(grid, zoneId, name) {
  const zone = grid.zones.find((z) => z.id === zoneId);
  const clean = String(name ?? "")
    .trim()
    .slice(0, MAX_ZONE_NAME)
    .trim();
  if (!zone || !clean) return false;
  zone.name = clean;
  return true;
}

// Gives a room a new colour (a "#rrggbb" hex, which is all the editor's pickers
// produce and the paper skin knows how to turn into a sheet of paper). Only the
// colour changes. Returns false (and changes nothing) for an unknown room or an
// invalid colour. The legend and every other place that shows the room read the
// colour from the room, so they follow on the next draw.
export function setZoneColor(grid, zoneId, color) {
  const zone = grid.zones.find((z) => z.id === zoneId);
  const clean = String(color ?? "")
    .trim()
    .toLowerCase();
  if (!zone || !/^#[0-9a-f]{6}$/.test(clean)) return false;
  zone.color = clean;
  return true;
}

export function removeZone(grid, zoneId) {
  grid.zones = grid.zones.filter((z) => z.id !== zoneId);
  for (const row of grid.cells) {
    for (const cell of row) {
      if (cell.zoneId === zoneId) cell.zoneId = null;
    }
  }
}

export function paintCellZone(grid, row, col, zoneId) {
  if (!isUsable(grid, row, col)) return;
  const cell = cellAt(grid, row, col);
  cell.zoneId = zoneId;
}

// ---------------------------------------------------------------- walls and edge pieces
// Doors, windows and the other edge types (OBJECT_TYPES' `edge` flag) are not
// furniture: each is ONE piece of a WALL, shared by the two cells it lies
// between, drawn across the line that separates them. It is stored as
// { row, col, side }: the side of that cell the piece sits on. The S side of a
// cell and the N side of the cell below are the same segment, so every reader
// goes through the helpers below (edgeCells, edgeKey, ...) and never looks at
// `side` alone; documents written before pieces were shared (always from one
// cell's point of view) therefore keep working unchanged.
const SIDE_STEP = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] };

// Where `side` of (row, col) leads: the other cell of that segment (it may be
// outside the grid, when the segment is on the border of the map).
export function edgeNeighbor(row, col, side = "N") {
  const [dr, dc] = SIDE_STEP[side] || SIDE_STEP.N;
  return { row: row + dr, col: col + dc };
}

// One way to write each segment: E and S, except on the first row/column where
// N/W have no cell beyond (a piece on the border of the map).
export function normalizeEdge(row, col, side = "N") {
  if (!SIDE_STEP[side]) side = "N";
  if (side === "N" && row > 0) return { row: row - 1, col, side: "S" };
  if (side === "W" && col > 0) return { row, col: col - 1, side: "E" };
  return { row, col, side };
}

export function edgeKey(obj) {
  const n = normalizeEdge(obj.row, obj.col, obj.side || "N");
  return `${n.row},${n.col},${n.side}`;
}

// The cells (inside the grid) a piece lies between: two, or one when it is on
// the border of the map. Not filtered by blocked/usable.
export function edgeCells(grid, obj) {
  const cells = [{ row: obj.row, col: obj.col }];
  const other = edgeNeighbor(obj.row, obj.col, obj.side || "N");
  // the border between two floors is an outer wall of each: nothing lies between them
  if (inBounds(grid, other.row, other.col) && sameFloor(grid, obj, other)) cells.push(other);
  return cells;
}

// An object on the CROSSING of four cells (the Egyptian cats): { row, col, corner: true }, (row, col) the top left of the four.
// No cell refers to it, so the four stay free for people and other objects. These are those cells, inside the grid and on the
// floor of the first one. Not filtered by blocked/usable.
export function cornerCells(grid, obj) {
  const { row, col } = obj;
  return [
    { row, col },
    { row, col: col + 1 },
    { row: row + 1, col },
    { row: row + 1, col: col + 1 },
  ].filter((c) => inBounds(grid, c.row, c.col) && sameFloor(grid, obj, c));
}

const zoneKeyAt = (grid, r, c) => {
  const cell = grid.cells[r][c];
  return !cell.blocked && cell.zoneId ? cell.zoneId : null;
};

// Whether a wall is drawn between two neighbouring cells: a different room, or a
// room against the outside / a blocked cell. Two cells outside any room are the
// same open area (no wall). The border of the map has its own frame, so it is
// not counted here (see isWallEdge for the pieces that sit on it).
export function wallBetween(grid, r1, c1, r2, c2) {
  if (!inBounds(grid, r2, c2) || !sameFloor(grid, { row: r1 }, { row: r2 })) return false;
  const a = zoneKeyAt(grid, r1, c1);
  const b = zoneKeyAt(grid, r2, c2);
  if (a === null && b === null) return false;
  return a !== b;
}

// Whether the segment on `side` of (row, col) is a wall: between two rooms, a
// room and the outside, or on the border of the map. Doors and windows only go
// on walls.
export function isWallEdge(grid, row, col, side = "N") {
  if (!inBounds(grid, row, col)) return false;
  const other = edgeNeighbor(row, col, side);
  if (!inBounds(grid, other.row, other.col) || !sameFloor(grid, { row }, other)) return true;
  return wallBetween(grid, row, col, other.row, other.col);
}

// Whole-cell furniture: one per cell, placing over an existing one replaces it. The exception is a RUG (`floor` in icons.js):
// it lies on the floor, so furniture can be put on top of it and the rug stays under (`cell.rugId`; `cell.objectId` is always
// what is on top), and a rug put on a cell that already has furniture goes under it. Erasing the furniture shows the rug again.
// Edge types (see above): only on a WALL — between two rooms, a room and the
// outside, or on the border of the map — and only one per segment (placing on a
// used segment replaces what is there). They never touch cell.objectId, so the
// cells stay free for people. Returns null when nothing was placed.
export function placeObject(grid, typeId, row, col, side = "N") {
  if (isEdgeObjectType(typeId)) {
    const edge = normalizeEdge(row, col, side);
    if (!inBounds(grid, edge.row, edge.col)) return null;
    if (!edgeCells(grid, edge).some((c) => isUsable(grid, c.row, c.col))) return null;
    if (!isWallEdge(grid, edge.row, edge.col, edge.side)) return null;
    const key = edgeKey(edge);
    for (const old of grid.objects.filter((o) => isEdgeObjectType(o.typeId) && edgeKey(o) === key)) removeObject(grid, old.id);
    const piece = { id: makeId("obj"), typeId, ...edge };
    grid.objects.push(piece);
    return piece;
  }
  if (!isUsable(grid, row, col)) return null;
  const cell = grid.cells[row][col];
  const obj = { id: makeId("obj"), typeId, row, col };
  const top = cell.objectId ? grid.objects.find((o) => o.id === cell.objectId) : null;
  if (isObjectTypeFloor(typeId) && top && !isObjectTypeFloor(top.typeId) && (top.shaftId ?? top.linkId) === undefined) {
    // a rug slid under what is already there (the stairs and the lift have no floor to show it on)
    if (cell.rugId) removeObject(grid, cell.rugId);
    grid.objects.push(obj);
    cell.rugId = obj.id;
    return obj;
  }
  let under = null;
  if (!isObjectTypeFloor(typeId)) {
    // furniture replaces the furniture there, but not the rug under it: removing the top one shows the rug, which goes back under
    if (top && !isObjectTypeFloor(top.typeId)) removeObject(grid, top.id);
    under = cell.objectId && grid.objects.some((o) => o.id === cell.objectId && isObjectTypeFloor(o.typeId)) ? cell.objectId : null;
  }
  if (cell.objectId && !under) removeObject(grid, cell.objectId);
  grid.objects.push(obj);
  cell.objectId = obj.id;
  if (under) cell.rugId = under;
  else delete cell.rugId;
  if (!isObjectTypeOccupiable(typeId)) delete grid.cells[row][col].seal; // nobody can stand there: no seal either
  if (!isObjectTypeOccupiable(typeId)) delete grid.cells[row][col].roleCell;
  return obj;
}

// Doors/windows lying on any side of this cell (each also lies on a neighbour).
export function edgeObjectsAt(grid, row, col) {
  return grid.objects.filter((o) => isEdgeObjectType(o.typeId) && edgeCells(grid, o).some((c) => c.row === row && c.col === col));
}

// The piece on one side of a cell, if any (whichever cell it is stored under).
export function edgeObjectOnSide(grid, row, col, side = "N") {
  const key = edgeKey({ row, col, side });
  return grid.objects.find((o) => isEdgeObjectType(o.typeId) && edgeKey(o) === key) || null;
}

// Pieces that are not on a wall any more (the rooms were repainted around them),
// or that have no usable cell: the editor warns about them.
export function misplacedEdgeObjects(grid) {
  return grid.objects.filter(
    (o) =>
      isEdgeObjectType(o.typeId) &&
      (!isWallEdge(grid, o.row, o.col, o.side || "N") || !edgeCells(grid, o).some((c) => isUsable(grid, c.row, c.col)))
  );
}

// What is on a cell, the top piece first and the rug under it (if any) after: [] | [top] | [rug] | [top, rug].
export function objectsAtCell(grid, row, col) {
  const cell = cellAt(grid, row, col);
  if (!cell) return [];
  return [cell.objectId, cell.rugId].map((id) => (id ? grid.objects.find((o) => o.id === id) : null)).filter(Boolean);
}

// Takes away everything that lies on a cell (the rug too).
export function clearCellObjects(grid, row, col) {
  const cell = cellAt(grid, row, col);
  if (!cell) return;
  if (cell.rugId) removeObject(grid, cell.rugId);
  if (cell.objectId) removeObject(grid, cell.objectId);
  delete cell.rugId;
}

export function removeObject(grid, objectId) {
  const obj = grid.objects.find((o) => o.id === objectId);
  if (!obj) return;
  grid.objects = grid.objects.filter((o) => o.id !== objectId);
  const cell = cellAt(grid, obj.row, obj.col);
  if (cell && cell.objectId === objectId) {
    // the rug that was under it shows again
    cell.objectId = cell.rugId && grid.objects.some((o) => o.id === cell.rugId) ? cell.rugId : null;
    delete cell.rugId;
  } else if (cell && cell.rugId === objectId) {
    delete cell.rugId;
  }
  // the stairs and the lift are one thing with several ends, and a car with two halves: take away one, they all go
  const way = obj.shaftId ?? obj.linkId ?? obj.carId;
  if (way) for (const other of grid.objects.filter((o) => (o.shaftId ?? o.linkId ?? o.carId) === way)) removeObject(grid, other.id);
}

export function zoneOfCell(grid, row, col) {
  const cell = cellAt(grid, row, col);
  return cell ? cell.zoneId : null;
}
