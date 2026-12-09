// The cards of the glossary (one clue type: its words and a little example map), for the glossary page and for the window of the
// case being played (player/caseGlossary.js).

import { el } from "../util/dom.js";
import { renderBoard } from "../util/boardRender.js";
import { characterIcon } from "../model/icons.js";
import { characterColor } from "../model/puzzle.js";
import { CLUE_TYPES } from "../model/clueTypes.js";
import { t } from "../i18n/i18n.js";
import { buildExample, evaluateCells, evaluateGeneral, targetCells, exampleSentence } from "./examples.js";

export function characterToken(character) {
  const token = el("div", { class: "char-token", title: character.name });
  token.style.color = characterColor(character);
  token.innerHTML = characterIcon(character.isVictim ? "victim" : character.iconId).icon;
  return token;
}

// One small board. `statusByCell`: Map "r,c" -> "ok" | "rule" | "none" (character
// clues) or null; `fixed`: who stands where; `targets`: cells to ring.
export function miniBoard(built, { statusByCell, fixed, targets, labels }) {
  const holder = el("div", { class: "gl-board" });
  holder.setAttribute("inert", "");
  const byId = new Map(built.puzzle.characters.map((c) => [c.id, c]));
  const standing = new Map();
  for (const [id, pos] of fixed) standing.set(`${pos.row},${pos.col}`, byId.get(id));
  const ring = new Set(targets.map((c) => `${c.row},${c.col}`));
  renderBoard(holder, built.grid, {
    showLabels: !!labels,
    decorateCell: (cell, row, col) => {
      const k = `${row},${col}`;
      const status = statusByCell?.get(k);
      if (status === "ok") cell.classList.add("gl-ok");
      if (status === "rule") cell.classList.add("gl-rule");
      if (ring.has(k)) cell.classList.add("gl-target");
      const who = standing.get(k);
      if (who) cell.appendChild(characterToken(who));
    },
  });
  return holder;
}

// Targets worth ringing: only where an object or a person actually stands
// (ringing a whole room or row would just add noise).
export function visibleTargets(built, placements) {
  const objectCells = new Set(built.objects.filter(Boolean).map((o) => `${o.row},${o.col}`));
  const peopleCells = new Set([...placements.values()].map((p) => `${p.row},${p.col}`));
  return targetCells(built, placements).filter((c) => objectCells.has(`${c.row},${c.col}`) || peopleCells.has(`${c.row},${c.col}`));
}

// Who is who: a small sticker and the name of everyone in the example.
export function castRow(built) {
  return el(
    "ul",
    { class: "gl-cast", "aria-hidden": "true" },
    built.puzzle.characters.map((character) => {
      const tag = el("span", { class: "gl-cast-token" });
      tag.style.color = characterColor(character);
      tag.innerHTML = characterIcon(character.isVictim ? "victim" : character.iconId).icon;
      return el("li", {}, [tag, el("span", {}, character.name)]);
    })
  );
}

export function legendItem(swatchClass, text, swatchContent = "") {
  return el("li", {}, [el("span", { class: `gl-swatch ${swatchClass}`, "aria-hidden": "true" }, swatchContent), el("span", {}, text)]);
}

export function ownerLegend(built, cells, hasTargets) {
  const owner = built.puzzle.characters.find((c) => c.id === built.ownerId);
  const items = [];
  if (built.clue) items.push(legendItem("ok", t("Qui {name} può stare: l'indizio è vero.", { name: owner.name }), "✓"));
  else items.push(legendItem("ok", t("Qui {name} può ancora stare.", { name: owner.name }), "✓"));
  if (cells.some((c) => c.status === "rule"))
    items.push(legendItem("rule", t("Esclusa: riga o colonna di una persona già collocata."), "×"));
  if (hasTargets) items.push(legendItem("target", t("Il bersaglio dell'indizio.")));
  return el("ul", { class: "gl-legend" }, items);
}

// Drawing ~50 little boards at once is wasteful: each figure is an empty
// placeholder until it is about to scroll into view (see lazyFigure).
export function lazyFigure(entry, built) {
  const figure = el("figure", { class: "gl-figure pending" });
  const fill = () => {
    figure.classList.remove("pending");
    renderFigure(figure, entry, built);
  };
  if (typeof IntersectionObserver === "undefined") {
    fill();
    return figure;
  }
  figure.style.minHeight = `${entry.world.map.length * 40 + 24}px`;
  figure.style.minWidth = `${entry.world.map[0].length * 40 + 24}px`;
  new IntersectionObserver(
    (hits, observer) => {
      if (!hits.some((h) => h.isIntersecting)) return;
      observer.disconnect();
      fill();
    },
    { rootMargin: "700px 0px" }
  ).observe(figure);
  return figure;
}

export function renderFigure(figure, entry, built) {
  if (built.puzzle.characters.length > 0) figure.appendChild(castRow(built));
  if (entry.owner || !entry.type) {
    const cells = evaluateCells(built);
    const statusByCell = new Map(cells.map((c) => [`${c.row},${c.col}`, c.status]));
    const targets = visibleTargets(built, built.trueFixed);
    figure.appendChild(miniBoard(built, { statusByCell, fixed: built.trueFixed, targets, labels: entry.world.labels }));
    figure.appendChild(ownerLegend(built, cells, targets.length > 0));
  } else {
    // A general clue: the same scene twice, once where it holds and once where it doesn't.
    const verdict = evaluateGeneral(built);
    const pair = el("div", { class: "gl-pair" });
    for (const [fixed, holds] of [
      [built.trueFixed, verdict.trueHolds],
      [built.falseFixed, verdict.falseHolds],
    ]) {
      pair.appendChild(
        el("div", { class: "gl-case " + (holds ? "is-true" : "is-false") }, [
          el("div", { class: "gl-verdict" }, holds ? t("✓ Vero") : t("✗ Falso")),
          miniBoard(built, { statusByCell: null, fixed, targets: visibleTargets(built, fixed), labels: entry.world.labels }),
        ])
      );
    }
    figure.appendChild(pair);
    figure.appendChild(
      el("figcaption", { class: "gl-caption" }, t("La stessa scena in due disposizioni: nella prima l'indizio è vero, nella seconda no."))
    );
  }
  figure.style.minHeight = "";
  figure.style.minWidth = "";
}

export function titleOf(entry) {
  return entry.title ? entry.title() : CLUE_TYPES[entry.type].label;
}

export function renderCard(entry) {
  const built = buildExample(entry);
  const title = titleOf(entry);
  const sentence = entry.sentence ? entry.sentence() : exampleSentence(built);
  const general = !entry.owner && entry.type;
  const badges = [];
  if (general)
    badges.push(
      el(
        "span",
        { class: "gl-badge general", title: t("Non riguarda un personaggio solo: è un fatto sulla scena.") },
        t("Indizio generale")
      )
    );

  const text = el("div", { class: "gl-text" }, [
    el("p", { class: "gl-explain" }, entry.explain()),
    sentence
      ? el("blockquote", { class: "gl-sentence" }, [
          entry.type ? el("span", { class: "gl-sentence-label" }, t("Come compare nel gioco")) : null,
          el("p", {}, sentence),
        ])
      : null,
    entry.tip ? el("p", { class: "gl-tip" }, [el("strong", {}, t("Attenzione: ")), entry.tip()]) : null,
  ]);

  const card = el("article", { class: "gl-card" + (entry.board === false ? " text-only" : ""), id: `clue-${entry.id}` }, [
    el("header", { class: "gl-card-head" }, [el("h3", {}, title), ...badges]),
    el("div", { class: "gl-body" }, [text, entry.board === false ? null : lazyFigure(entry, built)]),
  ]);
  card.dataset.search = [title, entry.explain(), sentence || "", entry.tip ? entry.tip() : ""].join(" ").toLowerCase();
  return card;
}
