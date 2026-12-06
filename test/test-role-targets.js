// «Era tre colonne a ovest dell'Acrobata»: un ruolo come bersaglio, al posto di una persona o di un oggetto.
import { createPuzzle, addCharacter, addClue, pruneDanglingClueReferences } from "../src/model/puzzle.js";
import { resizeGrid } from "../src/model/grid.js";
import { addRole, removeRole, withRoles } from "../src/model/roles.js";
import { roleTargetId, isRoleTarget, parseRoleTarget } from "../src/model/roleTargets.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { targetChoices } from "../src/editor/clueDraft.js";
import { CLUE_TYPES } from "../src/model/clueTypes.js";
import { assertEqual } from "./assert.js";

function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  const [a, b, c] = ["A", "B", "C"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  const acrobat = addRole(puzzle, "Acrobata");
  return { puzzle, a, b, c, acrobat };
}
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

export const tests = [
  {
    name: "bersaglio di ruolo: l'id e la frase",
    fn: () => {
      const { puzzle, a, acrobat } = scene();
      const target = roleTargetId(acrobat.id);
      assertEqual(isRoleTarget(target), true);
      assertEqual(parseRoleTarget(target), acrobat.id);
      assertEqual(isRoleTarget("char_abc"), false);
      const clue = { id: "x", type: "directionDistance", characterId: a.id, params: { direction: "west", distance: 3, targetId: target } };
      assertEqual(describeClue(clue, puzzle), "È a 3 colonne a ovest di chi ha il ruolo «Acrobata».");
    },
  },
  {
    name: "bersaglio di ruolo: il predicato guarda chi ha il ruolo, e aspetta se non si sa",
    fn: () => {
      const { puzzle, a, b, c, acrobat } = scene();
      const spec = {
        id: "x",
        type: "directionDistance",
        characterId: a.id,
        params: { direction: "west", distance: 3, targetId: roleTargetId(acrobat.id) },
      };
      const known = withRoles(puzzle, new Map([[a.id, null], [b.id, acrobat.id], [c.id, null]])); // prettier-ignore
      const predicate = buildPredicate(spec, known);
      assertEqual(predicate(mapOf([[a.id, 0, 0], [b.id, 1, 3], [c.id, 2, 1]]), true), true, "tre colonne a ovest dell'acrobata"); // prettier-ignore
      assertEqual(predicate(mapOf([[a.id, 0, 1], [b.id, 1, 3], [c.id, 2, 0]]), true), false, "due colonne: no"); // prettier-ignore
      assertEqual(predicate(mapOf([[a.id, 0, 0], [c.id, 2, 1]]), false), undefined, "l'acrobata non è ancora piazzato"); // prettier-ignore
      // ruoli non noti: nessuna risposta
      const unknown = buildPredicate(spec, puzzle);
      assertEqual(
        unknown(
          mapOf([
            [a.id, 0, 0],
            [b.id, 1, 3],
            [c.id, 2, 1],
          ]),
          true
        ),
        undefined,
        "ruoli sconosciuti"
      );
    },
  },
  {
    name: "bersaglio di ruolo: lo si offre nella scelta del bersaglio, e se il ruolo sparisce sparisce anche l'indizio",
    fn: () => {
      const { puzzle, a, acrobat } = scene();
      const choices = targetChoices(
        puzzle,
        CLUE_TYPES.directionDistance.params.find((p) => p.name === "targetId"),
        a.id
      );
      assertEqual(choices.roles.map((r) => r.id).join(), roleTargetId(acrobat.id));
      const clue = addClue(puzzle, a.id, "adjacent", { targetId: roleTargetId(acrobat.id) });
      pruneDanglingClueReferences(puzzle);
      assertEqual(
        puzzle.clues.some((x) => x.id === clue.id),
        true,
        "il ruolo c'è: l'indizio resta"
      );
      removeRole(puzzle, acrobat.id);
      assertEqual(puzzle.clues.length, 0, "tolto il ruolo, l'indizio va via");
    },
  },
];
