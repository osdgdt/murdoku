// The clue types merged into more general ones (clueUpgrade.js, schema 15 -> 16): an old clue becomes the new one (also inside a
// combination, «uno fra queste persone» and «più condizioni»), the migration does it once and for all, and a merged clue is built
// by the very logic of the old type, with the same parameters (so the solver reasons on it step by step as before).
import { upgradeClueSpec, currentClue, narrowClue, MERGED_TYPES, INTERNAL_FORMS } from "../src/model/clueUpgrade.js";
import { migratePuzzle, CURRENT_SCHEMA_VERSION } from "../src/model/migrations.js";
import { CLUE_TYPES, describeClue, characterClueTypeIds, genericClueTypeIds } from "../src/model/clueTypes.js";
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { suggestClues } from "../src/solver/suggestions.js";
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
  {
    name: "fusioni 16 -> 17: i sette «nella sua stanza…» e i tre «quante persone…» diventano inOwnRoom e peopleCount",
    fn: () => {
      const up = (type, params) => upgradeClueSpec({ type, params: copy(params) });
      const expect = (type, params, newType, newParams) => {
        const spec = up(type, params);
        assertEqual(spec.type, newType, type);
        assertEqual(sorted(spec.params), sorted(newParams), type);
      };
      expect("aloneInRoom", {}, "inOwnRoom", { who: "nobody" });
      expect("aloneInRoom", { zoneId: "z1" }, "inOwnRoom", { who: "nobody", zoneId: "z1" });
      expect("someoneInRoomWithProperty", { property: "male" }, "inOwnRoom", { who: "someone", property: "male" });
      expect("aloneWithPersonProperty", { property: "seated" }, "inOwnRoom", { who: "only", property: "seated" });
      expect("aloneWithPerson", { targetId: "b" }, "inOwnRoom", { who: "only", property: "oneOf", personIds: ["b"] });
      expect("allInOwnRoom", { property: "female" }, "inOwnRoom", { who: "all", property: "female", includeSelf: true });
      expect("onlyTheseInRoom", { personIds: ["b", "c"] }, "inOwnRoom", {
        who: "all",
        includeSelf: false,
        property: "oneOf",
        personIds: ["b", "c"],
      });
      expect("peopleInOwnRoom", { count: 2, onlyGender: "male" }, "inOwnRoom", { who: "count", count: 2, property: "male" });
      expect("peopleInOwnRoom", { count: 2, onlyGender: "female", property: "seated" }, "inOwnRoom", {
        who: "count",
        count: 2,
        property: "several",
        conditionJoiner: "and",
        conditions: [
          { type: "hasProperty", params: { property: "female" } },
          { type: "hasProperty", params: { property: "seated" } },
        ],
      });
      expect("peopleIn", { axis: "col", index: 2, count: 1 }, "peopleCount", { count: 1, axis: "col", index: 2 });
      expect("peopleIn", { axis: "room", zoneId: ["z1", "z2"], count: 0 }, "peopleCount", { count: 0, axis: "room", zoneId: ["z1", "z2"] });
      expect("exactlyNWithProperty", { count: 2, property: "male" }, "peopleCount", { count: 2, axis: "anywhere", property: "male" });
      expect("noOneWithProperty", { property: "seated" }, "peopleCount", { count: 0, axis: "anywhere", property: "seated" });
      expect("noOneWithProperty", { zoneId: "z1", onlyGender: "male", property: "male" }, "peopleCount", {
        count: 0,
        axis: "room",
        zoneId: "z1",
        property: "male",
      });
      // a gender and conditions joined by «o» cannot become one property: the clue keeps its type (still understood)
      const or = { property: "several", conditionJoiner: "or", onlyGender: "male", conditions: [] };
      assertEqual(up("peopleInOwnRoom", { count: 1, ...or }).type, "peopleInOwnRoom");
      // the old forms are not offered any more, the merged types are; the old forms still have their sentences and builders
      for (const id of INTERNAL_FORMS) {
        assert(CLUE_TYPES[id]?.internal, `${id} è una forma interna`);
        assert(![...characterClueTypeIds(), ...genericClueTypeIds()].includes(id), `${id} non si offre`);
      }
      assert(characterClueTypeIds().includes("inOwnRoom") && genericClueTypeIds().includes("peopleCount"));
    },
  },
  {
    name: "fusioni 16 -> 17: frasi, verità (anche con «no» e con persone non piazzate) e dipendenze coincidono con quelle di prima",
    fn: () => {
      const { puzzle, people, north, south } = scene();
      const [a, b, c] = people;
      const olds = [
        ["aloneInRoom", {}],
        ["aloneInRoom", { zoneId: north.id }],
        ["someoneInRoomWithProperty", { property: "male" }],
        ["someoneInRoomWithProperty", { property: "adjacentTo", targetId: "objtype:table" }],
        ["aloneWithPersonProperty", { property: "female" }],
        ["aloneWithPerson", { targetId: b.id }],
        ["aloneWithPerson", { targetId: [b.id, c.id] }],
        ["allInOwnRoom", { property: "female", includeSelf: true }],
        ["allInOwnRoom", { property: "seated", includeSelf: false }],
        ["onlyTheseInRoom", { personIds: [b.id] }],
        ["peopleInOwnRoom", { count: 1, onlyGender: "male" }],
        ["peopleInOwnRoom", { count: 2, onlyGender: "female", property: "seated" }],
        ["peopleInOwnRoom", { count: 2, property: "adjacentTo", targetId: "objtype:table" }],
        ["peopleIn", { axis: "room", zoneId: north.id, count: 0 }],
        ["peopleIn", { axis: "row", index: 1, count: 1 }],
        ["peopleIn", { axis: "room", zoneId: [north.id, south.id], count: 2 }],
        ["exactlyNWithProperty", { count: 1, property: "seated" }],
        ["exactlyNWithProperty", { count: 2, property: "female" }],
        ["noOneWithProperty", { property: "seated" }],
        ["noOneWithProperty", { zoneId: south.id, onlyGender: "female", property: "adjacentTo", targetId: "objtype:table" }],
      ];
      const layouts = [
        [
          [a, 0, 1],
          [b, 1, 1],
          [c, 3, 3],
        ],
        [
          [a, 1, 0],
          [b, 0, 2],
          [c, 1, 2],
        ],
        [
          [a, 2, 2],
          [b, 0, 0],
        ],
        [
          [a, 0, 0],
          [b, 2, 3],
          [c, 3, 0],
        ],
      ];
      for (const [type, params] of olds) {
        const generic = ["peopleIn", "exactlyNWithProperty", "noOneWithProperty"].includes(type);
        for (const negate of [false, true]) {
          const before = { id: "x", characterId: generic ? null : a.id, negate, type, params: copy(params) };
          const after = upgradeClueSpec(copy(before));
          assert(after.type === "inOwnRoom" || after.type === "peopleCount", type);
          const label = `${type} ${JSON.stringify(params)}${negate ? " (no)" : ""}`;
          assertEqual(describeClue(after, puzzle), describeClue(before, puzzle), label);
          assert(!/incompleto|sconosciuto|\?/i.test(describeClue(after, puzzle)), `${label}: ${describeClue(after, puzzle)}`);
          for (const layout of layouts) {
            const pm = new Map(layout.map(([p, row, col]) => [p.id, { row, col }]));
            for (const complete of [false, true])
              assertEqual(buildPredicate(after, puzzle)(pm, complete), buildPredicate(before, puzzle)(pm, complete), label);
          }
          assertEqual(JSON.stringify(dependenciesOf(after, puzzle)), JSON.stringify(dependenciesOf(before, puzzle)), label);
        }
      }
    },
  },
  {
    name: "fusioni 16 -> 17: le scelte nuove (chiunque, una riga con una proprietà, stanze con N ≥ 1) hanno frase e logica",
    fn: () => {
      const { puzzle, people, north } = scene();
      const [a, b, c] = people;
      const own = (params, negate = false) => ({ id: "x", characterId: a.id, type: "inOwnRoom", params, negate });
      const count = (params, negate = false) => ({ id: "g", characterId: null, type: "peopleCount", params, negate });
      const at = (entries) => new Map(entries.map(([p, row, col]) => [p.id, { row, col }]));
      assertEqual(describeClue(own({ who: "someone" }), puzzle), "Nella sua stanza c'è qualcun altro.");
      assertEqual(describeClue(own({ who: "someone" }, true), puzzle), "Nella sua stanza non c'è nessun altro.");
      assertEqual(describeClue(own({ who: "only" }), puzzle), "È nella stanza solo con un'altra persona.");
      assertEqual(
        describeClue(own({ who: "someone", property: "oneOf", personIds: [b.id, c.id] }), puzzle),
        "Qualcun altro nella sua stanza è una fra B e C."
      );
      // «Esattamente un uomo si trova nella riga 2» (B is the only man placed: D, the other man, not yet)
      const row = count({ count: 1, axis: "row", index: 2, property: "male" });
      assertEqual(describeClue(row, puzzle), "Esattamente un uomo si trova nella riga 2.");
      assertEqual(describeClue({ ...row, negate: true }, puzzle), "Non è vero che esattamente un uomo si trova nella riga 2.");
      const predicate = buildPredicate(row, puzzle);
      const pm = at([
        [a, 1, 0],
        [b, 1, 2],
        [c, 3, 3],
      ]);
      assertEqual(predicate(pm, false), undefined, "D could still come to row 2");
      pm.set(people[3].id, { row: 0, col: 3 });
      assertEqual(predicate(pm, true), true);
      pm.set(people[3].id, { row: 1, col: 3 });
      assertEqual(predicate(pm, true), false, "two men in row 2");
      // «Nessuna donna si trova nella colonna 1»: the men never wait
      const col = count({ count: 0, axis: "col", index: 1, property: "female" });
      assertEqual(describeClue(col, puzzle), "Nessuna donna si trova nella colonna 1.");
      assertEqual(describeClue({ ...col, negate: true }, puzzle), "Una donna si trova nella colonna 1.");
      assertEqual(
        buildPredicate(col, puzzle)(
          at([
            [a, 0, 1],
            [c, 3, 3],
          ]),
          false
        ),
        true
      );
      // «Esattamente 2 persone sedute si trovano nella stanza Nord» (the chair is in Nord, so at most one can be): false at once
      const seated = count({ count: 2, axis: "room", zoneId: north.id, property: "seated" });
      assertEqual(describeClue(seated, puzzle), 'Esattamente 2 persone sedute si trovano nella stanza "Nord".');
      assertEqual(
        buildPredicate(seated, puzzle)(
          at([
            [a, 1, 0],
            [b, 2, 2],
            [c, 3, 3],
            [people[3], 3, 0],
          ]),
          true
        ),
        false
      );
      // the hidden choices of another «who» do not count: a room left over from «nessun altro» is not read
      const someone = own({ who: "someone", zoneId: north.id, property: "male" });
      assertEqual(describeClue(someone, puzzle), "Qualcun altro nella sua stanza è un uomo.");
    },
  },
  {
    name: "fusioni 16 -> 17: la migrazione, e i suggerimenti dicono i tipi nuovi",
    fn: () => {
      const doc = {
        schemaVersion: 16,
        clues: [
          { id: "c1", characterId: "a", type: "aloneInRoom", params: {} },
          { id: "c2", characterId: null, type: "peopleIn", params: { axis: "row", index: 1, count: 0 }, negate: true },
        ],
      };
      migratePuzzle(doc);
      assert(CURRENT_SCHEMA_VERSION >= 17);
      assertEqual(doc.clues[0].type, "inOwnRoom");
      assertEqual(doc.clues[1].type, "peopleCount");
      assertEqual(doc.clues[1].negate, true);
      const { puzzle, people } = scene();
      const pm = new Map(people.map((p, i) => [p.id, { row: i, col: i }]));
      const types = new Set(
        [null, people[0].id].flatMap((ownerId) => suggestClues(puzzle, pm, { ownerId }).clues.map((clue) => clue.type))
      );
      assert(types.has("inOwnRoom") && types.has("peopleCount"), [...types].join(", "));
      for (const id of INTERNAL_FORMS) assert(!types.has(id), `${id} suggerito col nome vecchio`);
    },
  },
  {
    name: "aloneInRooms (offerto per pochi giorni, poi sostituito senza migrazione): diventa «in queste stanze, una persona sola», anche in un documento già al formato attuale",
    fn: () => {
      const { puzzle, people, north, south } = scene();
      const [a, b] = people;
      const old = { id: "x", characterId: a.id, type: "aloneInRooms", params: { zoneIds: [north.id] } };
      const spec = upgradeClueSpec(copy(old));
      assertEqual(spec.type, "inRoom");
      assertEqual(JSON.stringify(spec.params), JSON.stringify({ zoneId: north.id, count: 1 }));
      assertEqual(
        JSON.stringify(upgradeClueSpec(copy({ type: "aloneInRooms", params: { zoneIds: [north.id, south.id] } })).params),
        JSON.stringify({ zoneId: [north.id, south.id], count: 1 })
      );
      // read straight from a document that no migration will touch any more: the sentence and the truth of today
      assert(!/sconosciuto/i.test(describeClue(old, puzzle)), describeClue(old, puzzle));
      const truth = (pm) => buildPredicate(old, puzzle)(pm, true);
      assertEqual(
        truth(
          new Map([
            [a.id, { row: 0, col: 0 }],
            [b.id, { row: 2, col: 1 }],
          ])
        ),
        true,
        "A sola a Nord"
      );
      assertEqual(
        truth(
          new Map([
            [a.id, { row: 0, col: 0 }],
            [b.id, { row: 1, col: 1 }],
          ])
        ),
        false,
        "B anche a Nord"
      );
      assertEqual(
        truth(
          new Map([
            [a.id, { row: 2, col: 0 }],
            [b.id, { row: 0, col: 1 }],
          ])
        ),
        false,
        "A a Sud"
      );
      const doc = { schemaVersion: CURRENT_SCHEMA_VERSION, clues: [copy(old)] };
      assertEqual(currentClue(doc.clues[0]).type, "inRoom");
    },
  },
];
