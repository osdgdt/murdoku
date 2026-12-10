// The glossary of the case being played: its special rules, its roles and only the kinds of clue that its sentences use.

import { el } from "../util/dom.js";
import { t } from "../i18n/i18n.js";
import { CLUE_TYPES } from "../model/clueTypes.js";
import { builderFormOf } from "../model/clueBuilder.js";
import { currentClue } from "../model/clueUpgrade.js";
import { hasRoles, roleColor } from "../model/roles.js";
import { roleFacts } from "../model/roleText.js";
import { ENTRIES } from "../glossary/examples.js";
import { renderCard } from "../glossary/cards.js";
import { caseMechanics } from "./caseMechanics.js";

const formOf = (clue) => builderFormOf({ type: clue.type, params: clue.params || {} })?.id;

// One glossary entry for every kind of clue of the case, also the ones inside an «either … or»: the entry of the same sentence
// shape when there is one, else the first of the type.
export function caseEntries(puzzle) {
  const found = new Map();
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (typeof node.type === "string" && CLUE_TYPES[node.type]) {
      const clue = currentClue(node) || node;
      const form = formOf(clue);
      // an idea shown under «how to read a clue» only stands in when the type has no entry of its own
      const typed = ENTRIES.filter((e) => e.type === clue.type);
      const own = typed.filter((e) => e.family !== "concepts");
      const sameType = own.length ? own : typed;
      const entry = sameType.find((e) => formOf(e) === form) || sameType[0];
      if (entry) found.set(entry.id, entry);
    }
    Object.values(node).forEach(walk);
  };
  walk(puzzle.clues);
  return [...found.values()];
}

function roleSection(puzzle) {
  if (!hasRoles(puzzle)) return null;
  const { defs, counts = {}, everyone } = puzzle.roles;
  return el("section", { class: "gl-section" }, [
    el("h3", {}, t("I ruoli di questo caso")),
    everyone ? el("p", {}, t("Ognuno ha un ruolo.")) : el("p", {}, t("Non tutti hanno per forza un ruolo.")),
    ...defs.map((def) => {
      const title = el("h4", { class: "gl-role-name" }, def.name);
      if (puzzle.grid.cells.some((row) => row.some((cell) => cell.roleCell === def.id))) {
        title.className = "gl-role-name reserved";
        title.style.background = roleColor(puzzle.roles, def.id);
      }
      return el("div", { class: "gl-role" }, [
        title,
        el(
          "ul",
          {},
          roleFacts(def, { count: counts[def.id] }).map((line) => el("li", {}, line))
        ),
      ]);
    }),
  ]);
}

function mechanicsSection(puzzle) {
  const rules = caseMechanics(puzzle);
  if (!rules.length) return null;
  return el("section", { class: "gl-section" }, [
    el("h3", {}, t("Regole speciali di questo caso")),
    ...rules.map((rule) =>
      el("div", { class: "gl-role" }, [
        el("h4", { class: "gl-role-name" }, rule.title),
        el(
          "ul",
          {},
          rule.lines.map((line) => el("li", {}, line))
        ),
      ])
    ),
  ]);
}

function loadStyle() {
  if (document.querySelector('link[href="styles/glossary.css"]')) return;
  document.head.appendChild(el("link", { rel: "stylesheet", href: "styles/glossary.css" }));
}

export function openCaseGlossary(puzzle) {
  loadStyle();
  const dialog = el("dialog", { class: "case-glossary", "aria-label": t("Glossario di questo caso") });
  const close = el("button", { type: "button", class: "btn", onClick: () => dialog.close() }, t("Chiudi"));
  const entries = caseEntries(puzzle);
  dialog.append(
    el("header", { class: "case-glossary-head" }, [el("h2", {}, t("Glossario di questo caso")), close]),
    ...[mechanicsSection(puzzle), roleSection(puzzle)].filter(Boolean),
    el("section", { class: "gl-section" }, [el("h3", {}, t("Gli indizi di questo caso")), ...entries.map(renderCard)])
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.appendChild(dialog);
  dialog.showModal();
}
