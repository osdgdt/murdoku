// Where the player's private collection (storage/collectionStore.js) comes from, so that it is not imported by hand every time
// and is never part of the public site: a file in a PRIVATE GitHub repository, read with a read-only key that stays in this
// browser only (one key per device, typed once). The key goes only to api.github.com, in a header, never in a link.
import { readJson, writeJson, remove } from "./storage.js";
import { importCollection } from "./collectionStore.js";
import { t } from "../i18n/i18n.js";

const KEY = "murdoku:private-source";
const API = "https://api.github.com";
const REPO_FORMAT = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PATH_FORMAT = /^[A-Za-z0-9_./ -]+\.json$/;
export const DEFAULT_REPO = "osdgdt/murdoku-private";
export const DEFAULT_PATHS = ["Murdoku1-raccolta.json", "Murdoku2-raccolta.json"];
// A source is looked at again on opening the page, but not more often than this (ms).
const MIN_GAP = 5 * 60 * 1000;

// What is saved: { repo, paths: [file, …], token, etags: { file: ETag }, checkedAt }. The first version kept a single `path`.
export function getSource() {
  const found = readJson(KEY, null);
  if (!found || typeof found.token !== "string" || !REPO_FORMAT.test(found.repo || "")) return null;
  const paths = (Array.isArray(found.paths) ? found.paths : [found.path]).filter((p) => typeof p === "string" && PATH_FORMAT.test(p));
  return paths.length ? { ...found, paths } : null;
}

const listOf = (paths) => (Array.isArray(paths) ? paths : String(paths || "").split(/[\n,;]/)).map((p) => String(p).trim()).filter(Boolean);

export function saveSource({ repo, paths, token }) {
  repo = String(repo || "").trim();
  paths = listOf(paths);
  token = String(token || "").trim();
  if (!REPO_FORMAT.test(repo)) throw new Error(t("Il repository va scritto come proprietario/nome."));
  if (paths.length === 0 || paths.some((p) => !PATH_FORMAT.test(p) || p.includes("..")))
    throw new Error(t("I file devono essere dei .json dentro il repository."));
  if (!token) throw new Error(t("Manca la chiave di accesso."));
  writeJson(KEY, { repo, paths, token });
}

export function removeSource() {
  remove(KEY);
}

async function download(source, path, { force, fetchImpl }) {
  const url = `${API}/repos/${source.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const headers = {
    Authorization: `Bearer ${source.token}`,
    Accept: "application/vnd.github.raw+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const etag = source.etags?.[path];
  if (!force && etag) headers["If-None-Match"] = etag;
  let response;
  try {
    response = await fetchImpl(url, { headers, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  } catch {
    throw new Error(t("Impossibile raggiungere GitHub: controlla la connessione."));
  }
  if (response.status === 304) return { unchanged: true };
  if (response.status === 401 || response.status === 403)
    throw new Error(t("GitHub ha rifiutato la chiave: è scaduta o non può leggere questo repository."));
  if (response.status === 404) throw new Error(t("Repository o file non trovato (o la chiave non lo vede): {path}", { path }));
  if (!response.ok) throw new Error(t("GitHub ha risposto con un errore ({n}).", { n: response.status }));
  return { text: await response.text(), etag: response.headers.get("ETag") || undefined };
}

// Downloads every file and imports it. `force` skips the "looked at a moment ago" and "unchanged" shortcuts. Returns
// { status: "imported", count } (cases in the files that changed) | { status: "unchanged" } | { status: "recent" } | { status: "none" };
// throws with a sentence for the person (the files before the one that failed are kept).
export async function syncPrivateCollection({ force = false, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const source = getSource();
  if (!source) return { status: "none" };
  if (!force && source.checkedAt && now - source.checkedAt < MIN_GAP) return { status: "recent" };
  const etags = { ...(source.etags || {}) };
  let count = 0;
  let changed = false;
  try {
    for (const path of source.paths) {
      const got = await download(source, path, { force, fetchImpl });
      if (got.unchanged) continue;
      count += importCollection(got.text);
      changed = true;
      if (got.etag) etags[path] = got.etag;
    }
  } catch (err) {
    writeJson(KEY, { ...source, etags }); // what was downloaded before the failure is kept, and it is tried again next time
    throw err;
  }
  writeJson(KEY, { ...source, etags, checkedAt: now });
  return changed ? { status: "imported", count } : { status: "unchanged" };
}
