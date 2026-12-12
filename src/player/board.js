import { isOccupiable } from "../model/grid.js";
import { lineKeyFns, lineTracker } from "../model/sectors.js";

export function createBoardState() {
  return {
    placements: new Map(), // characterId -> {row,col}
    xMarks: new Set(), // "row,col"
    candidates: new Map(), // "row,col" -> Set<characterId>
    lineNotes: new Map(), // "row:N" / "col:N" -> Set<characterId> — notes on a whole row/column, drawn on the board's outer edge
    autoXByCharacter: new Map(), // characterId -> [{row,col}...] X's auto-marked alongside that placement
    reservations: new Map(), // "row,col" -> characterId — cells kept for ONE character: nobody else can note, cross or place there
    reservedLines: new Map(), // "row:N" / "col:N" -> characterId — the rows/columns that were reserved as a whole (for the label's sign)
    // zoneId -> { members: Set<characterId>, cells: Set<"row,col">, added: Map<characterId, ["row,col"]> } — a room kept for a
    // GROUP: nobody else can note, place or reserve there. `added` remembers the notes the reservation put on, to take them off.
    roomReservations: new Map(),
    undoStack: [],
    stroke: null, // an object that identifies the press in progress, so that a dragged stroke is ONE undo step; not saved
    selectedTool: null, // {kind:'character', id} | {kind:'x'} | {kind:'erase'} | null (nothing: a finger scrolls the page)
    aidsOff: false, // the aids switch (util/aids.js) is off: nothing lit, no counts; not saved
    showLineSummary: true, // beside each row and column, who has a note there (a switch of the page; not saved with the game)
    penMode: "note", // what a tap does with a character selected: "note" (a note on the cell), "place" (the character goes there) or "reserve"; not saved
    // Count of hint-button clicks that disclosed real information during
    // this solve (see gameScreen.js's onHint). Unlike undoStack/selectedTool,
    // this DOES need to survive serialize/deserialize + reload: the "solved
    // without hints" achievement must stay honest even if the player
    // reloads mid-solve after already using a hint.
    hintsUsed: 0,
    // Seconds really spent on this case (only while the page is visible, across visits) and how many
    // times "Verifica soluzione" said it was not right yet: kept with the board, for the statistics.
    activeSeconds: 0,
    checks: 0,
  };
}

export function key(row, col) {
  return `${row},${col}`;
}

// Plain-JSON snapshot of the parts of board state worth resurrecting after
// leaving and reopening a puzzle (Maps/Sets aren't JSON-safe on their own).
// The undo stack and the currently-selected tool are deliberately left out —
// they're session-local scratch, not meaningful once you've come back later.
export function serializeBoardState(state) {
  return {
    placements: [...state.placements.entries()],
    xMarks: [...state.xMarks],
    candidates: [...state.candidates.entries()].map(([k, set]) => [k, [...set]]),
    lineNotes: [...state.lineNotes.entries()].map(([k, set]) => [k, [...set]]),
    autoXByCharacter: [...state.autoXByCharacter.entries()],
    reservations: [...state.reservations.entries()],
    reservedLines: [...state.reservedLines.entries()],
    roomReservations: [...state.roomReservations].map(([zoneId, room]) => [
      zoneId,
      { members: [...room.members], cells: [...room.cells], added: [...room.added] },
    ]),
    hintsUsed: state.hintsUsed,
    activeSeconds: state.activeSeconds,
    checks: state.checks,
  };
}

// Inverse of serializeBoardState — tolerant of a missing/malformed snapshot
// (new puzzle never played before, or a corrupted localStorage entry), in
// which case it just returns a fresh, empty board state.
export function deserializeBoardState(saved) {
  const state = createBoardState();
  if (!saved || typeof saved !== "object") return state;
  try {
    state.placements = new Map(saved.placements || []);
    state.xMarks = new Set(saved.xMarks || []);
    state.candidates = new Map((saved.candidates || []).map(([k, arr]) => [k, new Set(arr)]));
    state.autoXByCharacter = new Map(saved.autoXByCharacter || []);
    // Saved before row/column notes existed: none.
    state.lineNotes = new Map((saved.lineNotes || []).map(([k, arr]) => [k, new Set(arr)]));
    // Saved before reservations existed: none.
    state.reservations = new Map((saved.reservations || []).filter(([k, id]) => typeof k === "string" && typeof id === "string"));
    state.reservedLines = new Map((saved.reservedLines || []).filter(([k, id]) => typeof k === "string" && typeof id === "string"));
    state.roomReservations = new Map(
      (saved.roomReservations || []).map(([zoneId, room]) => [
        zoneId,
        { members: new Set(room.members), cells: new Set(room.cells), added: new Map(room.added) },
      ])
    );
    // Progress saved before this feature existed lacks `hintsUsed` — fall
    // back to 0 (assume hint-free) instead of leaving it undefined.
    state.hintsUsed = Number.isFinite(saved.hintsUsed) && saved.hintsUsed >= 0 ? saved.hintsUsed : 0;
    state.activeSeconds = Number.isFinite(saved.activeSeconds) && saved.activeSeconds >= 0 ? Math.floor(saved.activeSeconds) : 0;
    state.checks = Number.isFinite(saved.checks) && saved.checks >= 0 ? Math.floor(saved.checks) : 0;
  } catch {
    return createBoardState();
  }
  return state;
}

export function occupiedBy(state, row, col) {
  for (const [charId, pos] of state.placements) {
    if (pos.row === row && pos.col === col) return charId;
  }
  return null;
}

// Somebody else already has this cell's row or column (the one of its own map, in a train or a skyscraper).
function rowColUsed(state, grid, row, col, excludeCharId) {
  const taken = lineTracker(grid);
  for (const [charId, pos] of state.placements) if (charId !== excludeCharId) taken.add(pos.row, pos.col);
  return taken.has(row, col);
}

function toggleCandidate(state, characterId, row, col) {
  const k = key(row, col);
  let set = state.candidates.get(k);
  const had = set ? set.has(characterId) : false;
  if (had) {
    set.delete(characterId);
    if (set.size === 0) state.candidates.delete(k);
  } else {
    if (!set) {
      set = new Set();
      state.candidates.set(k, set);
    }
    set.add(characterId);
  }
  state.undoStack.push({ type: "candidate", row, col, characterId, added: !had });
}

function lineKey(kind, index) {
  return `${kind}:${index}`;
}

// ---- Reservations: cells kept for ONE character -------------------------------------------------------------------------
// «Anna's, and nobody else's»: the other characters' notes on those cells go away and none can be put there again (a note, a
// cross or a placement of somebody else is refused with `reason: "reserved"`), until the reservation is undone or taken off.

export const reservedFor = (state, row, col) => state.reservations.get(key(row, col)) ?? null;

// The cells of a row/column that a character can stand on (the board's own walls and blocked cells are left out). In a case
// with several maps (a train, a skyscraper) the index of a line that repeats in each map is its key (map * 64 + number, see
// model/sectors.js): R2 of the second wagon, C3 of the top floor.
export function lineCells(grid, kind, index) {
  const { rowKey, colKey } = lineKeyFns(grid);
  const lineOf = kind === "row" ? rowKey : colKey;
  const cells = [];
  for (let row = 0; row < grid.size.rows; row++) {
    for (let col = 0; col < grid.size.cols; col++) {
      if (lineOf(row, col) === index && isOccupiable(grid, row, col)) cells.push({ row, col });
    }
  }
  return cells;
}

// The cells still free in each row and column: no cross, nobody there, and neither the row nor the column taken by somebody
// placed. `only` (cell keys) narrows the count to those, the ones lit for the selected character. A row or column somebody is
// already in has no count. -> Map "row:N" / "col:N" -> number
export function freeCounts(state, grid, only = null) {
  const { rowKey, colKey } = lineKeyFns(grid);
  const placed = [...state.placements.values()];
  const taken = lineTracker(grid, placed);
  const takenRows = new Set(placed.map((p) => rowKey(p.row, p.col)));
  const takenCols = new Set(placed.map((p) => colKey(p.row, p.col)));
  const counts = new Map();
  const add = (k, free) => counts.set(k, (counts.get(k) ?? 0) + (free ? 1 : 0));
  for (let row = 0; row < grid.size.rows; row++) {
    for (let col = 0; col < grid.size.cols; col++) {
      if (!isOccupiable(grid, row, col)) continue;
      const k = key(row, col);
      const free = !taken.has(row, col) && !state.xMarks.has(k) && (!only || only.has(k));
      if (!takenRows.has(rowKey(row, col))) add(lineKey("row", rowKey(row, col)), free);
      if (!takenCols.has(colKey(row, col))) add(lineKey("col", colKey(row, col)), free);
    }
  }
  return counts;
}

// Reserves cells for a character: takes the others' notes off them and puts the character's own note on. A cell somebody else
// stands on, or is crossed out, or is reserved by another is not reserved. `stroke` (optional): one undo step for a whole drag.
// -> { ok, reserved: [keys], blockedBy: characterId|null }
function reserveCells(state, characterId, cells, { stroke = null, lineKey = null } = {}) {
  const reserved = [];
  const removedNotes = [];
  const addedNotes = [];
  let blockedBy = null;
  for (const { row, col } of cells) {
    const k = key(row, col);
    const holder = state.reservations.get(k);
    if (holder && holder !== characterId) {
      blockedBy = blockedBy ?? holder;
      continue;
    }
    if (roomClosed(state, k, characterId)) continue;
    const occupant = occupiedBy(state, row, col);
    if ((occupant && occupant !== characterId) || state.xMarks.has(k)) continue;
    if (holder === characterId) continue; // already
    state.reservations.set(k, characterId);
    reserved.push(k);
    const notes = state.candidates.get(k);
    if (notes) {
      const others = [...notes].filter((id) => id !== characterId);
      if (others.length > 0) removedNotes.push({ k, ids: others });
      for (const id of others) notes.delete(id);
      if (notes.size === 0) state.candidates.delete(k);
    }
    if (!occupant && !state.candidates.get(k)?.has(characterId)) {
      let set = state.candidates.get(k);
      if (!set) {
        set = new Set();
        state.candidates.set(k, set);
      }
      set.add(characterId);
      addedNotes.push(k);
    }
  }
  if (lineKey) state.reservedLines.set(lineKey, characterId);
  if (reserved.length === 0 && !lineKey) return { ok: false, reserved, blockedBy };
  const last = state.undoStack[state.undoStack.length - 1];
  if (
    stroke &&
    last &&
    last.type === "reserve" &&
    last.stroke === stroke &&
    last.characterId === characterId &&
    !lineKey &&
    !last.lineKey
  ) {
    last.cells.push(...reserved);
    last.removedNotes.push(...removedNotes);
    last.addedNotes.push(...addedNotes);
  } else {
    state.undoStack.push({ type: "reserve", characterId, cells: reserved, removedNotes, addedNotes, lineKey, stroke });
  }
  return { ok: true, reserved, blockedBy };
}

// Takes the reservation off cells (those held by `characterId`).
function unreserveCells(state, characterId, cells, lineKey = null) {
  const freed = [];
  for (const { row, col } of cells) {
    const k = key(row, col);
    if (state.reservations.get(k) !== characterId) continue;
    state.reservations.delete(k);
    freed.push(k);
  }
  const hadLine = lineKey && state.reservedLines.get(lineKey) === characterId;
  if (hadLine) state.reservedLines.delete(lineKey);
  if (freed.length === 0 && !hadLine) return { ok: false };
  state.undoStack.push({ type: "unreserve", characterId, cells: freed, lineKey: hadLine ? lineKey : null });
  return { ok: true };
}

// A reserved cell someone else cannot touch -> the refusal to give back.
const refuseIfReserved = (state, row, col, characterId = null) => {
  const holder = state.reservations.get(key(row, col));
  if (holder && holder !== characterId) return { ok: false, reason: "reserved", by: holder };
  return roomClosed(state, key(row, col), characterId) ? { ok: false, reason: "room-reserved" } : null;
};

// Is this cell in a room reserved for a group that this character is not part of?
export function roomClosed(state, k, characterId) {
  for (const room of state.roomReservations.values()) if (room.cells.has(k) && !room.members.has(characterId)) return true;
  return false;
}

const reserveOne = (state, characterId, row, col, stroke = null) => {
  const result = reserveCells(state, characterId, [{ row, col }], { stroke });
  return result.ok ? { ok: true } : { ok: false, reason: "cell-unavailable" };
};

// The long press on a row/column label with a character selected: the whole line is reserved for them (again: taken off).
// A line with a cell reserved by another character is refused.
export function handleLineHold(state, grid, kind, index, tool = state.selectedTool) {
  if (!tool || tool.kind !== "character") return { ok: false };
  const k = lineKey(kind, index);
  const cells = lineCells(grid, kind, index);
  const holder = state.reservedLines.get(k);
  if (holder === tool.id) return unreserveCells(state, tool.id, cells, k);
  if (holder) return { ok: false, reason: "reserved", by: holder };
  const other = cells.map(({ row, col }) => state.reservations.get(key(row, col))).find((id) => id && id !== tool.id);
  if (other) return { ok: false, reason: "reserved", by: other };
  return reserveCells(state, tool.id, cells, { lineKey: k });
}

// A tap on a row/column label (the board's outer edge): the same note toggle a
// cell tap does, but for "this character is somewhere in this whole row/column".
// The eraser clears every note on that line; the X tool has no meaning there.
export function handleLineTap(state, kind, index, tool = state.selectedTool) {
  if (!tool) return { ok: false };
  const k = lineKey(kind, index);
  if (tool.kind === "character") {
    let set = state.lineNotes.get(k);
    const had = !!set && set.has(tool.id);
    // a room reserved for a group takes no note from anybody else
    if (!had && kind === "room" && state.roomReservations.get(index)?.members.has(tool.id) === false)
      return { ok: false, reason: "room-reserved" };
    if (had) {
      set.delete(tool.id);
      if (set.size === 0) state.lineNotes.delete(k);
    } else {
      if (!set) {
        set = new Set();
        state.lineNotes.set(k, set);
      }
      set.add(tool.id);
    }
    state.undoStack.push({ type: "lineNote", key: k, characterId: tool.id, added: !had });
    return { ok: true };
  }
  if (tool.kind === "erase") {
    const set = state.lineNotes.get(k);
    if (!set || set.size === 0) return { ok: false };
    state.undoStack.push({ type: "lineNotes-clear", key: k, before: new Set(set) });
    state.lineNotes.delete(k);
    return { ok: true };
  }
  return { ok: false };
}

// After confirming a character, auto-mark X on the rest of that row/column
// (Sudoku-style "one per row/col" already rules those cells out for everyone
// else) — skips cells that aren't occupiable, are already occupied, or are
// already X-marked. Returns the list of cells it actually marked, so the
// caller can undo — or later retract — them together with the placement.
export function autoMarkRowCol(state, grid, row, col) {
  const marked = [];
  const tryMark = (r, c) => {
    const k = key(r, c);
    if (!isOccupiable(grid, r, c) || occupiedBy(state, r, c) || state.xMarks.has(k)) return;
    state.xMarks.add(k);
    marked.push({ row: r, col: c });
  };
  const { rowKey, colKey, pillarKey } = lineKeyFns(grid);
  for (let r = 0; r < grid.size.rows; r++) {
    if (r !== row && colKey(r, col) === colKey(row, col)) tryMark(r, col);
  }
  for (let c = 0; c < grid.size.cols; c++) {
    if (c !== col && rowKey(row, c) === rowKey(row, col)) tryMark(row, c);
  }
  if (pillarKey) {
    // skyscraper: the same place on the other floors (the pillar) is ruled out too
    for (let r = 0; r < grid.size.rows; r++) {
      if (r !== row && pillarKey(r, col) === pillarKey(row, col)) tryMark(r, col);
    }
  }
  return marked;
}

// Retracts (and returns) the X's currently attributed to a character's
// placement — used both when the character is moved (its old cell's auto-X's
// are no longer certain) and when its placement is removed entirely.
function takeAutoX(state, characterId) {
  const marks = state.autoXByCharacter.get(characterId) || [];
  for (const { row, col } of marks) state.xMarks.delete(key(row, col));
  state.autoXByCharacter.delete(characterId);
  return marks;
}

// Removes a character's placement — clicking their own cell again, or the
// eraser — and retracts whatever X's were auto-marked alongside it, since
// those cells are no longer necessarily ruled out once that character isn't
// there. Returns false if the character wasn't placed to begin with.
function removePlacement(state, characterId) {
  const before = state.placements.get(characterId);
  if (!before) return false;
  state.placements.delete(characterId);
  const removedAutoX = takeAutoX(state, characterId);
  state.undoStack.push({ type: "remove", characterId, before, removedAutoX });
  return true;
}

// Removes characterId from every cell that has a candidate note for them,
// anywhere on the board (not just the destination cell) — placing a
// character resolves the question their notes were tracking, so old
// suspicions elsewhere on the board no longer mean anything. Returns the
// touched cell keys, so undo() can restore exactly those and only those.
function clearLineNotesForCharacter(state, characterId) {
  const cleared = [];
  for (const [k, set] of state.lineNotes) {
    if (set.has(characterId)) {
      set.delete(characterId);
      cleared.push(k);
      if (set.size === 0) state.lineNotes.delete(k);
    }
  }
  return cleared;
}

function clearCandidatesForCharacter(state, characterId) {
  const cleared = [];
  for (const [k, set] of state.candidates) {
    if (set.has(characterId)) {
      set.delete(characterId);
      cleared.push(k);
      if (set.size === 0) state.candidates.delete(k);
    }
  }
  return cleared;
}

// A single tap (press-and-release without leaving the pressed cell, or a
// keyboard Enter/Space — see boardRender.js): segna/toglie una nota for the
// selected character, or behaves as before for X/eraser (unaffected by the
// tap-vs-hold gesture split — they never depended on a mode flag). `tool`
// defaults to the live `state.selectedTool`, but a caller can pass an
// explicit one instead — see handleCellHold's own `tool` param for why.
export function handleCellTap(state, grid, row, col, tool = state.selectedTool) {
  if (!tool) return { ok: false };
  if (!isOccupiable(grid, row, col)) return { ok: false, reason: "blocked" };

  if (tool.kind === "character") {
    // «Piazza» mode: a tap does what a long press does (places the character, or takes them off a cell they are already on)
    if (state.penMode === "place") return handleCellHold(state, grid, row, col, tool);
    // «Riserva» mode: a tap reserves the cell for the character (or, if it is already theirs, frees it)
    if (state.penMode === "reserve") {
      if (state.reservations.get(key(row, col)) === tool.id) return unreserveCells(state, tool.id, [{ row, col }]);
      return refuseIfReserved(state, row, col, tool.id) ?? reserveOne(state, tool.id, row, col);
    }
    if (occupiedBy(state, row, col)) return { ok: false, reason: "cell-occupied" };
    const refused = refuseIfReserved(state, row, col, tool.id);
    if (refused) return refused;
    toggleCandidate(state, tool.id, row, col);
    return { ok: true };
  }

  if (tool.kind === "x") {
    if (occupiedBy(state, row, col)) return { ok: false, reason: "cell-occupied" };
    const k = key(row, col); // a cross goes on a reserved cell too: the reservation stays
    if (state.xMarks.has(k)) {
      state.xMarks.delete(k);
      state.undoStack.push({ type: "unmark", row, col });
    } else {
      state.xMarks.add(k);
      state.undoStack.push({ type: "mark", row, col });
    }
    return { ok: true };
  }

  if (tool.kind === "erase") {
    const occupant = occupiedBy(state, row, col);
    if (occupant) {
      removePlacement(state, occupant);
      return { ok: true };
    }
    const k = key(row, col);
    // the eraser takes off a cross first, then a reservation (the notes stay; a further pass clears them)
    if (state.xMarks.has(k)) {
      state.xMarks.delete(k);
      state.undoStack.push({ type: "unmark", row, col });
      return { ok: true };
    }
    const holder = state.reservations.get(k);
    if (holder) return unreserveCells(state, holder, [{ row, col }]);
    if (state.candidates.has(k)) {
      const before = new Set(state.candidates.get(k));
      state.candidates.delete(k);
      state.undoStack.push({ type: "candidates-clear", row, col, before });
      return { ok: true };
    }
    return { ok: false };
  }

  return { ok: false };
}

// A press held still on one cell past the hold threshold (see
// boardRender.js's HOLD_THRESHOLD_MS), or Shift+Enter from the keyboard:
// confirms the selected character there, wiping every candidate note they
// had anywhere else on the board. For X/eraser this has no meaning distinct
// from a tap — delegates straight to handleCellTap so an unusually slow
// press on those tools doesn't just do nothing.
//
// `tool` defaults to the live `state.selectedTool`, but gameScreen.js passes
// an explicit one pinned at the moment the press STARTED (via renderBoard's
// onPressStart) — the hold timer can take up to HOLD_THRESHOLD_MS to fire,
// and during that wait something else could reassign state.selectedTool
// (e.g. a hint step auto-selecting a character, triggered by a second,
// unrelated touch elsewhere on the page while this hold is still pending) —
// without pinning, the hold would confirm whatever tool ended up selected by
// the time the timer fires, not the one the player was actually pressing for.
export function handleCellHold(state, grid, row, col, tool = state.selectedTool) {
  if (!tool) return { ok: false };
  if (!isOccupiable(grid, row, col)) return { ok: false, reason: "blocked" };
  if (tool.kind !== "character") return handleCellTap(state, grid, row, col, tool);

  const occupant = occupiedBy(state, row, col);
  const refused = refuseIfReserved(state, row, col, tool.id);
  if (refused && occupant !== tool.id) return refused;
  if (occupant === tool.id) {
    // Holding the cell they're already confirmed in removes them.
    removePlacement(state, tool.id);
    return { ok: true };
  }
  if (occupant) return { ok: false, reason: "cell-occupied" };
  if (rowColUsed(state, grid, row, col, tool.id)) {
    return { ok: false, reason: "row-col-conflict" };
  }
  const before = state.placements.get(tool.id) || null;
  const removedAutoX = takeAutoX(state, tool.id); // stale X's from their old cell, if moving
  const clearedCandidates = clearCandidatesForCharacter(state, tool.id);
  const clearedLineNotes = clearLineNotesForCharacter(state, tool.id);
  state.placements.set(tool.id, { row, col });
  state.xMarks.delete(key(row, col));
  state.candidates.delete(key(row, col));
  const autoXMarks = autoMarkRowCol(state, grid, row, col);
  state.autoXByCharacter.set(tool.id, autoXMarks);
  state.undoStack.push({ type: "place", characterId: tool.id, before, removedAutoX, autoXMarks, clearedCandidates, clearedLineNotes });
  return { ok: true };
}

// Continuation of a drag started by a hold-timer conversion (see
// boardRender.js's convertToDrag): paints (forces on) instead of toggling, so
// dragging back over an already-marked cell doesn't flip it off again.
// Placement never drags — only handleCellHold confirms a character; a
// dragged stroke always means "note" (or X/erase, unchanged from before).
export function handleCellDrag(state, grid, row, col) {
  const tool = state.selectedTool;
  if (!tool) return { ok: false };
  if (!isOccupiable(grid, row, col)) return { ok: false, reason: "blocked" };

  if (tool.kind === "character") {
    if (state.penMode === "place") return { ok: false }; // in «Piazza» mode a drag places nobody
    if (state.penMode === "reserve") {
      // a stroke reserves every cell it crosses (never frees one), and is ONE undo step
      const refused = refuseIfReserved(state, row, col, tool.id);
      if (refused) return refused;
      if (state.reservations.get(key(row, col)) === tool.id) return { ok: true };
      return reserveOne(state, tool.id, row, col, state.stroke);
    }
    if (occupiedBy(state, row, col)) return { ok: false };
    const refused = refuseIfReserved(state, row, col, tool.id);
    if (refused) return refused;
    const k = key(row, col);
    let set = state.candidates.get(k);
    if (set && set.has(tool.id)) return { ok: true };
    if (!set) {
      set = new Set();
      state.candidates.set(k, set);
    }
    set.add(tool.id);
    state.undoStack.push({ type: "candidate", row, col, characterId: tool.id, added: true });
    return { ok: true };
  }

  if (tool.kind === "x") {
    if (occupiedBy(state, row, col)) return { ok: false, reason: "cell-occupied" };
    const k = key(row, col); // a cross goes on a reserved cell too: the reservation stays
    if (!state.xMarks.has(k)) {
      state.xMarks.add(k);
      state.undoStack.push({ type: "mark", row, col });
    }
    return { ok: true };
  }

  if (tool.kind === "erase") {
    // Erasing is already a one-way removal (no toggle), so it's inherently
    // safe to repeat per dragged-over cell — just reuse the tap handler.
    return handleCellTap(state, grid, row, col);
  }

  return { ok: false };
}

// «Metti tutte le note»: each person gets a note on every cell given for them. Who is placed, or already has a note that can be
// seen, is left as they are (a note under a cross or a placed person does not count: nobody sees it). One undo step.
// `domains`: [{ characterId, cells }] -> { ok, people: how many got notes }
export function fillNotes(state, domains) {
  const noted = new Set();
  for (const [k, ids] of state.candidates) {
    const [row, col] = k.split(",").map(Number);
    if (state.xMarks.has(k) || occupiedBy(state, row, col)) continue;
    for (const id of ids) noted.add(id);
  }
  const added = [];
  const people = new Set();
  for (const { characterId, cells } of domains) {
    if (state.placements.has(characterId) || noted.has(characterId)) continue;
    for (const { row, col } of cells) {
      const k = key(row, col);
      if (state.xMarks.has(k) || occupiedBy(state, row, col) || refuseIfReserved(state, row, col, characterId)) continue;
      let set = state.candidates.get(k);
      if (!set) {
        set = new Set();
        state.candidates.set(k, set);
      }
      if (set.has(characterId)) continue;
      set.add(characterId);
      added.push({ k, characterId });
      people.add(characterId);
    }
  }
  if (added.length > 0) state.undoStack.push({ type: "fill-notes", added });
  return { ok: true, people: people.size };
}

// The cells of a room somebody can stand on.
export function roomCells(grid, zoneId) {
  const cells = [];
  for (let row = 0; row < grid.size.rows; row++) {
    for (let col = 0; col < grid.size.cols; col++) {
      if (grid.cells[row][col].zoneId === zoneId && isOccupiable(grid, row, col)) cells.push({ row, col });
    }
  }
  return cells;
}

const notesOn = (state, keys) => keys.map((k) => [k, [...(state.candidates.get(k) ?? [])]]);

function dropNote(state, k, characterId) {
  const set = state.candidates.get(k);
  set?.delete(characterId);
  if (set && set.size === 0) state.candidates.delete(k);
}

// A room kept for a group: the selected character joins it (the first one creates it) or, if already in it, leaves. Who joins
// gets a note on every free cell of the room, and the notes of everybody outside the group are taken off. One undo step.
export function toggleRoomReservation(state, grid, zoneId, tool = state.selectedTool) {
  if (!tool || tool.kind !== "character") return { ok: false };
  const id = tool.id;
  const cells = roomCells(grid, zoneId);
  if (cells.length === 0) return { ok: false };
  const keys = cells.map(({ row, col }) => key(row, col));
  const inside = new Set(keys);
  const room = state.roomReservations.get(zoneId);
  const leaving = !!room?.members.has(id);

  if (!leaving) {
    const own = state.placements.get(id);
    if (own && !inside.has(key(own.row, own.col))) return { ok: false, reason: "placed-elsewhere", by: id };
    if (!room) {
      // creating the group: nobody else may already be in there, nor keep a cell of it
      for (const { row, col } of cells) {
        const occupant = occupiedBy(state, row, col);
        if (occupant && occupant !== id) return { ok: false, reason: "room-occupied", by: occupant };
        const holder = state.reservations.get(key(row, col));
        if (holder && holder !== id) return { ok: false, reason: "reserved", by: holder };
      }
    }
  }

  const lineK = lineKey("room", zoneId);
  const action = {
    type: "room",
    zoneId,
    before: room ? { members: new Set(room.members), cells: new Set(room.cells), added: new Map(room.added) } : null,
    notes: notesOn(state, keys),
    lineBefore: state.lineNotes.has(lineK) ? [...state.lineNotes.get(lineK)] : null,
  };

  if (leaving) {
    room.members.delete(id);
    // the room stays closed to them if others keep it; if it is free again, only the notes the reservation had put go
    for (const k of room.members.size > 0 ? keys : (room.added.get(id) ?? [])) dropNote(state, k, id);
    room.added.delete(id);
    if (room.members.size === 0) state.roomReservations.delete(zoneId);
    else state.lineNotes.get(lineK)?.delete(id);
  } else {
    const next = room ?? { members: new Set(), cells: inside, added: new Map() };
    next.members.add(id);
    state.roomReservations.set(zoneId, next);
    for (const k of keys) for (const other of state.candidates.get(k) ?? []) if (!next.members.has(other)) dropNote(state, k, other);
    const hand = state.lineNotes.get(lineK);
    for (const other of hand ?? []) if (!next.members.has(other)) hand.delete(other);
    if (!state.placements.has(id)) {
      const added = [];
      for (const { row, col } of cells) {
        const k = key(row, col);
        const holder = state.reservations.get(k);
        if (state.xMarks.has(k) || occupiedBy(state, row, col) || (holder && holder !== id)) continue;
        let set = state.candidates.get(k);
        if (!set) {
          set = new Set();
          state.candidates.set(k, set);
        }
        if (set.has(id)) continue;
        set.add(id);
        added.push(k);
      }
      next.added.set(id, added);
    }
  }
  if (state.lineNotes.get(lineK)?.size === 0) state.lineNotes.delete(lineK);
  state.undoStack.push(action);
  return { ok: true, joined: !leaving };
}

// What the rooms panel lists, room by room: the free cells (see freeCounts; `only` narrows them) and who has to do with the
// room. `status`: "placed" (they are there), "certain" (all their notes are in it), "possible" (some are); `manual`: a note
// put on the room by hand. -> Map zoneId -> { free, people: [{ characterId, status, manual }] }
export function roomSummaries(state, grid, only = null) {
  const taken = lineTracker(grid, [...state.placements.values()]);
  const rooms = new Map(grid.zones.map((zone) => [zone.id, { free: 0, found: new Map() }]));
  const noteRooms = new Map(); // characterId -> Set<zoneId>
  const zoneOf = (row, col) => grid.cells[row]?.[col]?.zoneId;
  for (let row = 0; row < grid.size.rows; row++) {
    for (let col = 0; col < grid.size.cols; col++) {
      const room = rooms.get(zoneOf(row, col));
      if (!room || !isOccupiable(grid, row, col)) continue;
      const k = key(row, col);
      if (!taken.has(row, col) && !state.xMarks.has(k) && (!only || only.has(k))) room.free++;
      // under a cross or a placed person the notes are kept but not shown: they do not count
      if (state.xMarks.has(k) || occupiedBy(state, row, col)) continue;
      for (const id of state.candidates.get(k) ?? []) {
        if (state.placements.has(id)) continue;
        if (!noteRooms.has(id)) noteRooms.set(id, new Set());
        noteRooms.get(id).add(zoneOf(row, col));
      }
    }
  }
  for (const [id, zones] of noteRooms) {
    for (const zoneId of zones) rooms.get(zoneId).found.set(id, { status: zones.size === 1 ? "certain" : "possible", manual: false });
  }
  for (const [zoneId, room] of rooms) {
    for (const id of state.lineNotes.get(lineKey("room", zoneId)) ?? []) {
      if (state.placements.has(id)) continue;
      room.found.set(id, { status: room.found.get(id)?.status ?? "possible", manual: true });
    }
  }
  for (const [id, { row, col }] of state.placements) rooms.get(zoneOf(row, col))?.found.set(id, { status: "placed", manual: false });
  return new Map(
    [...rooms].map(([zoneId, { free, found }]) => [
      zoneId,
      { free, people: [...found].map(([characterId, entry]) => ({ characterId, ...entry })) },
    ])
  );
}

export function undo(state) {
  const action = state.undoStack.pop();
  if (!action) return;
  if (action.type === "place") {
    if (action.before) state.placements.set(action.characterId, action.before);
    else state.placements.delete(action.characterId);
    // Undo this placement/move: retract the X's it added...
    for (const { row, col } of action.autoXMarks || []) state.xMarks.delete(key(row, col));
    // ...and restore whatever X's it had retracted from the character's
    // previous cell, if this was a move rather than a fresh placement.
    for (const { row, col } of action.removedAutoX || []) state.xMarks.add(key(row, col));
    if (action.before) state.autoXByCharacter.set(action.characterId, action.removedAutoX || []);
    else state.autoXByCharacter.delete(action.characterId);
    // Restore this character's notes that were wiped when this placement was
    // made (see clearCandidatesForCharacter in handleCellHold) — precise,
    // cell-by-cell restoration, mirroring the autoX undo above.
    for (const k of action.clearedCandidates || []) {
      let set = state.candidates.get(k);
      if (!set) {
        set = new Set();
        state.candidates.set(k, set);
      }
      set.add(action.characterId);
    }
    for (const k of action.clearedLineNotes || []) {
      let set = state.lineNotes.get(k);
      if (!set) {
        set = new Set();
        state.lineNotes.set(k, set);
      }
      set.add(action.characterId);
    }
  } else if (action.type === "remove") {
    state.placements.set(action.characterId, action.before);
    for (const { row, col } of action.removedAutoX || []) state.xMarks.add(key(row, col));
    state.autoXByCharacter.set(action.characterId, action.removedAutoX || []);
  } else if (action.type === "mark") {
    state.xMarks.delete(key(action.row, action.col));
  } else if (action.type === "unmark") {
    state.xMarks.add(key(action.row, action.col));
  } else if (action.type === "candidate") {
    const k = key(action.row, action.col);
    let set = state.candidates.get(k);
    if (action.added) {
      if (set) {
        set.delete(action.characterId);
        if (set.size === 0) state.candidates.delete(k);
      }
    } else {
      if (!set) {
        set = new Set();
        state.candidates.set(k, set);
      }
      set.add(action.characterId);
    }
  } else if (action.type === "fill-notes") {
    for (const { k, characterId } of action.added) {
      const set = state.candidates.get(k);
      set?.delete(characterId);
      if (set && set.size === 0) state.candidates.delete(k);
    }
  } else if (action.type === "candidates-clear") {
    state.candidates.set(key(action.row, action.col), new Set(action.before));
  } else if (action.type === "lineNote") {
    let set = state.lineNotes.get(action.key);
    if (action.added) {
      if (set) {
        set.delete(action.characterId);
        if (set.size === 0) state.lineNotes.delete(action.key);
      }
    } else {
      if (!set) {
        set = new Set();
        state.lineNotes.set(action.key, set);
      }
      set.add(action.characterId);
    }
  } else if (action.type === "lineNotes-clear") {
    state.lineNotes.set(action.key, new Set(action.before));
  } else if (action.type === "reserve") {
    for (const k of action.cells) state.reservations.delete(k);
    if (action.lineKey) state.reservedLines.delete(action.lineKey);
    for (const k of action.addedNotes) {
      const set = state.candidates.get(k);
      set?.delete(action.characterId);
      if (set && set.size === 0) state.candidates.delete(k);
    }
    for (const { k, ids } of action.removedNotes) {
      let set = state.candidates.get(k);
      if (!set) {
        set = new Set();
        state.candidates.set(k, set);
      }
      for (const id of ids) set.add(id);
    }
  } else if (action.type === "room") {
    if (action.before) state.roomReservations.set(action.zoneId, action.before);
    else state.roomReservations.delete(action.zoneId);
    for (const [k, ids] of action.notes) {
      if (ids.length > 0) state.candidates.set(k, new Set(ids));
      else state.candidates.delete(k);
    }
    if (action.lineBefore) state.lineNotes.set(lineKey("room", action.zoneId), new Set(action.lineBefore));
    else state.lineNotes.delete(lineKey("room", action.zoneId));
  } else if (action.type === "unreserve") {
    for (const k of action.cells) state.reservations.set(k, action.characterId);
    if (action.lineKey) state.reservedLines.set(action.lineKey, action.characterId);
  }
}

export function clearAll(state) {
  state.placements.clear();
  state.xMarks.clear();
  state.candidates.clear();
  state.lineNotes.clear();
  state.reservations.clear();
  state.reservedLines.clear();
  state.roomReservations.clear();
  state.autoXByCharacter.clear();
  state.undoStack = [];
  // hintsUsed is deliberately NOT reset here: "pulisci tutto" wipes the
  // board, not the player's memory of what a hint already revealed —
  // resetting it would let someone hint once, clear everything, then refill
  // from memory and still qualify for "solved senza indizi".
}

// Who has a note in each row and column, for the summary beside the board: "row:N" / "col:N" -> [{ characterId, certain }].
// `certain`: every note of that person is on that line, so (by the notes) they are there. Who is placed is left out.
export function lineSummaries(state) {
  const lines = new Map();
  const byCharacter = new Map(); // id -> { row: Set, col: Set }
  for (const [cell, ids] of state.candidates) {
    const [row, col] = cell.split(",").map(Number);
    // under a cross or a placed person the notes are kept but not shown: they do not count
    if (state.xMarks.has(cell) || occupiedBy(state, row, col)) continue;
    for (const id of ids) {
      if (state.placements.has(id)) continue;
      if (!byCharacter.has(id)) byCharacter.set(id, { row: new Set(), col: new Set() });
      byCharacter.get(id).row.add(row);
      byCharacter.get(id).col.add(col);
    }
  }
  for (const [characterId, found] of byCharacter) {
    for (const kind of ["row", "col"]) {
      for (const index of found[kind]) {
        const k = lineKey(kind, index);
        if (!lines.has(k)) lines.set(k, []);
        lines.get(k).push({ characterId, certain: found[kind].size === 1 });
      }
    }
  }
  return lines;
}
