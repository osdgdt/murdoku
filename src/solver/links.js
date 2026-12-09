// Clues that tie a person's cell to somebody else's, as tables of which pairs of cells can go together. The search uses them to
// drop a cell as soon as nobody is left who could stand in the matching place, instead of finding out much later.
//  - a clue between two named people («a nord di Marco»): each one needs a cell of the other that goes with it;
//  - a clue that asks for somebody («qualcuno nella sua stanza», «una riga più su c'era…»): its person needs at least one
//    other who could stand there. Only the where is looked at here, not who: that stays with the clue itself.
// Nothing here decides a clue: a cell is dropped only when the clue could not hold whatever happens next.
import { buildPredicate } from "./predicates/index.js";
import { personHasProperty } from "./predicates/helpers.js";

// the params that say WHO counts: without them the clue asks for anybody in that place
const WHO = ["property", "targetId", "objectTypeId", "personIds", "customClue", "conditions", "conditionJoiner"];

function asksForSomebody(clue) {
  if (clue.negate) return false;
  const { what, who } = clue.params || {};
  return (
    clue.type === "someoneAtOffset" ||
    clue.type === "someoneAtDirectionDistance" ||
    (clue.type === "lineAtOffset" && what === "someone") ||
    (clue.type === "inOwnRoom" && who === "someone")
  );
}

// `entries`: { clue, predicate, deps } as the search holds them. Returns links { id, partners, fits(cell, partner, other), needed }:
// `needed` says the link must still be checked once its person is placed.
export function buildLinks(puzzle, entries) {
  const { rows, cols } = puzzle.grid.size;
  const cells = rows * cols;
  const people = new Set(puzzle.characters.map((c) => c.id));
  const links = [];
  const scratch = new Map(); // one map for every question, so the predicates' own caches last
  // 0 not asked yet, 1 yes, 2 no
  const table = (idA, idB, judge) => {
    const known = new Uint8Array(cells * cells);
    return (a, b) => {
      const at = (a.row * cols + a.col) * cells + b.row * cols + b.col;
      if (known[at] === 0) {
        scratch.clear();
        scratch.set(idA, a).set(idB, b);
        known[at] = judge(scratch) ? 1 : 2;
      }
      return known[at] === 1;
    };
  };

  for (const { clue, predicate, deps } of entries) {
    if (!clue?.characterId || !people.has(clue.characterId)) continue;
    const ownerId = clue.characterId;
    if (asksForSomebody(clue)) {
      const params = Object.fromEntries(Object.entries(clue.params || {}).filter(([key]) => !WHO.includes(key)));
      const where = buildPredicate({ ...clue, params }, puzzle);
      const gender = ["male", "female"].includes(clue.params?.property) ? clue.params.property : null;
      const partners = puzzle.characters.filter((c) => c.id !== ownerId && (!gender || c.gender === gender)).map((c) => c.id);
      if (partners.length === 0) continue;
      const anybody = puzzle.characters.find((c) => c.id !== ownerId);
      // What the witness must be, when that depends only on where they stand («accanto a della dinamite»), not on who they are
      // or on the roles still being chosen: a cell that can never have such a witness is no use. Not asked for a gender or a
      // list of people (those are settled per person) and judged without roles (unknown: never a reason to say no).
      const generic = clue.params?.property && !/male|female|oneOf/.test(JSON.stringify(WHO.map((k) => clue.params[k])));
      const blind = { ...puzzle, roleOf: undefined };
      const cellOk = new Map();
      const witnessOk = (cell) => {
        if (!generic) return true;
        const key = cell.row * cols + cell.col;
        if (!cellOk.has(key)) {
          scratch.clear();
          scratch.set(anybody.id, cell);
          cellOk.set(key, personHasProperty(blind, scratch, anybody, clue.params, false) !== false);
        }
        return cellOk.get(key);
      };
      const fits = table(ownerId, anybody.id, (pm) => where(pm, false) === true);
      links.push({ id: ownerId, partners, fits: (cell, _partner, other) => witnessOk(other) && fits(cell, other), needed: true });
      continue;
    }
    // two named people, and nothing that depends on the roles still being chosen
    if (deps.all || deps.ids.size !== 2 || !deps.ids.has(ownerId) || JSON.stringify(clue).includes("role")) continue;
    const otherId = [...deps.ids].find((id) => id !== ownerId);
    if (!people.has(otherId)) continue;
    const fits = table(ownerId, otherId, (pm) => predicate(pm, false) !== false);
    links.push({ id: ownerId, partners: [otherId], fits: (cell, _partner, other) => fits(cell, other), needed: false });
    links.push({ id: otherId, partners: [ownerId], fits: (cell, _partner, other) => fits(other, cell), needed: false });
  }
  return links;
}
