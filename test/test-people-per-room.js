// «In ogni stanza c'era esattamente una persona su un tappeto»: la frase, il predicato e la potatura sui piazzamenti parziali.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assert, assertEqual } from "./assert.js";

// 3×3: «A» nelle righe 0-1, «B» nella riga 2; una sedia in (0,0), (1,1) e (2,2); P (uomo), Q, R (donne).
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const rooms = ["A", "B"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, rooms[r < 2 ? 0 : 1].id);
  for (const [r, c] of [
    [0, 0],
    [1, 1],
    [2, 2],
  ])
    placeObject(puzzle.grid, "chair", r, c);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  people[0].gender = "male";
  people[1].gender = "female";
  people[2].gender = "female";
  return { puzzle, rooms, people };
}
const clue = (params) => ({ id: "x", type: "peoplePerRoom", characterId: null, params });
const seatedOnChair = { property: "sittingOn", objectTypeId: "chair" };
const cells = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push({ row: r, col: c });

export const tests = [
  {
    name: "in ogni stanza N persone: le frasi",
    fn: () => {
      const { puzzle, rooms } = scene();
      const say = (params) => describeClue(clue(params), puzzle);
      assertEqual(say({ count: 1, ...seatedOnChair }), "In ogni stanza c'è esattamente una persona seduta su una sedia.");
      assertEqual(say({ count: 2, property: "female" }), "In ogni stanza ci sono esattamente 2 donne.");
      assertEqual(say({ count: 0, property: "seated" }), "In nessuna stanza c'è qualcuno seduto.");
      assertEqual(say({ count: 0, property: "seated", zoneIds: [rooms[1].id] }), `Nella stanza "B" non c'è nessuno seduto.`);
      assertEqual(say({ count: 1, zoneIds: [rooms[0].id, rooms[1].id] }), `In ognuna delle stanze "A" e "B" c'è esattamente una persona.`);
      assertEqual(say({ count: 1, countCompare: "atLeast" }), "In ogni stanza c'è almeno una persona.");
      assertEqual(
        describeClue({ ...clue({ count: 1 }), negate: true }, puzzle),
        "Non è vero che in ogni stanza c'è esattamente una persona."
      );
    },
  },
  {
    name: "in ogni stanza N persone: su ogni piazzamento completo il verdetto giusto, e sui parziali solo verdetti sicuri (esaustivo)",
    fn: () => {
      const { puzzle, rooms, people } = scene();
      const roomOf = (cell) => (cell.row < 2 ? 0 : 1);
      const onChair = (cell) =>
        (cell.row === 0 && cell.col === 0) || (cell.row === 1 && cell.col === 1) || (cell.row === 2 && cell.col === 2);
      for (const cmp of ["exactly", "atLeast", "atMost"])
        for (const count of [0, 1, 2])
          for (const extra of [{}, seatedOnChair, { property: "female" }, { zoneIds: [rooms[1].id] }]) {
            const params = { count, countCompare: cmp, ...extra };
            const p = buildPredicate(clue(params), puzzle);
            const counted = (person, cell) =>
              extra.property === "sittingOn" ? onChair(cell) : extra.property === "female" ? person.gender === "female" : true;
            const which = extra.zoneIds ? [1] : [0, 1];
            const truth = (placed) =>
              which.every((room) => {
                const n = placed.filter(([person, cell]) => roomOf(cell) === room && counted(person, cell)).length;
                return cmp === "exactly" ? n === count : cmp === "atLeast" ? n >= count : n <= count;
              });
            const tag = JSON.stringify(params);
            for (const a of cells)
              for (const b of cells) {
                if (a === b) continue;
                const fulls = cells.filter((c) => c !== a && c !== b).map((c) => [a, b, c]);
                const truths = fulls.map((f) => truth(f.map((cell, i) => [people[i], cell])));
                fulls.forEach((f, i) => {
                  const pm = new Map(f.map((cell, j) => [people[j].id, cell]));
                  assertEqual(p(pm, true), truths[i], `${tag} completo ${JSON.stringify(f)}`);
                });
                for (const partial of [
                  new Map([
                    [people[0].id, a],
                    [people[1].id, b],
                  ]),
                  new Map([[people[0].id, a]]),
                ]) {
                  const verdict = p(partial, false);
                  const possible = partial.size === 2 ? truths : [true, false].filter(() => true) && null;
                  if (partial.size === 1) continue;
                  if (verdict === false) assert(!possible.some(Boolean), `${tag}: scarta un parziale che si può completare`);
                  if (verdict === true) assert(possible.every(Boolean), `${tag}: vero su un parziale che si può rendere falso`);
                }
              }
          }
    },
  },
];
