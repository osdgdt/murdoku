// «Più condizioni»: la proprietà di una persona fatta di due o più condizioni unite da «e» (tutte) o «o» (almeno una), in ogni
// indizio che usa le proprietà («Qualcun altro nella sua stanza è…», «Nessuno è…», «Esattamente N…»…): frasi, predicato, riferimenti.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { collectClueRefs, mapClueRefs, dropUnknownFromLists } from "../src/model/clueRefs.js";
import { missingParams, paramIsRelevant } from "../src/editor/clueDraft.js";
import { CLUE_TYPES } from "../src/model/clueTypes.js";
import { assert, assertEqual } from "./assert.js";

// 4×4, «Ufficio» (righe 0-1) e «Cortile» (righe 2-3); un tavolo in (0,3) e una sedia in (1,0). V (vittima, uomo), A (donna), B (uomo).
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const office = addZone(puzzle.grid, "Ufficio", "#cfe");
  const yard = addZone(puzzle.grid, "Cortile", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? office : yard).id);
  placeObject(puzzle.grid, "table", 0, 3);
  placeObject(puzzle.grid, "chair", 1, 0);
  const [v, a, b] = ["V", "A", "B"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 0));
  v.gender = "male";
  a.gender = "female";
  b.gender = "male";
  return { puzzle, v, a, b, office, yard };
}
const at = (entries) => new Map(entries.map(([ch, row, col]) => [ch.id, { row, col }]));
const cond = (params, negate = false) => ({ type: "hasProperty", params, negate });
const womanNearTable = (joiner = "and") => ({
  property: "several",
  conditionJoiner: joiner,
  conditions: [cond({ property: "female" }), cond({ property: "adjacentTo", targetId: "objtype:table" })],
});
const someoneInRoom = (owner, params, negate = false) => ({
  id: "x",
  type: "someoneInRoomWithProperty",
  characterId: owner.id,
  params,
  negate,
});

export const tests = [
  {
    name: "più condizioni: le frasi con «e», «o», «non» e l'accordo al femminile",
    fn: () => {
      const { puzzle, v } = scene();
      assertEqual(
        describeClue(someoneInRoom(v, womanNearTable()), puzzle),
        "Qualcun altro nella sua stanza è una donna e accanto a un tavolo."
      );
      assertEqual(
        describeClue(someoneInRoom(v, womanNearTable("or")), puzzle),
        "Qualcun altro nella sua stanza è una donna o accanto a un tavolo."
      );
      const seatedWoman = { property: "several", conditions: [cond({ property: "female" }), cond({ property: "seated" }, true)] };
      assertEqual(describeClue(someoneInRoom(v, seatedWoman), puzzle), "Qualcun altro nella sua stanza è una donna e non seduta.");
      const noOne = { id: "n", type: "noOneWithProperty", characterId: null, params: { ...womanNearTable() } };
      // the gender among conditions joined by «e» is said as the subject («Nessuna donna…»), as the old gender filter did
      assertEqual(describeClue(noOne, puzzle), "Nessuna donna che è accanto a un tavolo si trova sulla mappa.");
    },
  },
  {
    name: "più condizioni: «e» vuole tutte le condizioni, «o» almeno una",
    fn: () => {
      const { puzzle, v, a, b } = scene();
      const and = buildPredicate(someoneInRoom(v, womanNearTable("and")), puzzle);
      const or = buildPredicate(someoneInRoom(v, womanNearTable("or")), puzzle);
      // A (donna) accanto al tavolo, nell'Ufficio con V
      let pm = at([
        [v, 1, 1],
        [a, 0, 2],
        [b, 3, 3],
      ]);
      assertEqual(and(pm, true), true);
      // B (uomo) accanto al tavolo, A lontana dal tavolo ma nella stanza: nessuno ha tutte e due
      pm = at([
        [v, 1, 1],
        [a, 1, 0],
        [b, 1, 3],
      ]);
      assertEqual(and(pm, true), false);
      assertEqual(or(pm, true), true);
      // nella stanza di V non c'è nessun altro
      pm = at([
        [v, 1, 1],
        [a, 3, 0],
        [b, 3, 3],
      ]);
      assertEqual(or(pm, true), false);
    },
  },
  {
    name: "più condizioni: una condizione «non» e una persona non ancora piazzata",
    fn: () => {
      const { puzzle, v, a, b } = scene();
      const params = { property: "several", conditions: [cond({ property: "female" }), cond({ property: "seated" }, true)] };
      const clue = buildPredicate(someoneInRoom(v, params), puzzle);
      assertEqual(
        clue(
          at([
            [v, 0, 0],
            [a, 0, 1],
            [b, 3, 3],
          ]),
          true
        ),
        true
      ); // in piedi
      assertEqual(
        clue(
          at([
            [v, 0, 0],
            [a, 1, 0],
            [b, 3, 3],
          ]),
          true
        ),
        false
      ); // seduta sulla sedia: l'unica donna non va bene
      // con B non ancora piazzato non si decide (potrebbe ancora entrare nella stanza)
      assertEqual(
        clue(
          at([
            [v, 0, 0],
            [a, 1, 0],
          ]),
          false
        ),
        undefined
      );
    },
  },
  {
    name: "più condizioni: i riferimenti dentro le condizioni (bersagli) si trovano, si rinominano e si puliscono",
    fn: () => {
      const { a, b } = scene();
      const params = {
        property: "several",
        conditions: [cond({ property: "adjacentTo", targetId: a.id }), cond({ property: "adjacentTo", targetId: [a.id, b.id] })],
      };
      assertEqual(collectClueRefs(params).filter((id) => id === a.id).length, 2);
      const renamed = mapClueRefs(params, (id) => (id === a.id ? "zz" : id));
      assertEqual(renamed.conditions[0].params.targetId, "zz");
      const copy = JSON.parse(JSON.stringify(params));
      assertEqual(
        dropUnknownFromLists(copy, (id) => id !== a.id),
        true
      ); // la prima condizione resta senza bersaglio
      assertEqual(copy.conditions[1].params.targetId, b.id);
      // con un'altra proprietà le condizioni non contano
      assertEqual(collectClueRefs({ ...params, property: "male" }).length, 0);
    },
  },
  {
    name: "più condizioni: nell'editor servono almeno due condizioni complete, e i parametri contano solo con «più condizioni»",
    fn: () => {
      const { v } = scene();
      const def = CLUE_TYPES.someoneInRoomWithProperty;
      const conditionsParam = def.params.find((p) => p.name === "conditions");
      assert(conditionsParam, "il parametro delle condizioni c'è");
      assertEqual(paramIsRelevant(def, conditionsParam, { property: "several" }), true);
      assertEqual(paramIsRelevant(def, conditionsParam, { property: "male" }), false);
      assertEqual(missingParams(someoneInRoom(v, womanNearTable())).length, 0);
      const one = { property: "several", conditions: [cond({ property: "female" })] };
      assert(missingParams(someoneInRoom(v, one)).length > 0, "una sola condizione non basta");
      const incomplete = { property: "several", conditions: [cond({ property: "female" }), cond({ property: "adjacentTo" })] };
      assert(missingParams(someoneInRoom(v, incomplete)).length > 0, "manca il bersaglio di «accanto a»");
      assertEqual(CLUE_TYPES.hasProperty.params[0].values.includes("several"), false); // le condizioni non si annidano
    },
  },
];
