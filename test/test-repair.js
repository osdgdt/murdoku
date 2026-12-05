// The repair of a case the network wrote (tools/lib/repair.mjs) and the house rules it keeps (src/solver/houseRules.js), on a
// small synthetic case (test/fixtures/synth-house-6x6.murdoku.json, made by tools/synth-cases.mjs: 6 people on 6×6, medium).
import { repairCase } from "../tools/lib/repair.mjs";
import { HOUSE_RULES, houseRuleProblems, clueTypesIn } from "../src/solver/houseRules.js";
import { checkUniqueness, validateSolution } from "../src/solver/validator.js";
import { humanSolve } from "../src/solver/techniques/engine.js";
import { verifyDeductions } from "../src/solver/deductions/verify.js";
import { deductionsFromSolver } from "../src/solver/deductions/fromSolver.js";
import { validatePuzzleShape } from "../src/model/puzzle.js";
import { assert, assertEqual } from "./assert.js";

const isNode = !!globalThis.process?.versions?.node;
async function fixture() {
  const rel = "test/fixtures/synth-house-6x6.murdoku.json";
  if (isNode) {
    const { readFile } = await import("node:fs/promises");
    return JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), "utf8"));
  }
  return (await fetch(new URL(`../${rel}`, import.meta.url))).json();
}

// What every repaired case must be.
function assertValidCase(puzzle, level) {
  assert(validatePuzzleShape(puzzle).valid, JSON.stringify(validatePuzzleShape(puzzle).errors));
  assertEqual(houseRuleProblems(puzzle).join("; "), "");
  assert(validateSolution(puzzle).valid, JSON.stringify(validateSolution(puzzle).violations));
  const check = checkUniqueness(puzzle, { maxSolutions: 2, forwardCheck: true });
  assert(check.exhausted && check.solutionCount === 1, "una sola soluzione");
  const human = humanSolve(puzzle, { maxWork: 6_000_000 });
  assertEqual(human.status, "solved");
  if (level) assertEqual(human.level, level, "il livello chiesto");
  assertEqual(puzzle.difficulty, human.level, "difficoltà del file = livello misurato");
}

const removedWhy = (result, clueId) => result.changes.find((c) => c.what === "clue-removed" && c.clueId === clueId)?.why;

export const tests = [
  {
    name: "regole di casa: «più vicino a» escluso anche dentro un altro indizio, una vittima, tante persone quante ne tiene la mappa",
    fn: async () => {
      const puzzle = await fixture();
      assertEqual(houseRuleProblems(puzzle).join("; "), "", "il caso sintetico le rispetta");
      assert(HOUSE_RULES.bannedTypes.includes("closerTo") && HOUSE_RULES.victimClues);
      const [a, b, c] = puzzle.characters;
      const closer = { type: "closerTo", params: { targetAId: b.id, targetBId: c.id } };
      const either = { id: "x1", characterId: a.id, type: "orClue", params: { a: closer, b: { type: "inCorner", params: {} } } };
      assertEqual(clueTypesIn(either).join(","), "orClue,closerTo,inCorner");
      assert(houseRuleProblems({ ...puzzle, clues: [...puzzle.clues, either] }).some((m) => m.includes("x1")));
      const twoVictims = { ...puzzle, characters: puzzle.characters.map((ch, i) => ({ ...ch, isVictim: ch.isVictim || i === 0 })) };
      assert(houseRuleProblems(twoVictims).some((m) => m.includes("vittime")));
      assert(houseRuleProblems({ ...puzzle, characters: puzzle.characters.slice(1) }).some((m) => m.includes("persone")));
    },
  },
  {
    name: "riparazione: un caso già valido resta com'è (stessi indizi, stesse posizioni) e riceve il percorso verificato",
    fn: async () => {
      const puzzle = await fixture();
      const result = repairCase(puzzle, { timeMs: 20_000 });
      assertEqual(result.status, "ok", result.reason);
      assertEqual(JSON.stringify(result.puzzle.clues), JSON.stringify(puzzle.clues));
      assertEqual(JSON.stringify(result.puzzle.solution), JSON.stringify(puzzle.solution));
      assertEqual(JSON.stringify(result.cost), JSON.stringify({ cluesRemoved: 0, cluesAdded: 0, peopleMoved: 0 }));
      assertEqual(result.changes.map((c) => `${c.what}:${c.action}`).join(","), "deductions:made");
      assert(verifyDeductions(result.puzzle).valid, "percorso verificato");
      assertValidCase(result.puzzle, "medium");
    },
  },
  {
    name: "riparazione: indizi sbagliati tolti, due vittime, due persone sulla stessa riga, metà indizi persi: torna un caso valido",
    fn: async () => {
      const puzzle = await fixture();
      const [a, b, c] = puzzle.characters;
      const victim = puzzle.characters.find((ch) => ch.isVictim);
      a.isVictim = true; // two victims: the one listed last stays
      const pa = puzzle.solution.placements.find((p) => p.characterId === a.id);
      const pb = puzzle.solution.placements.find((p) => p.characterId === b.id);
      pa.row = pb.row; // the same row
      const kept = puzzle.clues.slice(0, 2);
      puzzle.clues = [
        ...kept,
        { id: "k90", characterId: a.id, type: "closerTo", params: { targetAId: b.id, targetBId: c.id } },
        { id: "k91", characterId: a.id, type: "nonEsiste", params: {} },
        { id: "k92", characterId: b.id, type: "inRoom", params: {} },
        { id: "k93", characterId: b.id, type: "inRoom", params: { zoneId: "zona_che_non_esiste" } },
        { ...kept[0], id: "k94" },
        { id: "k95", characterId: null, type: "inCorner", params: {} },
      ];
      const result = repairCase(puzzle, { timeMs: 20_000 });
      assertEqual(result.status, "ok", `${result.reason} ${JSON.stringify(result.problems ?? "")}`);
      assertEqual(removedWhy(result, "k90"), "house-rule");
      assertEqual(removedWhy(result, "k91"), "type");
      assertEqual(removedWhy(result, "k92"), "incomplete");
      assertEqual(removedWhy(result, "k93"), "dangling");
      assertEqual(removedWhy(result, "k94"), "repeated");
      assertEqual(removedWhy(result, "k95"), "owner", "un indizio personale senza persona");
      assertEqual(
        result.puzzle.characters
          .filter((ch) => ch.isVictim)
          .map((ch) => ch.id)
          .join(),
        victim.id
      );
      assert(result.cost.peopleMoved >= 1, "qualcuno è stato spostato");
      assert(result.cost.cluesAdded >= 1, "indizi aggiunti per l'unicità");
      assert(
        kept.every((k) => result.puzzle.clues.some((x) => x.id === k.id) || removedWhy(result, k.id) === "false"),
        "i buoni restano (se veri)"
      );
      assert(verifyDeductions(result.puzzle).valid, "percorso verificato");
      assertValidCase(result.puzzle, "medium");
    },
  },
  {
    name: "riparazione: il livello chiesto si raggiunge aggiungendo o cambiando pochi indizi (medio → facile, medio → difficile)",
    fn: async () => {
      for (const level of ["easy", "hard"]) {
        const puzzle = await fixture();
        const result = repairCase(puzzle, { level, timeMs: 20_000, deductions: false });
        assertEqual(result.status, "ok", `${level}: ${result.reason}`);
        assertEqual(result.level, level);
        assert(!result.changes.some((c) => c.what === "clues-replaced"), `${level}: senza rifare tutti gli indizi`);
        assertValidCase(result.puzzle, level);
      }
    },
  },
  {
    name: "riparazione: il percorso si tiene se regge, si rifà se un passo non segue più; senza controllo si toglie quando il caso cambia",
    fn: async () => {
      const puzzle = await fixture();
      puzzle.deductions = deductionsFromSolver(puzzle).deductions;
      const kept = repairCase(puzzle, { timeMs: 20_000 });
      assertEqual(kept.changes.find((c) => c.what === "deductions")?.action, "kept");
      // a conclusion changed: the step no longer follows
      const tampered = JSON.parse(JSON.stringify(puzzle));
      const first = tampered.deductions.steps.find((s) => s.conclusion.type === "at");
      const other = tampered.characters.find((ch) => ch.id !== first.conclusion.characterId);
      first.conclusion = { ...first.conclusion, characterId: other.id };
      const redone = repairCase(tampered, { timeMs: 20_000 });
      assertEqual(redone.changes.find((c) => c.what === "deductions")?.action, "replaced");
      assert(verifyDeductions(redone.puzzle).valid);
      // without the check: dropped as soon as something changed
      const moved = JSON.parse(JSON.stringify(puzzle));
      moved.clues.push({ id: "k99", characterId: null, type: "nonEsiste", params: {} });
      const dropped = repairCase(moved, { timeMs: 20_000, deductions: false });
      assertEqual(dropped.puzzle.deductions, undefined);
    },
  },
  {
    name: "riparazione: quello che non si ripara viene detto (persone che non riempiono la mappa, griglia rotta)",
    fn: async () => {
      const puzzle = await fixture();
      const fewer = { ...puzzle, characters: puzzle.characters.slice(1) };
      const result = repairCase(fewer);
      assertEqual(result.status, "failed");
      assertEqual(result.reason, "house-rules");
      assert(result.problems.some((m) => m.includes("persone")));
      const broken = { ...puzzle, grid: { ...puzzle.grid, cells: puzzle.grid.cells.slice(1) } };
      assertEqual(repairCase(broken).reason, "shape");
    },
  },
];
