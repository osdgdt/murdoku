// The ids a clue's parameters point at (characters, rooms, objects), found by walking the parameters —
// including the nested clues of "either/or" and of the "who also satisfied…" condition, and the lists of
// targets. Pure and independent of the clue registry (it goes by the parameters' names), so the model can
// use it without pulling in the clue types.
//
// Which parameters name something: targetId, targetAId, targetBId, zoneId (one id, or a list of them when the clue speaks of
// a SET: see targetSets.js), targetIds, zoneIds, personIds (always lists), and the nested clues a, b (either/or) and customClue. Of the property family, only the parameter that
// matches the chosen property counts (the target of "accanto a…" is not part of "un uomo").
const SINGLE = ["targetId", "targetAId", "targetBId", "zoneId"];
const LIST = ["targetIds", "zoneIds", "personIds"];

const isSet = (v) => v !== undefined && v !== null && v !== "";

// Whether `key` is part of the clue as it stands (see above).
function counts(params, key) {
  if (key === "targetId" && "property" in params) return params.property === "adjacentTo";
  if (key === "customClue") return !("property" in params) || params.property === "custom";
  if (key === "conditions") return params.property === "several";
  // «una fra queste persone» (a property) names its people only when chosen; elsewhere (`onlyTheseInRoom`, `someoneOfSet`) always
  if (key === "personIds" && "property" in params) return params.property === "oneOf";
  // the room of «Nella sua stanza non c'è nessun altro» (only that choice has one), and of «Quante persone… nelle stanze»
  if (key === "zoneId" && "who" in params) return params.who === "nobody";
  if (key === "zoneId" && params.axis !== undefined && ["anywhere", "room", "row", "col"].includes(params.axis))
    return params.axis === "room";
  return true;
}

// The nested clues of a params bag that count: the two sides of a combination, the clue of «un'altra condizione» / «uno fra queste
// persone», and the conditions of «più condizioni» (a list).
export function nestedClues(params) {
  const out = [];
  for (const key of ["a", "b", "customClue"]) {
    const nested = params?.[key];
    if (nested && typeof nested === "object" && counts(params, key)) out.push(nested);
  }
  if (params && Array.isArray(params.conditions) && counts(params, "conditions"))
    for (const c of params.conditions) if (c && typeof c === "object") out.push(c);
  return out;
}

// A copy of `params` with every id replaced by `fn(id)`; `fn` may return anything (a token, an id, null).
// Nested clues are copied with their own parameters mapped; parameters that do not count are left as they are.
export function mapClueRefs(params, fn) {
  const out = { ...(params || {}) };
  for (const key of SINGLE) {
    if (!counts(out, key)) continue;
    if (Array.isArray(out[key])) out[key] = out[key].map((id) => fn(id, key));
    else if (isSet(out[key])) out[key] = fn(out[key], key);
  }
  for (const key of LIST) if (Array.isArray(out[key]) && counts(out, key)) out[key] = out[key].map((id) => fn(id, key));
  for (const key of ["a", "b", "customClue"]) {
    const nested = out[key];
    if (nested && typeof nested === "object" && counts(out, key)) out[key] = { ...nested, params: mapClueRefs(nested.params, fn) };
  }
  if (Array.isArray(out.conditions) && counts(out, "conditions"))
    out.conditions = out.conditions.map((c) => (c && typeof c === "object" ? { ...c, params: mapClueRefs(c.params, fn) } : c));
  return out;
}

// Every id the parameters name (with repeats), nested ones included.
export function collectClueRefs(params) {
  const ids = [];
  mapClueRefs(params, (id) => {
    ids.push(id);
    return id;
  });
  return ids;
}

// Removes from `params` (in place, nested too) the ids `isKnown` rejects out of target LISTS, and reports
// whether anything left in the clue still points at something unknown (a single id that is unknown, or a
// list that ended up empty). A clue for which this is true cannot be saved by editing a list.
export function dropUnknownFromLists(params, isKnown) {
  let broken = false;
  for (const key of SINGLE) {
    if (!counts(params, key)) continue;
    if (Array.isArray(params[key])) {
      // a set loses the ids that are gone; one that ends up empty is broken, one left with a single id is a plain id again
      params[key] = params[key].filter((id) => isKnown(id));
      if (params[key].length === 0) broken = true;
      else if (params[key].length === 1) params[key] = params[key][0];
    } else if (isSet(params[key]) && !isKnown(params[key])) broken = true;
  }
  for (const key of LIST) {
    if (!Array.isArray(params[key])) continue;
    params[key] = params[key].filter((id) => isKnown(id));
    if (params[key].length === 0) broken = true;
  }
  for (const nested of nestedClues(params)) {
    nested.params = nested.params || {};
    if (dropUnknownFromLists(nested.params, isKnown)) broken = true;
  }
  return broken;
}
