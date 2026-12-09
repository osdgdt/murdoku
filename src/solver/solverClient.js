import { getLanguage } from "../i18n/i18n.js";
import { WORKER_GRACE_MS } from "./limits.js";
import { monotonic } from "./progress.js";
// Thin Promise-based wrapper around lazily-created solver Workers. Every exported *Async function
// returns a Promise that resolves with the callee's normal return value or rejects with a real
// Error, so a slow or pathological search runs off the main thread and can never freeze the page.
//
// Several workers, so one slow job never blocks an unrelated one:
//   "main"  — what the editor and the answer key need: uniqueness checks, deriving the solution
//   "preview" — the editor's live difficulty preview (cancelled and restarted on every edit, so it must
//             never share a worker with a check the author asked for)
//   "compose" — the editor's "Propose a set of clues" (can run for many seconds; cancellable)
//   "hints" — a player's hint clicks (the answer key can take long to compute on a big grid, and a
//             hint must not wait behind it)
//   "entails", "path" — the editor's solution path (see entailsAsync below)
// A worker runs one job at a time, so a job that must stop (the author pressed Cancel, or it did
// not finish in time) is stopped by terminating its worker; the next call starts a fresh one.
//
// Every call takes `{ signal, timeMs }`: `signal` (an AbortSignal) cancels it; `timeMs` is the
// time the search itself is allowed (it checks its own deadline and answers "gave up"); the
// worker is only terminated if it has not answered WORKER_GRACE_MS after that.
const workers = new Map(); // name -> { worker, pending: Map(requestId -> { resolve, reject, timer }) }
let nextRequestId = 1;

// What a cancelled call rejects with (name "AbortError", like fetch).
export class SolverCancelled extends Error {
  constructor(message = "Operazione annullata.") {
    super(message);
    this.name = "AbortError";
  }
}

function rejectAll(slot, error) {
  for (const { reject, timer } of slot.pending.values()) {
    clearTimeout(timer);
    reject(error);
  }
  slot.pending.clear();
}

function dropWorker(name, error) {
  const slot = workers.get(name);
  if (!slot) return;
  workers.delete(name);
  slot.worker.terminate();
  rejectAll(slot, error);
}

function ensureWorker(name) {
  const existing = workers.get(name);
  if (existing) return existing;
  const worker = new Worker(new URL(`./solverWorker.js?lang=${getLanguage()}`, import.meta.url), { type: "module" });
  const slot = { worker, pending: new Map() };
  worker.onmessage = (event) => {
    const { id, ok, result, error, progress } = event.data || {};
    const entry = slot.pending.get(id);
    if (!entry) return; // unknown/stale id — nothing to do
    if (ok === undefined) {
      // not the answer: how far the search has got (0..1), sent only to a request that asked to hear it
      if (typeof progress === "number") entry.onProgress?.(progress);
      return;
    }
    slot.pending.delete(id);
    clearTimeout(entry.timer);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(error));
  };
  // A genuine worker-level failure (the module failed to load, or an exception escaped the
  // worker's own try/catch) can't be attributed to one request: every pending request is
  // rejected and the dead worker is torn down, so the next call starts a fresh one.
  worker.onerror = (event) => {
    dropWorker(name, new Error(`Errore interno del worker del solver: ${event.message || "errore sconosciuto"}`));
  };
  workers.set(name, slot);
  return slot;
}

// setTimeout turns a delay above this into "now"
const MAX_TIMER_MS = 2 ** 31 - 1;

// `onProgress(fraction)`: how far the work has got, 0..1, while it runs (the worker only sends it when asked).
function callWorker(name, type, payload, { signal = null, timeMs = null, onProgress = null } = {}) {
  if (signal?.aborted) return Promise.reject(new SolverCancelled());
  const slot = ensureWorker(name);
  const id = nextRequestId++;
  return new Promise((resolve, reject) => {
    const entry = { resolve: null, reject: null, timer: null, onProgress };
    const onAbort = () => {
      if (slot.pending.get(id) !== entry) return; // already answered
      slot.pending.delete(id);
      clearTimeout(entry.timer);
      reject(new SolverCancelled());
      // the worker is busy with this very job and cannot be interrupted any other way
      if (workers.get(name) === slot) dropWorker(name, new Error("Il calcolo è stato interrotto: riprova."));
    };
    const finish = (fn) => (value) => {
      signal?.removeEventListener("abort", onAbort);
      fn(value);
    };
    entry.resolve = finish(resolve);
    entry.reject = finish(reject);
    // no limit (null, or too long for a timer) means no watchdog: the person has the Cancel button
    if (Number.isFinite(timeMs) && timeMs + WORKER_GRACE_MS < MAX_TIMER_MS) {
      entry.timer = setTimeout(
        () => dropWorker(name, new Error("Il calcolo non ha risposto in tempo ed è stato interrotto.")),
        timeMs + WORKER_GRACE_MS
      );
    }
    slot.pending.set(id, entry);
    signal?.addEventListener("abort", onAbort, { once: true });
    slot.worker.postMessage({ id, type, payload, progress: !!onProgress });
  });
}

// Stops everything the editor's worker is doing (its pending calls reject with SolverCancelled).
export function cancelSolver(name = "main") {
  dropWorker(name, new SolverCancelled());
  // what the editor's worker was doing may be spread over the slice workers and the lanes of the clue analysis
  if (name === "main")
    for (const helper of [...workers.keys()].filter((n) => n.startsWith("slice") || n.startsWith("lane")))
      dropWorker(helper, new SolverCancelled());
}

export function computeHintChainAsync(puzzle, currentPlacements, candidates = new Map(), callOptions = {}) {
  return callWorker("hints", "computeHintChain", { puzzle, currentPlacements, candidates }, callOptions);
}

// ---- the path editor (editor/deductionsEditor.js) -------------------------------------------------------------------
// Two more workers: "entails" for the check of the step being written (stopped and started again at every change, like the
// preview), "path" for the long jobs the author asks for (checking the whole path, making it with the solver).
// entails: { answer: "yes" | "no" | "unknown", counterexample: [{ characterId, row, col }] | null }
export const entailsAsync = (puzzle, query, callOptions = {}) => callWorker("entails", "entails", { puzzle, query }, callOptions);
export const findPremisesAsync = (puzzle, query, callOptions = {}) => callWorker("entails", "findPremises", { puzzle, query }, callOptions);
export const verifyDeductionsAsync = (puzzle, deductions, callOptions = {}) =>
  callWorker("path", "verifyDeductions", { puzzle, deductions }, callOptions);
export const deductionsFromSolverAsync = (puzzle, callOptions = {}) => callWorker("path", "deductionsFromSolver", { puzzle }, callOptions);

// ---- searching in parallel ------------------------------------------------------------------------------------
// A search that has to be exhausted (to prove a case unique) is the one an author waits for, and it splits well: the
// parts of the tree are independent. So a settle request is first tried on the usual worker for a short while (most
// cases end within it, with no extra cost); one that does not is started again cut into slices, one per worker, and the
// reports are put together. Two solutions found anywhere end it (the case is ambiguous); otherwise every slice has to
// end for "unique" / "none" to stand. The slices cut the tree deterministically (solver.js `slice`), so together they
// visit every node exactly once. Workers are kept for the next request.
const STAGE_ONE_MS = 1000;
const STAGE_ONE_WORK = 3_000_000;
const MAX_SLICES = 4;

// How many slices to cut a search into: all the cores but one (the page keeps one), at most MAX_SLICES; `options.parallelism`
// overrides it (tests). 1 means "do not split".
function sliceCountFor(options) {
  if (Number.isInteger(options.parallelism)) return options.parallelism;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 1 : 1;
  return cores >= 3 ? Math.min(MAX_SLICES, cores - 1) : 1;
}

// How many independent searches may run at the same time (the redundant-clue analysis runs one per clue, each on its
// own worker: callOptions.worker = "lane<n>"): the same rule as for the slices. 1 means one after the other.
export const laneCountFor = (options = {}) => sliceCountFor(options);

// One uniqueness report for the whole search, from the reports of its slices (exported for tests).
export function mergeSliceReports(reports, maxSolutions) {
  const solutions = reports.flatMap((r) => r.solutions);
  const stoppedBy = reports.map((r) => r.stoppedBy).find((reason) => reason) ?? null;
  const enough = solutions.length >= maxSolutions; // as many as were asked for: the verdict is final whatever the other slices did
  const exhausted = enough || reports.every((r) => r.exhausted);
  return {
    solutionCount: Math.min(solutions.length, enough ? Math.max(maxSolutions, 0) : solutions.length),
    unique: solutions.length === 1 && exhausted,
    solutions: enough ? solutions.slice(0, maxSolutions) : solutions,
    truncated: enough || !exhausted,
    exhausted,
    stoppedBy: exhausted ? null : stoppedBy,
    nodesVisited: reports.reduce((n, r) => n + (r.nodesVisited ?? 0), 0),
    evaluations: reports.reduce((n, r) => n + (r.evaluations ?? 0), 0),
  };
}

// Exported for tests: the search cut into `count` slices, one worker each, reports merged.
export function searchInSlices(puzzle, options, callOptions, count) {
  const maxSolutions = options.maxSolutions ?? 2;
  const names = Array.from({ length: count }, (_, i) => `slice${i}`);
  // every slice reports its place in the WHOLE tree (solver.js), and a finished one is at the end: the search as a whole is
  // as far as the average of them
  const places = new Array(count).fill(0);
  const onProgress = monotonic(callOptions.onProgress);
  const reportPlaces = () => onProgress?.(places.reduce((sum, place) => sum + place, 0) / count);
  return new Promise((resolve, reject) => {
    const reports = [];
    let over = false;
    const stopAll = () => {
      for (const name of names) dropWorker(name, new SolverCancelled());
      callOptions.signal?.removeEventListener("abort", onAbort);
    };
    const end = (fn, value) => {
      if (over) return;
      over = true;
      stopAll();
      fn(value);
    };
    const onAbort = () => end(reject, new SolverCancelled());
    callOptions.signal?.addEventListener("abort", onAbort, { once: true });
    names.forEach((name, index) => {
      callWorker(
        name,
        "checkUniqueness",
        { puzzle, options: { ...options, slice: { index, count } } },
        {
          timeMs: options.timeMs ?? null,
          onProgress: onProgress
            ? (fraction) => {
                places[index] = Math.max(places[index], fraction);
                reportPlaces();
              }
            : null,
        }
      ).then(
        (report) => {
          if (over) return;
          places[index] = 1;
          reportPlaces();
          reports.push(report);
          const found = reports.reduce((n, r) => n + r.solutionCount, 0);
          if (found >= maxSolutions || reports.length === count) end(resolve, mergeSliceReports(reports, maxSolutions));
        },
        (error) => end(reject, error)
      );
    });
  });
}

// The options a worker is given: the ones only this client reads are not sent.
const forWorker = ({ parallel, parallelism, ...rest }) => rest;

// checkUniqueness for a request that asked to be allowed to run in parallel (`parallel: true`): a short try on one worker,
// then the slices. Falls back to a single search whenever there are not enough cores, or the budget is not bigger than the try.
async function uniquenessMaybeParallel(puzzle, options, rawCallOptions) {
  const base = forWorker(options);
  const count = options.parallel ? sliceCountFor(options) : 1;
  // one bar for both stages: the slices start from the beginning of the tree again, the bar must not step back
  const callOptions = { ...rawCallOptions, onProgress: monotonic(rawCallOptions.onProgress) };
  const single = (opts) =>
    callWorker("main", "checkUniqueness", { puzzle, options: opts }, { timeMs: opts.timeMs ?? null, ...callOptions });
  if (count < 2 || !((base.timeMs ?? Infinity) > STAGE_ONE_MS && (base.maxWork ?? Infinity) > STAGE_ONE_WORK)) return single(base);
  // the slice workers load the solver while the short try runs, so a case that needs them does not wait for their start
  for (let i = 0; i < count; i++) ensureWorker(`slice${i}`);
  const first = await single({ ...base, timeMs: STAGE_ONE_MS, maxWork: STAGE_ONE_WORK });
  if (first.exhausted) return first;
  return searchInSlices(puzzle, base, callOptions, count);
}

// ---- remembering what was settled -----------------------------------------------------------------------------
// "Verifica unicità", the check before sharing or exporting and "Calcola soluzione" all search the same case to the end,
// and an author runs them one after the other on a case that has not changed. Whenever a search ENDS in a verdict
// ("exactly one solution" / "none"), it is remembered, and the next such request for the same case is answered from it
// without a search; a result a limit cut short is never remembered. Only what the solver reads takes part in the key
// (map, cast, clues), so editing a title or the declared solution keeps it, and changing a clue drops it.
const settled = new Map(); // key -> { status: "unique" | "unsatisfiable", placements: [{characterId,row,col}] | null }
const SETTLED_MAX = 16;

function settledKey(puzzle) {
  const { size, cells, zones, objects } = puzzle.grid;
  return JSON.stringify([
    size,
    puzzle.grid.sectorAxis ?? null,
    puzzle.grid.sectors?.map((s) => [s.first, s.last, s.width ?? null]) ?? null,
    cells.map((row) => row.map((c) => [c.zoneId, c.objectId, c.rugId ?? null, !!c.blocked, c.seal ?? null, c.roleCell ?? null])),
    zones.map((z) => [z.id, z.kind ?? null, z.terrain ?? null, z.nameHidden ? z.name : null, z.floating ?? null]),
    puzzle.roles ?? null,
    objects.map((o) => [o.id, o.typeId, o.row, o.col, o.side ?? null, o.shaftId ?? o.linkId ?? null, !!o.corner]),
    puzzle.characters.map((c) => [c.id, c.gender ?? null, !!c.isVictim]),
    puzzle.clues.map((c) => [c.id, c.characterId, c.type, c.params ?? null, !!c.negate]),
  ]);
}

// Forgets everything settled so far (tests that need a real search to cancel, or a changed rule of the solver).
export function forgetSettledResults() {
  settled.clear();
}

function remember(key, status, placements) {
  settled.delete(key); // re-inserted last, so the oldest goes first
  settled.set(key, { status, placements });
  if (settled.size > SETTLED_MAX) settled.delete(settled.keys().next().value);
}

// A search that was not steered by a caller's own placements/domains and that ran to its end with at least room for two
// solutions (so "one found" really means "one exists").
const plainUniquenessRequest = (options) =>
  !options.fixedPlacements && !options.domains && !options.shouldStop && (options.maxSolutions ?? 2) >= 2;

export function deriveSolutionAsync(puzzle, options = {}, callOptions = {}) {
  const key = settledKey(puzzle);
  const known = settled.get(key);
  if (known && !callOptions.signal?.aborted) {
    callOptions.onProgress?.(1);
    return Promise.resolve(structuredClone({ status: known.status, placements: known.placements }));
  }
  if (options.parallel) {
    // the same search as checkUniqueness (two solutions are enough to call a case ambiguous), read as a derivation
    return checkUniquenessAsync(puzzle, { ...options, maxSolutions: 2, forwardCheck: true }, callOptions).then((report) => {
      if (report.solutionCount >= 2) return { status: "ambiguous", placements: null };
      if (report.exhausted)
        return report.solutionCount === 1
          ? { status: "unique", placements: report.solutions[0] }
          : { status: "unsatisfiable", placements: null };
      return { status: "inconclusive", placements: null, stoppedBy: report.stoppedBy };
    });
  }
  return callWorker(
    "main",
    "deriveSolution",
    { puzzle, options: forWorker(options) },
    { timeMs: options.timeMs ?? null, ...callOptions }
  ).then((result) => {
    if (result.status === "unique" || result.status === "unsatisfiable") remember(key, result.status, result.placements ?? null);
    return result;
  });
}

export function checkUniquenessAsync(puzzle, options = {}, callOptions = {}) {
  const plain = plainUniquenessRequest(options);
  const key = plain ? settledKey(puzzle) : null;
  const known = plain ? settled.get(key) : null;
  if (known && !callOptions.signal?.aborted) {
    callOptions.onProgress?.(1);
    const solutions = known.status === "unique" ? [structuredClone(known.placements)] : [];
    return Promise.resolve({
      solutionCount: solutions.length,
      unique: solutions.length === 1,
      solutions,
      truncated: false,
      exhausted: true,
      stoppedBy: null,
      nodesVisited: 0,
      evaluations: 0,
    });
  }
  const { worker = "main", ...callRest } = callOptions; // `worker`: which of the client's workers runs a plain search
  const search =
    plain && options.parallel
      ? uniquenessMaybeParallel(puzzle, options, callRest)
      : callWorker(worker, "checkUniqueness", { puzzle, options: forWorker(options) }, { timeMs: options.timeMs ?? null, ...callRest });
  return search.then((report) => {
    if (plain && report.exhausted && report.solutionCount === 1) remember(key, "unique", report.solutions[0]);
    else if (plain && report.exhausted && report.solutionCount === 0) remember(key, "unsatisfiable", null);
    return report;
  });
}

// The editor's live preview: a quick analysis of the case (see analysis.js), on its own worker.
export function analyzePuzzleAsync(puzzle, options = {}, callOptions = {}) {
  return callWorker("preview", "analyze", { puzzle, options }, { timeMs: options.timeMs ?? null, ...callOptions });
}

// The editor's "Propose a set of clues" (see composer.js), on its own worker; cancellable with a signal.
export function composeCluesAsync(puzzle, options = {}, callOptions = {}) {
  return callWorker("compose", "compose", { puzzle, options }, { timeMs: options.timeMs ?? null, ...callOptions });
}
