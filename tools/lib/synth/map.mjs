// The map of a synthetic case: the shape of the grid (blocked cells, the wagons of a train, the floors of a building), the rooms,
// the furniture and the doors and windows, for one of the themes of themes.mjs. Seeded: the same `random` gives the same map.
//
// Rooms grow from seeds spread over the area (each step adds a free cell next to a room, preferring the cells that touch the room
// on more sides, so the rooms come out compact, like the rooms of the book, without being only rectangles). In a train or a building
// every wagon or floor gets its own rooms: a room never crosses from one to another.
const { createPuzzle } = await import("../../../src/model/puzzle.js");
const { resizeGrid, addZone, paintCellZone, placeObject, setBlocked, setSeal, isOccupiable, isWallEdge, cellAt } =
  await import("../../../src/model/grid.js");
const { setSectors } = await import("../../../src/model/sectors.js");
const { setZoneTerrain } = await import("../../../src/model/terrain.js");
const { OBJECT_TYPES, isObjectTypeFloor } = await import("../../../src/model/icons.js");
const { ROOM_PALETTE } = await import("../../../src/model/roomColors.js");
import { THEMES } from "./themes.mjs";

const NEIGHBORS = [
  [-1, 0, "N"],
  [0, 1, "E"],
  [1, 0, "S"],
  [0, -1, "W"],
];

export const pick = (list, random) => list[Math.floor(random() * list.length)];
export const randInt = (lo, hi, random) => lo + Math.floor(random() * (hi - lo + 1));
export function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function weighted(items, random) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let x = random() * total;
  for (const item of items) {
    x -= item.weight;
    if (x <= 0) return item;
  }
  return items[items.length - 1];
}

// The pieces a theme names that the app does not know (a typo in themes.mjs): the test of the generator checks there are none.
export function unknownThemeObjects() {
  const out = [];
  for (const [id, theme] of Object.entries(THEMES)) {
    for (const motif of theme.furniture) {
      for (const item of [motif.center, ...(motif.around || []), ...(motif.items || []), ...(motif.on || [])].filter(Boolean)) {
        if (!OBJECT_TYPES[item]) out.push(`${id}: ${item}`);
      }
    }
    for (const edge of theme.edgeKinds || []) if (!OBJECT_TYPES[edge]) out.push(`${id}: ${edge}`);
  }
  return out;
}

// ---- the shape ---------------------------------------------------------------------------------------------------------------

// A few blocked cells: a notch in a corner, or some cells along the border (as in some cases of the book).
function blockSome(grid, random) {
  const { rows, cols } = grid.size;
  if (random() < 0.5) {
    const h = randInt(1, Math.max(1, Math.floor(rows / 4)), random);
    const w = randInt(1, Math.max(1, Math.floor(cols / 4)), random);
    const top = random() < 0.5;
    const left = random() < 0.5;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) setBlocked(grid, top ? r : rows - 1 - r, left ? c : cols - 1 - c, true);
  } else {
    const n = randInt(1, Math.max(1, Math.floor((rows + cols) / 6)), random);
    for (let i = 0; i < n; i++) {
      const side = randInt(0, 3, random);
      const r = side === 0 ? 0 : side === 2 ? rows - 1 : randInt(0, rows - 1, random);
      const c = side === 3 ? 0 : side === 1 ? cols - 1 : randInt(0, cols - 1, random);
      setBlocked(grid, r, c, true);
    }
  }
}

// The areas that get rooms of their own: the whole grid, or each wagon / floor. [{ cells: [[r, c]], name? }]
function areasOf(grid) {
  const usable = (r, c) => !cellAt(grid, r, c).blocked;
  const box = (r0, r1, c0, c1) => {
    const cells = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (usable(r, c)) cells.push([r, c]);
    return cells;
  };
  const { rows, cols } = grid.size;
  if (!grid.sectors) return [{ cells: box(0, rows - 1, 0, cols - 1) }];
  return grid.sectors.map((s) =>
    grid.sectorAxis === "row" ? { cells: box(s.first, s.last, 0, cols - 1) } : { cells: box(0, rows - 1, s.first, s.last) }
  );
}

// Cut `cells` into `k` connected rooms of at least 2 cells (fewer when the area is small). Returns a list of cell lists.
function growRooms(cells, k, random) {
  const key = (r, c) => `${r},${c}`;
  const inArea = new Set(cells.map(([r, c]) => key(r, c)));
  k = Math.max(1, Math.min(k, Math.floor(cells.length / 2)));
  // seeds far from each other: each next seed is the farthest (with some chance) from those already taken
  const seeds = [pick(cells, random)];
  while (seeds.length < k) {
    const scored = cells
      .filter(([r, c]) => !seeds.some(([sr, sc]) => sr === r && sc === c))
      .map(([r, c]) => ({ cell: [r, c], d: Math.min(...seeds.map(([sr, sc]) => Math.abs(sr - r) + Math.abs(sc - c))) + random() * 1.5 }));
    scored.sort((a, b) => b.d - a.d);
    seeds.push(scored[Math.floor(random() * Math.min(3, scored.length))].cell);
  }
  const owner = new Map(seeds.map(([r, c], i) => [key(r, c), i]));
  const rooms = seeds.map((cell) => [cell]);
  let free = cells.length - seeds.length;
  while (free > 0) {
    // the frontier of every room, weighted by how many sides of the cell the room already touches (compact rooms)
    const options = [];
    rooms.forEach((room, i) => {
      for (const [r, c] of room) {
        for (const [dr, dc] of NEIGHBORS) {
          const nr = r + dr;
          const nc = c + dc;
          const k2 = key(nr, nc);
          if (!inArea.has(k2) || owner.has(k2)) continue;
          const touching = NEIGHBORS.filter(([er, ec]) => owner.get(key(nr + er, nc + ec)) === i).length;
          // small rooms grow first, so the sizes stay close to each other
          options.push({ weight: touching ** 2.5 / Math.sqrt(room.length), room: i, cell: [nr, nc] });
        }
      }
    });
    if (options.length === 0) break; // cells cut off from every room (blocked cells around them): they stay without a room
    const chosen = weighted(options, random);
    owner.set(key(...chosen.cell), chosen.room);
    rooms[chosen.room].push(chosen.cell);
    free--;
  }
  // a room of one cell joins the room next to it
  for (let i = rooms.length - 1; i >= 0; i--) {
    if (rooms[i].length >= 2 || rooms.length === 1) continue;
    const [[r, c]] = rooms[i];
    const next = NEIGHBORS.map(([dr, dc]) => owner.get(key(r + dr, c + dc))).find((j) => j !== undefined && j !== i);
    if (next === undefined) continue;
    rooms[next].push([r, c]);
    rooms.splice(i, 1);
    for (const [kk, j] of owner) if (j > i) owner.set(kk, j - 1);
    owner.set(key(r, c), next > i ? next - 1 : next);
  }
  return rooms;
}

// ---- the furniture ------------------------------------------------------------------------------------------------------------

function furnish(grid, roomCells, zone, theme, density, random) {
  const key = (r, c) => `${r},${c}`;
  const inRoom = new Set(roomCells.map(([r, c]) => key(r, c)));
  const empty = (r, c) => inRoom.has(key(r, c)) && !cellAt(grid, r, c).objectId;
  const touchesWall = (r, c) => NEIGHBORS.some(([dr, dc]) => !inRoom.has(key(r + dr, c + dc)));
  // the sea: the Water only holds sharks and rafts, a ship and the land never do
  const items = (list) =>
    list.filter((item) =>
      zone.terrain === "water" ? item === "shark" || item === "raft" : THEMES.sea === theme ? item !== "shark" && item !== "raft" : true
    );
  const target = Math.round(roomCells.length * density);
  let placed = 0;
  // at least half of the room stays free for people (a room full of tables can hold nobody)
  const room = () => roomCells.filter(([r, c]) => isOccupiable(grid, r, c)).length;
  for (let tries = 0; placed < target && tries < target * 8; tries++) {
    if (room() <= roomCells.length / 2) break;
    const motif = weighted(theme.furniture, random);
    const cells = shuffle(roomCells, random).filter(([r, c]) => empty(r, c));
    if (cells.length === 0) break;
    if (motif.kind === "group") {
      if (!items([motif.center]).length) continue;
      const [r, c] = cells[0];
      placeObject(grid, motif.center, r, c);
      placed++;
      const around = shuffle(NEIGHBORS, random)
        .map(([dr, dc]) => [r + dr, c + dc])
        .filter(([nr, nc]) => empty(nr, nc))
        .slice(0, randInt(1, motif.max, random));
      for (const [nr, nc] of around) {
        const piece = pick(items(motif.around), random);
        if (piece) placeObject(grid, piece, nr, nc) && placed++;
      }
    } else if (motif.kind === "pair") {
      const piece = pick(items(motif.items), random);
      if (!piece) continue;
      const pair = cells
        .map(([r, c]) => [[r, c], NEIGHBORS.map(([dr, dc]) => [r + dr, c + dc]).find(([nr, nc]) => empty(nr, nc))])
        .find(([, other]) => other);
      if (!pair) continue;
      for (const [r, c] of pair) placeObject(grid, piece, r, c);
      placed += 2;
    } else if (motif.kind === "patch") {
      const piece = pick(items(motif.items), random);
      if (!piece) continue;
      const patch = [cells[0]];
      const size = randInt(1, motif.max, random);
      while (patch.length < size) {
        const next = shuffle(patch, random)
          .flatMap(([r, c]) => NEIGHBORS.map(([dr, dc]) => [r + dr, c + dc]))
          .find(([r, c]) => empty(r, c) && !patch.some(([pr, pc]) => pr === r && pc === c));
        if (!next) break;
        patch.push(next);
      }
      for (const [r, c] of patch) {
        placeObject(grid, piece, r, c);
        placed++;
        // furniture on the rug (a chair on a carpet): the rug stays under it
        if (isObjectTypeFloor(piece) && motif.on?.length && random() < 0.3) {
          const top = pick(items(motif.on), random);
          if (top) placeObject(grid, top, r, c);
        }
      }
    } else if (motif.kind === "wall") {
      const spot = cells.find(([r, c]) => touchesWall(r, c));
      const piece = pick(items(motif.items), random);
      if (!spot || !piece) continue;
      placeObject(grid, piece, ...spot);
      placed++;
    } else {
      const piece = pick(items(motif.items), random);
      if (!piece) continue;
      placeObject(grid, piece, ...cells[0]);
      placed++;
    }
  }
}

// Windows on the outer walls, doors between two rooms (castle: arrow slits and portcullises too).
function openWalls(grid, theme, random) {
  const { rows, cols } = grid.size;
  const outer = [];
  const inner = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cellAt(grid, r, c);
      if (cell.blocked || !cell.zoneId) continue;
      for (const [dr, dc, side] of NEIGHBORS) {
        const other = cellAt(grid, r + dr, c + dc);
        if (!isWallEdge(grid, r, c, side)) continue;
        if (!other || other.blocked || !other.zoneId) outer.push([r, c, side]);
        else if (other.zoneId !== cell.zoneId && (side === "E" || side === "S")) inner.push([r, c, side]);
      }
    }
  }
  const windows = randInt(theme.windows[0], theme.windows[1], random);
  for (const spot of shuffle(outer, random).slice(0, windows)) placeObject(grid, pick(theme.edgeKinds || ["window"], random), ...spot);
  const doors = randInt(theme.doors[0], theme.doors[1], random);
  for (const spot of shuffle(inner, random).slice(0, doors)) placeObject(grid, "door", ...spot);
}

// ---- the whole map ---------------------------------------------------------------------------------------------------------------

// The shape to build: { rows, cols, layout: "plain" | "train" | "floors", sizes? } for the theme, honouring what is asked.
export function chooseShape(themeId, random, { rows = null, cols = null, layout = null } = {}) {
  const theme = THEMES[themeId];
  const special =
    layout ?? (random() < (theme.specials.train ?? 0) ? "train" : random() < (theme.specials.floors ?? 0) ? "floors" : "plain");
  if (special === "train") {
    // 3 wagons (sometimes 4, as the train of the book: 4+4+4+3) of 3-4 columns, 4 rows
    const sizes = Array.from({ length: random() < 0.7 ? 3 : 4 }, () => randInt(3, 4, random));
    return { rows: rows ?? 4, cols: sizes.reduce((a, b) => a + b, 0), layout: "train", sizes };
  }
  if (special === "floors") {
    const sizes = Array.from({ length: randInt(2, 3, random) }, () => randInt(3, 4, random));
    return { rows: sizes.reduce((a, b) => a + b, 0), cols: cols ?? randInt(3, 5, random), layout: "floors", sizes };
  }
  if (rows && cols) return { rows, cols, layout: "plain" };
  // as the book (mostly 9×9, then 6×6 and 8×8), some rectangles and some larger maps than the book has
  const x = random();
  if (x < 0.6) {
    const n = weighted(
      [
        { n: 9, weight: 0.55 },
        { n: 6, weight: 0.15 },
        { n: 8, weight: 0.15 },
        { n: 7, weight: 0.15 },
      ],
      random
    ).n;
    return { rows: n, cols: n, layout: "plain" };
  }
  if (x < 0.85) return { rows: randInt(5, 10, random), cols: randInt(5, 10, random), layout: "plain" };
  const n = randInt(10, 16, random);
  return { rows: n, cols: random() < 0.5 ? n : randInt(8, 16, random), layout: "plain" };
}

// Builds the map. Returns the puzzle (no people, no clues yet) or null when the shape left no room to work with.
export function buildMap(themeId, shape, random) {
  const theme = THEMES[themeId];
  const puzzle = createPuzzle(`${theme.label}`);
  puzzle.grid = resizeGrid(puzzle.grid, shape.rows, shape.cols);
  const grid = puzzle.grid;
  if (shape.layout === "train") setSectors(grid, shape.sizes, shuffle(theme.wagons, random).slice(0, shape.sizes.length), "col");
  if (shape.layout === "floors")
    setSectors(grid, shape.sizes, ["Attico", "Secondo piano", "Primo piano", "Terra"].slice(-shape.sizes.length), "row");
  if (shape.layout === "plain" && random() < 0.25) blockSome(grid, random);

  const names = shuffle(theme.rooms, random);
  const textures = theme.textures;
  let roomIndex = 0;
  const sea = shape.layout === "plain" && random() < (theme.specials.sea ?? 0);
  const rooms = [];
  for (const area of areasOf(grid)) {
    if (area.cells.length < 2) continue;
    const avg = shape.layout === "plain" ? 10 + random() * 8 : 5 + random() * 5;
    const k = Math.max(1, Math.min(10, Math.round(area.cells.length / avg)));
    for (const cells of growRooms(area.cells, k, random)) rooms.push(cells);
  }
  if (rooms.length < 2 && shape.layout === "plain") return null;
  // the sea: the largest area is the Water, one or two others are ships
  const bySize = rooms.map((cells, i) => ({ i, n: cells.length })).sort((a, b) => b.n - a.n);
  const water = sea ? bySize[0].i : -1;
  const ships = sea
    ? new Set(
        shuffle(bySize.slice(1), random)
          .slice(0, randInt(1, 2, random))
          .map((x) => x.i)
      )
    : new Set();
  const shipNames = shuffle(theme.ships || [], random);
  rooms.forEach((cells, i) => {
    const name = i === water ? theme.water : ships.has(i) ? shipNames.pop() : (names[roomIndex++] ?? `Stanza ${roomIndex}`);
    const zone = addZone(grid, name, ROOM_PALETTE[i % ROOM_PALETTE.length].color, pick(textures, random));
    if (i === water) setZoneTerrain(grid, zone.id, "water");
    if (ships.has(i)) setZoneTerrain(grid, zone.id, "ship");
    for (const [r, c] of cells) paintCellZone(grid, r, c, zone.id);
  });
  const density = theme.density[0] + random() * (theme.density[1] - theme.density[0]);
  rooms.forEach((cells, i) => furnish(grid, cells, grid.zones[i], theme, density, random));
  openWalls(grid, theme, random);
  // Egypt: one to three seals (Anubis: whoever stands here is alone in the room; Ra: is not)
  if (random() < (theme.specials.seals ?? 0)) {
    const free = [];
    for (let r = 0; r < shape.rows; r++)
      for (let c = 0; c < shape.cols; c++) if (isOccupiable(grid, r, c) && cellAt(grid, r, c).zoneId) free.push([r, c]);
    for (const [r, c] of shuffle(free, random).slice(0, randInt(1, 3, random))) setSeal(grid, r, c, random() < 0.5 ? "anubis" : "ra");
  }
  return puzzle;
}
