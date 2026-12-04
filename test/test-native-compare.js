// «Almeno / al massimo / un numero qualsiasi» contati direttamente (helpers.js countVerdict) invece che come «esattamente k» per
// ogni k: su ogni piazzamento completo il verdetto è quello dell'espansione, e su un parziale vero/falso solo se ogni
// completamento lo conferma.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { objectTypeTargetId } from "../src/model/icons.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { countVerdict } from "../src/solver/predicates/helpers.js";
import { assert, assertEqual } from "./assert.js";

// 3×3: «Sala» nelle righe 0-1, «Studio» nella riga 2; una sedia in (0,0) e in (2,1), una pianta in (1,2); P (uomo), Q, R (donne).
function scene() {
  const puzzle = createPuzzle("Conteggi");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const hall = addZone(puzzle.grid, "Sala", "#cfe");
  const study = addZone(puzzle.grid, "Studio", "#fec");
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? hall : study).id);
  placeObject(puzzle.grid, "chair", 0, 0);
  placeObject(puzzle.grid, "chair", 2, 1);
  placeObject(puzzle.grid, "plant", 1, 2);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  people[0].gender = "male";
  people[1].gender = "female";
  people[2].gender = "female";
  return { puzzle, hall, study, people };
}

const cells = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (!(r === 1 && c === 2)) cells.push({ row: r, col: c });

function clues({ hall, study, people }) {
  const owner = people[0].id;
  return [
    { type: "peopleCount", characterId: null, params: { axis: "room", zoneId: hall.id }, n: [0, 1, 2, 3] },
    { type: "peopleCount", characterId: null, params: { axis: "anywhere", property: "seated" }, n: [0, 1, 2] },
    { type: "peopleCount", characterId: null, params: { axis: "row", index: 1, property: "female" }, n: [0, 1, 2] },
    { type: "peopleCount", characterId: null, params: { axis: "room", zoneId: study.id, property: "seated" }, n: [0, 1] },
    { type: "inOwnRoom", characterId: owner, params: { who: "count" }, n: [1, 2, 3], min: 1 },
    { type: "inRoom", characterId: owner, params: { zoneId: [hall.id] }, n: [1, 2, 3], min: 1 },
    { type: "peopleNear", characterId: null, params: { targetId: objectTypeTargetId("plant") }, n: [0, 1, 2] },
    { type: "roomsWithStateCount", characterId: null, params: { state: "empty" }, n: [0, 1, 2] },
    { type: "roomsWithStateCount", characterId: null, params: { state: "occupied" }, n: [0, 1, 2] },
    { type: "countAndSelf", characterId: owner, params: { property: "seated", self: "out" }, n: [0, 1, 2] },
  ];
}

const holds = (cmp, n, k) => (cmp === "exactly" ? k === n : cmp === "atLeast" ? k >= n : cmp === "atMost" ? k <= n : true);

export const tests = [
  {
    name: "conteggi diretti: countVerdict decide appena può, e mai contro un completamento possibile",
    fn: () => {
      for (const cmp of ["exactly", "atLeast", "atMost", "any"])
        for (let lo = 0; lo <= 3; lo++)
          for (let hi = lo; hi <= 3; hi++)
            for (let n = 0; n <= 3; n++) {
              const possible = [0, 1, 2, 3].filter((k) => k >= lo && k <= hi).map((k) => holds(cmp, n, k));
              const verdict = countVerdict(lo, hi, n, cmp);
              const expected = possible.every(Boolean) ? true : possible.some(Boolean) ? undefined : false;
              assertEqual(verdict, expected, `${cmp} ${n} in [${lo},${hi}]`);
            }
    },
  },
  {
    name: "conteggi diretti: stesso verdetto dell'«esattamente k» per ogni k sui completi; sui parziali solo verdetti sicuri",
    fn: () => {
      const s = scene();
      const [p, q, r] = s.people;
      for (const spec of clues(s))
        for (const cmp of ["atLeast", "atMost", "any"])
          for (const n of spec.n) {
            const clue = {
              id: "x",
              type: spec.type,
              characterId: spec.characterId,
              params: { ...spec.params, count: n, countCompare: cmp },
            };
            const native = buildPredicate(clue, s.puzzle);
            const exact = [0, 1, 2, 3, 4]
              .filter((k) => k >= (spec.min ?? 0))
              .map((k) => [k, buildPredicate({ ...clue, params: { ...clue.params, count: k, countCompare: "exactly" } }, s.puzzle)]);
            const truth = (full) => exact.some(([k, e]) => holds(cmp, n, k) && e(full, true) === true);
            const tag = `${spec.type} ${JSON.stringify(spec.params)} ${cmp} ${n}`;
            for (const a of cells)
              for (const b of cells) {
                if (a === b) continue;
                const partial = new Map([
                  [p.id, a],
                  [q.id, b],
                ]);
                const outcomes = cells.filter((c) => c !== a && c !== b).map((c) => new Map([...partial, [r.id, c]]));
                const truths = outcomes.map(truth);
                outcomes.forEach((full, i) => assertEqual(native(full, true), truths[i], `${tag} completo`));
                const verdict = native(partial, false);
                if (verdict === true) assert(truths.every(Boolean), `${tag}: vero su un parziale che si può rendere falso`);
                if (verdict === false) assert(!truths.some(Boolean), `${tag}: falso su un parziale che si può completare`);
              }
          }
    },
  },
];
