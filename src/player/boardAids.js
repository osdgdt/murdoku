// Two helps for reading the map while playing (see styles/board.css):
//  - the rows and columns where somebody has been placed are shaded (class `line-taken`): nobody else can stand there;
//  - under the mouse, the row and the column of the cell light up (`line-hover`) and a line under the map says what the cell is.
// "Row" and "column" are those of the rules: with wagons or floors a line ends where its map does (model/sectors.js).
import { lineKeyFns } from "../model/sectors.js";

export function shadeTakenLines(board, state) {
  if (state.aidsOff) {
    for (const node of board.cells.values()) node.classList.remove("line-taken");
    return;
  }
  const { rowKey, colKey } = lineKeyFns(board.grid);
  const rows = new Set();
  const cols = new Set();
  for (const { row, col } of state.placements.values()) {
    rows.add(rowKey(row, col));
    cols.add(colKey(row, col));
  }
  for (const [k, node] of board.cells) {
    const [row, col] = k.split(",").map(Number);
    node.classList.toggle("line-taken", rows.has(rowKey(row, col)) || cols.has(colKey(row, col)));
  }
}

// Call after the board has been drawn anew: the line of text goes under the map. The listeners are put on the container once and
// always read the board that is there now (container.__playerBoard).
export function watchBoardHover(container) {
  const info = document.createElement("div");
  info.className = "cell-info";
  info.setAttribute("aria-hidden", "true"); // a screen reader already gets this from the cell's own label
  container.appendChild(info);
  if (container.__hoverWatched) return;
  container.__hoverWatched = true;

  const show = (cellNode) => {
    const board = container.__playerBoard;
    if (!board) return;
    const { rowKey, colKey } = lineKeyFns(board.grid);
    const at = cellNode && { row: Number(cellNode.dataset.row), col: Number(cellNode.dataset.col) };
    for (const [k, node] of board.cells) {
      const [row, col] = k.split(",").map(Number);
      const lit = !!at && (rowKey(row, col) === rowKey(at.row, at.col) || colKey(row, col) === colKey(at.row, at.col));
      node.classList.toggle("line-hover", lit);
    }
    const line = container.querySelector(".cell-info");
    if (line) line.textContent = cellNode ? cellNode.getAttribute("aria-label") : "";
  };
  container.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    show(e.target.closest(".board-cell:not(.blocked)"));
  });
  container.addEventListener("pointerleave", () => show(null));
}
