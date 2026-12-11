import { t } from "../../i18n/i18n.js";
import { idsOf } from "../targetSets.js";
import {
  targetLabel,
  propertyClause,
  propertyParams,
  optionalPropertyParams,
  describeProperty,
  objectTypePhrase,
  describeNestedClue,
  withCompare,
  isSeatPhrase,
  onPhrase,
  SHORT_DIRECTION_LABELS,
  SUPERLATIVE_DIRECTION_LABELS,
} from "./shared.js";
import { DIRECTIONS } from "../../util/geometry.js";

function splitRoomsParts(params, puzzle) {
  return {
    who: targetLabel(puzzle, params.targetId),
    a: targetLabel(puzzle, params.zoneId),
    b: targetLabel(puzzle, params.otherZoneId),
  };
}

function neighbourRoomParts(params) {
  return {
    dir: SUPERLATIVE_DIRECTION_LABELS[params.direction] || params.direction,
    state: params.state === "empty" ? t("è vuota") : t("è occupata"),
  };
}

// «Nella sua stanza ci sono esattamente due uomini che sono accanto a uno scaffale»: how many people (the owner included) of the
// owner's room have a property, optionally only men or only women.
function peopleInOwnRoomSentence(params, puzzle) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const one = count === 1;
  const prop = params.property;
  // a gender in `property` ("un uomo") already says who; it wins over the separate gender filter
  const gender = prop === "male" || prop === "female" ? prop : params.onlyGender;
  const head = one
    ? gender === "male"
      ? t("Nella sua stanza c'è esattamente un uomo")
      : gender === "female"
        ? t("Nella sua stanza c'è esattamente una donna")
        : t("Nella sua stanza c'è esattamente una persona")
    : gender === "male"
      ? t("Nella sua stanza ci sono esattamente {count} uomini", { count })
      : gender === "female"
        ? t("Nella sua stanza ci sono esattamente {count} donne", { count })
        : t("Nella sua stanza ci sono esattamente {count} persone", { count });
  if (!prop || prop === "male" || prop === "female") return `${head}.`;
  if (prop === "custom") {
    const condition = describeNestedClue(params.customClue, puzzle);
    return condition ? t("{head} per cui vale: {condition}.", { head, condition }) : t("{head} che ?.", { head });
  }
  let state;
  if (prop === "seated" || prop === "sittingOn") {
    // the participle agrees with the people it speaks of
    const seated = one ? (gender === "female" ? t("seduta") : t("seduto")) : gender === "female" ? t("sedute") : t("seduti");
    state = prop === "seated" ? seated : onPhrase(params.objectTypeId, seated);
  } else {
    state = describeProperty(params, puzzle);
  }
  return one ? t("{head} che è {state}.", { head, state }) : t("{head} che sono {state}.", { head, state });
}

// «Tutti nella sua stanza erano uomini, lui compreso»: what `allInOwnRoom` says (the state is plural: it speaks of everybody).
function allInOwnRoomSentence(params, puzzle) {
  const prop = params.property;
  const withSelf = params.includeSelf !== false;
  let state;
  if (prop === "custom") {
    const condition = describeNestedClue(params.customClue, puzzle);
    state = condition ? t("persone per cui vale: {condition}", { condition }) : t("persone che ?");
  } else if (prop === "male") state = t("uomini");
  else if (prop === "female") state = t("donne");
  else if (prop === "seated") state = t("seduti");
  else if (prop === "sittingOn") state = onPhrase(params.objectTypeId, t("seduti"));
  else state = describeProperty(params, puzzle);
  return withSelf
    ? t("Tutti nella sua stanza sono {state}, lui/lei compreso.", { state })
    : t("Tutti gli altri nella sua stanza sono {state}.", { state });
}

// «È nella stessa colonna di un televisore che si trova nella sua stanza»: the line (row, column or room) shared with a target.
const LINE_NOUN = () => ({ row: t("riga"), col: t("colonna"), room: t("stanza") });
const isObjectTypeTargets = (targetId) => {
  const ids = Array.isArray(targetId) ? targetId : [targetId];
  return ids.length > 0 && ids.every((id) => typeof id === "string" && id.startsWith("objtype:"));
};
const objectTypesOf = (targetId) => (Array.isArray(targetId) ? targetId : [targetId]).map((id) => id.slice("objtype:".length));
const lineParams = [
  {
    name: "relation",
    kind: "enum",
    values: ["same", "notSame"],
    labels: { same: t("condivide"), notSame: t("non condivide") },
    label: t("Il personaggio"),
    default: "same",
  },
  {
    name: "axis",
    kind: "enum",
    values: ["row", "col", "room", "floor"],
    floorValues: ["floor"], // the floor only on a case with floors
    labels: { row: t("Riga"), col: t("Colonna"), room: t("Stanza"), floor: t("Piano") },
    label: t("In comune"),
  },
  { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") },
  {
    name: "where",
    kind: "enum",
    values: ["anywhere", "ownRoom", "otherRoom"],
    labels: {
      anywhere: t("ovunque sulla mappa"),
      ownRoom: t("che si trova nella sua stanza"),
      otherRoom: t("che si trova in un'altra stanza"),
    },
    label: t("Il bersaglio è..."),
    showIf: { axis: ["row", "col"] },
  },
];
// «condivide la colonna con un masso, ma in un'altra stanza»: the target counted is one in a room other than the person's own
const inOtherRoomSentence = (params, puzzle, negated) => {
  const noun = LINE_NOUN()[params.axis] || "?";
  const target = targetLabel(puzzle, params.targetId);
  if (params.relation === "notSame")
    return negated
      ? t("È sempre nella stessa {noun} di {target} che si trova in un'altra stanza.", { noun, target })
      : t("Non è nella stessa {noun} di {target} che si trova in un'altra stanza.", { noun, target });
  return negated
    ? t("Non è mai nella stessa {noun} di {target} che si trova in un'altra stanza.", { noun, target })
    : t("È nella stessa {noun} di {target} che si trova in un'altra stanza.", { noun, target });
};
const lineSentence = (params, puzzle, negated) => {
  if (params.where === "otherRoom" && (params.axis === "row" || params.axis === "col")) return inOtherRoomSentence(params, puzzle, negated);
  if (params.relation === "notSame") return notLineSentence(params, puzzle, negated);
  if (params.axis === "floor") {
    const v = targetLabel(puzzle, params.targetId);
    return negated ? t("Non è allo stesso piano di {v}.", { v }) : t("È allo stesso piano di {v}.", { v });
  }
  // «Nella sua stanza c'è un tavolo»: the room shared with a type of object
  if (params.axis === "room" && isObjectTypeTargets(params.targetId)) {
    const object = objectTypePhrase(objectTypesOf(params.targetId));
    return negated ? t("Nella sua stanza non c'è {object}.", { object }) : t("Nella sua stanza c'è {object}.", { object });
  }
  const noun = LINE_NOUN()[params.axis] || "?";
  const target = targetLabel(puzzle, params.targetId);
  const inRoom = params.where === "ownRoom" && params.axis !== "room";
  if (negated) {
    return inRoom
      ? t("Non è mai nella stessa {noun} di {target} che si trova nella sua stanza.", { noun, target })
      : t("Non è mai nella stessa {noun} di {target}.", { noun, target });
  }
  return inRoom
    ? t("È nella stessa {noun} di {target} che si trova nella sua stanza.", { noun, target })
    : t("È nella stessa {noun} di {target}.", { noun, target });
};
const notLineSentence = (params, puzzle, negated) => {
  if (params.axis === "floor") {
    const v = targetLabel(puzzle, params.targetId);
    return negated ? t("È sempre allo stesso piano di {v}.", { v }) : t("Non è allo stesso piano di {v}.", { v });
  }
  const noun = LINE_NOUN()[params.axis] || "?";
  const target = targetLabel(puzzle, params.targetId);
  const inRoom = params.where === "ownRoom" && params.axis !== "room";
  if (negated) {
    return inRoom
      ? t("È sempre nella stessa {noun} di {target} che si trova nella sua stanza.", { noun, target })
      : t("È sempre nella stessa {noun} di {target}.", { noun, target });
  }
  return inRoom
    ? t("Non è nella stessa {noun} di {target} che si trova nella sua stanza.", { noun, target })
    : t("Non è nella stessa {noun} di {target}.", { noun, target });
};

const roomList = (ids, puzzle) => {
  const names = ids.map((id) => targetLabel(puzzle, id));
  return names.length ? names.join(", ") : "?";
};

const personNames = (params, puzzle) => {
  const names = (params.personIds || []).map((id) => targetLabel(puzzle, id));
  return names.length ? names.join(", ") : "?";
};

// The sentences of `inOwnRoom` that its internal forms have no words for: «someone» / «only one other» with no property («anyone»).
// Every other choice is said by its internal form (describeClue narrows the clue first): the same words as before the merge.
const saysAnyone = (params) => !params.property && (params.who === "someone" || params.who === "only" || params.who === undefined);
function inOwnRoomSentence(params, puzzle, negated) {
  if (params.who === "only")
    return negated ? t("Non è nella stanza solo con un'altra persona.") : t("È nella stanza solo con un'altra persona.");
  return negated ? t("Nella sua stanza non c'è nessun altro.") : t("Nella sua stanza c'è qualcun altro.");
}

function onlyLineSentence(params, puzzle, negated) {
  const noun = params.axis === "row" ? t("riga") : t("colonna");
  const target = targetLabel(puzzle, params.targetId);
  return negated
    ? t("Non è vero che condivide una {noun} con {target} e che ogni altra {noun} con {target} è vuota.", { noun, target })
    : t("Condivide una {noun} con {target}. Ogni altra {noun} con {target} è vuota.", { noun, target });
}

export const ROOMS_CLUES = {
  // With `relation: "same"` (the default): true when SOME target (of those that count) shares the line with the person.
  // With `relation: "notSame"`: true when SOME target (of those that count) does NOT share it ("a TV that is not in their column");
  // that is not the denial of the first one, which is the clue's own "no" box.
  sharesWith: {
    label: t("Condivide (o non condivide) riga, colonna, stanza o piano con un bersaglio"),
    params: lineParams,
    describe: (params, puzzle) => lineSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => lineSentence(params, puzzle, true),
  },
  // «Condivide una colonna con una botte. Ogni altra colonna con una botte è vuota»: the person is in one of the lines that have a
  // target, and no other line that has one holds anybody.
  onlyLineWith: {
    label: t("Condivide una riga/colonna con un bersaglio e ogni altra riga/colonna con il bersaglio è vuota"),
    params: [
      {
        name: "axis",
        kind: "enum",
        values: ["row", "col"],
        labels: { row: t("Riga"), col: t("Colonna") },
        default: "col",
        label: t("In comune"),
      },
      { name: "targetId", kind: "characterOrObject", set: true, noZone: true, label: t("Bersaglio") },
    ],
    describe: (params, puzzle) => onlyLineSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => onlyLineSentence(params, puzzle, true),
  },
  // «Si trova nella stanza A», «È in una delle stanze A e B», and optionally «…e in tutto ci sono N persone» (N = 1: «c'è solo lui»).
  inRoom: {
    label: t("Si trova nella stanza (una o più; facoltativo: quante persone ci sono)"),
    params: [
      { name: "zoneId", kind: "zone", set: true, label: t("Stanza") },
      ...withCompare({
        name: "count",
        kind: "number",
        min: 1,
        optional: true,
        noSuggest: true, // the suggested clues say only where he is (as before the merge: the count was never suggested)
        label: t("Quante persone in quelle stanze, lui compreso (vuoto = non detto)"),
      }),
    ],
    describe: (params, puzzle) => {
      const rooms = idsOf(params.zoneId);
      if (rooms.length <= 1 && !params.count) return t("Si trova nella stanza {v}.", { v: targetLabel(puzzle, params.zoneId) });
      const names = roomList(rooms, puzzle);
      if (!params.count) return t("È in una delle stanze {names}.", { names });
      if (params.count === 1 && !params._loose) return t("Nelle stanze {names} c'è solo lui.", { names }); // («almeno 1»: with the number)
      return t("Le persone nelle stanze {names} sono {count}, lui compreso.", { names, count: params.count });
    },
    negatedDescribe: (params, puzzle) => {
      const rooms = idsOf(params.zoneId);
      if (rooms.length <= 1 && !params.count) return t("Non si trova nella stanza {v}.", { v: targetLabel(puzzle, params.zoneId) });
      const names = roomList(rooms, puzzle);
      if (!params.count) return t("Non è in nessuna delle stanze {names}.", { names });
      return t("Non è vero che le persone nelle stanze {names} sono {count}, lui compreso.", { names, count: params.count });
    },
  },
  zoneAdjacentTo: {
    label: t("Si trova in una stanza adiacente a"),
    // Target can be a specific room, but also a character/object (or object
    // type) — "adiacente a" then means adjacent to whichever room THEY end
    // up in, resolved dynamically like every other characterOrObject target.
    params: [{ name: "zoneId", kind: "characterOrObject", set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("Si trova in una stanza adiacente a {v}.", { v: targetLabel(puzzle, params.zoneId) }),
  },
  // «È accanto a una stanza vuota»: la sua casella tocca (attraverso il muro) una casella di un'altra stanza in cui non c'è
  // nessuno. Conta la casella, non la stanza: una stanza vuota che confina con la sua ma lontano da lui non basta.
  nextToEmptyRoom: {
    label: t("È accanto a una stanza vuota"),
    params: [],
    describe: () => t("È accanto a una stanza vuota."),
    negatedDescribe: () => t("Non è accanto a nessuna stanza vuota."),
  },
  // «La stanza direttamente a sud della sua era occupata»: le stanze con una casella subito a sud (nord, est, ovest) di una casella
  // della sua. Con più stanze da quella parte, «occupata» = almeno una ha qualcuno, «vuota» = nessuna.
  neighbourRoom: {
    label: t("La stanza direttamente a nord/sud/est/ovest della sua è occupata (o vuota)"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Da che parte") },
      {
        name: "state",
        kind: "enum",
        values: ["occupied", "empty"],
        labels: { occupied: t("è occupata"), empty: t("è vuota") },
        default: "occupied",
        label: t("Com'è"),
      },
    ],
    describe: (params) => t("La stanza direttamente {dir} della sua {state}.", neighbourRoomParts(params)),
    negatedDescribe: (params) => t("Non è vero che la stanza direttamente {dir} della sua {state}.", neighbourRoomParts(params)),
  },
  // «Lei e Kim erano una all'aperto e una al chiuso»: di due persone, una sta in un gruppo di stanze e l'altra nell'altro (non si sa
  // quale delle due dove).
  splitRooms: {
    label: t("Lui/lei e un'altra persona: uno in certe stanze, l'altro in altre"),
    params: [
      { name: "targetId", kind: "character", label: t("L'altra persona") },
      { name: "zoneId", kind: "zone", set: true, label: t("Le stanze di uno") },
      { name: "otherZoneId", kind: "zone", set: true, label: t("Le stanze dell'altro") },
    ],
    describe: (params, puzzle) => t("Fra sé e {who}, uno è in {a} e l'altro in {b}.", splitRoomsParts(params, puzzle)),
    negatedDescribe: (params, puzzle) =>
      t("Non è vero che, fra sé e {who}, uno è in {a} e l'altro in {b}.", splitRoomsParts(params, puzzle)),
  },
  // «È accanto a un'auto vuota»: la sua casella tocca una metà di un'auto e nessuna delle due metà ha qualcuno sopra.
  nextToEmptyCar: {
    label: t("È accanto a un'auto vuota"),
    params: [],
    describe: () => t("È accanto a un'auto vuota."),
    negatedDescribe: () => t("Non è accanto a nessuna auto vuota."),
  },
  onlyPersonNear: {
    label: t("È l'unica persona accanto a"),
    params: [{ name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("È l'unica persona accanto a {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  // Not a real clue type — never offered in any "+ Indizio" dropdown
  // (`internal: true`, checked by characterClueTypeIds/genericClueTypeIds). Registered here only so buildPredicates()'s
  // always-on base-rule entry (predicates.js) has a describe() to show in
  // "Valida soluzione" violation messages, without a whole separate
  // description path just for one hardcoded string.
  victimRoomRule: {
    internal: true,
    scope: "generic",
    label: t("La vittima è sola con l'assassino nella sua stanza"),
    params: [],
    describe: (_params, puzzle) =>
      puzzle?.story === "theft"
        ? t("Chi è stato derubato deve trovarsi in una stanza con esattamente un'altra persona: chi ha preso tutto.")
        : t("La vittima deve trovarsi in una stanza con esattamente un'altra persona: l'assassino."),
  },
  // Built-in rule of the maps with seals, like victimRoomRule: not offered anywhere, it only has a text for messages.
  sealRule: {
    internal: true,
    scope: "generic",
    label: t("Sigilli: Anubi vuole la solitudine, Ra la compagnia"),
    params: [],
    describe: () => t("Chi sta sul sigillo di Anubi è solo nella sua stanza; chi sta sul sigillo di Ra non è solo."),
  },
  // «Nella sua stanza…»: who else is in the owner's room. One type for all the ways of saying it; each choice is narrowed to the
  // internal form that has its sentence and its builder (clueUpgrade.js narrowClue).
  inOwnRoom: {
    label: t("Nella sua stanza..."),
    params: [
      {
        name: "who",
        kind: "enum",
        values: ["someone", "nobody", "count", "only", "all"],
        labels: {
          someone: t("c'è almeno un'altra persona che è..."),
          nobody: t("non c'è nessun altro"),
          count: t("ci sono esattamente N persone (lui/lei compreso) che sono..."),
          only: t("c'è solo un'altra persona, che è..."),
          all: t("tutti sono..."),
        },
        default: "someone",
        label: t("Nella sua stanza"),
      },
      {
        name: "zoneId",
        kind: "zone",
        optional: true,
        set: true,
        label: t("Stanza specifica (vuoto = quella in cui si trova)"),
        showIf: { who: ["nobody"] },
      },
      ...withCompare({ name: "count", kind: "number", min: 1, default: 1, label: t("Quante persone"), showIf: { who: ["count"] } }),
      { ...optionalPropertyParams[0], default: "", showIf: { who: ["someone", "count", "only", "all"] } },
      ...optionalPropertyParams.slice(1),
      { name: "includeSelf", kind: "flag", default: true, label: t("Compreso lui/lei"), showIf: { who: ["all"] } },
    ],
    ownSentence: saysAnyone, // otherwise the internal form speaks (describeClue)
    describe: (params, puzzle) => inOwnRoomSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => inOwnRoomSentence(params, puzzle, true),
  },
  aloneWithPerson: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("È nella stanza solo con (un personaggio)"),
    params: [{ name: "targetId", kind: "character", set: true, label: t("Personaggio") }],
    describe: (params, puzzle) => t("È nella stanza solo con {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  aloneWithPersonProperty: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("È nella stanza solo con qualcuno che è..."),
    params: propertyParams,
    describe: (params, puzzle) => t("È nella stanza solo con qualcuno{v}.", { v: propertyClause(params, puzzle, "che è") }),
  },
  // «È l'unica persona seduta su una sedia»: the owner has the property and nobody else on the whole map does.
  onlyOneWithProperty: {
    label: t("È l'unica persona che..."),
    params: propertyParams,
    describe: (params, puzzle) => {
      switch (params.property) {
        case "male":
          return t("È l'unico uomo.");
        case "female":
          return t("È l'unica donna.");
        case "seated":
          return t("È l'unica persona seduta.");
        case "standing":
          return t("È l'unica persona in piedi.");
        case "sittingOn":
          return isSeatPhrase(params.objectTypeId)
            ? t("È l'unica persona seduta su {object}.", { object: objectTypePhrase(params.objectTypeId) })
            : t("È l'unica persona su {object}.", { object: objectTypePhrase(params.objectTypeId) });
        case "adjacentTo":
          return t("È l'unica persona accanto a {target}.", { target: targetLabel(puzzle, params.targetId) });
        case "custom": {
          const nested = describeNestedClue(params.customClue, puzzle);
          return nested ? t("È l'unica persona per cui vale: {condition}.", { condition: nested }) : t("È l'unica persona che ?.");
        }
        case "several":
          return t("È l'unica persona che è {property}.", { property: describeProperty(params, puzzle) });
        default:
          return t("È l'unica persona che ?.");
      }
    },
  },
  aloneInRoom: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("È l'unica persona nella stanza"),
    params: [{ name: "zoneId", kind: "zone", optional: true, set: true, label: t("Stanza specifica (vuoto = quella in cui si trova)") }],
    describe: (params, puzzle) =>
      params.zoneId
        ? t("È l'unica persona nella stanza {v}.", { v: targetLabel(puzzle, params.zoneId) })
        : t("È l'unica persona nella stanza in cui si trova."),
  },
  // «Nella sua stanza solo queste persone possono starci»: whoever else is in the owner's room is in the set (nobody is required to be).
  onlyTheseInRoom: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("Nella sua stanza possono starci solo queste persone"),
    params: [
      {
        name: "personIds",
        kind: "characterOrObjectMulti",
        onlyCharacters: true,
        label: t("Persone (Ctrl/Cmd-click per sceglierne più di una)"),
      },
    ],
    describe: (params, puzzle) => t("Nella sua stanza non c'è nessuno, a parte {names}.", { names: personNames(params, puzzle) }),
    negatedDescribe: (params, puzzle) => t("Nella sua stanza c'è qualcuno che non è fra {names}.", { names: personNames(params, puzzle) }),
  },
  // «Nella sua stanza ci sono esattamente due uomini accanto a uno scaffale»: counted among everybody in the room, the owner too.
  peopleInOwnRoom: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("Nella sua stanza ci sono esattamente N persone..."),
    params: [
      { name: "count", kind: "number", min: 1, default: 1, label: t("Quante persone") },
      {
        name: "onlyGender",
        kind: "enum",
        values: ["", "male", "female"],
        labels: { "": t("chiunque"), male: t("solo uomini"), female: t("solo donne") },
        label: t("Genere"),
      },
      ...optionalPropertyParams,
    ],
    describe: (params, puzzle) => peopleInOwnRoomSentence(params, puzzle),
  },
  // «Tutti nella sua stanza erano seduti, lui compreso»: everybody in the owner's room has the property (the owner too, if ticked).
  allInOwnRoom: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("Tutti nella sua stanza sono..."),
    params: [...propertyParams, { name: "includeSelf", kind: "flag", default: true, label: t("Compreso lui/lei") }],
    describe: (params, puzzle) => allInOwnRoomSentence(params, puzzle),
  },
  someoneInRoomWithProperty: {
    internal: true, // a form of `inOwnRoom` (clueUpgrade.js): its sentence and its builder
    label: t("Qualcun altro nella sua stanza è..."),
    params: propertyParams,
    describe: (params, puzzle) => t("Qualcun altro nella sua stanza{v}.", { v: propertyClause(params, puzzle, "è") }),
    negatedDescribe: (params, puzzle) => t("Nessun altro nella sua stanza{v}.", { v: propertyClause(params, puzzle, "è") }),
  },
};
