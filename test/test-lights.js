// Le luci al buio: fin dove arrivano, i tre indizi (anche a mappa incompleta, contro la forza bruta) e il link.
import { createPuzzle, addCharacter, validatePuzzleShape } from "../src/model/puzzle.js";
import { resizeGrid, addZone, paintCellZone } from "../src/model/grid.js";
import { lightReaches, litCells, setLights } from "../src/model/lights.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { typeIdsFor } from "../src/editor/clueDraft.js";
import { caseMechanics } from "../src/player/caseMechanics.js";
import { encodePuzzleToFragment, decodePuzzleFromFragment } from "../src/storage/shareLink.js";
import { portraitOf } from "../src/skin/paper/looks.js";
import { culpritLine, victimTag } from "../src/player/storyWords.js";
import { assert, assertEqual } from "./assert.js";

// 4×4: le prime due colonne sono una stanza, le altre due un'altra. Raggio 2.
function scene(names = ["Anna", "Bruno", "Carla", "Vera"]) {
  const puzzle = createPuzzle("Buio");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const left = addZone(puzzle.grid, "Cucina", "#fdd");
  const right = addZone(puzzle.grid, "Salotto", "#dfd");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, c < 2 ? left.id : right.id);
  setLights(puzzle.grid, 2);
  const ids = names.map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === names.length - 1).id);
  return { puzzle, ids };
}

const place = (pairs) => new Map(pairs.map(([id, row, col]) => [id, { row, col }]));
const clueOf = (type, characterId, params = {}, negate = false) => ({ id: "x", type, characterId, params, negate });

export const tests = [
  {
    name: "luci: arrivano in diagonale fino al raggio, e non passano i muri",
    fn: () => {
      const { puzzle } = scene();
      const from = { row: 0, col: 1 };
      assert(lightReaches(puzzle.grid, from, { row: 2, col: 0 }), "stessa stanza, due passi");
      assert(!lightReaches(puzzle.grid, from, { row: 3, col: 1 }), "tre passi: no");
      assert(!lightReaches(puzzle.grid, from, { row: 0, col: 2 }), "oltre il muro: no");
      assert(!lightReaches(puzzle.grid, from, from), "la propria casella non conta");
      assertEqual(litCells(puzzle.grid, from).length, 6, "tre righe per due colonne, la propria compresa");
    },
  },
  {
    name: "luci: i tre indizi decidono appena possono",
    fn: () => {
      const { puzzle, ids } = scene();
      const [a, b, c] = ids;
      const litBy = buildPredicate(clueOf("litBy", a, { targetId: b }), puzzle);
      assertEqual(litBy(place([[a, 0, 0]]), false), undefined, "Bruno non è ancora sulla mappa");
      assertEqual(
        litBy(
          place([
            [a, 0, 0],
            [b, 1, 1],
          ]),
          false
        ),
        true
      );
      assertEqual(
        litBy(
          place([
            [a, 0, 0],
            [b, 1, 2],
          ]),
          false
        ),
        false,
        "oltre il muro"
      );
      const purple = buildPredicate(clueOf("inPurple", a), puzzle);
      assertEqual(
        purple(
          place([
            [a, 0, 0],
            [b, 1, 1],
          ]),
          false
        ),
        true
      );
      assertEqual(
        purple(
          place([
            [a, 0, 0],
            [b, 1, 3],
          ]),
          false
        ),
        undefined,
        "Carla può ancora illuminarla"
      );
      assertEqual(
        purple(
          place([
            [a, 0, 0],
            [b, 1, 3],
            [c, 2, 2],
          ]),
          true
        ),
        false
      );
      const none = buildPredicate(clueOf("lightsSeen", a, { count: 0 }), puzzle);
      assertEqual(
        none(
          place([
            [a, 0, 0],
            [b, 1, 1],
          ]),
          false
        ),
        false
      );
      assertEqual(
        none(
          place([
            [a, 0, 0],
            [b, 1, 3],
            [c, 2, 2],
          ]),
          true
        ),
        true
      );
    },
  },
  {
    name: "luci: a mappa incompleta nessun indizio scarta una soluzione possibile (forza bruta)",
    fn: () => {
      const { puzzle, ids } = scene();
      const cells = [];
      for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) cells.push({ row, col });
      const full = [];
      for (const a of cells)
        for (const b of cells)
          for (const c of cells)
            if (new Set([a.row, b.row, c.row]).size === 3 && new Set([a.col, b.col, c.col]).size === 3)
              full.push(
                new Map([
                  [ids[0], a],
                  [ids[1], b],
                  [ids[2], c],
                ])
              );
      const clues = [
        clueOf("litBy", ids[0], { targetId: ids[1] }),
        clueOf("litBy", ids[0], { targetId: [ids[1], ids[2]] }, true),
        clueOf("inPurple", ids[0]),
        clueOf("inPurple", ids[0], {}, true),
        clueOf("lightsSeen", ids[0], { count: 0 }),
        clueOf("lightsSeen", ids[0], { count: 2 }),
        clueOf("lightsSeen", ids[0], { count: 1, countCompare: "atLeast" }),
        clueOf("lightsSeen", ids[0], { count: 1, countCompare: "atMost" }, true),
      ];
      for (const clue of clues) {
        const predicate = buildPredicate(clue, puzzle);
        for (const pm of full) {
          const truth = predicate(pm, true);
          assert(truth === true || truth === false, `${clue.type}: a mappa completa decide`);
          for (const left of ids) {
            const partial = new Map(pm);
            partial.delete(left);
            const verdict = predicate(partial, false);
            assert(verdict === undefined || verdict === truth, `${clue.type}: verdetto parziale sbagliato`);
          }
        }
      }
    },
  },
  {
    name: "luci: le frasi, anche negate e al passato",
    fn: () => {
      const { puzzle, ids } = scene();
      const [a, b] = ids;
      assertEqual(describeClue(clueOf("litBy", a, { targetId: b }), puzzle), "È nella luce di Bruno.");
      assertEqual(describeClue(clueOf("lightsSeen", a, { count: 0 }), puzzle), "Non vede nessuna luce degli altri.");
      assertEqual(describeClue(clueOf("lightsSeen", a, { count: 0 }, true), puzzle), "Vede almeno una luce degli altri.");
      puzzle.tense = "past";
      assertEqual(describeClue(clueOf("inPurple", a), puzzle), "Stava nel viola.");
      assertEqual(describeClue(clueOf("lightsSeen", a, { count: 2 }), puzzle), "Vedeva esattamente 2 luci degli altri.");
    },
  },
  {
    name: "luci: solo nei casi al buio (editor, spiegazione), e viaggiano nel link",
    fn: async () => {
      const { puzzle, ids } = scene();
      assert(typeIdsFor(ids[0], puzzle).includes("litBy"), "offerto al buio");
      assert(
        caseMechanics(puzzle).some((m) => m.id === "lights"),
        "spiegata"
      );
      assertEqual(validatePuzzleShape(puzzle).valid, true);
      assertEqual(resizeGrid(puzzle.grid, 5, 5).lights.radius, 2);
      puzzle.solution = { placements: [] };
      const back = await decodePuzzleFromFragment(await encodePuzzleToFragment(puzzle));
      assertEqual(back.grid.lights.radius, 2);
      puzzle.grid.lights = { radius: 9 };
      assertEqual(validatePuzzleShape(puzzle).valid, false);
      setLights(puzzle.grid, null);
      assert(!typeIdsFor(ids[0], puzzle).includes("litBy"), "senza luci non è offerto");
      assert(!caseMechanics(puzzle).some((m) => m.id === "lights"));
    },
  },
  {
    name: "ritratti su misura e parole del furto",
    fn: () => {
      const { puzzle } = scene();
      const [a, , , victim] = puzzle.characters;
      const stock = portraitOf(a);
      a.look = { hair: "long", hairColor: "#7a3f24", accessories: ["bow", "inesistente"], accessoryColor: "javascript:alert(1)" };
      const drawn = portraitOf(a);
      assert(drawn.startsWith("<svg") && drawn !== stock, "disegnato dal suo aspetto");
      assert(!drawn.includes("javascript") && !drawn.includes("inesistente"), "valori sconosciuti o non sicuri non entrano nel disegno");
      assertEqual(culpritLine(puzzle, "Anna"), "L'assassino è: Anna");
      puzzle.story = "theft";
      assertEqual(culpritLine(puzzle, "Anna"), "Il furto è opera di: Anna");
      assertEqual(victimTag(puzzle, victim), " (Derubato)");
    },
  },
];
