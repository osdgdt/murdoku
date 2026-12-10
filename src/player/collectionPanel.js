// The player's own collection of cases (storage/collectionStore.js): the button that imports its file, and the list.
import { el } from "../util/dom.js";
import { difficultyLabel } from "../model/puzzle.js";
import { formatElapsed } from "../util/time.js";
import * as store from "../storage/puzzleStore.js";
import { getCollections, importCollection, removeCollection, resetCase, resetCollection } from "../storage/collectionStore.js";
import { DEFAULT_PATHS, DEFAULT_REPO, getSource, removeSource, saveSource, syncPrivateCollection } from "../storage/privateSource.js";
import { t } from "../i18n/i18n.js";

export function renderCollectionSection(onChange) {
  const collections = getCollections();
  const message = el("div", { class: "result-banner hint-error hidden", role: "alert" });
  const input = el("input", {
    type: "file",
    accept: ".json",
    class: "hidden",
    onChange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        importCollection(await file.text());
        onChange();
      } catch (err) {
        message.textContent = err.message;
        message.classList.remove("hidden");
        e.target.value = "";
      }
    },
  });
  const source = getSource();
  const status = el("p", { class: "muted", role: "status" });
  // the private source: looked at again when the list opens (at most every few minutes); the page is redrawn only if it brought something new
  const sync = async (force) => {
    status.textContent = t("Aggiorno la raccolta privata…");
    try {
      const result = await syncPrivateCollection({ force });
      status.textContent =
        result.status === "imported"
          ? t("Raccolta aggiornata: {n} casi.", { n: result.count })
          : result.status === "unchanged"
            ? t("La raccolta privata è già aggiornata.")
            : "";
      if (result.status === "imported") onChange();
    } catch (err) {
      status.textContent = "";
      message.textContent = err.message;
      message.classList.remove("hidden");
    }
  };
  if (source) sync(false);
  const connect = el("form", { class: "private-source hidden" }, [
    el("label", {}, [t("Repository privato"), el("input", { name: "repo", value: source?.repo ?? DEFAULT_REPO, autocomplete: "off" })]),
    el("label", {}, [
      t("File (separati da virgola)"),
      el("input", { name: "paths", value: (source?.paths ?? DEFAULT_PATHS).join(", "), autocomplete: "off" }),
    ]),
    el("label", {}, [
      t("Chiave di sola lettura"),
      el("input", {
        name: "token",
        type: "password",
        autocomplete: "off",
        placeholder: source ? t("(salvata: lascia vuoto per tenerla)") : "",
      }),
    ]),
    el("button", { type: "submit" }, t("Collega e scarica")),
  ]);
  connect.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(connect);
    try {
      saveSource({ repo: form.get("repo"), paths: form.get("paths"), token: form.get("token") || source?.token });
      await sync(true);
      connect.classList.add("hidden");
    } catch (err) {
      message.textContent = err.message;
      message.classList.remove("hidden");
    }
  });
  const header = el("div", { class: "saved-list-header" }, [
    el("h2", {}, collections.length > 1 ? t("Le mie raccolte") : (collections[0]?.title ?? t("La mia raccolta"))),
    el("button", { type: "button", onClick: () => input.click() }, t("⬆ Importa raccolta")),
    el("button", { type: "button", onClick: () => connect.classList.toggle("hidden") }, t("🔑 Raccolta privata")),
    source ? el("button", { type: "button", onClick: () => sync(true) }, t("↻ Aggiorna")) : null,
  ]);
  const rows = (collections.length ? store.list() : []).reduce((map, entry) => map.set(entry.id, entry), new Map());
  const listOf = (collection) => {
    const panel = el("div", { class: "panel library-list" });
    for (const id of collection.ids) {
      const entry = rows.get(id);
      if (!entry) continue;
      panel.appendChild(
        el("div", { class: "saved-row" }, [
          el("div", {}, [
            el("span", { class: "title" }, [
              entry.completed ? el("span", { class: "completed-badge", title: t("Completato") }, "✓") : null,
              String(entry.title ?? ""),
            ]),
            entry.difficulty
              ? el("span", { class: `difficulty-badge difficulty-${entry.difficulty}` }, difficultyLabel(entry.difficulty))
              : null,
            entry.bestTimeSeconds != null
              ? el("span", { class: "best-time-badge", title: t("Miglior tempo") }, `⏱ ${formatElapsed(entry.bestTimeSeconds)}`)
              : null,
          ]),
          el("div", { class: "actions" }, [
            entry.completed || entry.bestTimeSeconds != null || store.getProgress(id)
              ? el(
                  "button",
                  {
                    type: "button",
                    title: t("Ricomincia questo caso da capo, come se fosse la prima volta"),
                    onClick: () => {
                      if (
                        !confirm(
                          t("Ricominciare questo caso da capo? Si perdono il completamento, il miglior tempo e la partita in corso.")
                        )
                      )
                        return;
                      resetCase(id);
                      onChange();
                    },
                  },
                  t("↺ Da capo")
                )
              : null,
            el("a", { class: "play", href: `player.html?id=${encodeURIComponent(id)}` }, entry.completed ? t("Rigioca") : t("Gioca")),
          ]),
        ])
      );
    }
    return panel;
  };
  // one block for each collection: its name (when there are several), a button to take it away, and its cases
  const blocks = collections.map((collection) =>
    el("div", { class: "collection-block" }, [
      el("div", { class: "saved-list-header" }, [
        collections.length > 1 ? el("h3", {}, collection.title) : null,
        el(
          "button",
          {
            type: "button",
            onClick: () => {
              if (
                !confirm(
                  t("Ricominciare da capo tutti i casi di questa raccolta? Si perdono completamenti, migliori tempi e partite in corso.")
                )
              )
                return;
              resetCollection(collection.key);
              onChange();
            },
          },
          t("↺ Tutti da capo")
        ),
        el(
          "button",
          {
            type: "button",
            onClick: () => {
              if (!confirm(t("Togliere la raccolta da questo browser? I progressi dei suoi casi si perdono."))) return;
              removeCollection(collection.key);
              onChange();
            },
          },
          t("🗑 Rimuovi")
        ),
      ]),
      listOf(collection),
    ])
  );
  if (source)
    connect.appendChild(el("button", { type: "button", onClick: () => (removeSource(), onChange()) }, t("Scollega questo dispositivo")));
  return el("section", { class: "collection-section" }, [header, input, connect, status, message, ...blocks]);
}
