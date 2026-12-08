// A private collection of cases (e.g. the ones transcribed from a book one owns): one file with many cases, built by
// tools/make-collection.mjs and imported from the player. Nothing of it is part of the app or leaves this browser: the cases
// are saved like any other puzzle, and listed apart, in the order of the file.
import * as store from "./puzzleStore.js";
import { readJson, writeJson, remove } from "./storage.js";
import { migratePuzzle } from "../model/migrations.js";
import { validatePuzzleShape } from "../model/puzzle.js";
import { isSafeId } from "../util/safe.js";
import { t } from "../i18n/i18n.js";

export const COLLECTION_ID_PREFIX = "coll_";
export const COLLECTION_FORMAT = "murdoku-collection";
const INDEX_KEY = "murdoku:collection";
const MAX_COLLECTION_BYTES = 20 * 1024 * 1024;

export const isCollectionPuzzleId = (id) => typeof id === "string" && id.startsWith(COLLECTION_ID_PREFIX);

export function getCollection() {
  const found = readJson(INDEX_KEY, null);
  return found && Array.isArray(found.ids) ? found : null;
}

// Reads the text of a collection file and saves its cases. Every case is checked before anything is written. A case already
// there keeps what the player did with it (solved, best time, the pieces on the board). Returns how many cases it holds.
export function importCollection(text) {
  if (text.length > MAX_COLLECTION_BYTES) throw new Error(t("File troppo grande."));
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(t("Impossibile leggere il file JSON: ") + err.message);
  }
  if (data?.format !== COLLECTION_FORMAT || !Array.isArray(data.cases) || data.cases.length === 0)
    throw new Error(t("Questo file non è una raccolta di casi."));
  const puzzles = data.cases.map((puzzle) => {
    migratePuzzle(puzzle);
    const { valid, errors } = validatePuzzleShape(puzzle);
    if (!valid || !isSafeId(puzzle.id) || !isCollectionPuzzleId(puzzle.id))
      throw new Error(t("La raccolta contiene un caso non valido: ") + `${puzzle.title ?? "?"} ${errors.join(" ")}`);
    return puzzle;
  });
  for (const puzzle of puzzles) {
    const before = store.get(puzzle.id);
    store.save(before ? { ...puzzle, completed: before.completed, bestTimeSeconds: before.bestTimeSeconds } : puzzle);
  }
  writeJson(INDEX_KEY, { title: String(data.title || t("La mia raccolta")).slice(0, 80), ids: puzzles.map((p) => p.id) });
  return puzzles.length;
}

export function removeCollection() {
  for (const id of getCollection()?.ids ?? []) store.remove(id);
  remove(INDEX_KEY);
}
