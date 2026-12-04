// «Esattamente / almeno / al massimo / un numero qualsiasi» accanto ai numeri degli indizi: frasi, predicato (anche sui
// piazzamenti parziali) e ragionamento passo-passo, che deve trattare questi indizi senza i ragionamenti sui conteggi esatti.
import { createPuzzle, addCharacter, addClue } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { humanSolve } from "../src/solver/techniques/engine.js";
import { referenceSolutions } from "./reference-solver.js";
import { randomPuzzle, contextOf } from "./helpers/random-puzzle.js";
import { placementsOf } from "./helpers/unique-case.js";
import { assert, assertEqual } from "./assert.js";

// 3×3: «Sala» nelle righe 0-1, «Studio» nella riga 2; P, Q, R.
function scene() {
  const puzzle = createPuzzle("Numeri");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const hall = addZone(puzzle.grid, "Sala", "#cfe");
  const study = addZone(puzzle.grid, "Studio", "#fec");
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? hall : study).id);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  return { puzzle, hall, study, people };
}
const inHall = (hall, count, countCompare) => ({
  id: "x",
  type: "peopleCount",
  characterId: null,
  params: { count, countCompare, axis: "room", zoneId: hall.id },
});
const cells = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push({ row: r, col: c });

export const tests = [
  {
    name: "numeri: le frasi con «almeno», «al massimo», «un numero qualsiasi» (anche per le distanze)",
    fn: () => {
      const { puzzle, hall, people } = scene();
      assertEqual(describeClue(inHall(hall, 2, "atLeast"), puzzle), 'Almeno 2 persone si trovano nella stanza "Sala".');
      assertEqual(describeClue(inHall(hall, 2, "atMost"), puzzle), 'Al massimo 2 persone si trovano nella stanza "Sala".');
      assertEqual(describeClue(inHall(hall, 2, "any"), puzzle), 'Un numero qualsiasi di persone si trovano nella stanza "Sala".');
      const far = (distanceCompare) => ({
        id: "d",
        type: "directionDistance",
        characterId: people[0].id,
        params: { direction: "north", distance: 2, distanceCompare, targetId: people[1].id },
      });
      assertEqual(describeClue(far("atLeast"), puzzle), "È ad almeno 2 righe a nord di Q.");
      assertEqual(describeClue(far("atMost"), puzzle), "È a non più di 2 righe a nord di Q.");
      assertEqual(describeClue(far("any"), puzzle), "È a nord di Q.");
    },
  },
  {
    name: "numeri: su ogni piazzamento completo il predicato conta giusto, e su un parziale scarta solo ciò che nessun completamento salva",
    fn: () => {
      const { puzzle, hall, people } = scene();
      const inside = (cell) => cell.row < 2;
      for (const cmp of ["exactly", "atLeast", "atMost", "any"])
        for (const n of [0, 1, 2, 3]) {
          const p = buildPredicate(inHall(hall, n, cmp), puzzle);
          const holds = (count) =>
            cmp === "exactly" ? count === n : cmp === "atLeast" ? count >= n : cmp === "atMost" ? count <= n : true;
          for (const a of cells)
            for (const b of cells) {
              if (a === b) continue;
              const partial = new Map([
                [people[0].id, a],
                [people[1].id, b],
              ]);
              let someone = false;
              for (const c of cells) {
                if (c === a || c === b) continue;
                const count = [a, b, c].filter(inside).length;
                const full = new Map([...partial, [people[2].id, c]]);
                assertEqual(p(full, true), holds(count), `${cmp} ${n}: ${count}`);
                if (holds(count)) someone = true;
              }
              if (p(partial, false) === false) assert(!someone, `${cmp} ${n}: scarta un parziale che si può completare`);
            }
        }
    },
  },
  {
    name: "numeri: il ragionamento passo-passo, con indizi «almeno / al massimo», arriva alla stessa soluzione della ricerca esatta",
    fn: () => {
      let checked = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const puzzle = randomPuzzle(seed, { maxClues: 4 });
        const ctx = contextOf(puzzle);
        if (ctx.zones.length === 0) continue;
        const cmp = seed % 2 ? "atLeast" : "atMost";
        addClue(puzzle, null, "peopleCount", {
          count: 1 + (seed % 2),
          countCompare: cmp,
          axis: "room",
          zoneId: ctx.zones[seed % ctx.zones.length],
        });
        const expected = referenceSolutions(puzzle);
        const result = humanSolve(puzzle, { maxWork: 2e6 });
        if (result.status === "limit") continue;
        checked++;
        if (expected.length === 0) assertEqual(result.status, "contradiction", `caso ${seed}`);
        else if (expected.length >= 2) assertEqual(result.status, "ambiguous", `caso ${seed}`);
        else {
          assertEqual(result.status, "solved", `caso ${seed}`);
          for (const [id, cell] of placementsOf(expected[0])) {
            assertEqual(result.placements.get(id)?.row, cell.row, `caso ${seed}: riga di ${id}`);
            assertEqual(result.placements.get(id)?.col, cell.col, `caso ${seed}: colonna di ${id}`);
          }
        }
      }
      assert(checked >= 20, `casi controllati: ${checked}`);
    },
  },
];
