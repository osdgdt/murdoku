import { toFirestoreSafe, fromFirestoreSafe } from "../src/campaign/progressCodec.js";
import { assert, assertEqual } from "./assert.js";

export const tests = [
  {
    name: "toFirestoreSafe/fromFirestoreSafe fanno un round-trip fedele di uno stato tavola serializzato",
    fn: () => {
      const serialized = {
        placements: [
          ["char_1", { row: 0, col: 1 }],
          ["char_2", { row: 2, col: 0 }],
        ],
        xMarks: ["0,0", "1,1"],
        candidates: [["1,2", ["char_1", "char_2"]]],
        lineNotes: [
          ["row:1", ["char_1"]],
          ["col:0", ["char_1", "char_2"]],
        ],
        autoXByCharacter: [["char_1", [{ row: 0, col: 2 }]]],
        reservations: [
          ["1,1", "char_2"],
          ["1,2", "char_2"],
        ],
        reservedLines: [["row:1", "char_2"]],
        roomReservations: [],
        hintsUsed: 3,
        activeSeconds: 125,
        checks: 2,
      };
      const safe = toFirestoreSafe(serialized);
      assert(
        safe.placements.every((p) => !Array.isArray(p)),
        "placements non deve contenere array annidati"
      );
      assert(
        safe.candidates.every((c) => !Array.isArray(c)),
        "candidates non deve contenere array annidati"
      );
      assert(
        safe.lineNotes.every((c) => !Array.isArray(c)),
        "lineNotes non deve contenere array annidati"
      );
      assert(
        safe.autoXByCharacter.every((a) => !Array.isArray(a)),
        "autoXByCharacter non deve contenere array annidati"
      );
      assert(
        safe.reservations.every((r) => !Array.isArray(r)) && safe.reservedLines.every((r) => !Array.isArray(r)),
        "le riserve non devono contenere array annidati"
      );
      assertEqual(
        JSON.stringify(fromFirestoreSafe(safe)),
        JSON.stringify(serialized),
        "il round-trip deve riprodurre esattamente lo stato di partenza"
      );
    },
  },
  {
    name: "fromFirestoreSafe restituisce undefined per un valore assente (nessun progresso salvato)",
    fn: () => {
      assertEqual(fromFirestoreSafe(null), undefined);
      assertEqual(fromFirestoreSafe(undefined), undefined);
    },
  },
  {
    name: "fromFirestoreSafe torna a hintsUsed 0 per un salvataggio precedente a questo campo",
    fn: () => {
      const saved = { placements: [], xMarks: [], candidates: [], autoXByCharacter: [] }; // niente hintsUsed
      assertEqual(fromFirestoreSafe(saved).hintsUsed, 0);
    },
  },
  {
    name: "le riserve di stanza tornano identiche e senza liste annidate",
    fn: () => {
      const serialized = {
        placements: [],
        xMarks: [],
        candidates: [],
        autoXByCharacter: [],
        roomReservations: [["z", { members: ["a"], cells: ["0,0", "0,1"], added: [["a", ["0,0"]]] }]],
      };
      const safe = toFirestoreSafe(serialized);
      const nested = (value) =>
        Array.isArray(value)
          ? value.some((v) => Array.isArray(v) || nested(v))
          : !!value && typeof value === "object" && Object.values(value).some(nested);
      assert(!nested(safe), "Firestore rifiuta le liste annidate");
      assertEqual(JSON.stringify(fromFirestoreSafe(safe).roomReservations), JSON.stringify(serialized.roomReservations));
    },
  },
];
