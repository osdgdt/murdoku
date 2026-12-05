// «Era due colonne a ovest dell'unica persona su un letto»: la frase, il predicato (unicità e posizione) e i piazzamenti parziali.
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { placeObject, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

// 4×5 all'aperto: letti in (0,4) e (3,0), una sedia in (2,2); P (donna), Q (uomo), R (uomo).
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 5);
  placeObject(puzzle.grid, "bed", 0, 4);
  placeObject(puzzle.grid, "bed", 3, 0);
  placeObject(puzzle.grid, "chair", 2, 2);
  const people = ["P", "Q", "R"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  people[0].gender = "female";
  people[1].gender = "male";
  people[2].gender = "male";
  return { puzzle, people };
}
const onBed = { direction: "west", distance: 2, property: "sittingOn", objectTypeId: "bed" };
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));

export const tests = [
  {
    name: "directionOfOnlyOne: le frasi",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = (params, negate = false) => ({ id: "x", type: "directionOfOnlyOne", characterId: people[0].id, params, negate });
      assertEqual(describeClue(clue(onBed), puzzle), "È a 2 colonne a ovest dell'unica persona su un letto.");
      assertEqual(describeClue(clue({ direction: "north", property: "male" }), puzzle), "È a nord dell'unico uomo.");
      assertEqual(
        describeClue(clue({ direction: "east", distance: 1, property: "sittingOn", objectTypeId: "chair" }), puzzle),
        "È a 1 colonna a est dell'unica persona seduta su una sedia."
      );
      assertEqual(describeClue(clue(onBed, true), puzzle), "Non è vero che è a 2 colonne a ovest dell'unica persona su un letto.");
    },
  },
  {
    name: "directionOfOnlyOne: serve una sola persona con la caratteristica, e lui da quella parte alla distanza data",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const predicate = buildPredicate({ id: "x", type: "directionOfOnlyOne", characterId: p.id, params: onBed }, puzzle);
      // Q sul letto (0,4), P in colonna 2, R per terra
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 4],
            [r.id, 2, 0],
          ]),
          true
        ),
        true,
        "due colonne a ovest dell'unico sul letto"
      );
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 1],
            [q.id, 0, 4],
            [r.id, 2, 0],
          ]),
          true
        ),
        false,
        "tre colonne: no"
      );
      // tutti e due i letti occupati: non è più «l'unica»
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 4],
            [r.id, 3, 0],
          ]),
          true
        ),
        false,
        "due persone sui letti"
      );
      // nessuno sui letti
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 3],
            [r.id, 2, 0],
          ]),
          true
        ),
        false,
        "nessuno sui letti"
      );
    },
  },
  {
    name: "directionOfOnlyOne: sui piazzamenti parziali decide appena può",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r] = people;
      const predicate = buildPredicate({ id: "x", type: "directionOfOnlyOne", characterId: p.id, params: onBed }, puzzle);
      assertEqual(predicate(mapOf([[q.id, 0, 4]]), false), undefined, "P non ancora piazzato");
      // Q sul letto e P nel posto sbagliato: falso comunque vada R
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 1],
            [q.id, 0, 4],
          ]),
          false
        ),
        false,
        "posto sbagliato"
      );
      // Q sul letto e P nel posto giusto: dipende da R (se finisce sull'altro letto non è più l'unica)
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 4],
          ]),
          false
        ),
        undefined,
        "dipende da R"
      );
      // nessuno sui letti per ora, R ancora da piazzare
      assertEqual(
        predicate(
          mapOf([
            [p.id, 1, 2],
            [q.id, 0, 3],
          ]),
          false
        ),
        undefined,
        "R potrebbe andare su un letto"
      );
      // due sui letti: falso già ora
      assertEqual(
        predicate(
          mapOf([
            [q.id, 0, 4],
            [r.id, 3, 0],
            [p.id, 1, 2],
          ]),
          false
        ),
        false,
        "due sui letti"
      );
    },
  },
];
