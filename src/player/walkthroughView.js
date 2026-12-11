// The window with the solution of a case told step by step (see walkthrough.js). It has a board of its own: the game
// underneath is not touched.
import { el } from "../util/dom.js";
import { t } from "../i18n/i18n.js";
import { renderPlayerBoard } from "./boardView.js";
import { walkthroughState, walkthroughSteps } from "./walkthrough.js";

function loadStyle() {
  if (document.querySelector('link[href="styles/walkthrough.css"]')) return;
  document.head.appendChild(el("link", { rel: "stylesheet", href: "styles/walkthrough.css" }));
}

// The cells the step changed: a ring on a person just placed, a tint on cells just ruled out, and the initials, struck through,
// of those ruled out one by one.
function markChanges(boardEl, puzzle, { state, added, struck }) {
  const cell = (k) => boardEl.querySelector(`[data-row="${k.split(",")[0]}"][data-col="${k.split(",")[1]}"]`);
  for (const id of added) {
    const at = state.placements.get(id);
    cell(`${at.row},${at.col}`)?.classList.add("walk-new");
  }
  const initial = new Map(puzzle.characters.map((c) => [c.id, c.name.charAt(0).toUpperCase()]));
  for (const [k, people] of struck) {
    const node = cell(k);
    if (!node) continue;
    node.classList.add("walk-out");
    if (people.length)
      node.appendChild(el("span", { class: "walk-struck", "aria-hidden": "true" }, people.map((id) => initial.get(id)).join(" ")));
  }
}

export function openWalkthrough(puzzle) {
  const steps = walkthroughSteps(puzzle);
  if (!steps) return;
  loadStyle();
  let count = 0;
  const dialog = el("dialog", { class: "walkthrough", "aria-label": t("Soluzione del libro") });
  const close = el("button", { type: "button", class: "btn", onClick: () => dialog.close() }, t("Chiudi"));
  const boardEl = el("div", { class: "walkthrough-board no-tool" });
  const counter = el("p", { class: "walkthrough-count muted" });
  const text = el("p", { class: "walkthrough-text" });
  const unsure = el("p", { class: "walkthrough-unsure hidden" }, t("⚠️ Non sono sicuro di questo passo."));
  const back = el("button", { type: "button", class: "btn", onClick: () => go(count - 1) }, t("◀ Indietro"));
  const next = el("button", { type: "button", class: "btn primary", onClick: () => go(count + 1) }, t("Avanti ▶"));

  function draw() {
    const view = walkthroughState(puzzle, count);
    // a fresh board each time: the marks of the step before must not stay
    boardEl.replaceChildren();
    const grid = el("div");
    boardEl.appendChild(grid);
    renderPlayerBoard(grid, puzzle, view.state);
    markChanges(grid, puzzle, view);
    const step = steps[count - 1];
    counter.textContent = count
      ? t("Passo {n} di {total}", { n: count, total: steps.length })
      : t("{total} passi", { total: steps.length });
    text.textContent = step ? step.text : t("Qui c'è la soluzione del caso: premendo «Avanti» la vedi un passo alla volta.");
    unsure.classList.toggle("hidden", !step?.unsure);
    back.disabled = count === 0;
    next.disabled = count === steps.length;
  }
  function go(to) {
    count = Math.max(0, Math.min(steps.length, to));
    draw();
  }

  dialog.append(
    el("header", { class: "walkthrough-head" }, [el("h2", {}, t("Soluzione del libro")), close]),
    el("div", { class: "walkthrough-controls" }, [back, counter, next]),
    el("div", { "aria-live": "polite" }, [text, unsure]),
    boardEl
  );
  // the arrows step through; nothing typed here reaches the game underneath
  dialog.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "ArrowRight") go(count + 1);
    else if (e.key === "ArrowLeft") go(count - 1);
    else return;
    e.preventDefault();
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.appendChild(dialog);
  dialog.showModal();
  draw();
  next.focus();
}
