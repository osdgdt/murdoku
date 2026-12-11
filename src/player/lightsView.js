// The look of a case in the dark (model/lights.js): every cell gets a layer that is dark, takes the colour of the one light that
// reaches it, or turns purple where two or more meet.
import { hasLights, litCells } from "../model/lights.js";

// `placed`: [{ row, col, color }] of the people on the board.
export function paintLights(container, grid, placed) {
  if (!hasLights(grid)) return;
  container.classList.add("dark-case");
  const lit = new Map();
  for (const person of placed)
    for (const { row, col } of litCells(grid, person)) {
      const k = `${row},${col}`;
      if (!lit.has(k)) lit.set(k, []);
      lit.get(k).push(person.color);
    }
  for (const cell of container.querySelectorAll(".board-cell[data-row]")) {
    let layer = cell.querySelector(":scope > .light-layer");
    if (!layer) {
      layer = document.createElement("span");
      layer.className = "light-layer";
      layer.setAttribute("aria-hidden", "true");
      layer.style.setProperty("--wave", String(Number(cell.dataset.row) + Number(cell.dataset.col)));
      cell.prepend(layer);
    }
    const colors = lit.get(`${cell.dataset.row},${cell.dataset.col}`) ?? [];
    layer.classList.toggle("lit", colors.length === 1);
    layer.classList.toggle("purple", colors.length > 1);
    if (colors.length === 1) layer.style.setProperty("--light", colors[0]);
    else layer.style.removeProperty("--light");
  }
}

// The case is solved: the whole map turns purple, in a wave.
export function lightsFinale(container) {
  container.classList.add("lights-finale");
}
