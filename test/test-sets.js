// Clues about a SET of elements: a parameter that holds a list of ids («accanto a A o B», «in una di queste stanze»...).
import { createPuzzle, addCharacter, addClue, removeCharacter, pruneDanglingClueReferences } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { setSectors } from "../src/model/sectors.js";
import { isNextTo, resolveTargetPositions } from "../src/solver/predicates/helpers.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { idsOf, includesId, isIdSet, fromChoice } from "../src/model/targetSets.js";
import { mapClueRefs, collectClueRefs, dropUnknownFromLists } from "../src/model/clueRefs.js";
import { missingParams, hasDuplicateTargets, convertParams } from "../src/editor/clueDraft.js";
import { assert, assertEqual as same } from "./assert.js";

// Lists and objects are compared by value (assertEqual compares by identity).
const assertEqual = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message);

// A small deterministic generator (the tests must not depend on luck).
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// A 5×5 map with three rooms (bands of rows), furniture of several types and four people.
function world() {
  const puzzle = createPuzzle("Insiemi");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  const rooms = ["Nord", "Centro", "Sud"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) paintCellZone(puzzle.grid, r, c, rooms[r < 2 ? 0 : r < 4 ? 1 : 2].id);
  const at = (type, r, c) => placeObject(puzzle.grid, type, r, c).id;
  const objects = {
    table: at("table", 1, 1),
    plant: at("plant", 3, 3),
    lamp: at("lamp", 0, 4),
    chair: at("chair", 2, 0),
    stool: at("stool", 4, 2),
    carpet: at("carpet", 2, 3),
  };
  const [a, b, c, d] = ["A", "B", "C", "D"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`));
  b.gender = "male";
  c.gender = "male";
  return { puzzle, rooms, objects, a, b, c, d, people: [a, b, c, d] };
}

function randomCast(w, rand) {
  const cells = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) cells.push({ row: r, col: c });
  const pm = new Map();
  for (const person of w.people) pm.set(person.id, cells[Math.floor(rand() * cells.length)]);
  return pm;
}

const sub = (pm, ids) => new Map([...pm].filter(([id]) => ids.has(id)));

// Every case: the type, its owner (null = general clue), the params with a SET, and how the same clue reads as one clue per choice
// (`any`: the set is true when one of them is; `all`: when every one is).
function cases(w) {
  const { objects: o, rooms: z, b, c } = w;
  const targets = [o.table, o.plant, b.id];
  const single = (type, extra, key = "targetId", values = targets, mode = "any") => ({
    type,
    owner: w.a.id,
    params: { ...extra, [key]: values },
    parts: values.map((v) => ({ ...extra, [key]: v })),
    mode,
  });
  return [
    single("adjacent", {}),
    single("diagonal", {}),
    single("sameDiagonal", {}),
    // two sets of people: some pair (one of each side) is in the same room / in rooms of the same size
    ...["sameRoomTogether", "sameRoomSizeAs"].map((type) => ({
      type,
      owner: null,
      params: { targetAId: [w.a.id, b.id], targetBId: [c.id, w.d.id] },
      parts: [w.a.id, b.id].flatMap((x) => [c.id, w.d.id].map((y) => ({ targetAId: x, targetBId: y }))),
      mode: "any",
    })),
    single("facing", {}),
    single("directionDistance", { direction: "east", distance: null }),
    single("directionDistance", { direction: "north", distance: 1 }),
    single("rowOrColAdjacentTo", { axis: "row" }),
    single("rowOrColAdjacentTo", { axis: "col" }),
    single("zoneAdjacentTo", {}, "zoneId", [z[0].id, o.plant]),
    single("sharesWith", { relation: "same", axis: "col", where: "anywhere" }),
    single("sharesWith", { relation: "notSame", axis: "row", where: "anywhere" }),
    single("sharesWith", { relation: "same", axis: "room", where: "anywhere" }),
    single("onObjectType", {}, "objectTypeId", ["chair", "stool"]),
    single("onObjectType", {}, "objectTypeId", ["carpet", "chair", "stool"]),
    single("objectInRoom", {}, "objectTypeId", ["table", "plant"]),
    single("aloneWithPerson", {}, "targetId", [b.id, c.id]),
    single("aloneInRoom", {}, "zoneId", [z[0].id, z[1].id]),
    // nobody (who is a man) in ANY of the rooms: every one of the rooms is free of them
    { ...single("noOneWithProperty", { property: "male" }, "zoneId", [z[0].id, z[1].id], "all"), owner: null },
    {
      type: "between",
      owner: w.a.id,
      params: { targetAId: [o.table, o.lamp], targetBId: [o.plant, c.id] },
      parts: [o.table, o.lamp].flatMap((x) => [o.plant, c.id].map((y) => ({ targetAId: x, targetBId: y }))),
      mode: "any",
    },
  ];
}

export const tests = [
  {
    name: "targetSets: idsOf, includesId, isIdSet e fromChoice trattano allo stesso modo l'id solo e la lista",
    fn: () => {
      assertEqual(idsOf(""), []);
      assertEqual(idsOf(undefined), []);
      assertEqual(idsOf("a"), ["a"]);
      assertEqual(idsOf(["a", "", "b"]), ["a", "b"]);
      assert(includesId("a", "a") && includesId(["a", "b"], "b") && !includesId("a", "b"));
      assert(!isIdSet("a") && !isIdSet(["a"]) && isIdSet(["a", "b"]));
      assertEqual(fromChoice([]), "");
      assertEqual(fromChoice(["a"]), "a", "un solo id: la forma vecchia (stringa)");
      assertEqual(fromChoice(["a", "b"]), ["a", "b"]);
    },
  },
  {
    name: "un indizio con un insieme equivale a un indizio per ciascun elemento (uno qualunque; con «ognuno» per i «nessuno»)",
    fn: () => {
      const w = world();
      const rand = rng(7);
      for (const spec of cases(w)) {
        const setClue = addClue(w.puzzle, spec.owner, spec.type, spec.params);
        const parts = spec.parts.map((p) => buildPredicate({ ...setClue, id: "part", params: p }, w.puzzle));
        const setPred = buildPredicate(setClue, w.puzzle);
        for (let i = 0; i < 400; i++) {
          const pm = randomCast(w, rand);
          const verdicts = parts.map((p) => p(pm, true));
          const expected = spec.mode === "any" ? verdicts.some((v) => v === true) : verdicts.every((v) => v === true);
          assertEqual(setPred(pm, true), expected, `${spec.type} ${JSON.stringify(spec.params)}`);
        }
      }
    },
  },
  {
    name: "un indizio con un insieme non sbaglia mai a metà piazzamento: se dice vero/falso, a piazzamento finito dice lo stesso",
    fn: () => {
      const w = world();
      const rand = rng(11);
      for (const spec of cases(w)) {
        const pred = buildPredicate(addClue(w.puzzle, spec.owner, spec.type, spec.params), w.puzzle);
        for (let i = 0; i < 400; i++) {
          const full = randomCast(w, rand);
          const keep = new Set(w.people.filter(() => rand() < 0.5).map((p) => p.id));
          const early = pred(sub(full, keep), false);
          if (early !== undefined) assertEqual(pred(full, true), early, `${spec.type} ${JSON.stringify(spec.params)}`);
        }
      }
    },
  },
  {
    name: "peopleNear con un insieme: conta chi è accanto a uno qualunque dei bersagli (l'unione); con «lo stesso», un bersaglio dell'insieme basta",
    fn: () => {
      const w = world();
      const { table, plant } = w.objects;
      const rand = rng(5);
      const near = (pm, id) => {
        const t = resolveTargetPositions(pm, w.puzzle, id);
        return w.people.filter((p) => pm.get(p.id) && t.some((x) => isNextTo(w.puzzle, pm.get(p.id), x))).map((p) => p.id);
      };
      for (const count of [0, 1, 2]) {
        const pred = buildPredicate(addClue(w.puzzle, null, "peopleNear", { count, together: "any", targetId: [table, plant] }), w.puzzle);
        for (let i = 0; i < 300; i++) {
          const pm = randomCast(w, rand);
          const union = new Set([...near(pm, table), ...near(pm, plant)]);
          assertEqual(pred(pm, true), union.size === count, `unione, ${count}`);
        }
      }
      const same = buildPredicate(
        addClue(w.puzzle, null, "peopleNear", { count: 2, together: "same", targetId: [table, plant] }),
        w.puzzle
      );
      for (let i = 0; i < 300; i++) {
        const pm = randomCast(w, rand);
        const expected = near(pm, table).length === 2 || near(pm, plant).length === 2;
        assertEqual(same(pm, true), expected, "lo stesso: un bersaglio dell'insieme con esattamente 2");
      }
    },
  },
  {
    name: "le frasi delle coppie di persone con un insieme («Una persona fra A o B…», negata «Non è vero che…»)",
    fn: () => {
      const w = world();
      const pair = (a, b, negate = false) => ({
        id: "x",
        type: "sameRoomTogether",
        characterId: null,
        params: { targetAId: a, targetBId: b },
        negate,
      });
      assertEqual(describeClue(pair(w.a.id, w.b.id), w.puzzle), "A e B si trovano nella stessa stanza.");
      assertEqual(
        describeClue(pair([w.a.id, w.b.id], [w.c.id, w.d.id]), w.puzzle),
        "Una persona fra A o B è nella stessa stanza di una fra C o D."
      );
      assertEqual(describeClue(pair(w.a.id, [w.c.id, w.d.id]), w.puzzle), "A è nella stessa stanza di una fra C o D.");
      assertEqual(
        describeClue(pair([w.a.id, w.b.id], [w.c.id, w.d.id], true), w.puzzle),
        "Non è vero che una persona fra A o B è nella stessa stanza di una fra C o D."
      );
    },
  },
  {
    name: "sameFloor e floorOrder con un insieme di persone: vale se vale per una qualunque",
    fn: () => {
      const puzzle = createPuzzle("Torre");
      puzzle.grid = resizeGrid(puzzle.grid, 6, 3);
      assert(setSectors(puzzle.grid, [2, 2, 2], ["Attico", "Primo", "Terra"], "row"));
      const [a, b, c] = ["A", "B", "C"].map((n) => addCharacter(puzzle, n));
      const run = (type, params, where, complete = true) => {
        const pred = buildPredicate(addClue(puzzle, a.id, type, params), puzzle);
        return pred(new Map(Object.entries(where).map(([id, [row, col]]) => [id, { row, col }])), complete);
      };
      // A on the top floor (rows 0-1), B on the middle one (2-3), C on the ground one (4-5)
      const here = { [a.id]: [0, 0], [b.id]: [2, 1], [c.id]: [1, 2] };
      assertEqual(run("sameFloor", { targetId: [b.id, c.id] }, here), true, "C è al suo piano");
      assertEqual(run("sameFloor", { targetId: [b.id] }, here), false);
      assertEqual(
        run("floorOrder", { relation: "higher", targetId: [b.id, c.id] }, { ...here, [c.id]: [5, 2] }),
        true,
        "più in alto di B e di C"
      );
      assertEqual(run("floorOrder", { relation: "lower", targetId: [b.id, c.id] }, { ...here, [c.id]: [5, 2] }), false);
      assertEqual(run("sameFloor", { targetId: [b.id, c.id] }, { [a.id]: [0, 0], [b.id]: [2, 1] }, false), undefined, "C non è piazzato");
      assertEqual(run("sameFloor", { targetId: [b.id, c.id] }, { [a.id]: [0, 0], [c.id]: [1, 1] }, false), true, "C basta");
    },
  },
  {
    name: "la frase di un insieme dice «A, B o C»; con un solo elemento resta quella di sempre",
    fn: () => {
      const w = world();
      const many = addClue(w.puzzle, w.a.id, "adjacent", { targetId: [w.objects.table, w.b.id, w.objects.plant] });
      const text = describeClue(many, w.puzzle);
      assert(text.includes(" o ") && text.includes("B"), text);
      const one = addClue(w.puzzle, w.a.id, "adjacent", { targetId: w.b.id });
      assertEqual(describeClue(one, w.puzzle), "È accanto a B.");
      const negated = describeClue({ ...many, negate: true }, w.puzzle);
      assert(negated.startsWith("Non"), negated);
    },
  },
  {
    name: "roomsWithStateCount con zoneIds: conta solo fra quelle stanze; senza, tutte",
    fn: () => {
      const w = world();
      const [north, centre, south] = w.rooms;
      const among = (state, count, ids) =>
        buildPredicate(addClue(w.puzzle, null, "roomsWithStateCount", { count, state, zoneIds: ids }), w.puzzle);
      const cast = (cells) => new Map(w.people.map((p, i) => [p.id, cells[i]]));
      // everybody in the north room: Centro and Sud are empty
      const north4 = cast([
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 1, col: 0 },
        { row: 1, col: 1 },
      ]);
      assertEqual(among("empty", 2, [])(north4, true), true, "senza insieme: due stanze vuote su tre");
      assertEqual(among("empty", 2, [centre.id, south.id])(north4, true), true);
      assertEqual(among("empty", 1, [north.id, centre.id])(north4, true), true, "fra Nord e Centro: una sola vuota");
      assertEqual(among("empty", 2, [north.id, centre.id])(north4, true), false);
      assertEqual(among("occupied", 1, [north.id, centre.id])(north4, true), true);
      // a room that has somebody makes the count of «vuote» fall at once, before the board is full
      assertEqual(among("empty", 2, [north.id, centre.id])(new Map([[w.a.id, { row: 0, col: 0 }]]), false), false);
      assertEqual(
        describeClue({ type: "roomsWithStateCount", params: { count: 1, state: "empty", zoneIds: [north.id, centre.id] } }, w.puzzle),
        'Esattamente 1 stanza fra "Nord" e "Centro" è vuota.'
      );
      assertEqual(
        describeClue({ type: "roomsWithStateCount", params: { count: 2, state: "empty", zoneIds: [] } }, w.puzzle),
        "Esattamente 2 stanze sono vuote."
      );
      // without the choice of rooms the clue is still complete (the set is optional)
      assertEqual(missingParams({ type: "roomsWithStateCount", params: { count: 1, state: "empty" } }), []);
    },
  },
  {
    name: "«in piedi»: chi non è su una seduta (né in sella) è in piedi; vale anche in «la persona più a est»",
    fn: () => {
      const w = world();
      const standing = (id, pm) =>
        buildPredicate(addClue(w.puzzle, id, "extremeInDirection", { direction: "east", scope: "room", property: "standing" }), w.puzzle)(
          pm,
          true
        );
      // C is on the chair (2,0), D on the carpet (2,3), A on bare floor (2,1): all in the Centro room
      const pm = new Map([
        [w.a.id, { row: 2, col: 1 }],
        [w.b.id, { row: 0, col: 0 }],
        [w.c.id, { row: 2, col: 0 }],
        [w.d.id, { row: 2, col: 3 }],
      ]);
      assertEqual(standing(w.d.id, pm), true, "D, sul tappeto, è la più a est fra chi è in piedi");
      assertEqual(standing(w.a.id, pm), false, "A è in piedi ma D sta più a est");
      // the one on the chair does not count as standing: with D gone from the room, A is the easternmost standing person
      pm.set(w.d.id, { row: 0, col: 3 });
      assertEqual(standing(w.a.id, pm), true);
      assertEqual(standing(w.c.id, pm), false, "C è seduta: non conta come in piedi");
      const text = describeClue(
        addClue(w.puzzle, w.a.id, "extremeInDirection", { direction: "east", scope: "room", property: "standing" }),
        w.puzzle
      );
      assert(text.includes("in piedi"), text);
    },
  },
  {
    name: "peopleIn con un insieme di stanze: conta le persone di tutte insieme",
    fn: () => {
      const w = world();
      const [north, centre] = w.rooms;
      const clue = addClue(w.puzzle, null, "peopleIn", { axis: "room", zoneId: [north.id, centre.id], index: 1, count: 3 });
      const pred = buildPredicate(clue, w.puzzle);
      const pm = new Map([
        [w.a.id, { row: 0, col: 0 }],
        [w.b.id, { row: 2, col: 1 }],
        [w.c.id, { row: 3, col: 1 }],
        [w.d.id, { row: 4, col: 4 }],
      ]);
      assertEqual(pred(pm, true), true, "tre persone in Nord e Centro insieme");
      pm.set(w.d.id, { row: 1, col: 4 });
      assertEqual(pred(pm, true), false, "quattro");
      assert(describeClue(clue, w.puzzle).includes("nelle stanze"), describeClue(clue, w.puzzle));
    },
  },
  {
    name: "clueRefs: gli insiemi di persone, di stanze e di bersagli si percorrono, si rimappano e si potano",
    fn: () => {
      const params = { targetId: ["x", "y"], zoneIds: ["z1", "z2"], personIds: ["p1"], a: { params: { targetId: ["n", "m"] } } };
      assertEqual(collectClueRefs(params).sort(), ["m", "n", "p1", "x", "y", "z1", "z2"]);
      const mapped = mapClueRefs(params, (id) => `<${id}>`);
      assertEqual(mapped.targetId, ["<x>", "<y>"]);
      assertEqual(mapped.zoneIds, ["<z1>", "<z2>"]);
      assertEqual(mapped.a.params.targetId, ["<n>", "<m>"]);
      // a set loses the ids that are gone; one left with a single id is a plain id again; one left with none is broken
      const known = (id) => id !== "y" && id !== "z2";
      const p2 = { targetId: ["x", "y"], zoneIds: ["z1", "z2"] };
      assertEqual(dropUnknownFromLists(p2, known), false);
      assertEqual(p2.targetId, "x");
      assertEqual(p2.zoneIds, ["z1"]);
      assertEqual(dropUnknownFromLists({ zoneIds: ["z2"] }, known), true);
      assertEqual(dropUnknownFromLists({ targetId: ["y"] }, known), true);
    },
  },
  {
    name: "togliere una stanza o una persona pulisce gli insiemi degli indizi (e quelli che restano vuoti spariscono)",
    fn: () => {
      const w = world();
      const [north, centre] = w.rooms;
      const inRooms = addClue(w.puzzle, w.a.id, "inRooms", { zoneIds: [north.id, centre.id] });
      const only = addClue(w.puzzle, w.a.id, "onlyTheseInRoom", { personIds: [w.b.id, w.c.id] });
      const adj = addClue(w.puzzle, w.a.id, "adjacent", { targetId: [w.b.id, w.objects.table] });
      w.puzzle.grid.zones = w.puzzle.grid.zones.filter((z) => z.id !== centre.id);
      pruneDanglingClueReferences(w.puzzle);
      assertEqual(w.puzzle.clues.find((c) => c.id === inRooms.id).params.zoneIds, [north.id]);
      removeCharacter(w.puzzle, w.c.id);
      assertEqual(w.puzzle.clues.find((c) => c.id === only.id).params.personIds, [w.b.id]);
      removeCharacter(w.puzzle, w.b.id);
      assertEqual(w.puzzle.clues.find((c) => c.id === adj.id).params.targetId, w.objects.table, "resta un solo id");
      assert(!w.puzzle.clues.some((c) => c.id === only.id), "senza persone: l'indizio se ne va");
    },
  },
  {
    name: "l'editor: un insieme conta come scelto; uno vuoto manca; due parametri che condividono un elemento sono lo stesso",
    fn: () => {
      assertEqual(missingParams({ type: "adjacent", params: { targetId: ["a", "b"] } }), []);
      assertEqual(missingParams({ type: "adjacent", params: { targetId: [] } }).length, 1);
      assertEqual(missingParams({ type: "adjacent", params: { targetId: "" } }).length, 1);
      assertEqual(missingParams({ type: "onObjectType", params: { objectTypeId: ["chair", "stool"] } }), []);
      assertEqual(missingParams({ type: "onObjectType", params: { objectTypeId: [] } }).length, 1);
      assert(hasDuplicateTargets({ params: { targetAId: ["a", "b"], targetBId: ["b", "c"] } }));
      assert(!hasDuplicateTargets({ params: { targetAId: ["a", "b"], targetBId: "c" } }));
      assert(hasDuplicateTargets({ params: { targetAId: "a", targetBId: "a" } }));
      const w = world();
      const kept = convertParams("adjacent", { targetId: [w.b.id, w.c.id] }, "facing", w.puzzle);
      assertEqual(kept.targetId, [w.b.id, w.c.id], "l'insieme resta quando si cambia tipo");
      const types = convertParams("onObjectType", { objectTypeId: ["chair", "stool"] }, "roleOnObjectType", w.puzzle);
      assertEqual(types.objectTypeId, ["chair", "stool"]);
    },
  },
];
