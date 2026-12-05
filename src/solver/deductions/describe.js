// The solution path (model/deductions.js) told in words, step by step: for the printed solution and, later, for the app.
//
//   describeDeductions(puzzle, deductions) -> [Line]
//   Line = { id, label, rule, text, proof?: [Line] }
//     label  the number the reader sees: 1, 2, 3 for the steps of the path, 4.1, 4.2 for the steps inside the hypothesis 4
//     rule   the name of the reasoning (names.js), text the sentence
//
// What a person can still be is followed along the path: when the cells left are fewer than the ones a step rules out, the
// sentence says where the person can still be («Anna può stare solo in R2 C3 o R4 C5») instead of listing every cell ruled out.
import { t } from "../../i18n/i18n.js";
import { techniqueName } from "../techniques/names.js";
import { describeClue } from "../../model/clueTypes.js";
import { isOccupiable } from "../../model/grid.js";
import { localRow, hasFloors, sectorIndexAlong } from "../../model/sectors.js";
import { FREE_RULE } from "../../model/deductions.js";

const key = ({ row, col }) => `${row}:${col}`;

// A cell as the printed map labels it: R3 C5 (with the name of the floor in a building).
export function cellName(puzzle, { row, col }) {
  const grid = puzzle.grid;
  const base = `R${localRow(grid, row) + 1} C${col + 1}`;
  return hasFloors(grid) ? `${grid.sectors[sectorIndexAlong(grid, row)]?.name ?? ""} ${base}`.trim() : base;
}

function cellList(puzzle, cells) {
  const names = cells.map((cell) => cellName(puzzle, cell));
  return names.length <= 1 ? (names[0] ?? "") : t("{first} o {last}", { first: names.slice(0, -1).join(", "), last: names.at(-1) });
}

const nameOf = (puzzle, id) => puzzle.characters.find((c) => c.id === id)?.name ?? "?";

// «dall'indizio di Anna «Era in cucina»» / «dall'indizio generale «…»»
function clueLabel(puzzle, clueId) {
  const clue = puzzle.clues.find((c) => c.id === clueId);
  if (!clue) return t("da un indizio che non c'è più");
  const text = describeClue(clue, puzzle).replace(/\.$/, "");
  return clue.characterId
    ? t("dall'indizio di {name} «{text}»", { name: nameOf(puzzle, clue.characterId), text })
    : t("dall'indizio generale «{text}»", { text });
}

export function describeDeductions(puzzle, deductions = puzzle.deductions) {
  if (!deductions?.steps) return [];
  const cells = [];
  for (let r = 0; r < puzzle.grid.size.rows; r++)
    for (let c = 0; c < puzzle.grid.size.cols; c++) if (isOccupiable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
  const labelOf = new Map();
  const assign = (steps, prefix) =>
    steps.forEach((step, i) => {
      const label = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
      labelOf.set(step.id, label);
      if (step.proof) assign(step.proof, label);
    });
  assign(deductions.steps, "");

  // what the premises are, in words (each with its own «from»: dall'indizio…, dal passo…)
  function why(step, enclosing) {
    const parts = step.premises.clues.map((id) => clueLabel(puzzle, id));
    const assumed = step.premises.steps.filter((id) => enclosing.includes(id));
    const earlier = step.premises.steps.filter((id) => !enclosing.includes(id)).map((id) => labelOf.get(id) ?? "?");
    if (earlier.length === 1) parts.push(t("dal passo {n}", { n: earlier[0] }));
    if (earlier.length > 1) parts.push(t("dai passi {list}", { list: earlier.join(", ") }));
    for (const id of assumed) parts.push(t("dall'ipotesi {n}", { n: labelOf.get(id) }));
    return parts.length === 0 ? t("dalle regole del gioco") : parts.join("; ");
  }

  // `domains`: characterId -> the cells still possible (as keys), along the path; copied when a hypothesis opens
  function tell(steps, domains, enclosing) {
    const lines = [];
    for (const step of steps) {
      const c = step.conclusion;
      const rule = step.rule === FREE_RULE ? t("Ragionamento libero") : techniqueName(step.rule);
      const line = { id: step.id, label: labelOf.get(step.id), rule, text: "" };
      if (step.proof) {
        const h = step.hypothesis;
        const inner = new Map([...domains].map(([id, set]) => [id, new Set(set)]));
        inner.set(h.characterId, new Set([key(h.cell)]));
        line.proof = tell(step.proof, inner, [...enclosing, step.id]);
        line.text = t("Se {name} fosse in {cell}, si arriverebbe a una contraddizione (passaggi: {n}): quindi non è lì.", {
          name: nameOf(puzzle, h.characterId),
          cell: cellName(puzzle, h.cell),
          n: line.proof.length,
        });
      } else if (c.type === "at") {
        line.text = t("{name} è in {cell} ({why}).", {
          name: nameOf(puzzle, c.characterId),
          cell: cellName(puzzle, c.cell),
          why: why(step, enclosing),
        });
      } else if (c.type === "not") {
        const before = domains.get(c.characterId);
        const out = new Set(c.cells.map(key));
        const left = cells.filter((cell) => before.has(key(cell)) && !out.has(key(cell)));
        const name = nameOf(puzzle, c.characterId);
        line.text =
          left.length > 0 && left.length < c.cells.length
            ? t("{name} può stare solo in {cells} ({why}).", { name, cells: cellList(puzzle, left), why: why(step, enclosing) })
            : t("{name} non è in {cells} ({why}).", { name, cells: cellList(puzzle, c.cells), why: why(step, enclosing) });
      } else if (c.type === "solution") {
        const list = c.placements
          .map((p) => t("{name} in {cell}", { name: nameOf(puzzle, p.characterId), cell: cellName(puzzle, p.cell) }))
          .join(", ");
        line.text = t("Provando tutte le possibilità resta un solo modo: {list} ({why}).", { list, why: why(step, enclosing) });
      } else {
        line.text = t("Contraddizione ({why}).", { why: why(step, enclosing) });
      }
      lines.push(line);
      // what the path knows from now on
      if (c.type === "at") domains.set(c.characterId, new Set([key(c.cell)]));
      if (c.type === "not") for (const cell of c.cells) domains.get(c.characterId)?.delete(key(cell));
      if (c.type === "solution") for (const p of c.placements) domains.set(p.characterId, new Set([key(p.cell)]));
    }
    return lines;
  }

  const start = new Map(puzzle.characters.map((ch) => [ch.id, new Set(cells.map(key))]));
  return tell(deductions.steps, start, []);
}
