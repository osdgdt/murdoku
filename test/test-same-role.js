// «Ha lo stesso ruolo di…» / «Ha un ruolo diverso da…» (sameRole): the two teams of the hockey final, where the side of the
// board a person stands on says their team.
import { createPuzzle, addCharacter, addClue } from "../src/model/puzzle.js";
import { resizeGrid } from "../src/model/grid.js";
import { addRole, setEveryoneHasRole, withRoles } from "../src/model/roles.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { rolesByPlace, roleAssignments } from "../src/solver/roles.js";
import { solveOverAssignments } from "../src/solver/assignments.js";
import { assert, assertEqual } from "./assert.js";

function scene() {
  const puzzle = createPuzzle("Squadre");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const [a, b, c] = ["A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`));
  const left = addRole(puzzle, "Yeti");
  const right = addRole(puzzle, "Wolves");
  setEveryoneHasRole(puzzle, true);
  return { puzzle, a, b, c, left, right };
}

const teamsByColumns = (puzzle, left, right) => {
  for (const [role, from, to] of [
    [left, 1, 2],
    [right, 3, 4],
  ]) {
    const customClue = { type: "inRowOrCol", params: { axis: "col", parity: "range", from, to } };
    addClue(puzzle, null, "roleSatisfies", { roleId: role.id, quantifier: "all", customClue });
  }
};
const keys = (solutions) =>
  solutions
    .map((s) =>
      s
        .map((p) => `${p.characterId}:${p.row},${p.col}:${p.role}`)
        .sort()
        .join("|")
    )
    .sort()
    .join("\n");

export const tests = [
  {
    name: "ruoli detti dal posto: la ricerca unica dà le stesse soluzioni (e gli stessi ruoli) che provare ogni assegnazione",
    fn: () => {
      const { puzzle, a, b, c, left, right } = scene();
      teamsByColumns(puzzle, left, right);
      addClue(puzzle, a.id, "sameRole", { relation: "notSame", targetId: b.id });
      addClue(puzzle, c.id, "hasRole", { roleId: right.id });
      addClue(puzzle, null, "peopleCount", {
        count: 1,
        axis: "anywhere",
        property: "custom",
        customClue: { type: "hasRole", params: { roleId: left.id } },
      });
      assert(rolesByPlace(puzzle), "le colonne dicono la squadra");
      const old = solveOverAssignments({
        options: { maxSolutions: 100000 },
        solve: solvePuzzle,
        assignments: () => roleAssignments(puzzle),
        attach: (roleOf) => withRoles(puzzle, roleOf),
        annotate: (solution, roleOf) => solution.map((p) => ({ ...p, role: roleOf.get(p.characterId) ?? null })),
      });
      assert(old.length > 0, "ci sono soluzioni");
      assertEqual(keys(solvePuzzle(puzzle, { maxSolutions: 100000 })), keys(old));
      puzzle.roles.everyone = false;
      assertEqual(rolesByPlace(puzzle), null, "senza «ognuno ha un ruolo» il posto non lo dice");
    },
  },
  {
    name: "sameRole: giudica i due ruoli, e dice la sua frase",
    fn: () => {
      const { puzzle, a, b, left, right } = scene();
      const same = addClue(puzzle, a.id, "sameRole", { relation: "same", targetId: b.id });
      const other = addClue(puzzle, a.id, "sameRole", { relation: "notSame", targetId: b.id });
      const judge = (clue, roles) => buildPredicate(clue, withRoles(puzzle, new Map(roles)))(new Map());
      const alike = [
        [a.id, left.id],
        [b.id, left.id],
      ];
      const unlike = [
        [a.id, left.id],
        [b.id, right.id],
      ];
      assertEqual([judge(same, alike), judge(same, unlike), judge(other, alike), judge(other, unlike)].join(), "true,false,false,true");
      assertEqual(judge(same, [[a.id, left.id]]), undefined, "ruolo dell'altra persona non noto");
      assertEqual(describeClue(same, puzzle), "Ha lo stesso ruolo di B.");
      assertEqual(describeClue(other, puzzle), "Ha un ruolo diverso da quello di B.");
    },
  },
  {
    name: "sameRole: con le squadre date dalle colonne, la ricerca tiene solo le posizioni coerenti",
    fn: () => {
      const { puzzle, a, b, left, right } = scene();
      teamsByColumns(puzzle, left, right);
      addClue(puzzle, a.id, "sameRole", { relation: "same", targetId: b.id });
      const solutions = solvePuzzle(puzzle, { maxSolutions: 1000 });
      assert(solutions.length > 0, "ci sono soluzioni");
      for (const solution of solutions) {
        const side = (id) => solution.find((p) => p.characterId === id).col < 2;
        assertEqual(side(a.id), side(b.id), "A e B stanno dalla stessa parte");
      }
    },
  },
];
