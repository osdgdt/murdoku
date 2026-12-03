// I ruoli «pezzi degli scacchi»: il dato (pezzo e direzione del pedone su un ruolo), il preset, i controlli di validità
// e la migrazione. Cosa «vede» ogni pezzo e gli indizi relativi stanno in test-sight.js e test-chess-clues.js.
import { createPuzzle, validatePuzzleShape } from "../src/model/puzzle.js";
import {
  addRole,
  applyRolePreset,
  rolePiece,
  roleFacing,
  setRolePiece,
  setRoleFacing,
  removeRole,
  roleProblems,
  CHESS_PIECES,
  ROLE_PRESETS,
  MAX_ROLES,
} from "../src/model/roles.js";
import { migratePuzzle, CURRENT_SCHEMA_VERSION } from "../src/model/migrations.js";
import { assert, assertEqual } from "./assert.js";

export const tests = [
  {
    name: "pezzi: un ruolo può essere un pezzo; il pedone ha una direzione (nord se non detto), gli altri no",
    fn: () => {
      const puzzle = createPuzzle("Prova");
      const plain = addRole(puzzle, "Contadino");
      assertEqual(rolePiece(puzzle, plain.id), null);
      assertEqual(rolePiece(puzzle, null), null);
      const pawn = addRole(puzzle, "Pedone bianco", "none", "pawn");
      assertEqual(rolePiece(puzzle, pawn.id), "pawn");
      assertEqual(roleFacing(puzzle, pawn.id), "north");
      const black = addRole(puzzle, "Pedone nero", "none", "pawn", "south");
      assertEqual(roleFacing(puzzle, black.id), "south");
      const knight = addRole(puzzle, "Cavallo", "none", "knight", "south");
      assertEqual(rolePiece(puzzle, knight.id), "knight");
      assert(!("facing" in knight), "solo il pedone ha una direzione");
      assert(!setRoleFacing(puzzle, knight.id, "north"));
      assert(setRoleFacing(puzzle, pawn.id, "south"));
      assertEqual(roleFacing(puzzle, pawn.id), "south");
      assert(!setRoleFacing(puzzle, pawn.id, "est"));
      assert(setRolePiece(puzzle, pawn.id, "rook"));
      assert(!("facing" in pawn), "cambiando pezzo la direzione del pedone sparisce");
      assert(setRolePiece(puzzle, pawn.id, null));
      assertEqual(rolePiece(puzzle, pawn.id), null);
      assert(!setRolePiece(puzzle, pawn.id, "drago"));
      assert(!setRolePiece(puzzle, "role_inesistente", "rook"));
      // un pezzo sconosciuto passato ad addRole si ignora: il ruolo resta ordinario
      assertEqual(rolePiece(puzzle, addRole(puzzle, "Strano", "none", "drago").id), null);
    },
  },
  {
    name: "pezzi: il preset «Pezzi degli scacchi» crea i sei pezzi (con il pedone verso nord) e ci stanno nel limite dei ruoli",
    fn: () => {
      assert(CHESS_PIECES.length <= MAX_ROLES);
      const puzzle = createPuzzle("Prova");
      const added = applyRolePreset(puzzle, "chess");
      assertEqual(added.length, 6);
      assertEqual(added.map((d) => d.piece).join(","), CHESS_PIECES.join(","));
      assertEqual(added[0].facing, "north");
      assertEqual(ROLE_PRESETS.chess.roles.length, 6);
      assertEqual(roleProblems(puzzle).length, 0);
      assert(validatePuzzleShape(puzzle).valid);
      // di nuovo: i nomi sono già presi, non si duplica nulla
      assertEqual(applyRolePreset(puzzle, "chess").length, 0);
    },
  },
  {
    name: "pezzi: la validazione rifiuta un pezzo inventato, una direzione su un non-pedone o un valore sbagliato",
    fn: () => {
      const puzzle = createPuzzle("Prova");
      const pawn = addRole(puzzle, "Pedone", "none", "pawn");
      const rook = addRole(puzzle, "Torre", "none", "rook");
      assertEqual(roleProblems(puzzle).length, 0);
      pawn.facing = "est";
      assert(roleProblems(puzzle).length >= 1);
      pawn.facing = "south";
      assertEqual(roleProblems(puzzle).length, 0);
      rook.facing = "north";
      assert(roleProblems(puzzle).length >= 1);
      delete rook.facing;
      rook.piece = "drago";
      assert(roleProblems(puzzle).length >= 1);
      assert(!validatePuzzleShape(puzzle).valid);
      rook.piece = "rook";
      assert(validatePuzzleShape(puzzle).valid);
    },
  },
  {
    name: "pezzi: togliere un ruolo-pezzo lo toglie dal caso; un caso vecchio (schema 10) si apre com'è con lo schema nuovo",
    fn: () => {
      const puzzle = createPuzzle("Prova");
      const knight = addRole(puzzle, "Cavallo", "none", "knight");
      assert(removeRole(puzzle, knight.id));
      assertEqual(puzzle.roles.defs.length, 0);
      const old = createPuzzle("Vecchio");
      old.schemaVersion = 10;
      migratePuzzle(old);
      assertEqual(old.schemaVersion, CURRENT_SCHEMA_VERSION);
      assert(CURRENT_SCHEMA_VERSION >= 11);
      assert(validatePuzzleShape(old).valid);
    },
  },
];
