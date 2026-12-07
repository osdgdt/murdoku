// Step 1 of the clue wizard: WHAT do you want to say? The clue builder's menu (model/clueBuilder.js): the things a clue can say are
// grouped by who the sentence is about and what it says (Dov'è, Rispetto a un bersaglio, Intorno a lui…), each choice being one
// FORM (a clue type, or one value of the parameter that splits a type). Two levels, like the families of before: the tiles, then
// the forms of one tile; a search box looks across all of them.
import { el, clear } from "../util/dom.js";
import { CLUE_TYPES } from "../model/clueTypes.js";
import { builderMenu, builderFormOf, formLabel } from "../model/clueBuilder.js";
import { ENTRIES } from "../glossary/examples.js";
import { t } from "../i18n/i18n.js";

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const firstSentence = (text) => String(text || "").split(/(?<=[.!?])\s+/)[0];

// The glossary entry that explains a form: the one of its type (named after it), or, for a split type, the entry whose example
// has that value; else any entry of the type.
function entryFor(form) {
  const of = ENTRIES.filter((e) => e.type === form.type);
  if (form.when) {
    const match = of.find((e) => Object.entries(form.when).every(([k, v]) => e.params?.[k] === v));
    if (match) return match;
  }
  return of.find((e) => e.id === e.type) ?? of[0] ?? null;
}

// The tiles: one per (subject, group) that has forms. The subject is named on the tile only when there is more than one.
function tilesOf(menu) {
  const many = menu.length > 1;
  return menu.flatMap((subject) =>
    subject.groups.map((group) => ({
      id: `${subject.id}-${group.id}`,
      title: group.label(),
      subject: many ? subject.label() : "",
      forms: group.forms,
    }))
  );
}

// session: the wizard's session (search, tile, draft, mode); allowedIds: the clue types that fit; onChoose(form), onBack().
export function renderFormStep({ body, footer, session, allowedIds, onChoose, onBack, onCancel }) {
  const menu = builderMenu(allowedIds);
  const tiles = tilesOf(menu);
  const change = session.mode === "edit";
  // when changing a clue, open on the tile it is in
  const current = change && session.draft ? builderFormOf(session.draft) : null;
  if (current && session.tile === undefined) session.tile = tiles.find((tile) => tile.forms.some((f) => f.id === current.id))?.id ?? null;

  const search = el("input", {
    type: "search",
    class: "clue-search",
    "data-key": "search",
    placeholder: t("Cerca: accanto, stanza, angolo, nord…"),
    "aria-label": t("Cerca un tipo di indizio"),
    value: session.search,
  });
  const results = el("div", { class: "clue-types" });

  const card = (form, tile = null) => {
    const entry = entryFor(form);
    return el(
      "button",
      {
        type: "button",
        class: "clue-type-card" + (current?.id === form.id ? " current" : ""),
        "data-key": `type-${form.id}`,
        onClick: () => onChoose(form),
      },
      [
        el("strong", {}, formLabel(form)),
        entry ? el("span", { class: "clue-type-explain" }, firstSentence(entry.explain())) : null,
        tile ? el("span", { class: "clue-type-family" }, [tile.subject, tile.title].filter(Boolean).join(" · ")) : null,
      ]
    );
  };

  const fill = () => {
    clear(results);
    const q = norm(session.search).split(/\s+/).filter(Boolean);
    // searching: one list over every tile
    if (q.length > 0) {
      const found = tiles.flatMap((tile) =>
        tile.forms
          .filter((form) => {
            const entry = entryFor(form);
            const hay = norm(
              `${formLabel(form)} ${CLUE_TYPES[form.type].label} ${entry ? entry.explain() : ""} ${tile.title} ${tile.subject}`
            );
            return q.every((word) => hay.includes(word));
          })
          .map((form) => ({ form, tile }))
      );
      if (found.length === 0) results.appendChild(el("p", { class: "muted" }, t("Nessun tipo di indizio corrisponde alla ricerca.")));
      for (const { form, tile } of found) results.appendChild(card(form, tile));
      return;
    }
    const open = tiles.find((tile) => tile.id === session.tile);
    // second level: the forms of one tile
    if (open) {
      results.append(
        el(
          "button",
          { type: "button", class: "clue-back", "data-key": "family-back", onClick: () => ((session.tile = null), fill()) },
          t("← Tutte le famiglie")
        ),
        el("h3", { class: "clue-family-title" }, [open.subject, open.title].filter(Boolean).join(" · ")),
        ...open.forms.map((form) => card(form))
      );
      return;
    }
    // first level: the tiles
    results.appendChild(
      el(
        "div",
        { class: "clue-family-tiles" },
        tiles.map((tile) =>
          el(
            "button",
            {
              type: "button",
              class: "clue-family-tile clue-family",
              "data-key": `family-${tile.id}`,
              onClick: () => ((session.tile = tile.id), fill()),
            },
            [
              el("strong", {}, tile.title),
              tile.subject ? el("span", { class: "clue-type-family" }, tile.subject) : null,
              el("span", { class: "clue-type-explain" }, tile.forms.slice(0, 3).map(formLabel).join(" · ")),
              el(
                "span",
                { class: "clue-family-count" },
                tile.forms.length === 1 ? t("1 indizio") : t("{n} indizi", { n: tile.forms.length })
              ),
            ]
          )
        )
      )
    );
  };
  search.addEventListener("input", () => {
    session.search = search.value;
    fill();
  });
  fill();

  body.append(
    el(
      "p",
      { class: "muted" },
      change ? t("Che cosa vuoi dire ora? I dati compatibili restano.") : t("Che cosa vuoi dire con questo indizio?")
    ),
    search,
    results
  );
  footer.append(el("button", { type: "button", onClick: change ? onBack : onCancel }, change ? t("← Indietro") : t("Annulla")));
}
