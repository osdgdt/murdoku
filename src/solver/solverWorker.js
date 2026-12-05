// Worker entry point: runs the three heavy, potentially-slow solver
// operations (computeHintChain, deriveSolution, checkUniqueness) off the
// main thread, so a pathologically slow search (some clue predicates are
// only decidable once the board is complete, and solvePuzzle has no
// internal wall-clock check) never freezes the page — only the requester
// waits, everything else on the page stays interactive. Pure message
// dispatch, no DOM/window access is available or needed here (none of the
// imported modules touch document/window).
//
// Protocol:
//   request  -> { id: number, type: "computeHintChain"|"deriveSolution"|"checkUniqueness"|"analyze"|"compose"|"entails"|
//                 "findPremises"|"verifyDeductions"|"deductionsFromSolver", payload, progress?: boolean }
//   response -> { id: number, ok: true, result } | { id: number, ok: false, error: string }
//   while it works, and only for a request that set `progress`:  { id: number, progress: number }  (0..1, an estimate,
//   never going back); these are not answers: the request stays open until the one with `ok`
// `error` is always a plain string (not an Error instance) — reconstructed
// as a real Error on the client side instead, avoiding any doubt about
// Error's structured-clone support varying across engines.
// NOTE: no static imports on purpose. The solver modules pull in i18n.js,
// which uses top-level await to load the English dictionary; a module worker
// whose graph is still evaluating when the first message arrives silently
// drops it. So `self.onmessage` is installed synchronously below, and the
// real modules are loaded lazily — requests simply wait on `ready`.
let handlers = null;
const ready = (async () => {
  const [{ computeHintChain }, { deriveSolution }, { checkUniqueness }, { analyzePuzzle }, { proposeClueSet }] = await Promise.all([
    import("./hints.js"),
    import("./deriveSolution.js"),
    import("./validator.js"),
    import("./analysis.js"),
    import("./composer.js"),
  ]);
  // `report(fraction)` is the request's progress callback, or null when the page did not ask for progress
  handlers = {
    computeHintChain: (payload, report) =>
      computeHintChain(payload.puzzle, payload.currentPlacements, payload.candidates, { unlimited: true, onProgress: report }),
    deriveSolution: (payload, report) => deriveSolution(payload.puzzle, { ...(payload.options || {}), onProgress: report }),
    checkUniqueness: (payload, report) => checkUniqueness(payload.puzzle, { ...(payload.options || {}), onProgress: report }),
    analyze: (payload, report) => analyzePuzzle(payload.puzzle, { ...(payload.options || {}), onProgress: report }),
    compose: (payload, report) => proposeClueSet(payload.puzzle, { ...(payload.options || {}), onProgress: report }),
    // the path editor (editor/deductionsEditor.js): its modules are loaded the first time it asks
    entails: async (payload) => {
      const { entails } = await import("./deductions/entails.js");
      const witness = {};
      const answer = entails(payload.puzzle, { ...payload.query, witness });
      return { answer, counterexample: witness.placements ?? null };
    },
    findPremises: async (payload) => {
      const { findPremises } = await import("./deductions/fromSolver.js");
      return findPremises(payload.puzzle, payload.query);
    },
    verifyDeductions: async (payload, report) => {
      const { verifyDeductions } = await import("./deductions/verify.js");
      return verifyDeductions(payload.puzzle, payload.deductions, { onProgress: report ? (done, total) => report(done / total) : null });
    },
    deductionsFromSolver: async (payload, report) => {
      const { deductionsFromSolver } = await import("./deductions/fromSolver.js");
      return deductionsFromSolver(payload.puzzle, { onProgress: report ? (done, total) => report(done / total) : null });
    },
  };
})();

self.onmessage = async (event) => {
  const { id, type, payload, progress } = event.data || {};
  try {
    await ready;
  } catch (err) {
    self.postMessage({ id, ok: false, error: `Errore di caricamento del solver: ${(err && err.message) || String(err)}` });
    return;
  }
  const handler = handlers[type];
  if (!handler) {
    self.postMessage({ id, ok: false, error: `Tipo di richiesta sconosciuto: ${type}` });
    return;
  }
  try {
    const report = progress ? (fraction) => self.postMessage({ id, progress: fraction }) : null;
    self.postMessage({ id, ok: true, result: await handler(payload, report) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: (err && err.message) || String(err) });
  }
};
