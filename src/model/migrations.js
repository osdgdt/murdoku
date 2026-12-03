// Puzzle documents are long-lived (saved in localStorage, exported as files,
// hosted by campaigns), so the format needs a real upgrade path instead of
// "every reader tolerates every historical shape". Each entry upgrades a
// document from version N to N+1 *in place* and must be idempotent and
// non-destructive; migratePuzzle() applies them in order.
//
// To change the format: append one function here. CURRENT_SCHEMA_VERSION
// follows automatically, and puzzles saved by a NEWER app version are
// refused by validatePuzzleShape instead of being silently mangled.

import { upgradeClueSpec } from "./clueUpgrade.js";

// The palettes live in puzzle.js, which imports this module for the schema
// version — so they are duplicated by value here to avoid an import cycle
// (test/test-palette.js fails if the two copies ever drift apart).
export const LEGACY_CHARACTER_COLORS = [
  "#8a1f2d",
  "#2b6b4a",
  "#1f4e79",
  "#b0813a",
  "#6b3f8a",
  "#1f7a7a",
  "#b3541e",
  "#4a4a63",
  "#a8456b",
  "#5c6b1f",
];
export const MIGRATED_CHARACTER_COLORS = [
  "#608aea",
  "#ea558a",
  "#158060",
  "#9f5595",
  "#bf8020",
  "#4a6aca",
  "#9f80b5",
  "#6a9560",
  "#2b9f95",
  "#9f6a0b",
];

const MIGRATIONS = [
  // 0 -> 1: documents written before `schemaVersion` existed. Fill in the
  // optional fields that later code assumes are present.
  (p) => {
    p.author ??= "";
    p.difficulty ??= "";
    p.completed ??= false;
    p.bestTimeSeconds ??= null;
    p.briefing ??= "";
    p.resolutionNote ??= "";
    p.manualHints ??= [];
    for (const c of Array.isArray(p.characters) ? p.characters : []) {
      c.bio ??= "";
      c.gender ??= null;
    }
    for (const z of Array.isArray(p.grid?.zones) ? p.grid.zones : []) {
      z.textureId ??= "hatch";
    }
  },
  // 1 -> 2: character colors move to the color-blind-safe palette. Only the
  // old default swatches are remapped (index for index); a color the author
  // picked outside the palette is left alone.
  (p) => {
    for (const c of Array.isArray(p.characters) ? p.characters : []) {
      const index = typeof c.color === "string" ? LEGACY_CHARACTER_COLORS.indexOf(c.color.toLowerCase()) : -1;
      if (index !== -1) c.color = MIGRATED_CHARACTER_COLORS[index];
    }
  },
  // 2 -> 3: doors and windows live on a SIDE of a cell instead of filling it.
  // Each old one gets `side: "N"` and its cell is freed (a person can stand
  // there now). The ids of the two edge types are duplicated by value here
  // (see icons.js's `edge` flag) to keep this module import-free.
  (p) => {
    const grid = p.grid;
    if (!grid || !Array.isArray(grid.objects) || !Array.isArray(grid.cells)) return;
    for (const obj of grid.objects) {
      if (!obj || (obj.typeId !== "door" && obj.typeId !== "window") || obj.side) continue;
      obj.side = "N";
      const cell = grid.cells[obj.row] && grid.cells[obj.row][obj.col];
      if (cell && cell.objectId === obj.id) cell.objectId = null;
    }
  },
  // 3 -> 4: the obsolete clue types are gone, and a case now has a verb tense
  // for its clues. Each old clue is rewritten into the equivalent unified form
  // (same meaning, same solutions): "not…" types become the positive type with
  // `negate`, `direction` becomes `directionDistance` with no distance, and so
  // on. Type names are duplicated by value (this module stays import-free).
  (p) => {
    p.tense ??= "present";
    const victim = (Array.isArray(p.characters) ? p.characters : []).find((c) => c && c.isVictim);
    const flip = (spec, type) => {
      spec.type = type;
      spec.negate = !spec.negate;
    };

    // Upgrades one clue-shaped object ({type, params, negate}) in place.
    // Returns false when it has no equivalent and must be dropped.
    const upgrade = (spec) => {
      if (!spec || typeof spec !== "object") return true;
      const params = spec.params && typeof spec.params === "object" ? spec.params : (spec.params = {});
      for (const key of ["a", "b", "customClue"]) {
        if (params[key] && typeof params[key] === "object") upgrade(params[key]);
      }
      switch (spec.type) {
        case "notAdjacent":
          flip(spec, "adjacent");
          break;
        case "notInRoom":
          flip(spec, "inRoom");
          break;
        case "notSameRoomAs":
          flip(spec, "sameRoomAs");
          break;
        case "direction":
          spec.type = "directionDistance";
          params.distance = null;
          break;
        case "onlyPersonInRoom":
          spec.type = "aloneInRoom";
          break;
        case "emptyRoomsCount":
          spec.type = "roomsWithStateCount";
          spec.params = { count: params.count, state: "empty" };
          break;
        case "eitherAdjacent":
          spec.type = "orClue";
          spec.params = {
            a: { type: "adjacent", params: { targetId: params.targetAId } },
            b: { type: "adjacent", params: { targetId: params.targetBId } },
          };
          break;
        case "aloneWithVictim":
          if (!victim) return false;
          spec.type = "aloneWithPerson";
          spec.params = { targetId: victim.id };
          break;
        default:
          break;
      }
      return true;
    };

    if (Array.isArray(p.clues)) p.clues = p.clues.filter((clue) => upgrade(clue));
  },
  // 4 -> 5: cells may carry a seal (`cell.seal`: "anubis" | "ra"), and a case may have hidden roles (`puzzle.roles`,
  // `zone.kind: "noble"`, `cell.roleCell`, `solution.roles`: see model/roles.js). All of it is optional and absent means
  // "none", so nothing in an older document changes; the version number is there so that an older app refuses a case
  // with seals or roles instead of playing it without the rule.
  () => {},
  // 5 -> 6: the three "shares a row/column/room with" types fold into `sharesWith` (same meaning, same solutions):
  // `rowOrColWith` keeps its axis, `sameRoomAs` becomes the "room" axis, and `inRowOrColWithAny` ("one of several targets") becomes
  // an "or" of `sharesWith`, one per target.
  (p) => {
    const sharesWith = (axis, targetId) => ({ type: "sharesWith", params: { axis, targetId, where: "anywhere" } });
    const upgrade = (spec) => {
      if (!spec || typeof spec !== "object") return;
      const params = spec.params && typeof spec.params === "object" ? spec.params : null;
      if (!params) return;
      for (const key of ["a", "b", "customClue"]) upgrade(params[key]);
      if (spec.type === "rowOrColWith") {
        spec.type = "sharesWith";
        spec.params = { axis: params.axis, targetId: params.targetId, where: "anywhere" };
      } else if (spec.type === "sameRoomAs") {
        spec.type = "sharesWith";
        spec.params = { axis: "room", targetId: params.targetId, where: "anywhere" };
      } else if (spec.type === "inRowOrColWithAny") {
        const ids = Array.isArray(params.targetIds) ? params.targetIds : [];
        // right-nested ors: (A or (B or C))
        const build = (list) =>
          list.length <= 1
            ? sharesWith(params.axis, list[0] ?? null)
            : { type: "orClue", params: { a: sharesWith(params.axis, list[0]), b: build(list.slice(1)) } };
        const folded = build(ids);
        spec.type = folded.type;
        spec.params = folded.params;
      }
    };
    if (Array.isArray(p.clues)) for (const clue of p.clues) upgrade(clue);
  },
  // 6 -> 7: the "how many people are in / next to…" types fold into two: `peopleIn` (room, row or column) and `peopleNear`, both
  // with a count (0 = nobody). Same meaning, same solutions.
  (p) => {
    const upgrade = (spec) => {
      if (!spec || typeof spec !== "object") return;
      const params = spec.params && typeof spec.params === "object" ? spec.params : null;
      if (!params) return;
      for (const key of ["a", "b", "customClue"]) upgrade(params[key]);
      switch (spec.type) {
        case "noOneInRoom":
        case "exactlyOneInRoom":
          spec.params = { axis: "room", zoneId: params.zoneId, count: spec.type === "noOneInRoom" ? 0 : 1 };
          spec.type = "peopleIn";
          break;
        case "noOneInRowOrCol":
          spec.params = { axis: params.axis, index: params.index, count: 0 };
          spec.type = "peopleIn";
          break;
        case "noOneNear":
        case "exactlyOneNear":
          spec.params = { count: spec.type === "noOneNear" ? 0 : 1, targetId: params.targetId, together: "any" };
          spec.type = "peopleNear";
          break;
        default:
          break;
      }
    };
    if (Array.isArray(p.clues)) for (const clue of p.clues) upgrade(clue);
  },
  // 7 -> 8: "A, and also B" is no longer a type of its own: `andClue` / `andGeneral` become `orClue` / `orGeneral` with
  // `joiner: "and"`. Same meaning, same solutions.
  (p) => {
    const upgrade = (spec) => {
      if (!spec || typeof spec !== "object") return;
      const params = spec.params && typeof spec.params === "object" ? spec.params : null;
      if (!params) return;
      for (const key of ["a", "b", "customClue"]) upgrade(params[key]);
      if (spec.type === "andClue" || spec.type === "andGeneral") {
        spec.type = spec.type === "andClue" ? "orClue" : "orGeneral";
        params.joiner = "and";
      }
    };
    if (Array.isArray(p.clues)) for (const clue of p.clues) upgrade(clue);
  },
  // 8 -> 9: "does not share a row/column/room with" is no longer a type of its own: `notSharesWith` becomes `sharesWith`
  // with `relation: "notSame"`. Same meaning, same solutions.
  (p) => {
    const upgrade = (spec) => {
      if (!spec || typeof spec !== "object") return;
      const params = spec.params && typeof spec.params === "object" ? spec.params : null;
      if (!params) return;
      for (const key of ["a", "b", "customClue"]) upgrade(params[key]);
      if (spec.type === "notSharesWith") {
        spec.type = "sharesWith";
        params.relation = "notSame";
      }
    };
    if (Array.isArray(p.clues)) for (const clue of p.clues) upgrade(clue);
  },
  // 9 -> 10: a clue parameter that names something may hold a LIST of ids (a set: «accanto a A o B», «una stanza fra tre», the
  // types «su una sedia o un tappeto»), `roomsWithStateCount` may carry `zoneIds`, and a person may be «in piedi». All of it is new
  // and optional, so nothing in an older document changes; the version number is there so that an older app refuses a case that
  // uses a set instead of reading a list as if it were an id.
  () => {},
  // 10 -> 11: a role may be a chess piece (`roles.defs[i].piece`, and `facing` for a pawn) and the clues about what a piece
  // "sees" exist. All new and optional, so nothing in an older document changes; the version number is there so that an older
  // app refuses a case that uses them instead of playing the pieces as plain roles.
  () => {},
  // 11 -> 12: the car (`car_front` and `car_back`, two objects of one `carId`). New and optional, so nothing in an older document
  // changes; the version number is there so that an older app refuses a case with a car instead of drawing two unknown objects.
  () => {},
  // 12 -> 13: the clue `someoneOfSet` (one of a set of people satisfies a person clue). New and optional, so nothing in an older
  // document changes; the version number is there so that an older app refuses a case that uses it.
  () => {},
  // 13 -> 14: more clue parameters may hold a LIST of ids (a set): the person of `sameFloor` and `floorOrder`, the target of
  // `peopleNear`, both sides of `sameRoomTogether` and `sameRoomSizeAs`. All new and optional, so nothing in an older document
  // changes; the version number is there so that an older app refuses a case that uses a set instead of reading a list as an id.
  () => {},
  // 14 -> 15: «più condizioni» (`property: "several"` with a list of `conditions`) in the clues about a property of a person. New
  // and optional, so nothing in an older document changes; an older app refuses a case that uses it.
  () => {},
  // 15 -> 16: the clue types that said the same thing twice are merged into one each (inRooms -> inRoom, inRoomCorner -> inCorner,
  // seated -> onObjectType "anySeat", sameDiagonal -> diagonal, rowOrColParity -> inRowOrCol, someoneAtDirectionDistance ->
  // someoneAtOffset, sameFloor and objectInRoom -> sharesWith): see clueUpgrade.js. Same meaning, same solutions.
  (p) => {
    if (Array.isArray(p.clues)) for (const clue of p.clues) upgradeClueSpec(clue);
  },
  // 16 -> 17: «Nella sua stanza…» (seven types) becomes `inOwnRoom`, «Quante persone…» (three types) becomes `peopleCount`; the
  // gender filter becomes a condition of «più condizioni» (see clueUpgrade.js). The same rewrite as above, which now knows them too.
  (p) => {
    if (Array.isArray(p.clues)) for (const clue of p.clues) upgradeClueSpec(clue);
  },
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.length;

export function schemaVersionOf(puzzle) {
  const v = puzzle?.schemaVersion;
  return Number.isInteger(v) && v >= 0 ? v : 0;
}

// Returns the same object, upgraded to CURRENT_SCHEMA_VERSION. Non-objects and
// documents from a future version are returned untouched (validation reports
// the latter).
export function migratePuzzle(puzzle) {
  if (!puzzle || typeof puzzle !== "object") return puzzle;
  let version = schemaVersionOf(puzzle);
  if (version > CURRENT_SCHEMA_VERSION) return puzzle;
  while (version < CURRENT_SCHEMA_VERSION) {
    MIGRATIONS[version](puzzle);
    version++;
    puzzle.schemaVersion = version;
  }
  return puzzle;
}
