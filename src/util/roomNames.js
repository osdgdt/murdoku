// Where each room's name is written on the map (see util/boardRender.js).
//
// The name lies on the longest horizontal run of the room's free cells: cells with no object and no door/window on the north
// side, so that the tab never covers a drawing. A run never crosses a wall (two maps side by side). A room with no two free
// cells in a row gets its name on the longest run of its cells, objects or not.

function longestRun(grid, zoneId, usable, wallAtLeft) {
  let best = null;
  for (let r = 0; r < grid.size.rows; r++) {
    let run = null;
    for (let c = 0; c < grid.size.cols; c++) {
      const cell = grid.cells[r][c];
      if (cell.zoneId !== zoneId || cell.blocked || !usable(r, c)) {
        run = null;
        continue;
      }
      if (!run || wallAtLeft(r, c)) run = { row: r, col: c, span: 0 };
      run.span++;
      if (!best || run.span > best.span) best = run;
    }
  }
  return best;
}

// -> { roomName: Map "r,c" -> { zone, span } (the first cell of the run), underName: Set of every "r,c" the names lie on }
export function placeRoomNames(grid, edgeSidesByCell, wallAtLeft) {
  const free = (r, c) => !grid.cells[r][c].objectId && !edgeSidesByCell.get(`${r},${c}`)?.has("N");
  const roomName = new Map();
  const underName = new Set();
  for (const zone of grid.zones) {
    let run = longestRun(grid, zone.id, free, wallAtLeft);
    // one free cell is too narrow for most names: better lie over the top of a drawing and be read whole
    if (!run || run.span < 2) {
      const any = longestRun(grid, zone.id, () => true, wallAtLeft);
      if (any && (!run || any.span > run.span)) run = any;
    }
    if (!run) continue;
    roomName.set(`${run.row},${run.col}`, { zone, span: run.span });
    for (let k = 0; k < run.span; k++) underName.add(`${run.row},${run.col + k}`);
  }
  return { roomName, underName };
}
