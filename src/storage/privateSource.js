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
export const DEFAULT_PATH = "Murdoku2-raccolta.json";
// A source is looked at again on opening the page, but not more often than this (ms).
const MIN_GAP = 5 * 60 * 1000;

export function getSource() {
  const found = readJson(KEY, null);
  return found && typeof found.token === "string" && REPO_FORMAT.test(found.repo || "") && PATH_FORMAT.test(found.path || "")
    ? found
    : null;
}

export function saveSource({ repo, path, token }) {
  repo = String(repo || "").trim();
  path = String(path || "").trim();
  token = String(token || "").trim();
  if (!REPO_FORMAT.test(repo)) throw new Error(t("Il repository va scritto come proprietario/nome."));
  if (!PATH_FORMAT.test(path) || path.includes("..")) throw new Error(t("Il file deve essere un .json dentro il repository."));
  if (!token) throw new Error(t("Manca la chiave di accesso."));
  writeJson(KEY, { repo, path, token });
}

export function removeSource() {
  remove(KEY);
}

// Downloads the file and imports it. `force` skips the "looked at a moment ago" and "unchanged" shortcuts. Returns
// { status: "imported", count } | { status: "unchanged" } | { status: "recent" } | { status: "none" }; throws with a sentence for the person.
export async function syncPrivateCollection({ force = false, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const source = getSource();
  if (!source) return { status: "none" };
  if (!force && source.checkedAt && now - source.checkedAt < MIN_GAP) return { status: "recent" };
  const url = `${API}/repos/${source.repo}/contents/${source.path.split("/").map(encodeURIComponent).join("/")}`;
  const headers = {
    Authorization: `Bearer ${source.token}`,
    Accept: "application/vnd.github.raw+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (!force && source.etag) headers["If-None-Match"] = source.etag;
  let response;
  try {
    response = await fetchImpl(url, { headers, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  } catch {
    throw new Error(t("Impossibile raggiungere GitHub: controlla la connessione."));
  }
  if (response.status === 304) {
    writeJson(KEY, { ...source, checkedAt: now });
    return { status: "unchanged" };
  }
  if (response.status === 401 || response.status === 403)
    throw new Error(t("GitHub ha rifiutato la chiave: è scaduta o non può leggere questo repository."));
  if (response.status === 404) throw new Error(t("Repository o file non trovato (o la chiave non lo vede)."));
  if (!response.ok) throw new Error(t("GitHub ha risposto con un errore ({n}).", { n: response.status }));
  const count = importCollection(await response.text());
  writeJson(KEY, { ...source, etag: response.headers.get("ETag") || undefined, checkedAt: now });
  return { status: "imported", count };
}
