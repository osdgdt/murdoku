import { t } from "../i18n/i18n.js";
import { CLUE_TYPES, describeClue } from "./clueTypes.js";
import { currentClue } from "./clueUpgrade.js";

// The clue builder: «Chi · Dove/Come» instead of a flat list of types. A clue is still stored as one of the clue types (the
// document, the solver, the datasets are unchanged); the builder is a lens over them. Every type (or, for the types that say
// several things through one parameter, every value of that parameter) is one FORM, which has a `subject` (who the sentence is
// about) and a `group` (the kind of thing it says). `toBuilder` reads a stored clue into a form and its params, `fromBuilder`
// writes it back. Pure, like clueUpgrade.js: no DOM, nothing about the solver.

// Who the sentence is about.
export const SUBJECTS = [
  { id: "owner", label: () => t("Lui / lei"), blurb: () => t("Una frase su una persona precisa: dov'è, con chi, rispetto a cosa.") },
  {
    id: "people",
    label: () => t("Qualcuno / un gruppo"),
    blurb: () => t("Una frase su persone che non si dicono: quante, dove, se ce n'è una."),
  },
  { id: "role", label: () => t("Chi ha un ruolo"), blurb: () => t("Una frase su tutte le persone con un certo ruolo nascosto.") },
  { id: "rooms", label: () => t("Le stanze"), blurb: () => t("Una frase sulle stanze: quante sono vuote, quanto sono grandi.") },
  { id: "combine", label: () => t("Combinare"), blurb: () => t("Due indizi uniti da «oppure» o da «e inoltre».") },
];

// What it says, inside each subject.
export const GROUPS = [
  { id: "position", label: () => t("Dov'è") },
  { id: "target", label: () => t("Rispetto a un bersaglio") },
  { id: "line", label: () => t("Righe e colonne") },
  { id: "around", label: () => t("Intorno a lui") },
  { id: "company", label: () => t("Con chi è") },
  { id: "state", label: () => t("Com'è") },
  { id: "count", label: () => t("Quante persone") },
  { id: "roomsAbout", label: () => t("Com'è fatta la stanza") },
  { id: "roleAbout", label: () => t("Il ruolo") },
  { id: "combine", label: () => t("Unire indizi") },
];

// type -> [subject, group]. Every clue type that is not an internal rule has an entry here (test/test-clue-builder.js).
const WHERE = {
  // dov'è
  inRoom: ["owner", "position"],
  zoneAdjacentTo: ["owner", "position"],
  inCorner: ["owner", "position"],
  nextToWall: ["owner", "position"],
  edgeLine: ["owner", "position"],
  inFrontOfWindow: ["owner", "position"],
  onObjectType: ["owner", "position"],
  inRowOrCol: ["owner", "line"],
  onFloor: ["owner", "position"],
  litBy: ["owner", "target"],
  inPurple: ["owner", "company"],
  lightsSeen: ["owner", "company"],
  inSea: ["owner", "position"],
  onShip: ["owner", "position"],
  onSeal: ["owner", "position"],
  inPlaceNamed: ["owner", "position"],
  // rispetto a un bersaglio
  adjacent: ["owner", "target"],
  nextToSameKind: ["owner", "around"],
  carNeighbours: ["owner", "around"],
  diagonal: ["owner", "target"],
  between: ["owner", "target"],
  facing: ["owner", "target"],
  closerTo: ["owner", "target"],
  directionDistance: ["owner", "target"],
  directionOfOnlyOne: ["owner", "target"],
  directionOfAll: ["owner", "target"],
  directionOfRoomPerson: ["owner", "target"],
  extremeInDirection: ["owner", "target"],
  onlyPersonNear: ["owner", "target"],
  floorOrder: ["owner", "target"],
  // righe e colonne
  rowOrColAdjacentTo: ["owner", "line"],
  sharesWith: ["owner", "line"],
  onlyLineWith: ["owner", "line"],
  // intorno a lui
  nextToEmptyRoom: ["owner", "around"],
  nextToEmptyCar: ["owner", "around"],
  neighbourRoom: ["owner", "around"],
  lineAtOffset: ["owner", "around"],
  someoneAtOffset: ["owner", "around"],
  // con chi è
  splitRooms: ["owner", "company"],
  inOwnRoom: ["owner", "company"],
  onlyOneWithProperty: ["owner", "company"],
  countAndSelf: ["owner", "company"],
  // com'è / il ruolo
  hasPiece: ["owner", "state"],
  seesCount: ["owner", "state"],
  seesTarget: ["owner", "state"],
  hasRole: ["owner", "roleAbout"],
  sameRole: ["owner", "roleAbout"],
  roleDirection: ["owner", "roleAbout"],
  onlyOfOwnRole: ["owner", "roleAbout"],
  orClue: ["combine", "combine"],
  // qualcuno / un gruppo
  peopleCount: ["people", "count"],
  peopleAmong: ["people", "count"],
  peopleNear: ["people", "count"],
  peoplePerRoom: ["people", "count"],
  someoneOfSet: ["people", "count"],
  everyObjectTypeNear: ["people", "count"],
  sameRoomTogether: ["people", "count"],
  // chi ha un ruolo
  roleSatisfies: ["role", "roleAbout"],
  roleOnObjectType: ["role", "roleAbout"],
  roleAllInRoom: ["role", "roleAbout"],
  // le stanze
  roomsWithStateCount: ["rooms", "roomsAbout"],
  differentPeopleCounts: ["rooms", "roomsAbout"],
  emptyRoomsSameSize: ["rooms", "roomsAbout"],
  sameRoomSizeAs: ["rooms", "roomsAbout"],
  orGeneral: ["combine", "combine"],
};

// The types that say several things through one parameter: each value of it is a form of its own, so the menu can offer
// «nella stessa riga di…», «nella stessa stanza di…» as separate sentences.
const SPLIT = {
  sharesWith: { param: "axis", values: ["row", "col", "room", "floor"] },
  inOwnRoom: { param: "who", values: ["someone", "nobody", "count", "only", "all"] },
  peopleCount: { param: "axis", values: ["anywhere", "room", "row", "col"] },
  lineAtOffset: { param: "what", values: ["empty", "someone"] },
  inCorner: { param: "scope", values: ["map", "room"] },
  roleSatisfies: { param: "quantifier", values: ["some", "all", "none"] },
};

export const BUILDER_FORMS = [];
for (const [type, [subject, group]] of Object.entries(WHERE)) {
  const split = SPLIT[type];
  if (!split) BUILDER_FORMS.push({ id: type, type, subject, group, when: null });
  else
    for (const value of split.values) BUILDER_FORMS.push({ id: `${type}:${value}`, type, subject, group, when: { [split.param]: value } });
}
const FORM_BY_ID = new Map(BUILDER_FORMS.map((form) => [form.id, form]));

// What a parameter means when the clue does not write it: its default, else its first value.
function effective(type, params, name) {
  if (params && params[name] !== undefined) return params[name];
  const p = CLUE_TYPES[type]?.params?.find((q) => q.name === name);
  return p?.default ?? p?.values?.[0];
}

// The form of a clue (null for a type the builder does not know: an internal rule).
export function builderFormOf(clue) {
  const current = currentClue(clue);
  const split = SPLIT[current.type];
  if (!(current.type in WHERE)) return null;
  if (!split) return FORM_BY_ID.get(current.type);
  const value = effective(current.type, current.params, split.param);
  return FORM_BY_ID.get(`${current.type}:${value}`) ?? FORM_BY_ID.get(`${current.type}:${split.values[0]}`);
}

// The words of the menu for the forms of a split type (a type said several ways through one parameter).
const FORM_LABELS = {
  "sharesWith:row": () => t("Condivide la riga con un bersaglio"),
  "sharesWith:col": () => t("Condivide la colonna con un bersaglio"),
  "sharesWith:room": () => t("Condivide la stanza con un bersaglio"),
  "sharesWith:floor": () => t("Sta sullo stesso piano di un bersaglio"),
  "inOwnRoom:someone": () => t("Nella sua stanza c'è qualcun altro che…"),
  "inOwnRoom:nobody": () => t("Nella sua stanza non c'è nessun altro"),
  "inOwnRoom:count": () => t("Nella sua stanza ci sono esattamente N persone che…"),
  "inOwnRoom:only": () => t("Nella sua stanza c'è solo un'altra persona, che…"),
  "inOwnRoom:all": () => t("Nella sua stanza tutti sono…"),
  "peopleCount:anywhere": () => t("Quante persone in tutta la mappa"),
  "peopleCount:room": () => t("Quante persone in una stanza"),
  "peopleCount:row": () => t("Quante persone in una riga"),
  "peopleCount:col": () => t("Quante persone in una colonna"),
  "lineAtOffset:empty": () => t("La riga/colonna a una certa distanza è vuota"),
  "lineAtOffset:someone": () => t("Nella riga/colonna a una certa distanza c'è qualcuno"),
  "inCorner:map": () => t("È in un angolo della mappa"),
  "inCorner:room": () => t("È in un angolo della sua stanza"),
  "roleSatisfies:some": () => t("Almeno una persona con un ruolo soddisfa un indizio"),
  "roleSatisfies:all": () => t("Ogni persona con un ruolo soddisfa un indizio"),
  "roleSatisfies:none": () => t("Nessuna persona con un ruolo soddisfa un indizio"),
};

// The sentence of the menu for a form: the label of its type, or its own words when the type is split.
export function formLabel(form) {
  return FORM_LABELS[form.id]?.() ?? CLUE_TYPES[form.type].label;
}

// A stored clue as the builder shows it: { form, subject, group, params, negate }. The params are the clue's own, untouched.
export function toBuilder(clue) {
  const current = currentClue(clue);
  const form = builderFormOf(current);
  if (!form) return null;
  return { form: form.id, subject: form.subject, group: form.group, params: { ...(current.params || {}) }, negate: !!current.negate };
}

// The other way: a clue spec { type, params, negate } for the chosen form (the discriminating parameter is set to the form's value).
export function fromBuilder(spec) {
  const form = FORM_BY_ID.get(spec.form);
  if (!form) throw new Error(`forma sconosciuta: ${spec.form}`);
  return { type: form.type, params: { ...(spec.params || {}), ...(form.when || {}) }, ...(spec.negate ? { negate: true } : {}) };
}

// The menu: subjects, each with its groups, each with its forms. `typeIds` (optional) keeps only the forms of those types
// (the clue types that fit the owner or the scene).
export function builderMenu(typeIds = null) {
  const allowed = typeIds ? new Set(typeIds) : null;
  return SUBJECTS.map((subject) => ({
    ...subject,
    groups: GROUPS.map((group) => ({
      ...group,
      forms: BUILDER_FORMS.filter((f) => f.subject === subject.id && f.group === group.id && (!allowed || allowed.has(f.type))),
    })).filter((group) => group.forms.length > 0),
  })).filter((subject) => subject.groups.length > 0);
}

// The sentence a builder spec says, in the tense of the puzzle (it is the sentence of the stored type the spec narrows to). A spec
// that is not complete yet says «Indizio incompleto.», like any clue. `owner` is the character it is about (null for a scene clue).
export function builderSentence(spec, puzzle, { owner = null, auto = false } = {}) {
  const clue = fromBuilder(spec);
  return describeClue({ id: "builder", characterId: owner, ...clue }, puzzle, { auto });
}
