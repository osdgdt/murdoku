// serializeBoardState() (board.js) produces arrays-of-pairs (Map.entries()
// shape) for placements/candidates/autoXByCharacter — Firestore rejects
// nested arrays outright. Converted to arrays-of-objects here, on the way
// in/out, so board.js itself never needs to know Firestore exists.
// NOTE: this is a strict field allowlist, not a shallow passthrough — a new
// scalar field added to serializeBoardState()'s output (e.g. hintsUsed)
// still has to be listed here explicitly in both directions, or it's
// silently dropped before ever reaching Firestore.
//
// Pure, Firebase-free on purpose (unlike progressStore.js, which imports the
// Firebase SDK at module scope) — this is what lets these two functions be
// unit-tested (test/test-progress-codec.js) without making that the first
// Firebase-touching import anywhere in the test suite. Same pure/orchestration
// split this codebase already uses for achievementsStore.js (pure) vs.
// achievementsSyncStore.js (Firebase).
export function toFirestoreSafe(serialized) {
  return {
    placements: serialized.placements.map(([charId, pos]) => ({ charId, row: pos.row, col: pos.col })),
    xMarks: serialized.xMarks,
    candidates: serialized.candidates.map(([key, ids]) => ({ key, ids })),
    lineNotes: (serialized.lineNotes || []).map(([key, ids]) => ({ key, ids })),
    autoXByCharacter: serialized.autoXByCharacter.map(([charId, cells]) => ({ charId, cells })),
    reservations: (serialized.reservations || []).map(([key, charId]) => ({ key, charId })),
    reservedLines: (serialized.reservedLines || []).map(([key, charId]) => ({ key, charId })),
    roomReservations: (serialized.roomReservations || []).map(([zoneId, { members, cells, added }]) => ({
      zoneId,
      members,
      cells,
      added: added.map(([charId, keys]) => ({ charId, keys })),
    })),
    hintsUsed: serialized.hintsUsed,
    activeSeconds: serialized.activeSeconds || 0,
    checks: serialized.checks || 0,
  };
}

// Inverse of toFirestoreSafe — output matches exactly what
// deserializeBoardState() (board.js, unmodified) already expects.
export function fromFirestoreSafe(saved) {
  if (!saved) return undefined;
  return {
    placements: (saved.placements || []).map((p) => [p.charId, { row: p.row, col: p.col }]),
    xMarks: saved.xMarks || [],
    candidates: (saved.candidates || []).map((c) => [c.key, c.ids]),
    lineNotes: (saved.lineNotes || []).map((c) => [c.key, c.ids]),
    autoXByCharacter: (saved.autoXByCharacter || []).map((a) => [a.charId, a.cells]),
    reservations: (saved.reservations || []).map((r) => [r.key, r.charId]),
    reservedLines: (saved.reservedLines || []).map((r) => [r.key, r.charId]),
    roomReservations: (saved.roomReservations || []).map((r) => [
      r.zoneId,
      { members: r.members, cells: r.cells, added: (r.added || []).map((a) => [a.charId, a.keys]) },
    ]),
    hintsUsed: typeof saved.hintsUsed === "number" ? saved.hintsUsed : 0,
    activeSeconds: typeof saved.activeSeconds === "number" ? saved.activeSeconds : 0,
    checks: typeof saved.checks === "number" ? saved.checks : 0,
  };
}
