// A clue parameter that names something (a target, a room, an object type, a role...) holds ONE id (a string, as it
// always did) or, since a clue can speak of a SET of elements («uno qualunque» of them), a list of two or more ids.
// Pure helpers so every reader of those parameters treats both shapes the same way.

const isBlank = (v) => v === undefined || v === null || v === "";

// Every id the value names, as a list: "" / undefined -> [], "a" -> ["a"], ["a", "b"] -> ["a", "b"].
export function idsOf(value) {
  if (Array.isArray(value)) return value.filter((id) => !isBlank(id));
  return isBlank(value) ? [] : [value];
}

// Does the value name this id (alone or among others)?
export function includesId(value, id) {
  return idsOf(value).includes(id);
}

// Is it a real set (two or more)?
export function isIdSet(value) {
  return idsOf(value).length > 1;
}

// The value to store for a choice of ids: nothing -> "", one -> that id (the old shape), several -> a copy of the list.
export function fromChoice(ids) {
  const list = idsOf(ids);
  if (list.length === 0) return "";
  return list.length === 1 ? list[0] : [...list];
}
