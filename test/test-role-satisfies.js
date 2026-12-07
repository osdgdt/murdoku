// «Una persona con il ruolo X è accanto a un leone»: qualunque indizio su una persona, detto di chi ha un ruolo.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { placeObject, resizeGrid } from "../src/model/grid.js";
import { addRole, withRoles } from "../src/model/roles.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { CLUE_TYPES } from "../src/model/clueTypes.js";
import { assertEqual } from "./assert.js";

function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  placeObject(puzzle.grid, "tiger", 2, 2);
  const [a, b, c] = ["A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  const tamer = addRole(puzzle, "Domatore");
  const roles = withRoles(
    puzzle,
    new Map([
      [a.id, null],
      [b.id, tamer.id],
      [c.id, tamer.id],
    ])
  );
  return { puzzle, roles, a, b, c, tamer };
}
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));
const clue = (puzzle, params) => ({ id: "x", type: "roleSatisfies", characterId: null, params });

export const tests = [
  {
    name: "roleSatisfies offre «nessuna»; roleOnObjectType no (il suo predicato non la conosce)",
    fn: () => {
      const values = (type) => CLUE_TYPES[type].params.find((p) => p.name === "quantifier").values;
      assertEqual(values("roleSatisfies").includes("none"), true, "roleSatisfies");
      assertEqual(values("roleOnObjectType").includes("none"), false, "roleOnObjectType");
    },
  },
  {
    name: "roleSatisfies: nessuna",
    fn: () => {
      const { puzzle, roles, a, b, c, tamer } = scene();
      const custom = { type: "nextToWall", params: {} };
      const none = buildPredicate(clue(roles, { roleId: tamer.id, quantifier: "none", customClue: custom }), roles);
      assertEqual(none(mapOf([[a.id, 4, 4], [b.id, 0, 1], [c.id, 2, 3]]), true), false, "B è contro il muro"); // prettier-ignore
      assertEqual(none(mapOf([[a.id, 0, 0], [b.id, 2, 2], [c.id, 3, 3]]), true), true, "nessuno dei due"); // prettier-ignore
      assertEqual(
        describeClue(clue(puzzle, { roleId: tamer.id, quantifier: "none", customClue: custom }), puzzle),
        "Nessuna persona con il ruolo «Domatore» è accanto a un muro."
      );
    },
  },
  {
    name: "roleSatisfies: le frasi",
    fn: () => {
      const { puzzle, tamer } = scene();
      const custom = { type: "nextToWall", params: {} };
      assertEqual(
        describeClue(clue(puzzle, { roleId: tamer.id, quantifier: "some", customClue: custom }), puzzle),
        "Una persona con il ruolo «Domatore» è accanto a un muro."
      );
      assertEqual(
        describeClue(clue(puzzle, { roleId: tamer.id, quantifier: "all", customClue: custom }), puzzle),
        "Ogni persona con il ruolo «Domatore» è accanto a un muro."
      );
    },
  },
  {
    name: "roleSatisfies: almeno una / tutte, e se i ruoli non si sanno",
    fn: () => {
      const { puzzle, roles, a, b, c, tamer } = scene();
      const custom = { type: "nextToWall", params: {} };
      const some = buildPredicate(clue(roles, { roleId: tamer.id, quantifier: "some", customClue: custom }), roles);
      const all = buildPredicate(clue(roles, { roleId: tamer.id, quantifier: "all", customClue: custom }), roles);
      // B contro il muro (riga 0), C in mezzo
      const layout = mapOf([[a.id, 4, 4], [b.id, 0, 1], [c.id, 2, 3]]); // prettier-ignore
      assertEqual(some(layout, true), true, "B è accanto a un muro");
      assertEqual(all(layout, true), false, "C non lo è");
      assertEqual(all(mapOf([[a.id, 2, 0], [b.id, 0, 1], [c.id, 4, 3]]), true), true, "B e C sono contro il muro"); // prettier-ignore
      const unknown = buildPredicate(clue(puzzle, { roleId: tamer.id, quantifier: "some", customClue: custom }), puzzle);
      assertEqual(unknown(layout, true), undefined, "ruoli non noti");
    },
  },
];
