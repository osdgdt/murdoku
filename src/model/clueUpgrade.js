// The clue types that were merged into more general ones, and how an old clue becomes the new one. Used by the schema migration
// (migrations.js, 15 -> 16) for whole documents, and by the places that may still meet a clue of an old type outside a document
// (a clue-set file, a hand-built clue: see `currentClue`). Pure and import-free, like migrations.js.
//
//   inRooms {zoneIds, count}            -> inRoom {zoneId (one id or a list), count}
//   inRoomCorner {}                     -> inCorner {scope: "room"}
//   seated {}                           -> onObjectType {objectTypeId: "anySeat"}
//   sameDiagonal {targetId}             -> diagonal {targetId, reach: "any"}
//   rowOrColParity {axis, parity}       -> inRowOrCol {axis, parity}
//   someoneAtDirectionDistance {direction, distance, …property} -> someoneAtOffset {rowDirection/rows or colDirection/cols, …property}
//   sameFloor {targetId}                -> sharesWith {relation: "same", axis: "floor", targetId}
//   objectInRoom {objectTypeId}         -> sharesWith {relation: "same", axis: "room", targetId: "objtype:<type>" (or a list)}

const OBJECT_TYPE_TARGET_PREFIX = "objtype:"; // as in icons.js (kept here so this module imports nothing)

const listOf = (value) => (Array.isArray(value) ? value : [value]).filter((id) => id !== undefined && id !== null && id !== "");
const choiceOf = (ids) => (ids.length === 0 ? "" : ids.length === 1 ? ids[0] : ids);

export const MERGED_TYPES = new Set([
  "inRooms",
  "inRoomCorner",
  "seated",
  "sameDiagonal",
  "rowOrColParity",
  "someoneAtDirectionDistance",
  "sameFloor",
  "objectInRoom",
]);

// The property family's parameters, carried over unchanged by the types that have them.
const PROPERTY_KEYS = ["property", "targetId", "objectTypeId", "customClue", "conditions", "conditionJoiner"];
const pick = (params, keys) => Object.fromEntries(keys.filter((k) => k in params).map((k) => [k, params[k]]));

// Rewrites one clue spec ({ type, params, negate, … }) in place, and the clues nested in it (the two parts of a combination, the
// clue of «un'altra condizione» / «uno fra queste persone», the conditions of «più condizioni»). Idempotent.
export function upgradeClueSpec(spec) {
  if (!spec || typeof spec !== "object") return spec;
  const params = spec.params && typeof spec.params === "object" ? spec.params : {};
  for (const key of ["a", "b", "customClue"]) upgradeClueSpec(params[key]);
  if (Array.isArray(params.conditions)) params.conditions.forEach(upgradeClueSpec);
  switch (spec.type) {
    case "inRooms":
      spec.type = "inRoom";
      spec.params = { zoneId: choiceOf(listOf(params.zoneIds)), ...(params.count ? { count: params.count } : {}) };
      break;
    case "inRoomCorner":
      spec.type = "inCorner";
      spec.params = { scope: "room" };
      break;
    case "seated":
      spec.type = "onObjectType";
      spec.params = { objectTypeId: "anySeat" };
      break;
    case "sameDiagonal":
      spec.type = "diagonal";
      spec.params = { targetId: params.targetId, reach: "any" };
      break;
    case "rowOrColParity":
      spec.type = "inRowOrCol";
      spec.params = { axis: params.axis, parity: params.parity };
      break;
    case "someoneAtDirectionDistance": {
      const vertical = params.direction === "north" || params.direction === "south";
      const distance = Number.isFinite(params.distance) && params.distance > 0 ? params.distance : null;
      spec.type = "someoneAtOffset";
      spec.params = {
        ...pick(params, PROPERTY_KEYS),
        rowDirection: vertical ? params.direction : "",
        rows: vertical ? distance : null,
        colDirection: vertical ? "" : params.direction,
        cols: vertical ? null : distance,
      };
      break;
    }
    case "sameFloor":
      spec.type = "sharesWith";
      spec.params = { relation: "same", axis: "floor", targetId: params.targetId };
      break;
    case "objectInRoom":
      spec.type = "sharesWith";
      spec.params = {
        relation: "same",
        axis: "room",
        targetId: choiceOf(listOf(params.objectTypeId).map((type) => OBJECT_TYPE_TARGET_PREFIX + type)),
      };
      break;
    default:
      break;
  }
  return spec;
}

// Does a clue (or a clue nested in it) still use a merged type?
function usesMergedType(spec) {
  if (!spec || typeof spec !== "object") return false;
  if (MERGED_TYPES.has(spec.type)) return true;
  const params = spec.params || {};
  return [params.a, params.b, params.customClue, ...(Array.isArray(params.conditions) ? params.conditions : [])].some(usesMergedType);
}

// The clue as the current types say it: the same object when it is already current, an upgraded copy otherwise (the original is
// never changed). For the readers that may meet an old clue outside a migrated document.
export function currentClue(clue) {
  if (!usesMergedType(clue)) return clue;
  return upgradeClueSpec(JSON.parse(JSON.stringify(clue)));
}

// The other way round, for the readers that work type by type (the solver's builders, the dependencies, the hover): a clue of a
// merged type, in the form of the narrower type that does the same job. The narrower types are not offered any more, but their
// logic stays exactly the one of before, so the solver reasons on a merged clue step by step as it did on the old one.
// A clue that is not one of those narrower cases comes back unchanged.
export function narrowClue(clue) {
  if (!clue || typeof clue !== "object") return clue;
  const params = clue.params || {};
  const as = (type, p) => ({ ...clue, type, params: p });
  switch (clue.type) {
    case "inRoom": {
      const rooms = listOf(params.zoneId);
      if (rooms.length > 1 || params.count) return as("inRooms", { zoneIds: rooms, ...(params.count ? { count: params.count } : {}) });
      return Array.isArray(params.zoneId) ? as("inRoom", { ...params, zoneId: rooms[0] ?? "" }) : clue;
    }
    case "inCorner":
      return params.scope === "room" ? as("inRoomCorner", {}) : clue;
    case "onObjectType": {
      const types = listOf(params.objectTypeId);
      return types.length === 1 && types[0] === "anySeat" ? as("seated", {}) : clue;
    }
    case "diagonal":
      return params.reach === "any" ? as("sameDiagonal", { targetId: params.targetId }) : clue;
    case "inRowOrCol":
      return params.parity === "odd" || params.parity === "even"
        ? as("rowOrColParity", { axis: params.axis, parity: params.parity })
        : clue;
    case "someoneAtOffset": {
      // one side only (north/south or east/west), the other axis left free: «someone north of him/her»
      const vertical = !!params.rowDirection && !params.colDirection && !params.cols;
      const horizontal = !!params.colDirection && !params.rowDirection && !params.rows;
      if (!vertical && !horizontal) return clue;
      const distance = vertical ? params.rows : params.cols;
      return as("someoneAtDirectionDistance", {
        ...pick(params, PROPERTY_KEYS),
        direction: vertical ? params.rowDirection : params.colDirection,
        ...(distance ? { distance } : {}),
      });
    }
    case "sharesWith":
      if (params.relation !== "notSame" && params.axis === "floor") return as("sameFloor", { targetId: params.targetId });
      if (params.relation !== "notSame" && params.axis === "room") {
        const ids = listOf(params.targetId);
        if (ids.length && ids.every((id) => typeof id === "string" && id.startsWith(OBJECT_TYPE_TARGET_PREFIX))) {
          return as("objectInRoom", { objectTypeId: choiceOf(ids.map((id) => id.slice(OBJECT_TYPE_TARGET_PREFIX.length))) });
        }
      }
      return clue;
    default:
      return clue;
  }
}
