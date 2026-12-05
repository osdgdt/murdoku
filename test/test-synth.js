// The synthetic cases for the network that generates cases (tools/lib/synth/) and the schema it is built on (tools/lib/clue-schema.mjs).
import { clueSchema } from "../tools/lib/clue-schema.mjs";
import { synthCase, bookLikePool } from "../tools/lib/synth/case.mjs";
import { buildMap, chooseShape, unknownThemeObjects } from "../tools/lib/synth/map.mjs";
import { castAndSolve } from "../tools/lib/synth/cast.mjs";
import { THEME_IDS } from "../tools/lib/synth/themes.mjs";
import { CLUE_TYPES, characterClueTypeIds, genericClueTypeIds } from "../src/model/clueTypes.js";
import { OBJECT_TYPES } from "../src/model/icons.js";
import { capacityOf, hasSectors, hasFloors } from "../src/model/sectors.js";
import { validateSolution, checkUniqueness } from "../src/solver/validator.js";
import { humanSolve } from "../src/solver/techniques/engine.js";
import { rng } from "../src/solver/composer.js";
import { validatePuzzleShape } from "../src/model/puzzle.js";
import { assert, assertEqual } from "./assert.js";

// The house rules every synthetic case keeps (houseRules.mjs, themes.mjs).
function assertHouseRules(puzzle) {
  const victim = puzzle.characters.find((c) => c.isVictim);
  assert(victim && /^V/.test(victim.name), "il nome della vittima comincia con V");
  const suspects = puzzle.characters.filter((c) => !c.isVictim).map((c) => c.name);
  assertEqual(
    JSON.stringify(suspects),
    JSON.stringify([...suspects].sort((a, b) => a.localeCompare(b, "it"))),
    "sospettati in ordine alfabetico"
  );
  assertEqual(puzzle.characters.length, capacityOf(puzzle.grid), "tante persone quante ne tiene la mappa");
  assert(!puzzle.clues.some((c) => c.type === "closerTo"), "«più vicino a» non si usa");
}

export const tests = [
  {
    name: "schema per la rete: tutti i tipi pubblici, parametri solo dati, oggetti con i loro attributi",
    fn: () => {
      const schema = clueSchema();
      const ids = schema.clueTypes.map((t) => t.id);
      assertEqual(ids.length, characterClueTypeIds().length + genericClueTypeIds().length);
      for (const type of schema.clueTypes) {
        assert(CLUE_TYPES[type.id] && !CLUE_TYPES[type.id].internal, type.id);
        assertEqual(type.params.length, CLUE_TYPES[type.id].params.length, type.id);
        for (const p of type.params) assert(p.name && p.kind, `${type.id}: ${JSON.stringify(p)}`);
      }
      assertEqual(JSON.stringify(JSON.parse(JSON.stringify(schema))), JSON.stringify(schema), "solo dati, niente funzioni");
      assertEqual(schema.objectTypes.length, Object.keys(OBJECT_TYPES).length);
      assert(schema.objectTypes.find((o) => o.id === "chair").seat, "la sedia è una seduta");
      assert(schema.objectTypes.find((o) => o.id === "window").edge, "la finestra sta su un muro");
      assertEqual(schema.propertyParams.objectTypeId, "sittingOn");
      assert(
        schema.condition.params.some((p) => p.name === "property"),
        "le condizioni di «più condizioni»"
      );
    },
  },
  {
    name: "sintetici: i temi nominano solo oggetti che l'app conosce",
    fn: () => assertEqual(unknownThemeObjects().join(", "), ""),
  },
  {
    name: "sintetici: ogni tema dà mappe valide con persone piazzate secondo le regole (anche treno, piani, mare, sigilli)",
    fn: () => {
      const seen = new Set();
      for (const theme of THEME_IDS) {
        for (const [layout, rows, cols] of [
          [null, 7, 7],
          ["train", null, null],
          ["floors", null, null],
        ]) {
          if (layout === "train" && theme !== "west") continue;
          if (layout === "floors" && theme !== "house") continue;
          let ok = false;
          for (let seed = 1; seed <= 20 && !ok; seed++) {
            const random = rng(seed * 101);
            const shape = chooseShape(theme, random, { rows, cols, layout });
            const puzzle = buildMap(theme, shape, random);
            if (!puzzle || !castAndSolve(puzzle, theme, random)) continue;
            ok = true;
            assertEqual(validatePuzzleShape(puzzle).length ?? 0, 0, `${theme}: forma ${JSON.stringify(validatePuzzleShape(puzzle))}`);
            assert(validateSolution(puzzle).valid, `${theme}: ${JSON.stringify(validateSolution(puzzle).violations)}`);
            assertHouseRules(puzzle);
            if (layout === "train") assert(hasSectors(puzzle.grid) && !hasFloors(puzzle.grid), "il treno ha i vagoni");
            if (layout === "floors") assert(hasFloors(puzzle.grid), "il palazzo ha i piani");
            for (const z of puzzle.grid.zones) if (z.terrain) seen.add(z.terrain);
            if (puzzle.grid.cells.some((row) => row.some((c) => c.seal))) seen.add("seal");
          }
          assert(ok, `${theme} ${layout ?? ""}: nessuna mappa in 20 semi`);
        }
      }
      // the sea and the seals come out with the seeds above too
      for (let seed = 1; seed <= 30 && !(seen.has("water") && seen.has("seal")); seed++) {
        for (const theme of ["sea", "egypt"]) {
          const random = rng(seed * 7);
          const puzzle = buildMap(theme, chooseShape(theme, random, { rows: 8, cols: 8 }), random);
          for (const z of puzzle?.grid.zones ?? []) if (z.terrain) seen.add(z.terrain);
          if (puzzle?.grid.cells.some((row) => row.some((c) => c.seal))) seen.add("seal");
        }
      }
      assert(seen.has("water") && seen.has("ship"), "il mare: l'Acqua e le navi");
      assert(seen.has("seal"), "l'Egitto: i sigilli");
    },
  },
  {
    name: "sintetici: un caso tenuto ha soluzione unica, il livello chiesto e le regole di casa; nessun indizio nomina un oggetto preciso",
    fn: () => {
      let kept = null;
      for (let seed = 1; seed <= 8 && !kept; seed++) {
        const result = synthCase({ seed, theme: "house", level: "easy", rows: 6, cols: 6, timeMs: 20_000 });
        if (result.puzzle) kept = result;
      }
      assert(kept, "nessun caso facile 6×6 in 8 semi");
      const { puzzle, meta } = kept;
      assertEqual(meta.level, "easy");
      assertEqual(puzzle.difficulty, "easy");
      const check = checkUniqueness(puzzle, { maxSolutions: 2 });
      assert(check.exhausted && check.solutionCount === 1, "soluzione unica");
      assert(validateSolution(puzzle).valid, "la soluzione dichiarata rispetta gli indizi");
      assertEqual(humanSolve(puzzle).level, "easy");
      assertHouseRules(puzzle);
      const objectIds = puzzle.grid.objects.map((o) => `"${o.id}"`);
      for (const clue of puzzle.clues) {
        const text = JSON.stringify(clue.params);
        assert(!objectIds.some((id) => text.includes(id)), `oggetto preciso: ${JSON.stringify(clue)}`);
      }
      // the same seed, the same case
      const again = synthCase({ seed: meta.seed, theme: "house", level: "easy", rows: 6, cols: 6, timeMs: 20_000 });
      assertEqual(JSON.stringify(again.puzzle.clues), JSON.stringify(puzzle.clues));
    },
  },
  {
    name: "sintetici: i candidati seguono le proporzioni del libro e mai un oggetto preciso",
    fn: () => {
      const pool = [];
      for (let i = 0; i < 3000; i++) pool.push({ type: "sharesWith", params: { targetId: "objtype:table" } });
      for (let i = 0; i < 300; i++) pool.push({ type: "adjacent", params: { targetId: "objtype:table" } });
      for (let i = 0; i < 300; i++) pool.push({ type: "adjacent", params: { targetId: "obj_x" } });
      const shaped = bookLikePool(pool, rng(3));
      const count = (type) => shaped.filter((c) => c.type === type).length;
      assert(!shaped.some((c) => c.params.targetId === "obj_x"), "nessun oggetto preciso");
      assert(count("adjacent") > count("sharesWith"), `accanto (${count("adjacent")}) più di condivide (${count("sharesWith")})`);
    },
  },
];
