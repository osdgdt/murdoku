// The "answer key" used for win-checking, the murderer reveal and the hint
// system's last-resort fallback — never taken on trust from the file.
//
// A declared solution that passes validateSolution() (row/col-distinct,
// satisfies every clue) is only a CANDIDATE, not a proof: validateSolution
// never checks uniqueness. An author who never ran "Verifica unicità" could
// ship an ambiguous puzzle; blindly trusting puzzle.solution.placements would
// then mark a player's equally-valid alternative wrong and name an arbitrary
// murderer among several valid ones. So a clue-consistent declared solution is
// CONFIRMED (confirmDeclaredSolutionUnique) before use; anything else
// (missing, incomplete, wrong) is derived from the clues off the main thread.
//
// Computed lazily and memoized as an in-flight PROMISE (not the resolved
// value) so a submit and a hint request arriving close together share one
// call instead of racing into two.
import { zoneOfCell } from "../model/grid.js";
import { isCollectionPuzzleId } from "../storage/collectionStore.js";
import { validateSolution } from "../solver/validator.js";
import { deriveSolutionAsync, checkUniquenessAsync } from "../solver/solverClient.js";
import { limitsFor, searchBudget } from "../solver/limits.js";
import { staged } from "../solver/progress.js";
import { t } from "../i18n/i18n.js";

export const SOLUTION_UNSATISFIABLE_MSG = t(
  "Gli indizi di questo caso non ammettono nessuna soluzione: il caso non può essere risolto così com'è. Se sei l'autore, correggilo nell'editor."
);
export const SOLUTION_AMBIGUOUS_MSG = t(
  "Gli indizi di questo caso ammettono più soluzioni diverse: non è possibile stabilire con certezza quale sia quella corretta. Se sei l'autore, usa \"Verifica unicità\" nell'editor per individuare l'ambiguità."
);
export const SOLUTION_INCONCLUSIVE_MSG = t(
  "Non riesco a stabilire con certezza la soluzione di questo caso: gli indizi lasciano lo spazio di ricerca troppo ampio anche per un'analisi approfondita. Se sei l'autore, aggiungi indizi più stringenti."
);

// The budgets (limits.js, scaled with the size of the grid) for confirming an already
// clue-consistent declared solution is also the UNIQUE one — well under the full from-scratch
// derive it escalates to on the rare puzzle this cheaper check can't settle.

// The cases of an imported collection were proved unique when the file was built (tools/make-collection.mjs), some after
// minutes of search: more than the page may spend. Their solution still has to satisfy every clue.
const isProven = (puzzle) => puzzle.verifiedSolution === true && isCollectionPuzzleId(puzzle.id);

// `deps` is injectable so the logic is unit-testable without a Web Worker.
// `get({ signal, onProgress })`: `onProgress(fraction)` hears how far the work has got (0..1, never going back; at once "1"
// when the answer was already known). The work is shared, so everybody waiting hears the same numbers.
// `get({ signal })` can be cancelled: when the last person waiting for the answer gives up, the computation
// itself is stopped (the worker is terminated) and the next `get()` starts it afresh. Waiting on it while
// somebody else is too (a hint and a check at the same time) only stops YOUR wait.
export function createEffectiveSolution(puzzle, deps = { deriveSolutionAsync, checkUniquenessAsync, validateSolution }) {
  let promise = null;
  let controller = null;
  let waiters = 0;

  // Don't freeze a transient failure (e.g. a worker hiccup) into a permanent
  // one for the rest of the page's life: the next attempt retries.
  const retryable = (p) =>
    p.catch((err) => {
      promise = null;
      controller = null;
      throw err;
    });

  const limits = limitsFor(puzzle);
  const listeners = new Set(); // everybody waiting for the work now under way
  const broadcast = (fraction) => {
    for (const listener of listeners) listener(fraction);
  };
  // `stage`: the work may be two searches one after the other (the quick check of the declared solution, then the full
  // derivation if that one could not settle it): they share the bar as the stages of one job (progress.js)
  const derive = (signal, stage = null) =>
    deps.deriveSolutionAsync(puzzle, searchBudget(limits.derive), {
      signal,
      onProgress: (fraction) => broadcast(stage === null ? fraction : staged(stage, fraction)),
    });

  // checkUniqueness has no fixedPlacements support: it re-searches the clues
  // from scratch under a smaller node cap. solutionCount can never be 0 here —
  // validateSolution() already proved the declared solution is one valid solution.
  function confirmDeclaredSolutionUnique(signal) {
    return deps
      .checkUniquenessAsync(
        puzzle,
        { maxSolutions: 2, forwardCheck: true, ...searchBudget(limits.confirm) },
        { signal, onProgress: (fraction) => broadcast(staged(0, fraction)) }
      )
      .then((report) => {
        if (report.solutionCount >= 2) return { status: "ambiguous", placements: null };
        const complete = report.exhausted ?? !report.truncated;
        if (report.solutionCount === 1 && complete) return { status: "unique", placements: puzzle.solution.placements };
        // The cheap tier couldn't settle it — escalate instead of guessing.
        return derive(signal, 1);
      });
  }

  return {
    get({ signal = null, onProgress = null } = {}) {
      if (signal?.aborted) return Promise.reject(Object.assign(new Error("Operazione annullata."), { name: "AbortError" }));
      // listen BEFORE the work starts: nothing it reports may be missed
      if (onProgress) listeners.add(onProgress);
      if (!promise) {
        controller = new AbortController();
        const own = controller.signal;
        try {
          const declared = deps.validateSolution(puzzle).valid;
          promise = retryable(
            declared && isProven(puzzle)
              ? Promise.resolve({ status: "unique", placements: puzzle.solution.placements })
              : declared
                ? confirmDeclaredSolutionUnique(own)
                : derive(own)
          );
        } catch (err) {
          if (onProgress) listeners.delete(onProgress);
          throw err;
        }
      }
      const shared = promise;
      waiters++;
      return new Promise((resolve, reject) => {
        let finished = false;
        const leave = () => {
          if (finished) return false;
          finished = true;
          waiters--;
          if (onProgress) listeners.delete(onProgress);
          signal?.removeEventListener("abort", onAbort);
          return true;
        };
        const onAbort = () => {
          if (!leave()) return;
          if (waiters === 0) controller?.abort(); // nobody is waiting any more: stop the work itself
          reject(Object.assign(new Error("Operazione annullata."), { name: "AbortError" }));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        shared.then(
          (value) => {
            if (leave()) {
              onProgress?.(1);
              resolve(value);
            }
          },
          (err) => leave() && reject(err)
        );
      });
    },
  };
}

// Name of the character alone with the victim in the victim's room, or null
// whenever the answer isn't a proven unique one.
export function murdererName(puzzle, effective) {
  if (!effective || effective.status !== "unique") return null;
  const victim = puzzle.characters.find((c) => c.isVictim);
  if (!victim) return null;
  const vPlacement = effective.placements.find((p) => p.characterId === victim.id);
  if (!vPlacement) return null;
  const vZone = zoneOfCell(puzzle.grid, vPlacement.row, vPlacement.col);
  if (vZone === null) return null;
  const sameZoneChars = effective.placements.filter((p) => p.characterId !== victim.id && zoneOfCell(puzzle.grid, p.row, p.col) === vZone);
  if (sameZoneChars.length !== 1) return null;
  const murderer = puzzle.characters.find((c) => c.id === sameZoneChars[0].characterId);
  return murderer ? murderer.name : null;
}
