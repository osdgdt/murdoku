// Two reasonings on the clues that speak of the whole scene (the human solver's `globalCount` and `finishedBoard`), kept apart
// from engine.js, which passes in the few things of its own they use (`removeCells`, `record`).
import { personHasProperty } from "../predicates/helpers.js";
import { makeLineTracker } from "../../model/sectors.js";

// «Exactly N people have this property» read on what each open person can still do, not only on one placement at a time: a
// person certainly has it when every cell they can still take gives it, certainly not when none does. When as many people as the
// clue wants already certainly have it, nobody else may take a cell that gives it; when only that many can still have it, they
// all must (the cells that do not give it go). Only «true» and «false» answers are used: an «it depends on the others» one is
// left undecided, as the clue itself leaves it. A negated clue («non esattamente N») says nothing of the kind: skipped.
export function countByProperty(ctx, state, rec, infos, { removeCells, record }) {
  let total = 0;
  for (const info of infos.filter(
    (i) => i.clue.type === "exactlyNWithProperty" && !i.clue.negate && Number.isFinite(i.clue.params?.count)
  )) {
    if (state.dead) break;
    const { params } = info.clue;
    const wanted = params.count;
    const view = new Map(state.confirmed);
    const reads = []; // per open person: the cells that give the property, that do not, and the open ones
    let certain = 0;
    let possible = 0;
    for (const character of ctx.puzzle.characters) {
      if (state.confirmed.has(character.id)) {
        const has = personHasProperty(ctx.puzzle, state.confirmed, character, params, false);
        if (has === true) certain++;
        else if (has === undefined) possible++;
        continue;
      }
      const yes = [];
      const no = [];
      let open = 0;
      for (const cell of state.domains.get(character.id)) {
        ctx.tick();
        view.set(character.id, cell);
        const has = personHasProperty(ctx.puzzle, view, character, params, false);
        if (has === true) yes.push(cell);
        else if (has === false) no.push(cell);
        else open++;
      }
      view.delete(character.id);
      if (no.length === 0 && open === 0) certain++;
      else if (yes.length > 0 || open > 0) {
        possible++;
        reads.push({ character, yes, no });
      }
    }
    if (certain + possible < wanted || certain > wanted) continue; // the clue cannot hold: another reasoning finds that out
    const rule = certain === wanted ? "yes" : certain + possible === wanted ? "no" : null;
    if (!rule) continue;
    for (const { character, yes, no } of reads) {
      const removed = rule === "yes" ? yes : no;
      if (removed.length === 0) continue;
      total += removeCells(state, character.id, removed);
      record(ctx, rec, "globalCount", { characterId: character.id, eliminated: removed, clueIds: [info.clue.id] });
      if (state.dead) return total;
    }
  }
  return total;
}

// The clues that speak of the whole scene (exactly N in each room, somebody with this role, A or B, counts next to things...)
// when too many people are still open to count every arrangement: each cell of each open person is tried on its own. The cell
// is out when NO way of placing the others (in the cells they can still take, never two in a row or column) keeps every clue
// from being broken, looked for one at a time, giving up a cell's search past a few steps (then the cell stays: nothing is
// ruled out that is not proved impossible). A clue says "broken" on a partial board only when nothing placed later can mend
// it, so the search drops a way at the first clue that does.
const PROBE_NODES = 400;
const PROBE_WORK = 30000; // per call
const PROBE_TOTAL = 300000; // in a whole solve: past it the cells are left to the other reasonings
export function probeFinished(ctx, state, rec, unplaced, { removeCells, record }) {
  const finished = ctx.infos.filter((i) => i.group === "finished");
  const watching = (id) => ctx.infos.filter((i) => i.dep.all || i.dep.ids.has(id));
  if ((ctx.probed ?? 0) > PROBE_TOTAL) return 0;
  const started = ctx.work;
  const bySize = (a, b) => state.domains.get(a.id).length - state.domains.get(b.id).length;
  let total = 0;
  for (const character of [...unplaced].sort(bySize)) {
    if (state.dead || ctx.work - started > PROBE_WORK) break;
    const removed = [];
    for (const cell of state.domains.get(character.id)) {
      if (ctx.work - started > PROBE_WORK) break;
      const map = new Map(state.confirmed);
      const taken = makeLineTracker(ctx);
      for (const { row, col } of map.values()) taken.add(row, col);
      if (taken.has(cell.row, cell.col)) continue; // another reasoning takes this one out
      map.set(character.id, cell);
      taken.add(cell.row, cell.col);
      const rest = unplaced.filter((c) => c.id !== character.id).sort(bySize);
      let nodes = 0;
      let gaveUp = false;
      const holds = (id) => {
        for (const info of watching(id)) {
          ctx.tick();
          if (info.predicate(map, false) === false) return false;
        }
        return true;
      };
      const walk = (i) => {
        if (i === rest.length) {
          for (const info of ctx.infos) {
            ctx.tick();
            if (info.predicate(map, true) === false) return false;
          }
          return true;
        }
        for (const next of state.domains.get(rest[i].id)) {
          if (taken.has(next.row, next.col)) continue;
          if (++nodes > PROBE_NODES) {
            gaveUp = true;
            return true; // not decided: the cell stays
          }
          map.set(rest[i].id, next);
          taken.add(next.row, next.col);
          const ok = holds(rest[i].id) && walk(i + 1);
          taken.delete(next.row, next.col);
          map.delete(rest[i].id);
          if (ok) return true;
        }
        return false;
      };
      const mended = holds(character.id) && walk(0);
      if (!mended && !gaveUp) removed.push(cell);
    }
    ctx.probed = (ctx.probed ?? 0) + (ctx.work - started);
    if (removed.length === 0) continue;
    total += removeCells(state, character.id, removed);
    record(ctx, rec, "finishedBoard", { characterId: character.id, eliminated: removed, clueIds: finished.map((i) => i.clue.id) });
  }
  return total;
}
