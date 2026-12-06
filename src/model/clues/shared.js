import {
  isObjectTypeTarget,
  parseObjectTypeTarget,
  isObjectCategoryTarget,
  parseObjectCategoryTarget,
  OBJECT_TYPES,
  isObjectTypeOccupiable,
  isObjectTypeSeat,
  carPartOf,
  sideLabel,
} from "../icons.js";
import { describeClue } from "../clueTypes.js";
import { isRoleTarget, parseRoleTarget } from "../roleTargets.js";
import { roleName } from "../roles.js";
import { t, getLanguage } from "../../i18n/i18n.js";
import { zoneDisplayName } from "../placeNames.js";

// «A, B o C» / «A, B or C»: the words of a clue that speaks of a set (any one of them will do).
export function joinOr(items) {
  if (items.length <= 1) return items[0] ?? "";
  return t("{list} o {last}", { list: items.slice(0, -1).join(", "), last: items[items.length - 1] });
}

// «A, B e C» / «A, B and C»: the words for a set whose members are counted together.
export function joinAnd(items) {
  if (items.length <= 1) return items[0] ?? "";
  return t("{list} e {last}", { list: items.slice(0, -1).join(", "), last: items[items.length - 1] });
}

export function targetLabel(puzzle, targetId) {
  if (Array.isArray(targetId)) return joinOr(targetId.map((id) => targetLabel(puzzle, id)));
  if (isRoleTarget(targetId)) return t("chi ha il ruolo «{role}»", { role: roleName(puzzle, parseRoleTarget(targetId)) });
  if (isObjectCategoryTarget(targetId)) return objectCategoryPhrase(parseObjectCategoryTarget(targetId));
  if (isObjectTypeTarget(targetId)) {
    return objectTypePhrase(parseObjectTypeTarget(targetId));
  }
  const character = puzzle.characters.find((c) => c.id === targetId);
  if (character) return character.name;
  const zone = puzzle.grid.zones.find((z) => z.id === targetId);
  if (zone) return `"${zoneDisplayName(zone)}"`;
  const object = puzzle.grid.objects.find((o) => o.id === targetId);
  if (object) return specificObjectPhrase(puzzle, object);
  return "?";
}

// "un animale" / "an animal": any object of a category.
export function objectCategoryPhrase(category) {
  if (category === "animal") return t("un animale");
  return t("un oggetto");
}

// One SPECIFIC object. "una sedia" alone would read as "any chair", so when the
// map has several of that type the phrase says which one, with the row/column
// labels printed around the board: "una sedia (R5, C3)". Doors and windows
// also say their side. With a single one of its type there is nothing to tell
// apart and the plain phrase stays.
function specificObjectPhrase(puzzle, object) {
  const phrase = objectTypePhrase(object.typeId);
  if (puzzle.grid.objects.filter((o) => o.typeId === object.typeId).length < 2) return phrase;
  const where = { phrase, row: object.row + 1, col: object.col + 1 };
  return object.side
    ? t("{phrase} (R{row}, C{col}, lato {side})", { ...where, side: sideLabel(object.side) })
    : t("{phrase} (R{row}, C{col})", where);
}

// "una porta" / "a door". `article` stays the Italian indefinite article and
// doubles as the dictionary key for the English one ("a"); the label is
// already translated.
export function objectTypePhrase(typeId) {
  if (Array.isArray(typeId)) {
    // both halves of the car are «un'auto»
    const ids = typeId.includes("car_front") && typeId.includes("car_back") ? [...typeId.filter((id) => !carPartOf(id)), "car"] : typeId;
    return joinOr(ids.map(objectTypePhrase)); // a set of types: «una sedia o uno sgabello»
  }
  if (typeId === "car") return t("un'auto");
  const def = OBJECT_TYPES[typeId];
  if (!def) return t("un oggetto");
  // "un'incudine" (no space after an elided article); English takes its own article ("an anvil").
  const article = getLanguage() === "en" && def.articleEn ? def.articleEn : t(def.article);
  return t("{article}{joiner}{label}", { article, joiner: article.endsWith("'") ? "" : " ", label: lowerLabel(def.label) });
}

// A label in the middle of a sentence is lowercase ("una sedia"), except an acronym
// ("a TV", not "a tv").
export function lowerLabel(label) {
  return /^[A-Z0-9]{2,5}$/.test(label) ? label : label.toLowerCase();
}

// The first letter of a clause lowercased/uppercased, for sentences built from other sentences.
export const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const upperFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Axis nouns shared by every row/column clue. `plural` picks "righe/colonne".
export function axisNoun(axis, plural = false) {
  if (axis === "row") return plural ? t("righe") : t("riga");
  return plural ? t("colonne") : t("colonna");
}

// "la riga 3" / "the row 3" is built by callers; this gives "a 2 righe a nord di" fragments.
export function distancePhrase(direction, distance, dirLabel) {
  const isRowAxis = direction === "north" || direction === "south";
  const unit = axisNoun(isRowAxis ? "row" : "col", distance !== 1);
  return t("a {distance} {unit} {dirLabel}", { distance, unit, dirLabel });
}

// Shared "property a person can have", reused by `someoneInRoomWithProperty`
// ("qualcun altro nella stanza era..."), `extremeInDirection`,
// `aloneWithPersonProperty`, `noOneWithProperty`, and `someoneAtDirectionDistance`
// instead of duplicating adjacency/gender/posture logic across every one of
// them. `custom` is the escape hatch for anything the fixed choices don't
// cover: instead of a simple adjective, it nests a WHOLE other clue (any
// type, with its own params) to test against the person in question — e.g.
// "qualcuno due righe a nord di lei [che era] in una stanza adiacente al
// bagno" nests a `zoneAdjacentTo` clue inside `someoneAtDirectionDistance`.
export const PERSON_PROPERTIES = ["adjacentTo", "male", "female", "sittingOn", "seated", "standing", "oneOf", "custom", "several"];
// The properties one condition of «più condizioni» can be (all but «più condizioni» itself: the list is flat).
export const SINGLE_PERSON_PROPERTIES = PERSON_PROPERTIES.filter((p) => p !== "several");
export const PERSON_PROPERTY_LABELS = {
  adjacentTo: t("accanto a..."),
  male: t("un uomo"),
  female: t("una donna"),
  sittingOn: t("seduto su... / su un oggetto..."),
  // Distinct from "seduto su..." (un tipo di oggetto specifico): questa vale
  // per qualunque oggetto su cui ci si può sedere (sedia, sgabello, ecc.),
  // senza doverne scegliere uno.
  seated: t("seduto/a (su una sedia, uno sgabello, o simili)"),
  // The opposite of "seduto/a": not on a seat (nor riding a horse). A person on a rug, a bed or the bare floor is standing.
  standing: t("in piedi (non seduto/a)"),
  // «una fra Anna, Bruno e Carla»: who the person is, among a few (it says nothing about where they are)
  oneOf: t("una fra queste persone..."),
  custom: t("che soddisfaceva un'altra condizione..."),
  // «una donna E accanto a un tavolo», «seduto O accanto a Bruno»: two or more of the properties above, all of them or at least one.
  several: t("più condizioni insieme (e / o)..."),
};
export const OBJECT_TYPE_IDS = Object.keys(OBJECT_TYPES);
// What a character can stand on (rug, chair, stool) and what they can sit on
// (chair, stool): the choices of "si trova su…" and "seduto su…".
export const STANDABLE_TYPE_IDS = OBJECT_TYPE_IDS.filter(isObjectTypeOccupiable);
export const SEAT_TYPE_IDS = OBJECT_TYPE_IDS.filter(isObjectTypeSeat);
// «seduto su una sedia» but «su un tappeto»: the property «seduto su… / su un oggetto…» takes every object one can stand on; the
// participle is said only when all the types chosen are seats
export const isSeatPhrase = (objectTypeId) => [].concat(objectTypeId ?? []).every((id) => id === "anySeat" || isObjectTypeSeat(id));
export function onPhrase(objectTypeId, seated) {
  const object = objectTypePhrase(objectTypeId);
  return isSeatPhrase(objectTypeId) ? t("{seated} su {object}", { seated, object }) : t("su {object}", { object });
}
const NON_SEAT_STANDABLE_IDS = STANDABLE_TYPE_IDS.filter((id) => !isObjectTypeSeat(id));
export const OBJECT_TYPE_LABELS = Object.fromEntries(OBJECT_TYPE_IDS.map((id) => [id, OBJECT_TYPES[id].label]));
export const SHORT_DIRECTION_LABELS = { north: t("Nord"), south: t("Sud"), east: t("Est"), west: t("Ovest") };
export const SUPERLATIVE_DIRECTION_LABELS = { north: t("a nord"), south: t("a sud"), east: t("a est"), west: t("a ovest") };

export function describeProperty(params, puzzle) {
  switch (params.property) {
    case "adjacentTo":
      return t("accanto a {target}", { target: targetLabel(puzzle, params.targetId) });
    case "male":
      return t("un uomo");
    case "female":
      return t("una donna");
    // Agrees with `onlyGender` when the clue sets it (currently only
    // noOneWithProperty) — e.g. "nessuna donna... seduta su uno sgabello"
    // instead of the ungrammatical "...seduto...". Every other caller of
    // describeProperty simply never sets onlyGender, so this stays "seduto".
    case "sittingOn":
      return onPhrase(params.objectTypeId, params.onlyGender === "female" ? t("seduta") : t("seduto"));
    case "seated":
      return params.onlyGender === "female" ? t("seduta") : t("seduto");
    case "standing":
      return t("in piedi");
    case "oneOf": {
      const ids = Array.isArray(params.personIds) ? params.personIds : [];
      return t("una fra {names}", { names: ids.length ? joinAnd(ids.map((id) => targetLabel(puzzle, id))) : "?" });
    }
    case "several":
      return describeConditions(params, puzzle);
    default:
      return "?"; // no property chosen yet
  }
}

// «una donna e accanto a un tavolo», «seduto o accanto a Bruno», «un uomo e non seduto»: the conditions of «più condizioni», each one
// as describeProperty says it (a participle agrees with a woman named among them), joined by «e» (all) or «o» (at least one).
export function describeConditions(params, puzzle) {
  const conditions = Array.isArray(params.conditions) ? params.conditions : [];
  if (conditions.length === 0) return "?";
  const female = params.onlyGender === "female" || conditions.some((c) => !c?.negate && c?.params?.property === "female");
  const parts = conditions.map((c) => {
    const p = { ...(c?.params || {}), ...(female ? { onlyGender: "female" } : {}) };
    const text = p.property === "custom" ? (describeNestedClue(p.customClue, puzzle) ?? "?") : describeProperty(p, puzzle);
    return c?.negate ? t("non {text}", { text }) : text;
  });
  return params.conditionJoiner === "or" ? joinOr(parts) : joinAnd(parts);
}

// What follows «qualcuno» / «nessuno»: «accanto a X», «seduto», and for «più condizioni» «che è una donna e accanto a un tavolo».
export function propertyAfterSomeone(params, puzzle) {
  const text = describeProperty(params, puzzle);
  return params.property === "several" ? t("che è {property}", { property: text }) : text;
}

// Strips a nested clue spec down to its own sentence, for embedding in another one
// (after a colon: used by the `custom` property case, since an arbitrary nested
// clue's own verb can't be grafted onto "...era X" the way the fixed properties
// above can, and by orClue). It starts in lowercase: it is the middle of a sentence.
export function describeNestedClue(spec, puzzle) {
  if (!spec?.type) return null;
  return lowerFirst(describeClue({ type: spec.type, params: spec.params, negate: spec.negate }, puzzle).replace(/\.\s*$/, ""));
}

// Builds the "<verb> <property>" fragment shared by every clue type built on
// propertyParams/optionalPropertyParams — e.g. propertyClause(params, puzzle,
// " era") yields " era un uomo". For `custom`, there's no adjective to embed,
// so it switches to a colon-introduced clause instead: ": <condition>".
// `verb` is an Italian literal without a leading space ("era", "che era"):
// it is translated here, and the returned fragment starts with a space.
export function propertyClause(params, puzzle, verb) {
  const v = t(verb);
  if (params.property === "custom") {
    const nested = describeNestedClue(params.customClue, puzzle);
    return nested ? `: ${nested}` : ` ${v} ?`;
  }
  return ` ${v} ${describeProperty(params, puzzle)}`;
}

// «Esattamente / almeno / al massimo / un numero qualsiasi»: what a number of a clue says (a count of people, a distance…). The
// choice is a parameter of its own next to the number (`countCompare` for `count`…); the number is hidden with «un numero
// qualsiasi». The solver says «almeno N» as «esattamente N, o N+1, o…» (predicates/index.js), the sentence changes the word
// «esattamente» (clueTypes.js describeClue).
export const NUMBER_COMPARES = ["exactly", "atLeast", "atMost", "any"];
export const compareName = (numberName) => `${numberName}Compare`;
export function withCompare(numberParam, { anyLabel } = {}) {
  const name = compareName(numberParam.name);
  return [
    {
      name,
      kind: "enum",
      values: NUMBER_COMPARES,
      labels: {
        exactly: t("esattamente"),
        atLeast: t("almeno"),
        atMost: t("al massimo"),
        any: anyLabel ?? t("un numero qualsiasi"),
      },
      default: "exactly",
      noSuggest: true,
      label: t("Il numero è"),
      ...(numberParam.showIf ? { showIf: numberParam.showIf } : {}),
    },
    { ...numberParam, showIf: { ...(numberParam.showIf || {}), [name]: ["exactly", "atLeast", "atMost", undefined] } },
  ];
}

export const propertyParams = [
  { name: "property", kind: "enum", values: PERSON_PROPERTIES, labels: PERSON_PROPERTY_LABELS, label: t("Proprietà") },
  { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio (se 'accanto a')") },
  {
    name: "objectTypeId",
    kind: "enum",
    multi: true,
    values: [...SEAT_TYPE_IDS, ...NON_SEAT_STANDABLE_IDS],
    laterValues: NON_SEAT_STANDABLE_IDS, // (a tappeto, a horse… came later: the random cases of the tests leave them out)
    labels: OBJECT_TYPE_LABELS,
    label: t("Tipo di oggetto (se 'seduto su / su un oggetto')"),
  },
  {
    name: "personIds",
    kind: "characterOrObjectMulti",
    onlyCharacters: true,
    label: t("Persone (se 'una fra queste persone')"),
  },
  { name: "customClue", kind: "clueRef", label: t("Condizione (se 'un'altra condizione')") },
  // «più condizioni»: each one a `hasProperty` clue ({ type, params: { property, … }, negate }), and how they are joined
  { name: "conditions", kind: "conditionList", label: t("Condizioni (se 'più condizioni')") },
  {
    name: "conditionJoiner",
    kind: "enum",
    values: ["and", "or"],
    labels: { and: t("e (tutte)"), or: t("o (almeno una)") },
    default: "and",
    label: t("Unite da (se 'più condizioni')"),
  },
];
// Same, but the property filter itself is optional ("chiunque") — for clue
// types where a plain, unfiltered "someone" is the natural default.
export const optionalPropertyParams = [
  {
    name: "property",
    kind: "enum",
    values: ["", ...PERSON_PROPERTIES],
    labels: { "": t("chiunque"), ...PERSON_PROPERTY_LABELS },
    label: t("Che è..."),
  },
  ...propertyParams.slice(1),
];
