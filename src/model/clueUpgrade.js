// The clue types that were merged into more general ones, and how an old clue becomes the new one. Used by the schema migration
// (migrations.js, 15 -> 16) for whole documents, and by the places that may still meet a clue of an old type outside a document
// (a clue-set file, a hand-built clue: see `currentClue`). Pure and import-free, like migrations.js.
//
//   inRooms {zoneIds, count}            -> inRoom {zoneId (one id or a list), count}
//   aloneInRooms {zoneIds}              -> inRoom {zoneId (one id or a list), count: 1}  (offered for a few days in November
//                                          2026, then replaced by «in un insieme di stanze» with a number: no migration had it)
//   inRoomCorner {}                     -> inCorner {scope: "room"}
//   seated {}                           -> onObjectType {objectTypeId: "anySeat"}
//   sameDiagonal {targetId}             -> diagonal {targetId, reach: "any"}
//   rowOrColParity {axis, parity}       -> inRowOrCol {axis, parity}
//   someoneAtDirectionDistance {direction, distance, …property} -> someoneAtOffset {rowDirection/rows or colDirection/cols, …property}
//   sameFloor {targetId}                -> sharesWith {relation: "same", axis: "floor", targetId}
//   objectInRoom {objectTypeId}         -> sharesWith {relation: "same", axis: "room", targetId: "objtype:<type>" (or a list)}
//
// Schema 16 -> 17: «Nella sua stanza…» and «Quante persone…», one type each. The old types stay declared as internal forms (not
// offered, but with their sentences and their builders): a clue of the new type is narrowed back to one of them when it can be.
//   aloneInRoom {zoneId}                -> inOwnRoom {who: "nobody", zoneId}
//   someoneInRoomWithProperty {…}       -> inOwnRoom {who: "someone", …property}
//   peopleInOwnRoom {count, onlyGender} -> inOwnRoom {who: "count", count, …property} (the gender becomes a condition: «più condizioni»)
//   aloneWithPersonProperty {…}         -> inOwnRoom {who: "only", …property}
//   aloneWithPerson {targetId}          -> inOwnRoom {who: "only", property: "oneOf", personIds}
//   allInOwnRoom {…, includeSelf}       -> inOwnRoom {who: "all", includeSelf, …property}
//   onlyTheseInRoom {personIds}         -> inOwnRoom {who: "all", includeSelf: false, property: "oneOf", personIds}
//   peopleIn {axis, zoneId|index, count} -> peopleCount {count, axis, zoneId|index}
//   exactlyNWithProperty {count, …}     -> peopleCount {count, axis: "anywhere", …property}
//   noOneWithProperty {zoneId, onlyGender, …} -> peopleCount {count: 0, axis: "room" or "anywhere", zoneId, …property}

const OBJECT_TYPE_TARGET_PREFIX = "objtype:"; // as in icons.js (kept here so this module imports nothing)

const listOf = (value) => (Array.isArray(value) ? value : [value]).filter((id) => id !== undefined && id !== null && id !== "");
const choiceOf = (ids) => (ids.length === 0 ? "" : ids.length === 1 ? ids[0] : ids);

export const MERGED_TYPES = new Set([
  "inRooms",
  "aloneInRooms",
  "inRoomCorner",
  "seated",
  "sameDiagonal",
  "rowOrColParity",
  "someoneAtDirectionDistance",
  "sameFloor",
  "objectInRoom",
]);

// The types the internal forms below are merged into: the suggested clues are found through the internal forms (suggestions.js).
export const MERGED_INTO = new Set(["inOwnRoom", "peopleCount"]);

// Kept as internal forms of `inOwnRoom` and `peopleCount` (see above): no longer offered, but still declared.
export const INTERNAL_FORMS = new Set([
  "aloneInRoom",
  "someoneInRoomWithProperty",
  "peopleInOwnRoom",
  "aloneWithPersonProperty",
  "aloneWithPerson",
  "allInOwnRoom",
  "onlyTheseInRoom",
  "peopleIn",
  "exactlyNWithProperty",
  "noOneWithProperty",
]);

// The property family's parameters, carried over unchanged by the types that have them.
const PROPERTY_KEYS = ["property", "targetId", "objectTypeId", "personIds", "customClue", "conditions", "conditionJoiner"];
const pick = (params, keys) => Object.fromEntries(keys.filter((k) => k in params).map((k) => [k, params[k]]));
const isGender = (value) => value === "male" || value === "female";
const condition = (params) => ({ type: "hasProperty", params });

// The property of a clue with the old gender filter (`onlyGender`), as one property: the gender alone, or the gender and the
// property as two conditions of «più condizioni» (joined by «e»). Null when that cannot be said (a gender and conditions
// joined by «o»): the clue then keeps its old type.
function foldGender(params) {
  const prop = pick(params, PROPERTY_KEYS);
  const gender = params.onlyGender;
  if (!isGender(gender) || isGender(prop.property)) return prop; // no filter, or the property already says the gender (it wins)
  if (!prop.property) return { property: gender };
  if (prop.property === "several") {
    if (prop.conditionJoiner === "or") return null;
    const conditions = Array.isArray(prop.conditions) ? prop.conditions : [];
    return { property: "several", conditionJoiner: "and", conditions: [condition({ property: gender }), ...conditions] };
  }
  const single = Object.fromEntries(Object.entries(prop).filter(([k]) => k !== "conditions" && k !== "conditionJoiner"));
  return { property: "several", conditionJoiner: "and", conditions: [condition({ property: gender }), condition(single)] };
}

// The other way round: a gender condition of «più condizioni» joined by «e» becomes the gender filter again, and the rest the
// property (a single condition without «non» as the plain property). So the old builders prune on the gender as before.
function splitGender(prop) {
  const conditions = Array.isArray(prop.conditions) ? prop.conditions : [];
  if (prop.property !== "several" || prop.conditionJoiner === "or") return prop;
  const at = conditions.findIndex((c) => c && !c.negate && isGender(c.params?.property));
  if (at < 0 || conditions.length < 2) return prop;
  const gender = conditions[at].params.property;
  const rest = conditions.filter((_, i) => i !== at);
  if (rest.length === 1 && !rest[0].negate) return { onlyGender: gender, ...(rest[0].params || {}) };
  return { onlyGender: gender, property: "several", conditionJoiner: "and", conditions: rest };
}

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
    case "aloneInRooms":
      spec.type = "inRoom";
      spec.params = { zoneId: choiceOf(listOf(params.zoneIds)), count: 1 };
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
    case "aloneInRoom":
      spec.type = "inOwnRoom";
      spec.params = { who: "nobody", ...(listOf(params.zoneId).length ? { zoneId: params.zoneId } : {}) };
      break;
    case "someoneInRoomWithProperty":
      spec.type = "inOwnRoom";
      spec.params = { who: "someone", ...pick(params, PROPERTY_KEYS) };
      break;
    case "aloneWithPersonProperty":
      spec.type = "inOwnRoom";
      spec.params = { who: "only", ...pick(params, PROPERTY_KEYS) };
      break;
    case "aloneWithPerson":
      spec.type = "inOwnRoom";
      spec.params = { who: "only", property: "oneOf", personIds: listOf(params.targetId) };
      break;
    case "allInOwnRoom":
      spec.type = "inOwnRoom";
      spec.params = { who: "all", ...pick(params, PROPERTY_KEYS), includeSelf: params.includeSelf !== false };
      break;
    case "onlyTheseInRoom":
      spec.type = "inOwnRoom";
      spec.params = { who: "all", includeSelf: false, property: "oneOf", personIds: listOf(params.personIds) };
      break;
    case "peopleInOwnRoom": {
      const prop = foldGender(params);
      if (!prop) break; // a gender and conditions joined by «o»: it stays as it is
      spec.type = "inOwnRoom";
      spec.params = { who: "count", count: Number.isFinite(params.count) ? params.count : 1, ...prop };
      break;
    }
    case "peopleIn": {
      const axis = params.axis === "row" || params.axis === "col" ? params.axis : "room";
      spec.type = "peopleCount";
      spec.params = { count: params.count, axis, ...(axis === "room" ? { zoneId: params.zoneId } : { index: params.index }) };
      break;
    }
    case "exactlyNWithProperty":
      spec.type = "peopleCount";
      spec.params = { count: Number.isFinite(params.count) ? params.count : 1, axis: "anywhere", ...pick(params, PROPERTY_KEYS) };
      break;
    case "noOneWithProperty": {
      const prop = foldGender(params);
      if (!prop) break;
      const room = listOf(params.zoneId).length > 0;
      spec.type = "peopleCount";
      spec.params = { count: 0, axis: room ? "room" : "anywhere", ...(room ? { zoneId: params.zoneId } : {}), ...prop };
      break;
    }
    default:
      break;
  }
  return spec;
}

// Does a clue (or a clue nested in it) still use a merged type?
function usesMergedType(spec) {
  if (!spec || typeof spec !== "object") return false;
  if (MERGED_TYPES.has(spec.type) || INTERNAL_FORMS.has(spec.type)) return true;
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
    case "inOwnRoom": {
      const prop = pick(params, PROPERTY_KEYS);
      switch (params.who) {
        case "nobody":
          return as("aloneInRoom", listOf(params.zoneId).length ? { zoneId: params.zoneId } : {});
        case "count":
          return as("peopleInOwnRoom", { count: Number.isFinite(params.count) ? params.count : 1, ...splitGender(prop) });
        case "only":
          return params.property === "oneOf"
            ? as("aloneWithPerson", { targetId: choiceOf(listOf(params.personIds)) })
            : as("aloneWithPersonProperty", prop);
        case "all":
          return params.property === "oneOf" && params.includeSelf === false
            ? as("onlyTheseInRoom", { personIds: listOf(params.personIds) })
            : as("allInOwnRoom", { ...prop, includeSelf: params.includeSelf !== false });
        default:
          return as("someoneInRoomWithProperty", prop);
      }
    }
    case "peopleCount": {
      const axis = params.axis || "room"; // the default choice
      const count = Number.isFinite(params.count) ? params.count : 1;
      const prop = pick(params, PROPERTY_KEYS);
      if (!params.property) {
        if (axis === "anywhere") return clue;
        return as("peopleIn", { axis, ...(axis === "room" ? { zoneId: params.zoneId } : { index: params.index }), count });
      }
      if (count === 0 && (axis === "anywhere" || axis === "room"))
        return as("noOneWithProperty", { ...(axis === "room" ? { zoneId: params.zoneId } : {}), ...splitGender(prop) });
      if (axis === "anywhere") return as("exactlyNWithProperty", { count, ...prop });
      return clue; // a row or a column, or rooms with N ≥ 1, with a property: only the general builder says it
    }
    default:
      return clue;
  }
}
