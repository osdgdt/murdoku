// Il solver umano nei casi con ruoli nascosti (pezzi degli scacchi): ragiona sui ruoli (src/solver/techniques/engine.js,
// «roleDeduction») senza mai escludere ciò che è possibile. Controllato contro la ricerca esatta su casi casuali, più qualche
// caso scritto a mano in cui si vede il ragionamento.
import { createPuzzle, addCharacter, addClue } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { addRole, setRoleCount, setEveryoneHasRole, withRoles } from "../src/model/roles.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { humanSolve } from "../src/solver/techniques/engine.js";
import { levelOfTechnique as levelOf } from "../src/solver/techniques/catalog.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { randomPuzzle } from "./helpers/random-puzzle.js";
import { assert, assertEqual } from "./assert.js";

const PIECES = ["bishop", "rook", "knight", "king", "queen", "pawn"];
const WHAT = ["people", "objects", "rooms", "cells"];
const COMPARE = ["exactly", "atLeast", "atMost"];

// A random case (see randomPuzzle) with some pieces as hidden roles and clues about them. The clues are drawn at random but only
// kept when they are TRUE of one arrangement picked at random (places and roles), so that the case has a solution.
export function roleful(seed) {
  return randomPuzzle(seed, {
    maxClues: 0,
    extraClue(puzzle, random, ctx) {
      const pick = (list) => list[Math.floor(random() * list.length)];
      const defs = [];
      const wanted = 2 + Math.floor(random() * 3);
      for (const piece of [...PIECES].sort(() => random() - 0.5).slice(0, wanted)) {
        const def = addRole(puzzle, piece, "none", piece, piece === "pawn" ? pick(["north", "south"]) : null);
        if (def) defs.push(def);
      }
      if (random() < 0.3) setEveryoneHasRole(puzzle, true);
      const arrangements = solvePuzzle(puzzle, { maxSolutions: 60, maxWork: 200000 });
      if (arrangements.length === 0) return;
      const chosen = pick(arrangements);
      // the roles are drawn here (the search collapses the roles nobody reads): each person gets a piece, or none unless everybody must
      const choices = puzzle.roles.everyone ? defs.map((d) => d.id) : [...defs.map((d) => d.id), null];
      const roleOf = new Map(chosen.map((p) => [p.characterId, pick(choices)]));
      const placed = new Map(chosen.map((p) => [p.characterId, { row: p.row, col: p.col }]));
      if (random() < 0.25 && puzzle.characters.length > 2) {
        // a declared number that the chosen arrangement respects
        const def = pick(defs);
        setRoleCount(puzzle, def.id, [...roleOf.values()].filter((role) => role === def.id).length);
      }
      const wantedClues = 12;
      for (let tries = 0; tries < 150 && puzzle.clues.length < wantedClues; tries++) {
        const owner = pick(ctx.characters);
        const kind = random();
        let clue;
        if (kind < 0.2) clue = addClue(puzzle, owner, "hasPiece", { piece: [pick(PIECES)] });
        else if (kind < 0.8)
          clue = addClue(puzzle, owner, "seesCount", { what: pick(WHAT), comparison: pick(COMPARE), count: Math.floor(random() * 3) });
        else clue = addClue(puzzle, owner, "seesTarget", { targetId: pick([...ctx.characters, ...ctx.objects]) });
        if (random() < 0.25) clue.negate = true;
        if (buildPredicate(clue, withRoles(puzzle, roleOf))(placed, true) !== true) puzzle.clues.pop();
        // enough clues once the case is (nearly) settled: leave the last ones out so that it is not always completely given away
        else if (puzzle.clues.length >= 3) {
          const stats = {};
          if (solvePuzzle(puzzle, { maxSolutions: 2, maxWork: 200000, stats }).length < 2 && !stats.workCapHit) break;
        }
      }
    },
  });
}

const key = (solution) =>
  solution
    .map((p) => `${p.characterId}:${p.row},${p.col}`)
    .sort()
    .join("|");

export const tests = [
  {
    name: "solver umano con ruoli: un tabellone giusto già riempito non è una contraddizione anche se i ruoli sono ancora da dedurre",
    fn: () => {
      const puzzle = createPuzzle("indeciso");
      puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
      const rooms = [addZone(puzzle.grid, "Sala", "#cfe"), addZone(puzzle.grid, "Piazza", "#fec")];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, rooms[r < 2 ? 0 : 1].id);
      const outlaw = addRole(puzzle, "Fuorilegge", "none");
      const [v, a, b] = ["V", "A", "B"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 0));
      // «l'unica donna fuorilegge della sua stanza»: finché il ruolo della vittima è da dedurre non si può dire falso
      v.gender = "female";
      addClue(puzzle, a.id, "inOwnRoom", {
        who: "only",
        property: "several",
        conditionJoiner: "and",
        conditions: [
          { type: "hasProperty", params: { property: "female" } },
          { type: "hasProperty", params: { property: "custom", customClue: { type: "hasRole", params: { roleId: outlaw.id } } } },
        ],
      });
      const placements = new Map([v, a, b].map((c, i) => [c.id, { row: i, col: i }]));
      assert(solvePuzzle(puzzle, { maxSolutions: 1, fixedPlacements: placements }).length === 1, "la ricerca esatta lo accetta");
      assert(humanSolve(puzzle, { maxLevel: "hard", placements }).status !== "contradiction", "tabellone giusto rifiutato");
    },
  },
  {
    name: "solver umano con ruoli: non contraddice mai la ricerca esatta (casi casuali con pezzi)",
    fn: () => {
      const stats = { solved: 0, ambiguous: 0, contradiction: 0, usedRoles: 0 };
      for (let seed = 1; seed <= 220; seed++) {
        const puzzle = roleful(seed);
        const exact = solvePuzzle(puzzle, { maxSolutions: 3 });
        for (const maxLevel of seed <= 25 ? ["hard", "expert"] : ["hard"]) {
          const result = humanSolve(puzzle, { maxLevel, maxWork: 4e6 });
          const label = `caso ${seed} (${maxLevel})`;
          if (result.status === "limit" || result.status === "stuck") continue;
          if (result.counts.roleDeduction) stats.usedRoles++;
          if (result.status === "solved") {
            assertEqual(exact.length, 1, `${label}: risolto ma la ricerca esatta trova ${exact.length} soluzioni`);
            const solution = [...result.placements].map(([characterId, cell]) => ({ characterId, ...cell }));
            assertEqual(key(solution), key(exact[0]), `${label}: stesse posizioni`);
            stats.solved++;
          } else if (result.status === "contradiction") {
            assertEqual(exact.length, 0, `${label}: contraddizione ma esistono soluzioni`);
            stats.contradiction++;
          } else if (result.status === "ambiguous") {
            assert(exact.length >= 2, `${label}: ambiguo ma le soluzioni sono ${exact.length}`);
            stats.ambiguous++;
          }
        }
      }
      assert(stats.solved >= 10, `pochi casi risolti (${stats.solved}): il test non dice abbastanza`);
      assert(stats.usedRoles >= 5, `il ragionamento sui ruoli non è mai servito (${stats.usedRoles})`);
    },
  },
  {
    name: "solver umano con ruoli: partendo da una soluzione parziale si arriva alla stessa soluzione",
    fn: () => {
      let checked = 0;
      for (let seed = 500; seed <= 640; seed++) {
        const puzzle = roleful(seed);
        const exact = solvePuzzle(puzzle, { maxSolutions: 2 });
        if (exact.length !== 1) continue;
        const [only] = exact;
        const partial = new Map(only.slice(0, 1).map((p) => [p.characterId, { row: p.row, col: p.col }]));
        const result = humanSolve(puzzle, { placements: partial, maxLevel: "hard", maxWork: 1e6 });
        // with only the reasonings (no search) it may well get stuck; what it does say must be the solution
        if (result.status !== "solved") continue;
        assertEqual(key([...result.placements].map(([characterId, cell]) => ({ characterId, ...cell }))), key(only), `caso ${seed}`);
        checked++;
      }
      assert(checked >= 3, `pochi casi controllati (${checked})`);
    },
  },
  {
    name: "solver umano con ruoli: i numeri dichiarati dei ruoli si deducono (due cavalli e due che non possono esserlo)",
    fn: () => {
      const puzzle = createPuzzle("numeri");
      puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
      const room = addZone(puzzle.grid, "Sala", "#cfe");
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, room.id);
      const knight = addRole(puzzle, "Cavallo (scacchi)", "none", "knight");
      const [v, a, b] = ["V", "A", "B"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 0));
      setRoleCount(puzzle, knight.id, 2);
      setEveryoneHasRole(puzzle, true);
      // V e A non sono cavalli, quindi lo sono B... e uno solo non basta: il caso è contraddittorio
      for (const owner of [v, a]) addClue(puzzle, owner.id, "hasPiece", { piece: ["knight"] }).negate = true;
      const result = humanSolve(puzzle, { maxWork: 1e6 });
      assertEqual(result.status, "contradiction");
      assert(b);
    },
  },
  {
    name: "solver umano con ruoli: «vede almeno una persona» esclude «nessun ruolo» e le caselle da cui nessun pezzo vedrebbe nessuno",
    fn: () => {
      const puzzle = createPuzzle("vede");
      puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
      const rooms = [addZone(puzzle.grid, "Sala", "#cfe"), addZone(puzzle.grid, "Piazza", "#fec")];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, rooms[r < 2 ? 0 : 1].id);
      const knight = addRole(puzzle, "Cavallo (scacchi)", "none", "knight");
      const king = addRole(puzzle, "Re", "none", "king");
      const [, a] = ["V", "A", "B"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, i === 0));
      addClue(puzzle, a.id, "seesCount", { what: "people", comparison: "atLeast", count: 1 });
      const result = humanSolve(puzzle, { maxLevel: "medium", maxWork: 1e6 });
      const step = result.steps.find((s) => s.technique === "roleDeduction" && s.characterId === a.id);
      assert(step, "nessun passo sui ruoli per A");
      assert(step.rolesOut.includes(""), "A non può essere senza ruolo: non vedrebbe nessuno");
      assertEqual(levelOf(step.technique), "easy");
      assert(knight && king);
    },
  },
];
