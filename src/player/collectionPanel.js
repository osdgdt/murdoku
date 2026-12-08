// The player's own collection of cases (storage/collectionStore.js): the button that imports its file, and the list.
import { el } from "../util/dom.js";
import { difficultyLabel } from "../model/puzzle.js";
import { formatElapsed } from "../util/time.js";
import * as store from "../storage/puzzleStore.js";
import { getCollection, importCollection, removeCollection } from "../storage/collectionStore.js";
import { t } from "../i18n/i18n.js";

export function renderCollectionSection(onChange) {
  const collection = getCollection();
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
  const header = el("div", { class: "saved-list-header" }, [
    el("h2", {}, collection ? collection.title : t("La mia raccolta")),
    el("button", { type: "button", onClick: () => input.click() }, t("⬆ Importa raccolta")),
    collection
      ? el(
          "button",
          {
            type: "button",
            onClick: () => {
              if (!confirm(t("Togliere la raccolta da questo browser? I progressi dei suoi casi si perdono."))) return;
              removeCollection();
              onChange();
            },
          },
          t("🗑 Rimuovi")
        )
      : null,
  ]);
  const rows = (collection ? store.list() : []).reduce((map, entry) => map.set(entry.id, entry), new Map());
  const panel = el("div", { class: "panel library-list" });
  for (const id of collection?.ids ?? []) {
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
          el("a", { class: "play", href: `player.html?id=${encodeURIComponent(id)}` }, entry.completed ? t("Rigioca") : t("Gioca")),
        ]),
      ])
    );
  }
  return el("section", { class: "collection-section" }, [header, input, message, collection ? panel : null]);
}
