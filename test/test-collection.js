// A private collection (storage/collectionStore.js): one file with many cases, imported into this browser.
import { importCollection, getCollections, removeCollection, resetCase, resetCollection } from "../src/storage/collectionStore.js";
import * as store from "../src/storage/puzzleStore.js";
import { createEffectiveSolution } from "../src/player/effectiveSolution.js";
import { uniqueCase } from "./helpers/unique-case.js";
import { getSource, saveSource, removeSource, syncPrivateCollection } from "../src/storage/privateSource.js";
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
      assertEqual(getCollections()[0].ids.join(), "coll_libro_002,coll_libro_001");
      store.save({ ...store.get("coll_libro_001"), completed: true, bestTimeSeconds: 42 });
      importCollection(file(cases));
      assertEqual(store.get("coll_libro_001").bestTimeSeconds, 42);
      removeCollection("libro");
      assertEqual(getCollections().length, 0);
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
  {
    name: "raccolte multiple: due libri con gli stessi numeri convivono, ognuno col suo titolo, e si tolgono a parte",
    fn: () => {
      localStorage.clear();
      const book = (title) =>
        JSON.stringify({ format: "murdoku-collection", version: 1, title, cases: [aCase("coll_001"), aCase("coll_002")] });
      importCollection(book("Murdoku 1"));
      importCollection(book("Murdoku 2"));
      const all = getCollections();
      assertEqual(all.map((c) => c.title).join(), "Murdoku 1,Murdoku 2");
      assertEqual(all[0].ids.join(), "coll_murdoku-1_001,coll_murdoku-1_002");
      assertEqual(all[1].ids.join(), "coll_murdoku-2_001,coll_murdoku-2_002");
      assertEqual(store.list().length, 4);
      store.save({ ...store.get("coll_murdoku-2_001"), completed: true, bestTimeSeconds: 7 });
      importCollection(book("Murdoku 2")); // lo stesso libro di nuovo: si sostituisce, non si aggiunge, e i progressi restano
      assertEqual(getCollections().length, 2);
      assertEqual(store.get("coll_murdoku-2_001").bestTimeSeconds, 7);
      removeCollection("murdoku-1");
      assertEqual(
        getCollections()
          .map((c) => c.key)
          .join(),
        "murdoku-2"
      );
      assertEqual(store.list().length, 2);
      removeCollection("murdoku-2");
    },
  },
  {
    name: "raccolte multiple: la raccolta della prima versione passa al nuovo schema con i progressi di ogni caso",
    fn: () => {
      localStorage.clear();
      const one = aCase("coll_001");
      store.save({ ...one, completed: true, bestTimeSeconds: 33 });
      store.saveProgress("coll_001", { placements: "x" });
      localStorage.setItem("murdoku:collection", JSON.stringify({ title: "Murdoku 2", ids: ["coll_001"] }));
      const all = getCollections();
      assertEqual(all.length, 1);
      assertEqual(all[0].ids.join(), "coll_murdoku-2_001");
      assertEqual(store.get("coll_murdoku-2_001").bestTimeSeconds, 33);
      assertEqual(store.getProgress("coll_murdoku-2_001").placements, "x");
      assertEqual(store.get("coll_001"), null);
      assertEqual(localStorage.getItem("murdoku:collection"), null);
      removeCollection("murdoku-2");
    },
  },
  {
    name: "raccolta privata: la sorgente (repository, file, chiave) si controlla, e scarica da GitHub tutti i file con la chiave nell'intestazione",
    fn: async () => {
      localStorage.clear();
      for (const bad of [
        { repo: "senza-barra", paths: "a.json", token: "k" },
        { repo: "a/b", paths: "../a.json", token: "k" },
        { repo: "a/b", paths: "a.txt", token: "k" },
        { repo: "a/b", paths: "", token: "k" },
        { repo: "a/b", paths: "a.json", token: "" },
      ]) {
        let refused = false;
        try {
          saveSource(bad);
        } catch {
          refused = true;
        }
        assert(refused, `rifiutata: ${JSON.stringify(bad)}`);
      }
      assertEqual(getSource(), null);
      assertEqual((await syncPrivateCollection()).status, "none");
      saveSource({ repo: "me/privato", paths: "Murdoku1-raccolta.json, Murdoku2-raccolta.json", token: "chiave-segreta" });
      assertEqual(getSource().paths.length, 2);
      const calls = [];
      const bodies = {
        "Murdoku1-raccolta.json": JSON.stringify({
          format: "murdoku-collection",
          version: 1,
          title: "Libro uno",
          cases: [aCase("coll_001")],
        }),
        "Murdoku2-raccolta.json": JSON.stringify({
          format: "murdoku-collection",
          version: 1,
          title: "Libro due",
          cases: [aCase("coll_001")],
        }),
      };
      const ok = async (url, init) => (
        calls.push({ url, init }),
        {
          ok: true,
          status: 200,
          headers: new Map([["ETag", `"${url.slice(-12)}"`]]),
          text: async () => bodies[decodeURIComponent(url.split("/").pop())],
        }
      );
      const first = await syncPrivateCollection({ fetchImpl: ok, now: 1000 });
      assertEqual(first.status, "imported");
      assertEqual(first.count, 2);
      assertEqual(
        getCollections()
          .map((c) => c.title)
          .join(),
        "Libro uno,Libro due"
      ); // tutte e due, insieme
      assertEqual(calls[0].url, "https://api.github.com/repos/me/privato/contents/Murdoku1-raccolta.json");
      assertEqual(calls[0].init.headers.Authorization, "Bearer chiave-segreta");
      assert(!calls.some((c) => c.url.includes("chiave-segreta")), "la chiave non sta nell'indirizzo");
      assertEqual((await syncPrivateCollection({ fetchImpl: ok, now: 2000 })).status, "recent"); // guardata da poco
      const notModified = async (url, init) => (calls.push({ url, init }), { ok: false, status: 304, headers: new Map() });
      assertEqual((await syncPrivateCollection({ fetchImpl: notModified, now: 10 * 60 * 1000 })).status, "unchanged");
      assert(calls[calls.length - 1].init.headers["If-None-Match"], "chiede solo se è cambiato");
      for (const status of [401, 404, 500]) {
        let message = "";
        try {
          await syncPrivateCollection({ force: true, fetchImpl: async () => ({ ok: false, status, headers: new Map() }) });
        } catch (err) {
          message = err.message;
        }
        assert(message.length > 0, `un errore a parole per ${status}`);
      }
      removeSource();
      assertEqual(getSource(), null);
      for (const c of getCollections()) removeCollection(c.key);
    },
  },
  {
    name: "raccolte: «da capo» azzera completamento, miglior tempo e partita in corso, solo dei casi della raccolta",
    fn: () => {
      localStorage.clear();
      importCollection(
        JSON.stringify({ format: "murdoku-collection", version: 1, title: "Libro", cases: [aCase("coll_001"), aCase("coll_002")] })
      );
      for (const id of ["coll_libro_001", "coll_libro_002"]) {
        store.save({ ...store.get(id), completed: true, bestTimeSeconds: 9 });
        store.saveProgress(id, { placements: "x" });
      }
      resetCase("coll_libro_001");
      assertEqual(store.get("coll_libro_001").completed, undefined);
      assertEqual(store.get("coll_libro_001").bestTimeSeconds, undefined);
      assertEqual(store.getProgress("coll_libro_001"), null);
      assertEqual(store.get("coll_libro_002").bestTimeSeconds, 9);
      assertEqual(store.list().find((e) => e.id === "coll_libro_001").completed, false);
      resetCollection("libro");
      assertEqual(store.get("coll_libro_002").completed, undefined);
      assertEqual(store.getProgress("coll_libro_002"), null);
      assertEqual(getCollections()[0].ids.length, 2); // i casi restano
      removeCollection("libro");
    },
  },
];
