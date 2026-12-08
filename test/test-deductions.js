// The way a case is solved as formal deductions (src/model/deductions.js, src/solver/deductions/): the shape, the strict
// check of one step, the path made from the human solver (every step proved from its premises alone, and none of them
// superfluous), the hypotheses with their proofs, and a path tampered with that the verifier refuses.
import { createPuzzle, addCharacter, addClue, validatePuzzleShape } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { deductionsProblems, walkDeductions } from "../src/model/deductions.js";
import { entails } from "../src/solver/deductions/entails.js";
import { deductionsFromSolver } from "../src/solver/deductions/fromSolver.js";
import { verifyDeductions } from "../src/solver/deductions/verify.js";
import { describeDeductions } from "../src/solver/deductions/describe.js";
import { findPremises } from "../src/solver/deductions/fromSolver.js";
import {
  emptyDeductions,
  appendStep,
  appendHypothesis,
  removeStep,
  replaceStep,
  scopeForNew,
  factsOfPremises,
  pruneDeductions,
  isClosed,
} from "../src/model/deductionsEdit.js";
import { entailsAsync, findPremisesAsync, verifyDeductionsAsync, deductionsFromSolverAsync } from "../src/solver/solverClient.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { uniqueCase } from "./helpers/unique-case.js";
import { assert, assertEqual } from "./assert.js";

// 3×3 with P, Q and the victim V. Two rooms: A the 2×2 corner at the top left, B the rest («rows»: one room per row instead).
function scene(layout = "corner") {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const rooms = ["A", "B", "C"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) paintCellZone(puzzle.grid, r, c, rooms[layout === "rows" ? r : r < 2 && c < 2 ? 0 : 1].id);
  const [p, q] = ["P", "Q"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  const v = addCharacter(puzzle, "V", "victim", true);
  return { puzzle, rooms, p, q, v };
}
const at = (character, row, col) => ({ type: "at", characterId: character.id, cell: { row, col } });
const not = (character, ...cells) => ({ type: "not", characterId: character.id, cells: cells.map(([row, col]) => ({ row, col })) });
const step = (id, conclusion, { clues = [], steps = [], rule = "libera", ...rest } = {}) => ({
  id,
  rule,
  premises: { clues, steps },
  conclusion,
  ...rest,
});
const paths = (steps) => ({ version: 1, source: "autore", steps });

// The first small random cases with one solution that the human solver solves (their seeds are fixed, so the test is too).
function someCases(count) {
  const out = [];
  for (let seed = 1; out.length < count && seed < 200; seed++) {
    const puzzle = uniqueCase(seed);
    if (puzzle) out.push({ seed, puzzle });
  }
  return out;
}

export const tests = [
  {
    name: "deduzioni, forma: un percorso ben fatto passa; regola sconosciuta, passo fuori portata, contraddizione fuori posto e ipotesi storte no",
    fn: () => {
      const { puzzle, p, q } = scene();
      const good = paths([
        step(1, at(q, 0, 0)),
        step(2, not(p, [0, 1]), {
          rule: "hypothesis",
          steps: [1],
          hypothesis: at(p, 0, 1),
          proof: [step(3, { type: "false" }, { steps: [1, 2] })],
        }),
        step(4, not(p, [0, 2]), { steps: [1] }),
      ]);
      assertEqual(
        deductionsProblems({ ...puzzle, deductions: good }).length,
        0,
        deductionsProblems({ ...puzzle, deductions: good }).join("; ")
      );
      assert(validatePuzzleShape({ ...puzzle, deductions: good }).valid);
      const problemsOf = (steps) => deductionsProblems({ ...puzzle, deductions: paths(steps) });
      assert(problemsOf([step(1, at(q, 0, 0), { rule: "magia" })]).some((m) => m.includes("regola")));
      // step 3 lives inside the proof of 2: step 4 cannot cite it
      assert(
        problemsOf([
          step(2, not(p, [0, 1]), { hypothesis: at(p, 0, 1), proof: [step(3, { type: "false" }, { steps: [2] })] }),
          step(4, not(p, [0, 2]), { steps: [3] }),
        ]).some((m) => m.includes("non può usare"))
      );
      assert(
        problemsOf([step(1, at(q, 0, 0), { steps: [2] }), step(2, at(p, 1, 1))]).some((m) => m.includes("non può usare")),
        "un passo dopo"
      );
      assert(problemsOf([step(1, { type: "false" })]).some((m) => m.includes("fuori posto")));
      assert(
        problemsOf([step(1, not(p, [0, 2]), { hypothesis: at(p, 0, 1), proof: [step(2, { type: "false" })] })]).some((m) =>
          m.includes("falsa")
        )
      );
      // a proof that does not reach the contradiction (yet) is well formed, but the hypothesis is open
      const unfinished = [step(1, not(p, [0, 1]), { hypothesis: at(p, 0, 1), proof: [step(2, at(q, 0, 0))] })];
      assertEqual(problemsOf(unfinished).join("; "), "");
      const open = verifyDeductions(puzzle, paths(unfinished)).steps.find((s) => s.id === 1);
      assertEqual(open.status, "open");
      assert(open.note.includes("contraddizione"));
      assert(problemsOf([step(1, at(q, 9, 0))]).some((m) => m.includes("casella")));
      assert(problemsOf([step(1, at(q, 0, 0)), step(1, at(p, 1, 1))]).some((m) => m.includes("ripetuto")));
      assert(!validatePuzzleShape({ ...puzzle, deductions: paths([step(1, { type: "boh" })]) }).valid);
      assert(validatePuzzleShape(puzzle).valid, "senza percorso il caso resta valido");
    },
  },
  {
    name: "deduzioni, controllo rigoroso: segue solo dalle premesse dichiarate (riga e colonna, indizi, premesse in contraddizione)",
    fn: () => {
      const { puzzle, rooms, p, q } = scene();
      // Q in (0,0) takes row 0 and column 0 from P
      assertEqual(entails(puzzle, { facts: [at(q, 0, 0)], conclusion: not(p, [0, 1], [0, 2], [1, 0], [2, 0]) }), "yes");
      assertEqual(entails(puzzle, { facts: [], conclusion: not(p, [0, 1]) }), "no", "senza Q in (0,0) non segue");
      assertEqual(entails(puzzle, { facts: [at(q, 0, 0)], conclusion: not(p, [1, 2]) }), "no"); // P (1,2), V (2,1): V with P
      // Q in (0,0) and P in (1,1) leave (2,2) to V, alone in B: the victim's rule says P is not in (1,1)
      assertEqual(entails(puzzle, { facts: [at(q, 0, 0)], conclusion: not(p, [1, 1]) }), "yes");
      // premises that contradict each other entail anything
      assertEqual(entails(puzzle, { facts: [at(q, 0, 0), at(q, 1, 1)], conclusion: { type: "false" } }), "yes");
      assertEqual(entails(puzzle, { facts: [at(q, 0, 0), not(q, [0, 0])], conclusion: at(p, 2, 2) }), "yes");
      // a clue counts only when it is cited
      const clue = addClue(puzzle, p.id, "inRoom", { zoneId: rooms[1].id });
      assertEqual(entails(puzzle, { clueIds: [clue.id], conclusion: not(p, [0, 0], [0, 1], [1, 0], [1, 1]) }), "yes");
      assertEqual(entails(puzzle, { clueIds: [], conclusion: not(p, [0, 0]) }), "no");
      // «false»: the premises have no placement at all
      assertEqual(entails(puzzle, { clueIds: [clue.id], facts: [at(p, 0, 0)], conclusion: { type: "false" } }), "yes");
      assertEqual(entails(puzzle, { clueIds: [clue.id], facts: [at(p, 2, 0)], conclusion: { type: "false" } }), "no");
      assertEqual(entails(puzzle, { conclusion: { type: "false" } }), "no");
      // the rules of the game always hold: with a room per row, three people take a row each and nobody is with the victim
      assertEqual(entails(scene("rows").puzzle, { conclusion: { type: "false" } }), "yes");
    },
  },
  {
    name: "deduzioni, solver esatto: i personaggi intercambiabili non cambiano se una soluzione esiste",
    fn: () => {
      for (const { puzzle } of someCases(12)) {
        const bare = { ...puzzle, clues: puzzle.clues.slice(0, 1) };
        for (const character of bare.characters) {
          // the others alike (the same gender, no clue names them): the one pinned to a cell is not like them any more
          const alike = (gender) =>
            bare.characters.filter(
              (c) => c !== character && !c.isVictim && c.gender === gender && !JSON.stringify(bare.clues).includes(c.id)
            );
          const groups = [alike(null), alike("male"), alike("female")].map((g) => g.map((c) => c.id)).filter((g) => g.length > 1);
          for (const row of [0, 1]) {
            const fixed = new Map([[character.id, { row, col: 0 }]]);
            const plain = solvePuzzle(bare, { maxSolutions: 1, fixedPlacements: fixed }).length;
            const symmetric = solvePuzzle(bare, { maxSolutions: 1, fixedPlacements: fixed, interchangeable: groups }).length;
            assertEqual(symmetric, plain, `${character.name} in (${row},0)`);
          }
        }
      }
    },
  },
  {
    name: "deduzioni dal solver umano: ogni passo è dimostrato dalle sue sole premesse, il percorso mette tutti al posto della soluzione",
    fn: () => {
      for (const { seed, puzzle } of someCases(8)) {
        const made = deductionsFromSolver(puzzle);
        assertEqual(made.status, "solved", `seme ${seed}`);
        assertEqual(made.report.unproved.length, 0, `seme ${seed}: passi non dimostrati`);
        assertEqual(deductionsProblems({ ...puzzle, deductions: made.deductions }).length, 0, `seme ${seed}: forma`);
        const check = verifyDeductions(puzzle, made.deductions);
        assert(check.valid, `seme ${seed}: ${JSON.stringify(check.steps.filter((s) => s.status !== "proved"))}`);
        assert(check.complete && check.matchesSolution, `seme ${seed}: tutti al loro posto`);
      }
    },
  },
  {
    name: "deduzioni dal solver umano: le premesse sono minime (togliendone una qualsiasi la conclusione non segue più)",
    fn: () => {
      for (const { seed, puzzle } of someCases(3)) {
        const { deductions } = deductionsFromSolver(puzzle);
        const factOf = new Map();
        walkDeductions(deductions.steps, (s) => factOf.set(s.id, s.proof ? s.hypothesis : s.conclusion));
        walkDeductions(deductions.steps, (s) => {
          if (s.proof) return;
          const { clues, steps } = s.premises;
          for (const id of clues) {
            const without = entails(puzzle, {
              clueIds: clues.filter((c) => c !== id),
              facts: steps.map((n) => factOf.get(n)),
              conclusion: s.conclusion,
            });
            assert(without !== "yes", `seme ${seed}, passo ${s.id}: l'indizio ${id} è superfluo`);
          }
          for (const n of steps) {
            const facts = steps.filter((m) => m !== n).map((m) => factOf.get(m));
            assert(
              entails(puzzle, { clueIds: clues, facts, conclusion: s.conclusion }) !== "yes",
              `seme ${seed}, passo ${s.id}: il passo ${n} è superfluo`
            );
          }
        });
      }
    },
  },
  {
    name: "deduzioni dal solver umano: un'ipotesi diventa una sotto-dimostrazione che parte dall'ipotesi e finisce in contraddizione",
    fn: () => {
      // the first of the random cases that the human solver solves by a hypothesis (which seed it is moves whenever an object
      // that one can stand on is added: it joins the clues to draw from)
      let puzzle;
      let made;
      let hypotheses = [];
      for (let seed = 1; seed <= 80 && hypotheses.length === 0; seed++) {
        puzzle = uniqueCase(seed);
        if (!puzzle) continue;
        made = deductionsFromSolver(puzzle);
        hypotheses = [];
        walkDeductions(made.deductions?.steps ?? [], (s) => s.proof && hypotheses.push(s));
      }
      assert(hypotheses.length > 0, "nessuna ipotesi");
      for (const h of hypotheses) {
        assertEqual(h.rule, "hypothesis");
        assertEqual(h.proof.at(-1).conclusion.type, "false");
        assertEqual(h.conclusion.cells[0].row, h.hypothesis.cell.row);
        // the proof leans on the hypothesis somewhere (else the cell would have been ruled out without it)
        let uses = false;
        walkDeductions(h.proof, (s) => (uses ||= s.premises.steps.includes(h.id)));
        assert(uses, `l'ipotesi ${h.id} non viene mai usata`);
      }
      assert(verifyDeductions(puzzle, made.deductions).valid);
    },
  },
  {
    name: "deduzioni, verifica: una conclusione cambiata, una premessa tolta o una premessa non dichiarata dall'ipotesi vengono rifiutate",
    fn: () => {
      const puzzle = uniqueCase(5);
      const { deductions } = deductionsFromSolver(puzzle);
      const copy = () => JSON.parse(JSON.stringify(deductions));
      // a placement moved
      const moved = copy();
      const last = moved.steps.findLast((s) => s.conclusion.type === "at");
      last.conclusion.cell = { row: (last.conclusion.cell.row + 1) % puzzle.grid.size.rows, col: last.conclusion.cell.col };
      const a = verifyDeductions(puzzle, moved);
      assert(!a.valid && a.steps.some((s) => s.id === last.id && s.status === "refuted"), "posto cambiato");
      // a premise taken away (the first step that has some)
      const fewer = copy();
      const leaning = fewer.steps.find((s) => !s.proof && s.premises.clues.length + s.premises.steps.length > 0);
      leaning.premises = { clues: [], steps: [] };
      assert(
        verifyDeductions(puzzle, fewer).steps.some((s) => s.id === leaning.id && s.status === "refuted"),
        "premessa tolta"
      );
      // a hypothesis whose proof cites what the step does not declare
      const sneaky = copy();
      const h = sneaky.steps.find((s) => s.proof && (s.premises.steps.length > 0 || s.premises.clues.length > 0));
      if (h) {
        h.premises = { clues: [], steps: [] };
        assert(
          verifyDeductions(puzzle, sneaky).steps.some((s) => s.id === h.id && s.status === "refuted"),
          "ipotesi con premesse nascoste"
        );
      }
      // a path that stops halfway is not complete
      const half = { ...copy(), steps: copy().steps.slice(0, 2) };
      assert(!verifyDeductions(puzzle, half).complete);
    },
  },
  {
    name: "deduzioni: la ricerca esaustiva è un solo passo «solution», dimostrato da tutti gli indizi",
    fn: () => {
      const puzzle = uniqueCase(5);
      const all = puzzle.clues.map((c) => c.id);
      const placements = puzzle.solution.placements.map((p) => ({ characterId: p.characterId, cell: { row: p.row, col: p.col } }));
      const good = paths([step(1, { type: "solution", placements }, { rule: "exhaustive", clues: all })]);
      const check = verifyDeductions(puzzle, good);
      assert(check.valid && check.complete && check.matchesSolution, JSON.stringify(check.steps));
      const swapped = placements.map((p, i) => (i < 2 ? { ...p, cell: placements[1 - i].cell } : p));
      assert(
        !verifyDeductions(puzzle, paths([step(1, { type: "solution", placements: swapped }, { rule: "exhaustive", clues: all })])).valid
      );
    },
  },
  {
    name: "deduzioni a parole: numeri dei passi (anche dentro le ipotesi), nomi, caselle, indizi e passi citati, «può stare solo in»",
    fn: () => {
      const { puzzle, rooms, p, q } = scene();
      const clue = addClue(puzzle, p.id, "inRoom", { zoneId: rooms[0].id });
      const lines = describeDeductions(
        puzzle,
        paths([
          step(1, not(p, [0, 2], [1, 2], [2, 0], [2, 1], [2, 2]), { clues: [clue.id] }),
          step(2, at(q, 2, 2)),
          step(3, not(p, [0, 0]), {
            rule: "hypothesis",
            steps: [2],
            hypothesis: at(p, 0, 0),
            proof: [step(4, { type: "false" }, { steps: [2, 3] })],
          }),
        ])
      );
      assertEqual(lines.map((l) => l.label).join(" "), "1 2 3");
      assertEqual(lines[2].proof.map((l) => l.label).join(" "), "3.1");
      assertEqual(lines[0].rule, "Ragionamento libero");
      assert(lines[0].text.startsWith("P può stare solo in R1 C1, R1 C2, R2 C1 o R2 C2 (dall'indizio di P «"), lines[0].text);
      assertEqual(lines[1].text, "Q è in R3 C3 (dalle regole del gioco).");
      assert(lines[2].text.startsWith("Se P fosse in R1 C1, si arriverebbe a una contraddizione (passaggi: 1)"), lines[2].text);
      assertEqual(lines[2].proof[0].text, "Contraddizione (dal passo 2; dall'ipotesi 3).");
    },
  },
  {
    name: "deduzioni a parole: ogni passo del percorso fatto dal solver umano ha la sua frase",
    fn: () => {
      for (const { puzzle } of someCases(3)) {
        const made = deductionsFromSolver(puzzle);
        const lines = describeDeductions(puzzle, made.deductions);
        const all = [];
        const walk = (list) => list.forEach((l) => (all.push(l), l.proof && walk(l.proof)));
        walk(lines);
        let count = 0;
        walkDeductions(made.deductions.steps, () => count++);
        assertEqual(all.length, count, "una frase per passo");
        assertEqual(new Set(all.map((l) => l.label)).size, all.length, "numeri diversi");
        for (const l of all) assert(l.text && !/undefined|\?\)|\{/.test(l.text) && l.rule, JSON.stringify(l));
      }
    },
  },
  {
    name: "percorso a mano: passi aggiunti, ipotesi aperte e chiuse, portata, premesse dell'ipotesi sempre dichiarate, passi tolti",
    fn: () => {
      const { puzzle, rooms, p, q } = scene();
      const clue = addClue(puzzle, p.id, "inRoom", { zoneId: rooms[0].id });
      const d = emptyDeductions();
      const free = (conclusion, clues = [], steps = []) => ({ rule: "libera", premises: { clues, steps }, conclusion });
      const s1 = appendStep(d, null, free(at(q, 2, 2)));
      assertEqual(s1.id, 1);
      const h = appendHypothesis(d, null, p.id, { row: 1, col: 1 });
      assertEqual(h.rule, "hypothesis");
      assertEqual(deductionsProblems({ ...puzzle, deductions: d }).join("; "), "", "un'ipotesi aperta è ben formata");
      assertEqual(
        scopeForNew(d, h.id)
          .map((e) => `${e.id}${e.assumption ? "*" : ""}`)
          .join(" "),
        "1 2*"
      );
      const nested = appendHypothesis(d, h.id, q.id, { row: 0, col: 0 });
      assertEqual(nested.rule, "nestedHypothesis");
      removeStep(d, nested.id);
      const closing = appendStep(d, h.id, free({ type: "false" }, [clue.id], [s1.id, h.id]));
      assert(isClosed(h), "la contraddizione chiude l'ipotesi");
      assertEqual(
        JSON.stringify(h.premises),
        JSON.stringify({ clues: [clue.id], steps: [1] }),
        "l'ipotesi dichiara quello che la dimostrazione cita da fuori"
      );
      assertEqual(JSON.stringify(factsOfPremises(d).get(closing.id)), JSON.stringify([at(q, 2, 2), at(p, 1, 1)]));
      assertEqual(deductionsProblems({ ...puzzle, deductions: d }).join("; "), "");
      // a step changed: its id stays; a step removed: the steps citing it no longer do
      assert(replaceStep(d, { ...free(at(q, 2, 1)), id: s1.id }));
      assertEqual(d.steps[0].conclusion.cell.col, 1);
      removeStep(d, s1.id);
      assertEqual(JSON.stringify(closing.premises.steps), JSON.stringify([h.id]));
      assertEqual(JSON.stringify(h.premises.steps), "[]");
      assertEqual(d.source, "autore");
    },
  },
  {
    name: "percorso a mano: quando il caso cambia (indizio o persona tolti, mappa più piccola) il percorso resta ben formato",
    fn: () => {
      const { puzzle, rooms, p, q } = scene();
      const clue = addClue(puzzle, p.id, "inRoom", { zoneId: rooms[0].id });
      const d = emptyDeductions();
      appendStep(d, null, { rule: "libera", premises: { clues: [clue.id], steps: [] }, conclusion: not(p, [2, 2]) });
      appendStep(d, null, { rule: "libera", premises: { clues: [], steps: [1] }, conclusion: at(q, 2, 2) });
      puzzle.deductions = d;
      puzzle.clues = [];
      pruneDeductions(puzzle);
      assertEqual(JSON.stringify(d.steps[0].premises.clues), "[]", "l'indizio tolto non è più una premessa");
      puzzle.characters = puzzle.characters.filter((c) => c.id !== q.id);
      pruneDeductions(puzzle);
      assertEqual(d.steps.length, 1, "il passo su una persona tolta se ne va");
      assert(validatePuzzleShape(puzzle).valid, JSON.stringify(validatePuzzleShape(puzzle).errors));
    },
  },
  {
    name: "controllo rigoroso: quando la conclusione non segue c'è un controesempio (premesse rispettate, conclusione smentita); le premesse si trovano da sole",
    fn: () => {
      const puzzle = uniqueCase(5);
      const truth = new Map(puzzle.solution.placements.map((pl) => [pl.characterId, pl]));
      const [first, second] = puzzle.characters;
      const own = truth.get(first.id);
      const wrong = { type: "at", characterId: first.id, cell: { row: truth.get(second.id).row, col: truth.get(second.id).col } };
      const witness = {};
      assertEqual(entails(puzzle, { clueIds: puzzle.clues.map((c) => c.id), conclusion: wrong, witness }), "no");
      const where = new Map(witness.placements.map((pl) => [pl.characterId, pl]));
      assertEqual(where.size, puzzle.characters.length, "tutti piazzati");
      assert(where.get(first.id).row !== wrong.cell.row || where.get(first.id).col !== wrong.cell.col, "la conclusione è smentita");
      const right = { type: "at", characterId: first.id, cell: { row: own.row, col: own.col } };
      const found = findPremises(puzzle, { conclusion: right });
      assert(found && found.clues.length > 0, "trovate");
      assertEqual(entails(puzzle, { clueIds: found.clues, conclusion: right }), "yes");
      assertEqual(findPremises(puzzle, { conclusion: wrong }), null, "una conclusione falsa non segue da niente");
    },
  },
  {
    name: "percorso nel worker: controllo di un passo, premesse, verifica di tutto e percorso del solver",
    fn: async () => {
      const puzzle = uniqueCase(5);
      const own = puzzle.solution.placements[0];
      const conclusion = { type: "at", characterId: own.characterId, cell: { row: own.row, col: own.col } };
      const all = puzzle.clues.map((c) => c.id);
      const checked = await entailsAsync(puzzle, { clueIds: all, conclusion });
      assertEqual(checked.answer, "yes");
      const found = await findPremisesAsync(puzzle, { conclusion });
      assert(found.clues.length > 0);
      const made = await deductionsFromSolverAsync(puzzle);
      assertEqual(made.status, "solved");
      const verified = await verifyDeductionsAsync(puzzle, made.deductions);
      assert(verified.valid, JSON.stringify(verified.steps.filter((s) => s.status !== "proved")));
    },
  },
];
