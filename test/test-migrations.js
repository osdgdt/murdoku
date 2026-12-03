import { migratePuzzle, CURRENT_SCHEMA_VERSION } from "../src/model/migrations.js";
import { narrowClue } from "../src/model/clueUpgrade.js";
import { validatePuzzleShape, createPuzzle } from "../src/model/puzzle.js";
import * as store from "../src/storage/puzzleStore.js";
import { readJson, writeRaw, StorageFullError, useBackendForTests } from "../src/storage/storage.js";
import { isOccupiable } from "../src/model/grid.js";
import { assert, assertEqual } from "./assert.js";

export const tests = [
  {
    name: "migratePuzzle porta un documento senza schemaVersion alla versione corrente riempiendo i campi mancanti",
    fn: () => {
      const legacy = {
        id: "p1",
        title: "Vecchio",
        grid: { size: { rows: 3, cols: 3 }, cells: [], zones: [{ id: "z1", name: "A", color: "#fff" }], objects: [] },
        characters: [{ id: "c1", name: "X", isVictim: true }],
        clues: [],
        solution: { placements: [] },
      };
      migratePuzzle(legacy);
      assertEqual(legacy.schemaVersion, CURRENT_SCHEMA_VERSION);
      assertEqual(legacy.difficulty, "");
      assertEqual(legacy.manualHints.length, 0);
      assertEqual(legacy.characters[0].gender, null);
      assertEqual(legacy.grid.zones[0].textureId, "hatch");
    },
  },
  {
    name: "migratePuzzle è idempotente e non sovrascrive campi già presenti",
    fn: () => {
      const p = createPuzzle("Nuovo");
      p.difficulty = "hard";
      const before = JSON.stringify(p);
      migratePuzzle(p);
      migratePuzzle(p);
      assertEqual(JSON.stringify(p), before);
    },
  },
  {
    name: "migratePuzzle: una vecchia porta a tutta cella passa sul lato Nord e libera la cella; è idempotente",
    fn: () => {
      const puzzle = createPuzzle("Vecchia porta");
      puzzle.schemaVersion = 2;
      const g = puzzle.grid;
      g.objects.push({ id: "objDoor", typeId: "door", row: 1, col: 2 });
      g.cells[1][2].objectId = "objDoor";
      g.objects.push({ id: "objTable", typeId: "table", row: 0, col: 2 });
      g.cells[0][2].objectId = "objTable";
      migratePuzzle(puzzle);
      assertEqual(puzzle.schemaVersion, CURRENT_SCHEMA_VERSION);
      const door = g.objects.find((o) => o.id === "objDoor");
      assertEqual(door.side, "N");
      assertEqual(g.cells[1][2].objectId, null);
      assert(isOccupiable(g, 1, 2), "la cella della vecchia porta ora è libera");
      assertEqual(g.objects.find((o) => o.id === "objTable").side, undefined, "i mobili non si toccano");
      assertEqual(g.cells[0][2].objectId, "objTable");
      const before = JSON.stringify(puzzle);
      migratePuzzle(puzzle);
      assertEqual(JSON.stringify(puzzle), before, "seconda migrazione = nessun cambiamento");
    },
  },
  {
    name: "migratePuzzle: una porta che ha già un lato non viene toccata; input malformato non lancia",
    fn: () => {
      const puzzle = createPuzzle("Porta con lato");
      puzzle.schemaVersion = 2;
      puzzle.grid.objects.push({ id: "objDoor", typeId: "door", row: 0, col: 0, side: "E" });
      migratePuzzle(puzzle);
      assertEqual(puzzle.grid.objects[0].side, "E");
      assertEqual(migratePuzzle(null), null);
      migratePuzzle({ schemaVersion: 2, grid: { objects: "no", cells: [] } });
    },
  },
  {
    name: "un puzzle di una versione futura viene rifiutato dalla validazione, non migrato",
    fn: () => {
      const p = createPuzzle("Futuro");
      p.schemaVersion = CURRENT_SCHEMA_VERSION + 1;
      migratePuzzle(p);
      assertEqual(p.schemaVersion, CURRENT_SCHEMA_VERSION + 1);
      assert(!validatePuzzleShape(p).valid);
    },
  },
  {
    name: "puzzleStore.get migra al volo un documento salvato nel vecchio formato",
    fn: () => {
      writeRaw("murdoku:puzzle:old1", JSON.stringify({ id: "old1", title: "Vecchio", characters: [], clues: [] }));
      const p = store.get("old1");
      assertEqual(p.schemaVersion, CURRENT_SCHEMA_VERSION);
      assertEqual(p.manualHints.length, 0);
    },
  },
  {
    name: "readJson restituisce il fallback su JSON corrotto invece di lanciare",
    fn: () => {
      writeRaw("murdoku:test", "{non json");
      assertEqual(readJson("murdoku:test", "fb"), "fb");
    },
  },
  {
    name: "writeRaw lancia StorageFullError quando lo storage rifiuta la scrittura",
    fn: () => {
      useBackendForTests({
        setItem() {
          throw new Error("QuotaExceededError");
        },
        getItem() {
          return null;
        },
        removeItem() {},
      });
      try {
        let thrown = null;
        try {
          writeRaw("k", "v");
        } catch (e) {
          thrown = e;
        }
        assert(thrown instanceof StorageFullError, "atteso StorageFullError");
      } finally {
        useBackendForTests(null);
      }
    },
  },
  {
    name: "migratePuzzle 5→6: rowOrColWith, sameRoomAs e inRowOrColWithAny diventano sharesWith (anche annidati)",
    fn: () => {
      const doc = {
        schemaVersion: 5,
        characters: [],
        clues: [
          { id: "1", type: "rowOrColWith", characterId: "a", params: { axis: "col", targetId: "b" } },
          { id: "2", type: "sameRoomAs", characterId: "a", negate: true, params: { targetId: "b" } },
          { id: "3", type: "inRowOrColWithAny", characterId: "a", params: { axis: "row", targetIds: ["b", "c", "objtype:chair"] } },
          {
            id: "4",
            type: "orClue",
            characterId: "a",
            params: { a: { type: "sameRoomAs", params: { targetId: "b" } }, b: { type: "adjacent", params: { targetId: "c" } } },
          },
        ],
      };
      migratePuzzle(doc);
      const by = Object.fromEntries(doc.clues.map((c) => [c.id, c]));
      assertEqual(JSON.stringify(by["1"].params), JSON.stringify({ axis: "col", targetId: "b", where: "anywhere" }));
      assertEqual(by["1"].type, "sharesWith");
      assertEqual(by["2"].params.axis, "room");
      assert(by["2"].negate === true, "la negazione resta");
      assertEqual(by["3"].type, "orClue");
      assertEqual(by["3"].params.a.params.targetId, "b");
      assertEqual(by["3"].params.b.type, "orClue");
      assertEqual(by["3"].params.b.params.b.params.targetId, "objtype:chair");
      assertEqual(by["4"].params.a.type, "sharesWith");
      assertEqual(by["4"].params.a.params.axis, "room");
    },
  },
  {
    name: "migratePuzzle 6→7: i conteggi «nessuno / esattamente una persona» diventano peopleIn e peopleNear (anche annidati)",
    fn: () => {
      const doc = {
        schemaVersion: 6,
        characters: [],
        clues: [
          { id: "1", type: "noOneInRoom", characterId: null, negate: true, params: { zoneId: "z1" } },
          { id: "2", type: "exactlyOneInRoom", characterId: null, params: { zoneId: "z2" } },
          { id: "3", type: "noOneInRowOrCol", characterId: null, params: { axis: "col", index: 3 } },
          { id: "4", type: "noOneNear", characterId: null, params: { targetId: "o1" } },
          { id: "5", type: "exactlyOneNear", characterId: null, params: { targetId: "o2" } },
          {
            id: "6",
            type: "orGeneral",
            characterId: null,
            params: { a: { type: "noOneInRoom", params: { zoneId: "z1" } }, b: { type: "noOneNear", params: { targetId: "o1" } } },
          },
        ],
      };
      migratePuzzle(doc);
      // peopleIn is now an internal form of «Quante persone…» (16 -> 17): the clue says it in its form
      assertEqual(doc.clues[0].type, "peopleCount");
      const by = Object.fromEntries(doc.clues.map((c) => [c.id, narrowClue(c)]));
      assertEqual(JSON.stringify(by["1"].params), JSON.stringify({ axis: "room", zoneId: "z1", count: 0 }));
      assert(by["1"].negate === true && by["1"].type === "peopleIn", "la negazione resta");
      assertEqual(by["2"].params.count, 1);
      assertEqual(JSON.stringify(by["3"].params), JSON.stringify({ axis: "col", index: 3, count: 0 }));
      assertEqual(by["4"].type, "peopleNear");
      assertEqual(JSON.stringify(by["4"].params), JSON.stringify({ count: 0, targetId: "o1", together: "any" }));
      assertEqual(by["5"].params.count, 1);
      assertEqual(narrowClue(by["6"].params.a).type, "peopleIn");
      assertEqual(by["6"].params.b.type, "peopleNear");
    },
  },
  {
    name: "migratePuzzle 7→8: andClue e andGeneral diventano orClue e orGeneral con joiner «and» (anche annidati)",
    fn: () => {
      const side = { type: "inCorner", params: {} };
      const doc = {
        schemaVersion: 7,
        characters: [],
        clues: [
          { id: "1", type: "andClue", characterId: "a", negate: true, params: { a: side, b: side } },
          { id: "2", type: "andGeneral", characterId: null, params: { a: side, b: side } },
          { id: "3", type: "orClue", characterId: "a", params: { a: { type: "andClue", params: { a: side, b: side } }, b: side } },
        ],
      };
      migratePuzzle(doc);
      const by = Object.fromEntries(doc.clues.map((c) => [c.id, c]));
      assertEqual(by["1"].type, "orClue");
      assertEqual(by["1"].params.joiner, "and");
      assert(by["1"].negate === true, "la negazione resta");
      assertEqual(by["2"].type, "orGeneral");
      assertEqual(by["2"].params.joiner, "and");
      assertEqual(by["3"].params.joiner, undefined);
      assertEqual(by["3"].params.a.type, "orClue");
      assertEqual(by["3"].params.a.params.joiner, "and");
    },
  },
  {
    name: "migratePuzzle 8→9: notSharesWith diventa sharesWith con relation «notSame» (anche annidato)",
    fn: () => {
      const side = { type: "notSharesWith", params: { axis: "row", targetId: "x", where: "anywhere" } };
      const doc = {
        schemaVersion: 8,
        characters: [],
        clues: [
          { id: "1", type: "notSharesWith", characterId: "a", negate: true, params: { axis: "col", targetId: "x", where: "ownRoom" } },
          { id: "2", type: "sharesWith", characterId: "a", params: { axis: "col", targetId: "x", where: "anywhere" } },
          { id: "3", type: "orClue", characterId: "a", params: { a: side, b: side } },
        ],
      };
      migratePuzzle(doc);
      const by = Object.fromEntries(doc.clues.map((c) => [c.id, c]));
      assertEqual(by["1"].type, "sharesWith");
      assertEqual(by["1"].params.relation, "notSame");
      assert(by["1"].negate === true, "la negazione resta");
      assertEqual(by["2"].params.relation, undefined);
      assertEqual(by["3"].params.a.type, "sharesWith");
      assertEqual(by["3"].params.b.params.relation, "notSame");
    },
  },
];
