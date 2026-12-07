// Cinque tipi nuovi: «a nord di ogni uomo», «a ovest della persona nella stanza A», «la riga/colonna a distanza N è vuota o ha
// qualcuno» e «queste persone stanno in queste righe/colonne/stanze»: le frasi e i predicati (anche sui piazzamenti parziali).
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, paintCellZone, resizeGrid } from "../src/model/grid.js";
import { describeClue } from "../src/model/clueTypes.js";
import { buildPredicate } from "../src/solver/predicates/index.js";
import { assertEqual } from "./assert.js";

// 5×5 in due stanze (colonne 0-2 «A», colonne 3-4 «B»), quattro persone: P (donna), Q, R (uomini), S (donna)
function scene() {
  const puzzle = createPuzzle("Prova");
  puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
  const rooms = ["A", "B"].map((name) => addZone(puzzle.grid, name, "#cfe"));
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) paintCellZone(puzzle.grid, r, c, rooms[c < 3 ? 0 : 1].id);
  const people = ["P", "Q", "R", "S"].map((name, i) => addCharacter(puzzle, name, `person${i + 1}`, false));
  people[0].gender = "female";
  people[1].gender = "male";
  people[2].gender = "male";
  people[3].gender = "female";
  return { puzzle, rooms, people };
}
const mapOf = (entries) => new Map(entries.map(([id, row, col]) => [id, { row, col }]));
const build = (puzzle, type, owner, params) => buildPredicate({ id: "x", type, characterId: owner?.id ?? null, params }, puzzle);

export const tests = [
  {
    name: "lineAtOffset: qualcuno in un'altra stanza",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r, u] = people;
      const params = { direction: "east", distance: 1, what: "someone", property: "male", where: "otherRoom" };
      const clue = { id: "x", type: "lineAtOffset", characterId: p.id, params };
      assertEqual(describeClue(clue, puzzle), "Nella colonna subito a est della sua c'è un uomo in un'altra stanza.");
      const predicate = buildPredicate(clue, puzzle);
      // stanze: colonne 0-2 = A, colonne 3-4 = B; Q è un uomo
      assertEqual(predicate(mapOf([[p.id, 1, 2], [q.id, 2, 3], [r.id, 3, 0], [u.id, 4, 1]]), true), true, "colonna a est, altra stanza"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 1, 0], [q.id, 2, 1], [r.id, 3, 2], [u.id, 4, 3]]), true), false, "colonna a est, stessa stanza"); // prettier-ignore
    },
  },
  {
    name: "directionOfAll: la frase",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = (params, negate = false) => ({ id: "x", type: "directionOfAll", characterId: people[0].id, params, negate });
      assertEqual(describeClue(clue({ direction: "north", property: "male" }), puzzle), "È a nord di ogni uomo.");
      assertEqual(describeClue(clue({ direction: "west", property: "female" }, true), puzzle), "Non è a ovest di ogni donna.");
    },
  },
  {
    name: "directionOfAll: da quella parte di tutte le altre persone con la caratteristica",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r, s] = people;
      const predicate = build(puzzle, "directionOfAll", p, { direction: "north", property: "male" });
      assertEqual(
        predicate(
          mapOf([
            [p.id, 0, 0],
            [q.id, 2, 1],
            [r.id, 4, 2],
            [s.id, 1, 3],
          ]),
          true
        ),
        true,
        "a nord di tutti e due"
      );
      assertEqual(
        predicate(
          mapOf([
            [p.id, 3, 0],
            [q.id, 2, 1],
            [r.id, 4, 2],
            [s.id, 1, 3],
          ]),
          true
        ),
        false,
        "a sud di uno"
      );
      // uno dei due è già dalla parte sbagliata: falso subito
      assertEqual(
        predicate(
          mapOf([
            [p.id, 3, 0],
            [q.id, 2, 1],
          ]),
          false
        ),
        false,
        "falso anche con R da piazzare"
      );
      assertEqual(predicate(mapOf([[p.id, 0, 0]]), false), undefined, "uomini ancora da piazzare");
      // nessuno con la caratteristica: non vale
      const noOne = build(puzzle, "directionOfAll", p, { direction: "north", property: "standing" });
      assertEqual(
        noOne(
          mapOf([
            [p.id, 0, 0],
            [q.id, 2, 1],
            [r.id, 4, 2],
            [s.id, 1, 3],
          ]),
          true
        ),
        true,
        "in piedi: tutti"
      );
    },
  },
  {
    name: "directionOfRoomPerson: la frase e il predicato",
    fn: () => {
      const { puzzle, rooms, people } = scene();
      const [p, q, r, s] = people;
      const params = { direction: "west", distance: 3, zoneId: rooms[1].id };
      assertEqual(
        describeClue({ id: "x", type: "directionOfRoomPerson", characterId: p.id, params }, puzzle),
        'È a 3 colonne a ovest della persona nella stanza "B".'
      );
      const predicate = build(puzzle, "directionOfRoomPerson", p, params);
      // Q è l'unico nella stanza B (colonna 3), P in colonna 0
      assertEqual(
        predicate(
          mapOf([
            [p.id, 0, 0],
            [q.id, 1, 3],
            [r.id, 2, 1],
            [s.id, 3, 2],
          ]),
          true
        ),
        true,
        "tre colonne a ovest dell'unica persona nella B"
      );
      assertEqual(
        predicate(
          mapOf([
            [p.id, 0, 1],
            [q.id, 1, 3],
            [r.id, 2, 0],
            [s.id, 3, 2],
          ]),
          true
        ),
        false,
        "due colonne: no"
      );
      assertEqual(
        predicate(
          mapOf([
            [p.id, 0, 0],
            [q.id, 1, 3],
            [r.id, 2, 4],
            [s.id, 3, 2],
          ]),
          true
        ),
        false,
        "due persone nella stanza B"
      );
      assertEqual(
        predicate(
          mapOf([
            [p.id, 0, 0],
            [q.id, 1, 1],
            [r.id, 2, 2],
            [s.id, 3, 1],
          ]),
          true
        ),
        false,
        "nessuno nella stanza B"
      );
      assertEqual(predicate(mapOf([[p.id, 0, 0], [q.id, 1, 3]]), false), undefined, "altri da piazzare"); // prettier-ignore
    },
  },
  {
    name: "lineAtOffset: le frasi",
    fn: () => {
      const { puzzle, people } = scene();
      const clue = (params, negate = false) => ({ id: "x", type: "lineAtOffset", characterId: people[0].id, params, negate });
      assertEqual(
        describeClue(clue({ direction: "south", distance: 1, what: "empty" }), puzzle),
        "La riga subito a sud della sua è vuota."
      );
      assertEqual(
        describeClue(clue({ direction: "east", distance: 3, what: "someone", property: "male" }), puzzle),
        "Nella terza colonna a est della sua c'è un uomo."
      );
      assertEqual(
        describeClue(clue({ direction: "north", distance: 2, what: "empty" }, true), puzzle),
        "La seconda riga a nord della sua non è vuota."
      );
    },
  },
  {
    name: "lineAtOffset: vuota o con qualcuno, e se la riga non c'è",
    fn: () => {
      const { puzzle, people } = scene();
      const [p, q, r, s] = people;
      const empty = build(puzzle, "lineAtOffset", p, { direction: "south", distance: 1, what: "empty" });
      // P in riga 1: la riga 2 è vuota
      const layout = [
        [p.id, 1, 0],
        [q.id, 0, 1],
        [r.id, 3, 2],
        [s.id, 4, 3],
      ];
      assertEqual(empty(mapOf(layout), true), true, "riga 2 vuota");
      assertEqual(empty(mapOf([[p.id, 2, 0], [q.id, 3, 1], [r.id, 0, 2], [s.id, 4, 3]]), true), false, "riga 3 occupata"); // prettier-ignore
      assertEqual(empty(mapOf([[p.id, 4, 0], [q.id, 3, 1], [r.id, 0, 2], [s.id, 1, 3]]), true), false, "non c'è la riga sotto"); // prettier-ignore
      assertEqual(empty(mapOf([[p.id, 1, 0], [q.id, 3, 1]]), false), undefined, "altri da piazzare"); // prettier-ignore
      assertEqual(empty(mapOf([[p.id, 1, 0], [q.id, 2, 1]]), false), false, "falso appena qualcuno è nella riga"); // prettier-ignore
      const colMan = build(puzzle, "lineAtOffset", p, { direction: "east", distance: 3, what: "someone", property: "male" });
      assertEqual(colMan(mapOf([[p.id, 1, 0], [q.id, 3, 3], [r.id, 0, 1], [s.id, 2, 4]]), true), true, "un uomo in colonna 3"); // prettier-ignore
      assertEqual(colMan(mapOf([[p.id, 1, 0], [q.id, 3, 1], [r.id, 0, 2], [s.id, 2, 3]]), true), false, "in colonna 3 c'è una donna"); // prettier-ignore
    },
  },
  {
    name: "peopleAmong: la frase e il predicato",
    fn: () => {
      const { puzzle, rooms, people } = scene();
      const [p, q, r, s] = people;
      const ids = [p.id, q.id, r.id];
      const rows = { personIds: ids, axis: "row", lineNumbers: ["1", "3", "5"] };
      assertEqual(
        describeClue({ id: "x", type: "peopleAmong", characterId: null, params: rows }, puzzle),
        "P, Q e R si trovano nelle righe 1, 3 e 5 (senza sapere chi dove)."
      );
      const predicate = build(puzzle, "peopleAmong", null, rows);
      assertEqual(predicate(mapOf([[p.id, 0, 0], [q.id, 2, 1], [r.id, 4, 2], [s.id, 1, 3]]), true), true, "righe 1, 3, 5"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 0], [q.id, 1, 1], [r.id, 4, 2], [s.id, 2, 3]]), true), false, "Q è in riga 2"); // prettier-ignore
      assertEqual(predicate(mapOf([[p.id, 0, 0]]), false), undefined, "gli altri non ci sono ancora"); // prettier-ignore
      const inRooms = build(puzzle, "peopleAmong", null, { personIds: [p.id, q.id], axis: "room", zoneId: [rooms[0].id, rooms[1].id] });
      assertEqual(inRooms(mapOf([[p.id, 0, 0], [q.id, 1, 3]]), true), true, "una per stanza"); // prettier-ignore
      assertEqual(inRooms(mapOf([[p.id, 0, 0], [q.id, 1, 1]]), true), false, "la B resta vuota"); // prettier-ignore
    },
  },
];
