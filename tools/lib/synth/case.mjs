// One synthetic case: a map of the theme (map.mjs), its people and their places (cast.mjs), then the clues of the level asked for,
// chosen by the app's own composer (src/solver/composer.js proposeClueSet: true clues added until the solution is the only one,
// the needless ones dropped, the set judged by the human solver). A case is kept only when it is unique AND of exactly that level.
//
// synthCase({ seed, theme, level, rows, cols, layout, timeMs }) -> { puzzle, meta } | { failed: reason, meta }
const { rng, proposeClueSet } = await import("../../../src/solver/composer.js");
const { addClue, setTense } = await import("../../../src/model/puzzle.js");
const { checkUniqueness } = await import("../../../src/solver/validator.js");
const { humanSolve } = await import("../../../src/solver/techniques/engine.js");
const { LEVELS } = await import("../../../src/solver/techniques/catalog.js");
import { THEME_IDS } from "./themes.mjs";
import { chooseShape, buildMap, pick } from "./map.mjs";
import { castAndSolve } from "./cast.mjs";
import { HOUSE_RULES } from "./houseRules.mjs";

// Bump when the cases a seed gives change (a new theme rule, another way of growing rooms…): the datasets record it.
export const SYNTH_VERSION = 1;

// Seeds next to each other (1, 2, 3…) would start the generator almost the same way: they are scrambled first.
function mix(seed) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// How often each type of clue comes up in the 60 verified cases of the first book (migrated to the current types). The
// candidates of the composer are drawn so that each type makes about its share of a pool of POOL_SIZE; the types the book never
// used keep a small share, so the network still meets them. The book never names one object (always «a table», never «that
// table»): candidates about one object are left out.
const BOOK_TYPES = {
  adjacent: 138,
  inRoom: 106,
  onObjectType: 77,
  inOwnRoom: 69,
  directionDistance: 42,
  onlyOneWithProperty: 40,
  inRowOrCol: 31,
  sharesWith: 24,
  peopleCount: 21,
  inCorner: 17,
  roomsWithStateCount: 12,
  sameRoomTogether: 9,
  orClue: 8,
  nextToWall: 5,
  someoneAtOffset: 4,
};
const OTHER_TYPE = 3; // the weight of every type the book does not use
const POOL_SIZE = 900;
const ONE_OBJECT = /"obj_/;

export function bookLikePool(pool, random) {
  const usable = pool.filter((c) => !ONE_OBJECT.test(JSON.stringify(c.params ?? {})));
  const byType = new Map();
  for (const c of usable) byType.set(c.type, (byType.get(c.type) ?? 0) + 1);
  const weightOf = (type) => BOOK_TYPES[type] ?? OTHER_TYPE;
  const total = [...byType.keys()].reduce((sum, type) => sum + weightOf(type), 0);
  return usable.filter((c) => random() < Math.min(1, (POOL_SIZE * weightOf(c.type)) / total / byType.get(c.type)));
}

// The ids the model makes are random: they become stable ones (c1…, z1…, o1…, s1…), so a seed always gives the same file.
function stableIds(puzzle, seed) {
  const map = new Map();
  puzzle.characters.forEach((c, i) => map.set(c.id, `c${i + 1}`));
  puzzle.grid.zones.forEach((z, i) => map.set(z.id, `z${i + 1}`));
  puzzle.grid.objects.forEach((o, i) => map.set(o.id, `o${i + 1}`));
  (puzzle.grid.sectors ?? []).forEach((s, i) => map.set(s.id, `s${i + 1}`));
  map.set(puzzle.id, `synth_${seed}`);
  let json = JSON.stringify(puzzle);
  for (const [from, to] of map) json = json.split(`"${from}"`).join(`"${to}"`);
  const out = JSON.parse(json);
  out.createdAt = out.updatedAt = Date.UTC(2026, 0, 1);
  return out;
}

export function synthCase({ seed = 1, theme = null, level = null, rows = null, cols = null, layout = null, timeMs = 60_000 } = {}) {
  const random = rng(mix(seed));
  const themeId = theme ?? pick(THEME_IDS, random);
  const wanted = level ?? pick(LEVELS, random);
  const meta = { seed, theme: themeId, level: wanted, synthVersion: SYNTH_VERSION };
  let puzzle = null;
  for (let attempt = 0; attempt < 12 && !puzzle; attempt++) {
    const shape = chooseShape(themeId, random, { rows, cols, layout });
    const map = buildMap(themeId, shape, random);
    if (map && castAndSolve(map, themeId, random)) {
      puzzle = map;
      meta.layout = shape.layout;
    }
  }
  if (!puzzle) return { failed: "map", meta };
  const started = Date.now();
  const proposal = proposeClueSet(puzzle, {
    mode: wanted,
    seed: seed * 31 + 7,
    victimFree: !HOUSE_RULES.victimClues || random() < 0.5, // some cases with clues about the victim, as in the book
    keepExisting: false,
    timeMs,
    shapePool: bookLikePool,
  });
  meta.clueMs = Date.now() - started;
  if (proposal.status !== "ok") return { failed: `clues:${proposal.reason}`, meta };
  if (!proposal.exact) return { failed: `level:${proposal.level ?? "?"}`, meta };
  proposal.clues.forEach((c, i) => {
    const clue = addClue(puzzle, c.characterId, c.type, c.params);
    clue.id = `k${i + 1}`;
    if (c.negate) clue.negate = true;
  });
  // the proof: unique, and of the level asked for (the composer judged it; this checks the case as it is stored)
  const check = checkUniqueness(puzzle, { maxSolutions: 2, forwardCheck: true, timeMs });
  if (!check.exhausted || check.solutionCount !== 1) return { failed: "unique", meta };
  const human = humanSolve(puzzle, { maxWork: 6_000_000 });
  if (human.status !== "solved" || human.level !== wanted) return { failed: `human:${human.status}:${human.level}`, meta };
  puzzle.difficulty = wanted;
  puzzle.title = `${puzzle.title} ${seed}`;
  puzzle.author = "Murdoku (sintetico)";
  setTense(puzzle, "past");
  puzzle = stableIds(puzzle, seed);
  meta.hardest = human.hardest;
  meta.clues = puzzle.clues.length;
  meta.size = [puzzle.grid.size.rows, puzzle.grid.size.cols];
  meta.people = puzzle.characters.length;
  return { puzzle, meta };
}
