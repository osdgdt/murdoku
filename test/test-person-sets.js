// «Uno fra A, B o C …»: un indizio su un insieme di persone (`someoneOfSet`): le frasi, il predicato (uguale a un OR dello stesso
// indizio su ciascuna persona, anche con persone non ancora piazzate e con «no»), le dipendenze e la pulizia quando una persona sparisce.
import { createPuzzle, addCharacter, addClue, removeCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { collectClueRefs } from "../src/model/clueRefs.js";
import { missingParams } from "../src/editor/clueDraft.js";
import { assert, assertEqual } from "./assert.js";

// 4×4, rooms "Ufficio" (rows 0-1) and "Cortile" (rows 2-3), a plant at (3,3); people V (victim), A, B, C.
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const office = addZone(puzzle.grid, "Ufficio", "#cfe");
  const yard = addZone(puzzle.grid, "Cortile", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? office : yard).id);
  placeObject(puzzle.grid, "plant", 3, 3);
  const [v, a, b, c] = ["V", "A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 0));
  return { puzzle, v, a, b, c, office, yard };
}
const at = (entries) => new Map(entries.map(([ch, row, col]) => [ch.id, { row, col }]));
const setClue = (people, nested, negate = false) => ({
  id: "s",
  type: "someoneOfSet",
  characterId: null,
  params: { personIds: people.map((p) => p.id), customClue: nested },
  negate,
});
const orOf = (puzzle, people, nested, pm, complete) => {
  const results = people.map((p) =>
    buildPredicate({ id: "x", characterId: p.id, type: nested.type, params: nested.params, negate: nested.negate }, puzzle)(pm, complete)
  );
  if (results.includes(true)) return true;
  return results.includes(undefined) ? undefined : false;
};

export const tests = [
  {
    name: "insieme di persone: le frasi («Uno fra…», «Nessuno fra…») e l'indizio incompleto",
    fn: () => {
      const { puzzle, a, b, c, office } = scene();
      const inOffice = { type: "inRoom", params: { zoneId: office.id } };
      assertEqual(describeClue(setClue([a, b], inOffice), puzzle), 'Uno fra A o B si trova nella stanza "Ufficio".');
      assertEqual(describeClue(setClue([a, b, c], inOffice, true), puzzle), 'Nessuno fra A, B o C si trova nella stanza "Ufficio".');
      assert(missingParams(setClue([a, b], null)).length > 0, "manca l'indizio interno");
      assert(missingParams(setClue([], inOffice)).length > 0, "manca l'insieme");
      assertEqual(missingParams(setClue([a, b], inOffice)).length, 0);
    },
  },
  {
    name: "insieme di persone: vale come l'OR dello stesso indizio su ciascuna persona, anche con «no» e persone non piazzate",
    fn: () => {
      const { puzzle, a, b, c, office } = scene();
      const nesteds = [
        { type: "inRoom", params: { zoneId: office.id } },
        { type: "adjacent", params: { targetId: c.id } },
        { type: "inRowOrCol", params: { axis: "row", index: 2 } },
      ];
      const cells = [];
      for (let r = 0; r < 4; r++) for (let col = 0; col < 4; col++) cells.push([r, col]);
      for (const nested of nesteds) {
        const holds = buildPredicate(setClue([a, b], nested), puzzle);
        const none = buildPredicate(setClue([a, b], nested, true), puzzle);
        for (const [ra, ca] of cells) {
          for (const [rb, cb] of [
            [0, 0],
            [1, 2],
            [3, 1],
            [2, 3],
          ]) {
            for (const withC of [true, false]) {
              const pm = at([[a, ra, ca], [b, rb, cb], ...(withC ? [[c, 3, 0]] : [])]);
              for (const complete of [true, false]) {
                const expected = orOf(puzzle, [a, b], nested, pm, complete);
                assertEqual(holds(pm, complete), expected, `${nested.type}: ${JSON.stringify([ra, ca, rb, cb, withC, complete])}`);
                assertEqual(none(pm, complete), expected === undefined ? undefined : !expected, "«no» = nessuno dell'insieme");
              }
            }
          }
        }
      }
      // non ancora piazzati: indeciso finché nessuno la soddisfa, vero appena uno sì
      const holds = buildPredicate(setClue([a, b], nesteds[0]), puzzle);
      assertEqual(holds(at([[a, 3, 3]]), false), undefined, "B non ancora piazzato");
      assertEqual(holds(at([[a, 0, 0]]), false), true, "A è già nell'Ufficio");
      assertEqual(
        holds(
          at([
            [a, 3, 3],
            [b, 2, 2],
          ]),
          true
        ),
        false,
        "tutti e due nel Cortile"
      );
    },
  },
  {
    name: "insieme di persone: le dipendenze (le persone dell'insieme e quelle dell'indizio interno) e i riferimenti annidati",
    fn: () => {
      const { puzzle, a, b, c, v, office } = scene();
      const clue = setClue([a, b], { type: "adjacent", params: { targetId: c.id } });
      const dep = dependenciesOf(clue, puzzle);
      assert(dep.ids && [a, b, c].every((p) => dep.ids.has(p.id)) && !dep.ids.has(v.id), "A, B e C, non V");
      const refs = collectClueRefs(clue.params);
      assert(
        [a, b, c].every((p) => refs.includes(p.id)),
        "gli id annidati si trovano"
      );
      // un indizio interno non locale rende non locale anche l'insieme
      assertEqual(dependenciesOf(setClue([a, b], { type: "hasRole", params: { roleId: "*" } }), puzzle).all, true);
      assert(office.id, "stanza");
    },
  },
  {
    name: "insieme di persone: togliendo una persona l'insieme si accorcia; l'ultima toglie l'indizio; l'annidato perde chi non c'è più",
    fn: () => {
      const { puzzle, a, b, c } = scene();
      addClue(puzzle, null, "someoneOfSet", { personIds: [a.id, b.id], customClue: { type: "adjacent", params: { targetId: c.id } } });
      removeCharacter(puzzle, b.id);
      assertEqual(puzzle.clues.length, 1);
      assertEqual(puzzle.clues[0].params.personIds.length, 1, "l'insieme si è accorciato");
      removeCharacter(puzzle, c.id); // il bersaglio dell'indizio interno sparisce: l'indizio non regge più
      assertEqual(puzzle.clues.length, 0, "l'indizio che nomina una persona scomparsa se ne va");
    },
  },
];
