// «È accanto a un letto, direttamente a nord o a sud»: «È accanto a» con il lato (stessa colonna / stessa riga) — frasi e predicato.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { objectTypeTargetId } from "../src/model/icons.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { dependenciesOf } from "../src/solver/predicates/dependencies.js";
import { assertEqual } from "./assert.js";

// 4×4, una sola stanza; un letto in (1,1), una finestra sul bordo nord di (0,3) e una sul bordo ovest di (3,0).
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const room = addZone(puzzle.grid, "Camera", "#cfe");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, room.id);
  placeObject(puzzle.grid, "bed", 1, 1);
  placeObject(puzzle.grid, "window", 0, 3, "N");
  placeObject(puzzle.grid, "window", 3, 0, "W");
  const a = addCharacter(puzzle, "A", "person1", false);
  return { puzzle, a };
}
const clue = (a, targetId, side) => ({ id: "x", type: "adjacent", characterId: a.id, params: { targetId, ...(side ? { side } : {}) } });
const at = (a, row, col) => new Map([[a.id, { row, col }]]);

export const tests = [
  {
    name: "accanto con il lato: le frasi",
    fn: () => {
      const { puzzle, a } = scene();
      const bed = objectTypeTargetId("bed");
      assertEqual(describeClue(clue(a, bed), puzzle), "È accanto a un letto.");
      assertEqual(describeClue(clue(a, bed, "vertical"), puzzle), "È accanto a un letto, direttamente a nord o a sud.");
      assertEqual(describeClue(clue(a, bed, "horizontal"), puzzle), "È accanto a un letto, direttamente a est o a ovest.");
      assertEqual(describeClue(clue(a, bed, "west"), puzzle), "È accanto a un letto, direttamente a ovest.");
      const together = (side) => ({
        ...clue(a, objectTypeTargetId("plant"), side),
        params: { targetId: objectTypeTargetId("plant"), side, withOther: true },
      });
      assertEqual(describeClue(together(""), puzzle), "È accanto a una pianta, insieme a qualcun altro.");
      assertEqual(describeClue(together("west"), puzzle), "È accanto a una pianta, direttamente a ovest, insieme a qualcun altro.");
    },
  },
  {
    name: "accanto con il lato: a nord o a sud vuole la stessa colonna, a est o a ovest la stessa riga",
    fn: () => {
      const { puzzle, a } = scene();
      const bed = objectTypeTargetId("bed");
      const any = buildPredicate(clue(a, bed), puzzle);
      const ns = buildPredicate(clue(a, bed, "vertical"), puzzle);
      const ew = buildPredicate(clue(a, bed, "horizontal"), puzzle);
      for (const [row, col, anyOk, nsOk, ewOk] of [
        [0, 1, true, true, false], // a nord del letto
        [2, 1, true, true, false], // a sud
        [1, 0, true, false, true], // a ovest
        [1, 2, true, false, true], // a est
        [0, 0, false, false, false], // in diagonale
        [3, 1, false, false, false], // stessa colonna ma lontano
      ]) {
        assertEqual(any(at(a, row, col), true), anyOk, `qualunque lato (${row},${col})`);
        assertEqual(ns(at(a, row, col), true), nsOk, `nord o sud (${row},${col})`);
        assertEqual(ew(at(a, row, col), true), ewOk, `est o ovest (${row},${col})`);
      }
      assertEqual(ns(new Map(), false), undefined); // non ancora piazzata
    },
  },
  {
    name: "accanto con un lato solo: la persona è da quel lato del bersaglio (a ovest = alla sua sinistra)",
    fn: () => {
      const { puzzle, a } = scene();
      const bed = objectTypeTargetId("bed");
      const side = (s) => buildPredicate(clue(a, bed, s), puzzle);
      const cells = { north: [0, 1], south: [2, 1], west: [1, 0], east: [1, 2] };
      for (const s of Object.keys(cells))
        for (const [other, [row, col]] of Object.entries(cells))
          assertEqual(side(s)(at(a, row, col), true), s === other, `${s} in ${other}`);
    },
  },
  {
    name: "accanto con il lato: una finestra è dal lato del suo muro",
    fn: () => {
      const { puzzle, a } = scene();
      const win = objectTypeTargetId("window");
      const ns = buildPredicate(clue(a, win, "vertical"), puzzle);
      const ew = buildPredicate(clue(a, win, "horizontal"), puzzle);
      assertEqual(ns(at(a, 0, 3), true), true); // finestra sul muro nord della casella
      assertEqual(ew(at(a, 0, 3), true), false);
      assertEqual(ew(at(a, 3, 0), true), true); // finestra sul muro ovest
      assertEqual(ns(at(a, 3, 0), true), false);
      // chi ha la finestra sul muro nord della casella è a sud della finestra; chi l'ha sul muro ovest è a est
      assertEqual(buildPredicate(clue(a, win, "south"), puzzle)(at(a, 0, 3), true), true);
      assertEqual(buildPredicate(clue(a, win, "north"), puzzle)(at(a, 0, 3), true), false);
      assertEqual(buildPredicate(clue(a, win, "east"), puzzle)(at(a, 3, 0), true), true);
    },
  },
  {
    name: "accanto insieme a qualcun altro: l'altra persona è accanto alla STESSA pianta, e finché manca qualcuno non si decide",
    fn: () => {
      // 1×5 senza muri: due piante in (0,0) e (0,4); A, B e C
      const puzzle = createPuzzle("Piante");
      puzzle.grid = resizeGrid(puzzle.grid, 1, 5);
      placeObject(puzzle.grid, "plant", 0, 0);
      placeObject(puzzle.grid, "plant", 0, 4);
      const [a, b, c] = ["A", "B", "C"].map((n, i) => addCharacter(puzzle, n, `person${i + 1}`, false));
      const spec = { id: "x", type: "adjacent", characterId: a.id, params: { targetId: objectTypeTargetId("plant"), withOther: true } };
      const p = buildPredicate(spec, puzzle);
      const pm = (...cells) =>
        new Map(
          [a, b, c]
            .map((ch, i) => [ch, cells[i]])
            .filter(([, cell]) => cell)
            .map(([ch, [r, col]]) => [ch.id, { row: r, col }])
        );
      assertEqual(p(pm([0, 1], [0, 3], [0, 2]), true), false); // B accanto all'altra pianta: non basta
      assertEqual(p(pm([0, 1], [0, 3], null), false), undefined); // C non ancora piazzato
      assertEqual(p(pm([0, 1], [0, 2], [0, 3]), true), false); // B e C non toccano la pianta di A
      // con una terza pianta in mezzo, A e B ai suoi due lati sono accanto alla stessa: basta, anche con C non ancora piazzato
      placeObject(puzzle.grid, "plant", 0, 2);
      assertEqual(buildPredicate(spec, puzzle)(pm([0, 1], [0, 3], null), false), true);
      assertEqual(dependenciesOf(spec, puzzle).all, true); // dipende da tutti: chiunque può essere l'altro
      // «insieme a una donna»: B (uomo) accanto alla stessa pianta non basta, C (donna) sì
      b.gender = "male";
      c.gender = "female";
      const woman = buildPredicate({ ...spec, params: { ...spec.params, otherWho: "female" } }, puzzle);
      assertEqual(woman(pm([0, 1], [0, 3], null), false), undefined); // B è un uomo: non conta, si aspetta C
      assertEqual(woman(pm([0, 1], null, [0, 3]), false), true); // C, una donna, accanto alla stessa pianta
      assertEqual(
        describeClue({ ...spec, params: { ...spec.params, otherWho: "female" } }, puzzle),
        "È accanto a una pianta, insieme a una donna."
      );
    },
  },
];
