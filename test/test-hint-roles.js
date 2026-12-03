// Gli aiuti nei casi con ruoli: la catena dice anche chi ha quale ruolo (passi «roleKnown», dal solver umano), con gli indizi che lo
// provano, e nei casi senza ruoli non cambia niente.
import { createPuzzle, addCharacter, addClue } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { addRole, setEveryoneHasRole } from "../src/model/roles.js";
import { computeHintChain } from "../src/solver/hints.js";
import { chainDisclosesSomething } from "../src/player/hintLogic.js";
import { assert, assertEqual } from "./assert.js";

function scene() {
  const puzzle = createPuzzle("Aiuto ruoli");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const rooms = [addZone(puzzle.grid, "Sala", "#cfe"), addZone(puzzle.grid, "Piazza", "#fec")];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, rooms[r < 2 ? 0 : 1].id);
  const bishop = addRole(puzzle, "Alfiere", "none", "bishop");
  const knight = addRole(puzzle, "Cavallo (scacchi)", "none", "knight");
  setEveryoneHasRole(puzzle, true);
  const [v, a, b] = ["V", "A", "B"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 0));
  return { puzzle, v, a, b, bishop, knight };
}

export const tests = [
  {
    name: "aiuti con ruoli: la catena dice che ruolo ha chi non può essere altro, con l'indizio che lo prova",
    fn: () => {
      const { puzzle, a, bishop, knight } = scene();
      const clue = addClue(puzzle, a.id, "hasPiece", { piece: ["knight"] });
      clue.negate = true;
      const chain = computeHintChain(puzzle, new Map());
      const step = chain.find((s) => s.type === "roleKnown" && s.characterId === a.id);
      assert(step, "manca il passo sul ruolo di A");
      assertEqual(step.roleId, bishop.id);
      assert(step.roleId !== knight.id);
      assertEqual(step.message, "A ha il ruolo: Alfiere.");
      assertEqual(step.technique, "roleDeduction");
      assert(
        step.involvedClues.some((c) => c.id === clue.id),
        "l'indizio che prova il ruolo"
      );
      assert(chainDisclosesSomething([step]), "un passo sul ruolo conta come aiuto");
    },
  },
  {
    name: "aiuti con ruoli: un caso senza ruoli non ha passi sui ruoli",
    fn: () => {
      const puzzle = createPuzzle("Senza ruoli");
      puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
      const room = addZone(puzzle.grid, "Sala", "#cfe");
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, room.id);
      for (const [i, name] of ["V", "A", "B"].entries()) addCharacter(puzzle, name, `person${i + 1}`, i === 0);
      const chain = computeHintChain(puzzle, new Map());
      assert(!chain.some((s) => s.type === "roleKnown"));
    },
  },
];
