// A private collection (storage/collectionStore.js): one file with many cases, imported into this browser.
import { importCollection, getCollection, removeCollection } from "../src/storage/collectionStore.js";
import * as store from "../src/storage/puzzleStore.js";
import { createEffectiveSolution } from "../src/player/effectiveSolution.js";
import { uniqueCase } from "./helpers/unique-case.js";
import { assert, assertEqual } from "./assert.js";

function aCase(id) {
  for (let seed = 1; seed < 200; seed++) {
    const puzzle = uniqueCase(seed);
    if (puzzle) return { ...structuredClone(puzzle), id, title: id };
  }
  throw new Error("nessun caso unico trovato");
}
const file = (cases) => JSON.stringify({ format: "murdoku-collection", version: 1, title: "Libro", cases });

export const tests = [
  {
    name: "raccolta: si importa in ordine, ricorda i progressi se reimportata, e si toglie tutta",
    fn: () => {
      localStorage.clear();
      const cases = [aCase("coll_002"), aCase("coll_001")];
      assertEqual(importCollection(file(cases)), 2);
      assertEqual(getCollection().ids.join(), "coll_002,coll_001");
      store.save({ ...store.get("coll_001"), completed: true, bestTimeSeconds: 42 });
      importCollection(file(cases));
      assertEqual(store.get("coll_001").bestTimeSeconds, 42);
      removeCollection();
      assertEqual(getCollection(), null);
      assertEqual(store.list().length, 0);
    },
  },
  {
    name: "raccolta: un file che non è una raccolta, o con un caso estraneo, non scrive niente",
    fn: () => {
      localStorage.clear();
      for (const bad of ["{", JSON.stringify({ cases: [] }), file([aCase("coll_001"), aCase("mio_caso")])]) {
        let refused = false;
        try {
          importCollection(bad);
        } catch {
          refused = true;
        }
        assert(refused, bad.slice(0, 40));
        assertEqual(store.list().length, 0);
      }
    },
  },
  {
    name: "raccolta: la soluzione già dimostrata si usa senza rifare la ricerca, ma solo per i casi della raccolta",
    fn: async () => {
      const searches = [];
      const deps = {
        validateSolution: () => ({ valid: true }),
        checkUniquenessAsync: () => (searches.push(1), Promise.resolve({ solutionCount: 1, truncated: false })),
        deriveSolutionAsync: () => Promise.reject(new Error("non serve")),
      };
      const proven = { ...aCase("coll_001"), verifiedSolution: true };
      assertEqual((await createEffectiveSolution(proven, deps).get()).status, "unique");
      assertEqual(searches.length, 0);
      await createEffectiveSolution({ ...proven, id: "altro" }, deps).get();
      assertEqual(searches.length, 1);
    },
  },
];
