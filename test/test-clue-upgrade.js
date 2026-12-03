// The clue types merged into more general ones (clueUpgrade.js, schema 15 -> 16): an old clue becomes the new one (also inside a
// combination, «uno fra queste persone» and «più condizioni»), the migration does it once and for all, and a merged clue is built
// by the very logic of the old type, with the same parameters (so the solver reasons on it step by step as before).
import { upgradeClueSpec, currentClue, narrowClue, MERGED_TYPES } from "../src/model/clueUpgrade.js";
import { migratePuzzle, CURRENT_SCHEMA_VERSION } from "../src/model/migrations.js";
import { CLUE_TYPES, describeClue } from "../src/model/clueTypes.js";
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { assert, assertEqual } from "./assert.js";

const copy = (x) => JSON.parse(JSON.stringify(x));
const sorted = (params) => JSON.stringify(Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))));

// One old clue of every merged type, and what it becomes.
const CASES = [
  [
    { type: "inRooms", params: { zoneIds: ["z1", "z2"], count: 1 } },
    { type: "inRoom", params: { zoneId: ["z1", "z2"], count: 1 } },
  ],
  [
    { type: "inRooms", params: { zoneIds: ["z1"] } },
    { type: "inRoom", params: { zoneId: "z1" } },
  ],
  [
    { type: "inRoomCorner", params: {} },
    { type: "inCorner", params: { scope: "room" } },
  ],
  [
    { type: "seated", params: {} },
    { type: "onObjectType", params: { objectTypeId: "anySeat" } },
  ],
  [
    { type: "sameDiagonal", params: { targetId: "b" } },
    { type: "diagonal", params: { targetId: "b", reach: "any" } },
  ],
  [
    { type: "rowOrColParity", params: { axis: "col", parity: "odd" } },
    { type: "inRowOrCol", params: { axis: "col", parity: "odd" } },
  ],
  [
    { type: "someoneAtDirectionDistance", params: { direction: "east", distance: 2, property: "male" } },
    { type: "someoneAtOffset", params: { property: "male", rowDirection: "", rows: null, colDirection: "east", cols: 2 } },
  ],
  [
    { type: "someoneAtDirectionDistance", params: { direction: "north" } },
    { type: "someoneAtOffset", params: { rowDirection: "north", rows: null, colDirection: "", cols: null } },
  ],
  [
    { type: "sameFloor", params: { targetId: ["b", "c"] } },
    { type: "sharesWith", params: { relation: "same", axis: "floor", targetId: ["b", "c"] } },
  ],
  [
    { type: "objectInRoom", params: { objectTypeId: "table" } },
    { type: "sharesWith", params: { relation: "same", axis: "room", targetId: "objtype:table" } },
  ],
  [
    { type: "objectInRoom", params: { objectTypeId: ["table", "plant"] } },
    { type: "sharesWith", params: { relation: "same", axis: "room", targetId: ["objtype:table", "objtype:plant"] } },
  ],
];

// 4×4: «Nord» (rows 0-1) and «Sud» (rows 2-3); a table in (0,3), a chair in (1,0). Four people.
function scene() {
  const puzzle = createPuzzle("Fusioni");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const north = addZone(puzzle.grid, "Nord", "#cfe");
  const south = addZone(puzzle.grid, "Sud", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? north : south).id);
  placeObject(puzzle.grid, "table", 0, 3);
  placeObject(puzzle.grid, "chair", 1, 0);
  const people = ["A", "B", "C", "D"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 3));
  people.forEach((p, i) => (p.gender = i % 2 ? "male" : "female"));
  return { puzzle, people, north, south };
}

export const tests = [
  {
    name: "fusioni: ogni tipo vecchio diventa quello nuovo, e nessun tipo vecchio esiste più",
    fn: () => {
      for (const [old, expected] of CASES) {
        const spec = upgradeClueSpec(copy(old));
        assertEqual(spec.type, expected.type, old.type);
        assertEqual(JSON.stringify(spec.params), JSON.stringify(expected.params), old.type);
        assert(spec.type in CLUE_TYPES, `${spec.type} esiste`);
      }
      for (const id of MERGED_TYPES) assert(!(id in CLUE_TYPES), `${id} non è più un tipo`);
    },
  },
  {
    name: "fusioni: anche dentro «oppure», «uno fra queste persone» e «più condizioni»; e due volte non cambia niente",
    fn: () => {
      const clue = {
        type: "orClue",
        params: {
          a: { type: "seated", params: {} },
          b: {
            type: "someoneInRoomWithProperty",
            params: {
              property: "several",
              conditions: [{ type: "hasProperty", params: { property: "female" } }],
            },
          },
        },
      };
      clue.params.b.params.conditions.push({ type: "someoneOfSet", params: { customClue: { type: "sameDiagonal", params: {} } } });
      const once = upgradeClueSpec(copy(clue));
      assertEqual(once.params.a.type, "onObjectType");
      assertEqual(once.params.b.params.conditions[1].params.customClue.type, "diagonal");
      assertEqual(JSON.stringify(upgradeClueSpec(copy(once))), JSON.stringify(once), "idempotente");
      // currentClue: a copy when something changes, the same object otherwise
      assert(currentClue(clue) !== clue && clue.params.a.type === "seated", "l'originale resta com'è");
      assert(currentClue(once) === once);
    },
  },
  {
    name: "fusioni: la migrazione 15 -> 16 riscrive gli indizi di un documento vecchio",
    fn: () => {
      const doc = {
        schemaVersion: 15,
        clues: CASES.map(([old], i) => ({ id: `c${i}`, characterId: "a", negate: i % 2 === 1, ...copy(old) })),
      };
      migratePuzzle(doc);
      assertEqual(doc.schemaVersion, CURRENT_SCHEMA_VERSION);
      assert(CURRENT_SCHEMA_VERSION >= 16);
      doc.clues.forEach((clue, i) => {
        assertEqual(clue.type, CASES[i][1].type);
        assertEqual(clue.negate, i % 2 === 1, "il «no» resta");
      });
    },
  },
  {
    name: "fusioni: un indizio fuso usa la logica del tipo di prima, con gli stessi parametri (andata e ritorno)",
    fn: () => {
      for (const [old] of CASES) {
        const back = narrowClue(upgradeClueSpec(copy(old)));
        // one room and no count: simply «in the room» (the same truth, and the same logic as before for a single room)
        if (old.type === "inRooms" && old.params.zoneIds.length === 1 && !old.params.count) {
          assertEqual(back.type, "inRoom");
          continue;
        }
        assertEqual(back.type, old.type, old.type);
        assertEqual(sorted(back.params), sorted(old.params), old.type);
      }
      // the general forms stay as they are
      for (const clue of [
        { type: "inRoom", params: { zoneId: "z1" } },
        { type: "diagonal", params: { targetId: "b" } },
        { type: "inCorner", params: {} },
        { type: "inRowOrCol", params: { axis: "row", index: 2 } },
        { type: "onObjectType", params: { objectTypeId: "carpet" } },
        { type: "sharesWith", params: { relation: "same", axis: "row", targetId: "b" } },
        { type: "someoneAtOffset", params: { rowDirection: "north", rows: 1, colDirection: "west", cols: 1 } },
      ])
        assert(narrowClue(clue) === clue, clue.type);
    },
  },
  {
    name: "fusioni: frasi, verità e dipendenze di un indizio vecchio e di quello nuovo coincidono",
    fn: () => {
      const { puzzle, people, north, south } = scene();
      const [a, b, c] = people;
      const olds = [
        { type: "inRooms", params: { zoneIds: [north.id, south.id], count: 2 } },
        { type: "inRooms", params: { zoneIds: [south.id] } },
        { type: "inRoomCorner", params: {} },
        { type: "seated", params: {} },
        { type: "sameDiagonal", params: { targetId: b.id } },
        { type: "rowOrColParity", params: { axis: "row", parity: "even" } },
        { type: "someoneAtDirectionDistance", params: { direction: "south", distance: 1, property: "male" } },
        { type: "objectInRoom", params: { objectTypeId: "table" } },
      ];
      const layouts = [
        [
          [a, 1, 0],
          [b, 2, 1],
          [c, 3, 3],
        ],
        [
          [a, 0, 0],
          [b, 3, 3],
        ],
        [
          [a, 2, 2],
          [b, 0, 0],
          [c, 1, 3],
        ],
      ];
      for (const old of olds) {
        for (const negate of [false, true]) {
          const before = { id: "x", characterId: a.id, negate, ...copy(old) };
          const after = upgradeClueSpec(copy(before));
          assertEqual(describeClue(after, puzzle), describeClue(before, puzzle), old.type);
          assert(!/incompleto|sconosciuto/i.test(describeClue(after, puzzle)), `${old.type}: ${describeClue(after, puzzle)}`);
          for (const layout of layouts) {
            const pm = new Map(layout.map(([p, row, col]) => [p.id, { row, col }]));
            for (const complete of [false, true])
              assertEqual(buildPredicate(after, puzzle)(pm, complete), buildPredicate(before, puzzle)(pm, complete), old.type);
          }
          assertEqual(JSON.stringify(dependenciesOf(after, puzzle)), JSON.stringify(dependenciesOf(before, puzzle)), old.type);
        }
      }
      // «in quelle stanze ci sono N persone» guarda tutti: non è un indizio «locale»
      assertEqual(dependenciesOf({ characterId: a.id, type: "inRoom", params: { zoneId: north.id, count: 1 } }, puzzle).all, true);
      assertEqual(dependenciesOf({ characterId: a.id, type: "inRoom", params: { zoneId: north.id } }, puzzle).all, undefined);
    },
  },
  {
    name: "fusioni: le frasi delle opzioni nuove",
    fn: () => {
      const { puzzle, people, north, south } = scene();
      const [a, b] = people;
      const say = (type, params, negate = false) => describeClue({ id: "x", characterId: a.id, type, params, negate }, puzzle);
      assertEqual(say("inRoom", { zoneId: [north.id, south.id] }), 'È in una delle stanze "Nord", "Sud".');
      assertEqual(say("inRoom", { zoneId: north.id, count: 1 }), 'Nelle stanze "Nord" c\'è solo lui.');
      assertEqual(say("inCorner", { scope: "room" }), "Si trova in un angolo della sua stanza.");
      assertEqual(say("inCorner", {}), "Si trova in un angolo della mappa.");
      assertEqual(say("onObjectType", { objectTypeId: "anySeat" }), "È seduto/a.");
      assertEqual(say("diagonal", { targetId: b.id, reach: "any" }), "È sulla stessa diagonale di B.");
      assertEqual(say("inRowOrCol", { axis: "row", parity: "even" }).startsWith("Si trova in una riga pari"), true);
      assertEqual(say("sharesWith", { relation: "same", axis: "floor", targetId: b.id }), "È allo stesso piano di B.");
      assertEqual(
        say("sharesWith", { relation: "same", axis: "room", targetId: "objtype:table" }, true),
        "Nella sua stanza non c'è un tavolo."
      );
    },
  },
];
