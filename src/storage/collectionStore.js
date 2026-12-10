// Private collections of cases (e.g. the ones transcribed from a book one owns): one file with many cases, built by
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
const LEGACY_KEY = "murdoku:collection"; // the single collection of the first version
const LIST_KEY = "murdoku:collections";
const MAX_COLLECTION_BYTES = 20 * 1024 * 1024;

export const isCollectionPuzzleId = (id) => typeof id === "string" && id.startsWith(COLLECTION_ID_PREFIX);

const slug = (title) =>
  String(title ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "raccolta";

// The id a case has in this browser: its own number inside its collection, so two books that both number their cases from 1
// do not meet. «coll_001» of «Murdoku 2» is «coll_murdoku-2_001».
const localId = (key, fileId) => `coll_${key}_${fileId.replace(/^coll_/, "")}`;

function moveCase(from, to) {
  const puzzle = store.get(from);
  if (!puzzle) return;
  const progress = store.getProgress(from);
  store.save({ ...puzzle, id: to });
  if (progress) store.saveProgress(to, progress);
  store.remove(from);
}

// The collections of this browser: [{ key, title, ids }], in the order they were added. The one of the first version (a single
// collection, cases «coll_001»…) is brought over on the first look, with what the player did on each case.
export function getCollections() {
  const legacy = readJson(LEGACY_KEY, null);
  const list = readJson(LIST_KEY, []);
  const collections = Array.isArray(list) ? list : [];
  if (legacy && Array.isArray(legacy.ids)) {
    const key = slug(legacy.title);
    const ids = legacy.ids.map((id) => localId(key, id));
    legacy.ids.forEach((id, i) => moveCase(id, ids[i]));
    const at = collections.findIndex((c) => c.key === key);
    const moved = { key, title: String(legacy.title ?? "").slice(0, 80), ids };
    if (at >= 0) collections[at] = moved;
    else collections.push(moved);
    writeJson(LIST_KEY, collections);
    remove(LEGACY_KEY);
  }
  return collections.filter((c) => c && typeof c.key === "string" && Array.isArray(c.ids));
}

// Reads the text of a collection file and saves its cases. Every case is checked before anything is written. A case already
// there keeps what the player did with it (solved, best time, the pieces on the board). A collection with the same title is
// replaced (not another one added); a different title is a collection of its own. Returns how many cases it holds.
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
  const title = String(data.title || t("La mia raccolta")).slice(0, 80);
  const key = slug(title);
  const collections = getCollections();
  for (const puzzle of puzzles) {
    const id = localId(key, puzzle.id);
    const before = store.get(id);
    store.save(before ? { ...puzzle, id, completed: before.completed, bestTimeSeconds: before.bestTimeSeconds } : { ...puzzle, id });
  }
  const entry = { key, title, ids: puzzles.map((p) => localId(key, p.id)) };
  const at = collections.findIndex((c) => c.key === key);
  if (at >= 0) collections[at] = entry;
  else collections.push(entry);
  writeJson(LIST_KEY, collections);
  return puzzles.length;
}

export function removeCollection(key) {
  const collections = getCollections();
  const found = collections.find((c) => c.key === key);
  if (!found) return;
  for (const id of found.ids) store.remove(id);
  writeJson(
    LIST_KEY,
    collections.filter((c) => c.key !== key)
  );
}

// Starts a case again as if it had never been played: not solved, no best time, nothing left on the board.
export function resetCase(id) {
  const puzzle = store.get(id);
  if (!puzzle || !isCollectionPuzzleId(id)) return;
  const fresh = { ...puzzle };
  delete fresh.completed;
  delete fresh.bestTimeSeconds;
  store.save(fresh);
  store.removeProgress(id);
}

export function resetCollection(key) {
  for (const id of getCollections().find((c) => c.key === key)?.ids ?? []) resetCase(id);
}
