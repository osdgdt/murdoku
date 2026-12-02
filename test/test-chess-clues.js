// Gli indizi dei pezzi degli scacchi (hasPiece, seesCount, seesTarget): le frasi, i predicati (anche con persone non ancora
// piazzate), il filtro per i casi senza pezzi e la ricerca con le assegnazioni di ruoli contro una forza bruta scritta a mano.
import { createPuzzle, addCharacter, addClue } from "../src/model/puzzle.js";
import { addZone, paintCellZone, placeObject, resizeGrid } from "../src/model/grid.js";
import { addRole, setSolutionRole, withRoles, hasPieces } from "../src/model/roles.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { checkUniqueness } from "../src/solver/validator.js";
import { roleAssignments } from "../src/solver/roles.js";
import { resolveClueHoverCells } from "../src/solver/hoverTargets.js";
import { suggestClues } from "../src/solver/suggestions.js";
import { typeIdsFor } from "../src/editor/clueDraft.js";
import { assert, assertEqual } from "./assert.js";

// 4×4, two rooms (rows 0-1 and rows 2-3), a victim V and two others A, B; roles: a bishop, a rook, a knight and a pawn.
function scene({ extra = 0 } = {}) {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const top = addZone(puzzle.grid, "Sala", "#cfe");
  const bottom = addZone(puzzle.grid, "Piazza", "#fec");
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) paintCellZone(puzzle.grid, r, c, (r < 2 ? top : bottom).id);
  const defs = {
    bishop: addRole(puzzle, "Alfiere", "none", "bishop"),
    rook: addRole(puzzle, "Torre", "none", "rook"),
    knight: addRole(puzzle, "Cavallo (scacchi)", "none", "knight"),
    pawn: addRole(puzzle, "Pedone", "none", "pawn", "south"),
  };
  const people = [addCharacter(puzzle, "V", "person1", true), addCharacter(puzzle, "A", "person2"), addCharacter(puzzle, "B", "person3")];
  for (let i = 0; i < extra; i++) people.push(addCharacter(puzzle, `X${i}`, "person4"));
  return { puzzle, people, defs, top, bottom };
}
const at = (entries) => new Map(entries.map(([c, row, col]) => [c.id, { row, col }]));
const roleMap = (entries) => new Map(entries.map(([c, role]) => [c.id, role?.id ?? null]));
const evaluate = (puzzle, clue, roles, placements, complete = true) => buildPredicate(clue, withRoles(puzzle, roles))(placements, complete);
const clueOf = (puzzle, owner, type, params, negate = false) => ({ id: "x", type, characterId: owner?.id ?? null, params, negate });

export const tests = [
  {
    name: "indizi pezzi: le frasi (singolare e plurale, confronto, negazione) e il tempo",
    fn: () => {
      const { puzzle, people } = scene();
      const [, a, b] = people;
      const text = (clue) => describeClue(clue, puzzle);
      assertEqual(text(clueOf(puzzle, a, "hasPiece", { piece: ["knight"] })), "È un cavallo.");
      assertEqual(text(clueOf(puzzle, a, "hasPiece", { piece: "rook" }, true)), "Non è una torre.");
      assertEqual(text(clueOf(puzzle, a, "hasPiece", { piece: ["knight", "bishop"] })), "È un cavallo o un alfiere.");
      assertEqual(text(clueOf(puzzle, a, "hasPiece", { piece: ["knight", "bishop"] }, true)), "Non è un cavallo né un alfiere.");
      assertEqual(text(clueOf(puzzle, a, "seesCount", { what: "people", comparison: "exactly", count: 1 })), "Vede esattamente 1 persona.");
      assertEqual(
        text(clueOf(puzzle, a, "seesCount", { what: "people", comparison: "exactly", count: 2 }, true)),
        "Non vede esattamente 2 persone."
      );
      assertEqual(text(clueOf(puzzle, a, "seesCount", { what: "objects", comparison: "atLeast", count: 3 })), "Vede almeno 3 oggetti.");
      assertEqual(text(clueOf(puzzle, a, "seesCount", { what: "rooms", comparison: "atMost", count: 1 })), "Vede al massimo 1 stanza.");
      assertEqual(
        text(clueOf(puzzle, a, "seesCount", { what: "cells", comparison: "atLeast", count: 2 }, true)),
        "Vede meno di 2 celle libere."
      );
      assertEqual(
        text(clueOf(puzzle, a, "seesCount", { what: "cells", comparison: "atMost", count: 2 }, true)),
        "Vede più di 2 celle libere."
      );
      assertEqual(text(clueOf(puzzle, a, "seesTarget", { targetId: b.id })), "Vede B.");
      assertEqual(text(clueOf(puzzle, a, "seesTarget", { targetId: b.id }, true)), "Non vede B.");
      puzzle.tense = "past";
      assertEqual(text(clueOf(puzzle, a, "seesTarget", { targetId: b.id })), "Vedeva B.");
      assertEqual(text(clueOf(puzzle, a, "hasPiece", { piece: ["knight"] })), "Era un cavallo.");
    },
  },
  {
    name: "indizi pezzi: hasPiece dipende solo dal ruolo (sconosciuto: né vero né falso; senza pezzo: falso)",
    fn: () => {
      const { puzzle, people, defs } = scene();
      const [, a] = people;
      const clue = clueOf(puzzle, a, "hasPiece", { piece: ["knight", "rook"] });
      assertEqual(evaluate(puzzle, clue, roleMap([[a, defs.knight]]), new Map()), true);
      assertEqual(evaluate(puzzle, clue, roleMap([[a, defs.rook]]), new Map()), true);
      assertEqual(evaluate(puzzle, clue, roleMap([[a, defs.bishop]]), new Map()), false);
      assertEqual(evaluate(puzzle, clue, roleMap([[a, null]]), new Map()), false);
      assertEqual(evaluate(puzzle, clue, new Map(), new Map()), undefined);
    },
  },
  {
    name: "indizi pezzi: seesCount con tutti piazzati — l'alfiere conta le persone sulle diagonali, fermandosi alla prima",
    fn: () => {
      const { puzzle, people, defs } = scene();
      const [v, a, b] = people;
      const roles = roleMap([[a, defs.bishop]]);
      // A in 0,0; V in 1,1 (la ferma); B in 2,2 non si vede
      const placed = at([
        [a, 0, 0],
        [v, 1, 1],
        [b, 2, 2],
      ]);
      const exactly = (n, extra = {}) => clueOf(puzzle, a, "seesCount", { what: "people", comparison: "exactly", count: n, ...extra });
      assertEqual(evaluate(puzzle, exactly(1), roles, placed), true);
      assertEqual(evaluate(puzzle, exactly(2), roles, placed), false);
      assertEqual(
        evaluate(puzzle, clueOf(puzzle, a, "seesCount", { what: "people", comparison: "atLeast", count: 1 }), roles, placed),
        true
      );
      assertEqual(
        evaluate(puzzle, clueOf(puzzle, a, "seesCount", { what: "people", comparison: "atMost", count: 0 }), roles, placed),
        false
      );
      // la torre non vede nessuno (una persona per riga e colonna); la regina vede V
      assertEqual(evaluate(puzzle, exactly(0), roleMap([[a, defs.rook]]), placed), true);
      // chi non è un pezzo non vede: la frase è falsa, e la sua negazione vera
      assertEqual(evaluate(puzzle, exactly(0), roleMap([[a, null]]), placed), false);
      assertEqual(evaluate(puzzle, { ...exactly(0), negate: true }, roleMap([[a, null]]), placed), true);
      // ruolo sconosciuto: né vero né falso
      assertEqual(evaluate(puzzle, exactly(1), new Map(), placed), undefined);
    },
  },
  {
    name: "indizi pezzi: seesCount con persone non ancora piazzate dà solo risposte sicure",
    fn: () => {
      const { puzzle, people, defs } = scene();
      const [v, a, b] = people;
      const roles = roleMap([[a, defs.bishop]]);
      const exactly = (n) => clueOf(puzzle, a, "seesCount", { what: "people", comparison: "exactly", count: n });
      // A in 0,0, V in 1,1 già piazzato, B no: V è sicuramente visto, B (dietro V) non si può vedere
      const partial = at([
        [a, 0, 0],
        [v, 1, 1],
      ]);
      assertEqual(evaluate(puzzle, exactly(1), roles, partial, false), true);
      assertEqual(evaluate(puzzle, exactly(2), roles, partial, false), false);
      // A in 0,0, nessun altro piazzato: da 0 a 3 persone (le tre celle della diagonale), quindi 4 è impossibile
      const alone = at([[a, 0, 0]]);
      assertEqual(evaluate(puzzle, exactly(0), roles, alone, false), undefined);
      assertEqual(evaluate(puzzle, exactly(4), roles, alone, false), false);
      assertEqual(
        evaluate(puzzle, clueOf(puzzle, a, "seesCount", { what: "people", comparison: "atLeast", count: 0 }), roles, alone, false),
        true
      );
      // senza la posizione del proprietario non si sa
      assertEqual(evaluate(puzzle, exactly(1), roles, new Map(), false), undefined);
    },
  },
  {
    name: "indizi pezzi: seesCount di oggetti, stanze e celle libere; seesTarget (persona, oggetto, persona dietro un ostacolo)",
    fn: () => {
      const { puzzle, people, defs, top } = scene();
      const [v, a, b] = people;
      placeObject(puzzle.grid, "shelf", 2, 2);
      placeObject(puzzle.grid, "chair", 1, 1);
      const roles = roleMap([[a, defs.bishop]]);
      const placed = at([
        [a, 0, 0],
        [v, 3, 1],
        [b, 1, 3],
      ]);
      const count = (what, comparison, n, negate = false) => clueOf(puzzle, a, "seesCount", { what, comparison, count: n }, negate);
      // da 0,0: 1,1 (sedia: non ferma) poi 2,2 (scaffale: ferma ed è visto) → 2 oggetti, 3 celle viste di cui 0 libere? 1,1 e 2,2 hanno oggetti
      assertEqual(evaluate(puzzle, count("objects", "exactly", 2), roles, placed), true);
      assertEqual(evaluate(puzzle, count("cells", "exactly", 0), roles, placed), true);
      // da 0,0 la stanza «Piazza» (righe 2-3) è raggiunta da 2,2; la propria («Sala») non conta
      assertEqual(evaluate(puzzle, count("rooms", "exactly", 1), roles, placed), true);
      // l'alfiere in 1,0: 0,1 / 2,1 / 3,2 → nessun ostacolo, 3 celle (V non è su una diagonale)
      const second = at([
        [a, 1, 0],
        [v, 3, 1],
        [b, 0, 3],
      ]);
      assertEqual(evaluate(puzzle, count("cells", "exactly", 3), roles, second), true);
      assertEqual(top.id !== undefined, true);
      // seesTarget: B dietro lo scaffale non si vede, lo scaffale sì; V a 3,3 dietro lo scaffale sulla stessa diagonale non si vede
      const shelf = puzzle.grid.objects.find((o) => o.typeId === "shelf");
      const behind = at([
        [a, 0, 0],
        [v, 3, 3],
        [b, 1, 3],
      ]);
      assertEqual(evaluate(puzzle, clueOf(puzzle, a, "seesTarget", { targetId: shelf.id }), roles, behind), true);
      assertEqual(evaluate(puzzle, clueOf(puzzle, a, "seesTarget", { targetId: v.id }), roles, behind), false);
      assertEqual(evaluate(puzzle, clueOf(puzzle, a, "seesTarget", { targetId: [v.id, shelf.id] }), roles, behind), true);
      // un bersaglio non ancora piazzato: non si sa
      assertEqual(evaluate(puzzle, clueOf(puzzle, a, "seesTarget", { targetId: b.id }), roles, at([[a, 0, 0]]), false), undefined);
    },
  },
  {
    name: "indizi pezzi: gli indizi dei pezzi si offrono (editor e suggerimenti) solo se un ruolo è un pezzo",
    fn: () => {
      const { puzzle, people, defs } = scene();
      assert(hasPieces(puzzle));
      const [v, a, b] = people;
      for (const id of ["hasPiece", "seesCount", "seesTarget"]) assert(typeIdsFor(a.id, puzzle).includes(id), id);
      const plain = createPuzzle("Senza");
      plain.grid = resizeGrid(plain.grid, 4, 4);
      const x = addCharacter(plain, "X", "person1", true);
      addRole(plain, "Contadino");
      assert(!hasPieces(plain));
      for (const id of ["hasPiece", "seesCount", "seesTarget"]) assert(!typeIdsFor(x.id, plain).includes(id), id);
      // i suggerimenti propongono un indizio vero della soluzione dell'autore
      setSolutionRole(puzzle, a.id, defs.bishop.id);
      setSolutionRole(puzzle, v.id, null);
      setSolutionRole(puzzle, b.id, defs.rook.id);
      const solution = at([
        [a, 0, 0],
        [v, 1, 1],
        [b, 3, 3],
      ]);
      const { clues } = suggestClues(puzzle, solution, { ownerId: a.id });
      assert(clues.some((c) => c.type === "hasPiece" && !c.negate && [].concat(c.params.piece).includes("bishop")));
      assert(
        clues.some(
          (c) =>
            c.type === "seesCount" && c.params.what === "people" && c.params.comparison === "exactly" && c.params.count === 1 && !c.negate
        )
      );
      assert(
        !clues.some(
          (c) =>
            c.type === "seesCount" && c.params.what === "people" && c.params.comparison === "exactly" && c.params.count === 2 && !c.negate
        )
      );
    },
  },
  {
    name: "indizi pezzi: la ricerca con i pezzi trova le stesse soluzioni di una forza bruta con le regole degli scacchi scritte a parte",
    fn: () => {
      // il pezzo `piece` (con la direzione del pedone) in `from` vede, scritto in modo ingenuo, queste celle: le persone fermano la vista
      const sees = (piece, facing, from, others) => {
        const occupied = (r, c) => others.some(([or, oc]) => or === r && oc === c);
        const inside = (r, c) => r >= 0 && r < 4 && c >= 0 && c < 4;
        const out = [];
        if (piece === "knight")
          for (const [dr, dc] of [
            [1, 2],
            [2, 1],
            [-1, 2],
            [-2, 1],
            [1, -2],
            [2, -1],
            [-1, -2],
            [-2, -1],
          ])
            out.push([from[0] + dr, from[1] + dc]);
        if (piece === "king")
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) out.push([from[0] + dr, from[1] + dc]);
        if (piece === "pawn") for (const dc of [-1, 1]) out.push([from[0] + (facing === "south" ? 1 : -1), from[1] + dc]);
        const dirs = {
          rook: [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ],
          bishop: [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ],
        };
        dirs.queen = [...dirs.rook, ...dirs.bishop];
        for (const [dr, dc] of dirs[piece] || []) {
          for (let r = from[0] + dr, c = from[1] + dc; inside(r, c); r += dr, c += dc) {
            out.push([r, c]);
            if (occupied(r, c)) break;
          }
        }
        return out.filter(([r, c]) => inside(r, c));
      };
      // le posizioni (una per riga e colonna, la vittima con una sola altra persona nella stanza) per cui A può essere uno dei pezzi
      // dati e vedere `wanted(numero di persone viste, pezzo)`; il solver conta le soluzioni di posizione
      const bruteCount = (puzzle, pieces, wanted) => {
        const found = new Set();
        const cells = [];
        for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) cells.push([r, c]);
        for (const pv of cells)
          for (const pa of cells)
            for (const pb of cells) {
              const all = [pv, pa, pb];
              if (new Set(all.map((p) => p[0])).size < 3 || new Set(all.map((p) => p[1])).size < 3) continue;
              const room = (p) => (p[0] < 2 ? 0 : 1);
              if (all.filter((p, i) => i !== 0 && room(p) === room(pv)).length !== 1) continue;
              const ok = puzzle.roles.defs
                .filter((d) => pieces.includes(d.piece))
                .some((d) => {
                  const seen = sees(d.piece, d.facing, pa, [pv, pb]);
                  const people = [pv, pb].filter(([r, c]) => seen.some(([sr, sc]) => sr === r && sc === c)).length;
                  return wanted(people);
                });
              if (ok) found.add(all.map((p) => p.join(",")).join("|"));
            }
        return found.size;
      };
      const solverCount = (puzzle) => {
        const got = checkUniqueness(puzzle, { maxSolutions: 10000 });
        assert(got.exhausted, "la ricerca deve finire");
        return got.solutionCount;
      };

      // 1) A è un alfiere o una regina e vede almeno una persona
      const one = scene();
      addClue(one.puzzle, one.people[1].id, "seesCount", { what: "people", comparison: "atLeast", count: 1 });
      addClue(one.puzzle, one.people[1].id, "hasPiece", { piece: ["bishop", "queen"] });
      const expectOne = bruteCount(one.puzzle, ["bishop", "queen"], (n) => n >= 1);
      assert(expectOne > 0);
      assertEqual(solverCount(one.puzzle), expectOne);

      // 2) A è un pedone (verso sud), un re o una torre e vede esattamente una persona: la torre non può (una persona per riga e colonna)
      const two = scene();
      addClue(two.puzzle, two.people[1].id, "seesCount", { what: "people", comparison: "exactly", count: 1 });
      addClue(two.puzzle, two.people[1].id, "hasPiece", { piece: ["pawn", "king", "rook"] });
      const expectTwo = bruteCount(two.puzzle, ["pawn", "king", "rook"], (n) => n === 1);
      assert(expectTwo > 0);
      assertEqual(solverCount(two.puzzle), expectTwo);

      // 3) A è un cavallo e NON vede esattamente due persone, oppure è la regina che vede al massimo una persona
      const three = scene();
      addClue(three.puzzle, three.people[1].id, "hasPiece", { piece: ["knight", "queen"] });
      addClue(three.puzzle, three.people[1].id, "seesCount", { what: "people", comparison: "atMost", count: 1 });
      const expectThree = bruteCount(three.puzzle, ["knight", "queen"], (n) => n <= 1);
      assertEqual(solverCount(three.puzzle), expectThree);
    },
  },
  {
    name: "indizi pezzi: il ruolo di chi nessun indizio legge non moltiplica le assegnazioni da provare (e uno che lo legge sì)",
    fn: () => {
      const count = (puzzle) => [...roleAssignments(puzzle)].length;
      const { puzzle, people } = scene({ extra: 2 }); // 5 persone, 4 ruoli (+ nessuno)
      assertEqual(count(puzzle), 1); // nessun indizio sui ruoli: un'assegnazione sola
      addClue(puzzle, people[1].id, "seesCount", { what: "people", comparison: "atLeast", count: 1 });
      assertEqual(count(puzzle), 4); // conta solo il ruolo di A: uno dei 4 pezzi (chi non è un pezzo non vede, l'indizio sarebbe falso)
      addClue(puzzle, people[2].id, "hasPiece", { piece: ["rook"] });
      assertEqual(count(puzzle), 4); // B deve essere una torre: 1 sola scelta
      addClue(puzzle, null, "roleDirection", { direction: "north", roleId: puzzle.roles.defs[0].id });
      assert(count(puzzle) > 4 * 4, "un indizio su tutti i ruoli li rende rilevanti per tutti");
    },
  },
  {
    name: "indizi pezzi: passando sopra «vede N» si evidenziano le celle viste (con i ruoli della soluzione dell'autore)",
    fn: () => {
      const { puzzle, people, defs } = scene();
      const [v, a, b] = people;
      setSolutionRole(puzzle, a.id, defs.knight.id);
      const clue = clueOf(puzzle, a, "seesCount", { what: "people", comparison: "exactly", count: 1 });
      const placed = at([
        [a, 1, 1],
        [v, 3, 2],
        [b, 0, 3],
      ]);
      const cells = resolveClueHoverCells(clue, puzzle, placed)
        .map((c) => `${c.row},${c.col}`)
        .sort();
      assertEqual(cells.join(" "), "0,3 2,3 3,0 3,2"); // i salti del cavallo da 1,1 dentro la mappa 4×4
      // senza il ruolo dell'autore non si sa che pezzo è: nessuna cella
      setSolutionRole(puzzle, a.id, undefined);
      assertEqual(resolveClueHoverCells(clue, puzzle, placed).length, 0);
    },
  },
];
