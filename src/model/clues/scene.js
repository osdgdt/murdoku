import { t } from "../../i18n/i18n.js";
import {
  targetLabel,
  joinAnd,
  axisNoun,
  describeProperty,
  describeNestedClue,
  propertyParams,
  optionalPropertyParams,
  objectTypePhrase,
  lowerFirst,
  withCompare,
  isSeatPhrase,
  onPhrase,
} from "./shared.js";
import { isIdSet, idsOf } from "../targetSets.js";

// «Una persona fra A o B è nella stessa stanza di una fra C o D»: the two sides of a clue about a PAIR of people, each one a person
// or a set (any of them). A side that is a set is said as «una persona fra …».
const pairSide = (puzzle, id, first) => {
  const v = targetLabel(puzzle, id);
  if (!isIdSet(id)) return v;
  return first ? t("Una persona fra {v}", { v }) : t("una fra {v}", { v });
};
const notTrue = (sentence) => `${t("Non è vero che {text}", { text: lowerFirst(sentence.replace(/\.\s*$/, "")) })}.`;

// "No one [who is X] is in the room Z" and its negation ("Someone ..."), for noOneWithProperty.
function noOneWithPropertySentence(params, puzzle, negated) {
  const where = params.zoneId ? t(" nella stanza {zone}", { zone: targetLabel(puzzle, params.zoneId) }) : t(" sulla mappa");
  const gender = params.property === "male" || params.property === "female" ? params.property : params.onlyGender;
  const who = negated
    ? gender === "male"
      ? t("Un uomo")
      : gender === "female"
        ? t("Una donna")
        : t("Qualcuno")
    : gender === "male"
      ? t("Nessun uomo")
      : gender === "female"
        ? t("Nessuna donna")
        : t("Nessuno");
  if (params.property === "custom") {
    const nested = describeNestedClue(params.customClue, puzzle);
    if (nested) return t("{who}{where} verifica: {nested}.", { who, where, nested });
  }
  // The property is the gender itself, or not chosen yet: nothing more to say about the person.
  if (params.property === "male" || params.property === "female" || !params.property) return t("{who} si trova{where}.", { who, where });
  return t("{who} che è {v} si trova{where}.", { who, v: describeProperty(params, puzzle), where });
}

// «Nessuno si trova nella stanza X» / «Esattamente 2 persone si trovano nella riga 3» and their negations.
function peopleInSentence(params, puzzle, negated) {
  const count = Number.isFinite(params.count) ? params.count : 0;
  const room = params.axis !== "row" && params.axis !== "col";
  const v = room ? targetLabel(puzzle, params.zoneId) : "";
  const axis = room ? "" : axisNoun(params.axis);
  const index = params.index;
  if (room && Array.isArray(params.zoneId)) {
    // several rooms: the people in ALL of them are counted together
    const rooms = joinAnd(params.zoneId.map((id) => targetLabel(puzzle, id)));
    if (count === 0)
      return negated ? t("Qualcuno si trova nelle stanze {rooms}.", { rooms }) : t("Nessuno si trova nelle stanze {rooms}.", { rooms });
    if (negated) return t("Non è vero che esattamente {count} persone si trovano, in tutto, nelle stanze {rooms}.", { count, rooms });
    if (count === 1) return t("Esattamente una persona si trova in una delle stanze {rooms}.", { rooms });
    return t("Esattamente {count} persone si trovano, in tutto, nelle stanze {rooms}.", { count, rooms });
  }
  if (count === 0) {
    if (negated)
      return room ? t("Qualcuno si trova nella stanza {v}.", { v }) : t("Qualcuno si trova nella {axis} {index}.", { axis, index });
    return room ? t("Nessuno si trova nella stanza {v}.", { v }) : t("Nessuno si trova nella {axis} {index}.", { axis, index });
  }
  if (negated) {
    return room
      ? t("Non è vero che esattamente {count} persone si trovano nella stanza {v}.", { count, v })
      : t("Non è vero che esattamente {count} persone si trovano nella {axis} {index}.", { count, axis, index });
  }
  if (count === 1) {
    return room
      ? t("Esattamente una persona si trova nella stanza {v}.", { v })
      : t("Esattamente una persona si trova nella {axis} {index}.", { axis, index });
  }
  return room
    ? t("Esattamente {count} persone si trovano nella stanza {v}.", { count, v })
    : t("Esattamente {count} persone si trovano nella {axis} {index}.", { count, axis, index });
}

// "Exactly 2 people are next to a table" (+ ", always the same one" when they must all be at the same target) and its negation.
function carNeighboursSentence(params, puzzle, negated) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const what = params.property
    ? lowerFirst(exactlyNWithPropertySentence({ ...params, count }, puzzle).replace(/\.$/, ""))
    : count === 1
      ? t("esattamente una persona")
      : t("esattamente {count} persone", { count });
  return negated
    ? t("Non è vero che è in un'auto con accanto: {what}.", { what })
    : t("È in un'auto. Accanto a quell'auto: {what}.", { what });
}

function peopleNearSentence(params, puzzle, negated) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const v = targetLabel(puzzle, params.targetId);
  if (count === 0) return negated ? t("Qualcuno è accanto a {v}.", { v }) : t("Nessuno è accanto a {v}.", { v });
  const same = params.together === "same" && count > 1;
  if (negated) {
    return same
      ? t("Non ci sono esattamente {count} persone accanto a {v}, sempre lo stesso.", { count, v })
      : count === 1
        ? t("Non c'è esattamente una persona accanto a {v}.", { v })
        : t("Non ci sono esattamente {count} persone accanto a {v}.", { count, v });
  }
  if (count === 1) return t("Esattamente una persona è accanto a {v}.", { v });
  return same
    ? t("Esattamente {count} persone sono accanto a {v}, sempre lo stesso.", { count, v })
    : t("Esattamente {count} persone sono accanto a {v}.", { count, v });
}

// «Esattamente 2 persone sono sedute su una sedia» (also «un uomo», «2 donne», «accanto a…» or any other condition).
// «In tutto 2 persone sono sedute su un tappeto, ma lui/lei non è tra queste» (one: «…, ma non è lui/lei»)
function countAndSelfSentence(params, puzzle, negated) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const base = lowerFirst(exactlyNWithPropertySentence(params, puzzle).replace(/\.$/, "")).replace(/^esattamente\s+/i, "");
  const one = count === 1;
  const self =
    params.self === "in"
      ? one
        ? t("ed è lui/lei")
        : t("e lui/lei è tra queste")
      : one
        ? t("ma non è lui/lei")
        : t("ma lui/lei non è tra queste");
  return negated ? t("Non è vero che in tutto {base}, {self}.", { base, self }) : t("In tutto {base}, {self}.", { base, self });
}

function exactlyNWithPropertySentence(params, puzzle) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const one = count === 1;
  switch (params.property) {
    case "male":
      return one ? t("Esattamente un uomo.") : t("Esattamente {count} uomini.", { count });
    case "female":
      return one ? t("Esattamente una donna.") : t("Esattamente {count} donne.", { count });
    case "seated":
      return one ? t("Esattamente una persona è seduta.") : t("Esattamente {count} persone sono sedute.", { count });
    case "standing":
      return one ? t("Esattamente una persona è in piedi.") : t("Esattamente {count} persone sono in piedi.", { count });
    case "sittingOn": {
      const object = objectTypePhrase(params.objectTypeId);
      if (!isSeatPhrase(params.objectTypeId))
        return one
          ? t("Esattamente una persona è su {object}.", { object })
          : t("Esattamente {count} persone sono su {object}.", { count, object });
      return one
        ? t("Esattamente una persona è seduta su {object}.", { object })
        : t("Esattamente {count} persone sono sedute su {object}.", { count, object });
    }
    case "adjacentTo": {
      const target = targetLabel(puzzle, params.targetId);
      return one
        ? t("Esattamente una persona è accanto a {target}.", { target })
        : t("Esattamente {count} persone sono accanto a {target}.", { count, target });
    }
    case "several": {
      const property = describeProperty(params, puzzle);
      return one
        ? t("Esattamente una persona è {property}.", { property })
        : t("Esattamente {count} persone sono {property}.", { count, property });
    }
    case "custom": {
      const condition = describeNestedClue(params.customClue, puzzle);
      if (!condition) return one ? t("Esattamente una persona che ?.") : t("Esattamente {count} persone che ?.", { count });
      return one
        ? t("Esattamente una persona per cui vale: {condition}.", { condition })
        : t("Esattamente {count} persone per cui vale: {condition}.", { count, condition });
    }
    default:
      return one ? t("Esattamente una persona che ?.") : t("Esattamente {count} persone che ?.", { count });
  }
}

// «Esattamente 2 persone sedute si trovano nella riga 3», «Nessun uomo si trova nella colonna 2»: what `peopleCount` says itself,
// for the choices that no internal form has (a property in a row or a column, or in rooms with N ≥ 1).
// The people counted by «Quante persone…» and «In ogni stanza…»: «Esattamente due donne», «Nessuno seduto su una sedia», «Esattamente
// una persona che è accanto a…» (`someone`: «Nessuno…» denied, said «Qualcuno…»).
function peopleSubject(params, puzzle, count, someone) {
  const prop = params.property;
  const one = count === 1;
  let subject;
  if (prop === "male")
    subject =
      count === 0
        ? someone
          ? t("Un uomo")
          : t("Nessun uomo")
        : one
          ? t("Esattamente un uomo")
          : t("Esattamente {count} uomini", { count });
  else if (prop === "female")
    subject =
      count === 0
        ? someone
          ? t("Una donna")
          : t("Nessuna donna")
        : one
          ? t("Esattamente una donna")
          : t("Esattamente {count} donne", { count });
  else {
    const head =
      count === 0
        ? someone
          ? t("Qualcuno")
          : t("Nessuno")
        : one
          ? t("Esattamente una persona")
          : t("Esattamente {count} persone", { count });
    if (!prop) subject = head;
    else if (prop === "custom") {
      const condition = describeNestedClue(params.customClue, puzzle);
      subject = condition ? t("{head} per cui vale «{condition}»", { head, condition }) : t("{head} che ?", { head });
    } else if (prop === "seated" || prop === "sittingOn") {
      const seated = count > 1 ? t("sedute") : count === 0 ? t("seduto") : t("seduta"); // «nessuno / qualcuno seduto»
      const state = prop === "seated" ? seated : onPhrase(params.objectTypeId, seated);
      subject = t("{head} {state}", { head, state });
    } else {
      const state = describeProperty(params, puzzle);
      subject = count > 1 ? t("{head} che sono {state}", { head, state }) : t("{head} che è {state}", { head, state });
    }
  }
  return subject;
}

function peopleCountSentence(params, puzzle, negated) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const axis = params.axis || "room"; // the default choice
  const rooms = idsOf(params.zoneId);
  const where =
    axis === "room"
      ? rooms.length > 1
        ? t("nelle stanze {rooms}", { rooms: joinAnd(rooms.map((id) => targetLabel(puzzle, id))) })
        : t("nella stanza {v}", { v: targetLabel(puzzle, params.zoneId) })
      : axis === "row" || axis === "col"
        ? t("nella {axis} {index}", { axis: axisNoun(axis), index: params.index })
        : t("sulla mappa");
  const someone = negated && count === 0; // «Nessuno…» denied: «Qualcuno…»
  const subject = peopleSubject(params, puzzle, count, someone);
  const sentence =
    count > 1 ? t("{subject} si trovano {where}.", { subject, where }) : t("{subject} si trova {where}.", { subject, where });
  return negated && !someone ? notTrue(sentence) : sentence;
}

// «In ogni stanza c'è esattamente una persona seduta su un tappeto», «In ognuna delle stanze A e B ci sono esattamente 2 donne»,
// «In nessuna stanza c'è qualcuno accanto a una finestra» (N = 0).
function peoplePerRoomSentence(params, puzzle, negated) {
  const count = Number.isFinite(params.count) ? params.count : 1;
  const chosen = Array.isArray(params.zoneIds) ? params.zoneIds : [];
  const rooms = joinAnd(chosen.map((id) => targetLabel(puzzle, id)));
  let sentence;
  if (chosen.length === 1) {
    const where = t("Nella stanza {v}", { v: rooms });
    const subject = lowerFirst(peopleSubject(params, puzzle, count, false));
    sentence =
      count === 0
        ? t("{where} non c'è {subject}.", { where, subject })
        : count > 1
          ? t("{where} ci sono {subject}.", { where, subject })
          : t("{where} c'è {subject}.", { where, subject });
  } else if (count === 0) {
    const subject = lowerFirst(peopleSubject(params, puzzle, 0, true));
    const where = chosen.length ? t("In nessuna delle stanze {rooms}", { rooms }) : t("In nessuna stanza");
    sentence = t("{where} c'è {subject}.", { where, subject });
  } else {
    const subject = lowerFirst(peopleSubject(params, puzzle, count, false));
    const where = chosen.length ? t("In ognuna delle stanze {rooms}", { rooms }) : t("In ogni stanza");
    sentence = count > 1 ? t("{where} ci sono {subject}.", { where, subject }) : t("{where} c'è {subject}.", { where, subject });
  }
  return negated ? notTrue(sentence) : sentence;
}

// «Anna, Bruno e Carla erano nelle righe 1, 3 e 5 (ma non si sa chi dove)»: a group of people spread over a group of places.
const LINE_NUMBERS = Array.from({ length: 16 }, (_, i) => String(i + 1));
function peopleAmongSentence(params, puzzle, negated) {
  const ids = Array.isArray(params.personIds) ? params.personIds : [];
  const names = ids.length ? joinAnd(ids.map((id) => targetLabel(puzzle, id))) : "?";
  let where;
  if (params.axis === "room") {
    const rooms = idsOf(params.zoneId).map((id) => targetLabel(puzzle, id));
    where = rooms.length ? t("nelle stanze {list}", { list: joinAnd(rooms) }) : t("nelle stanze ?");
  } else {
    const numbers = (Array.isArray(params.lineNumbers) ? params.lineNumbers : []).map(Number).sort((a, b) => a - b);
    const list = numbers.length ? joinAnd(numbers.map(String)) : "?";
    where = params.axis === "col" ? t("nelle colonne {list}", { list }) : t("nelle righe {list}", { list });
  }
  return negated
    ? t("Non è vero che {names} si trovano {where} (senza sapere chi dove).", { names, where })
    : t("{names} si trovano {where} (senza sapere chi dove).", { names, where });
}

export const SCENE_CLUES = {
  // --- Generic clues: puzzle-wide scene facts, not owned by a character ---
  // «Nessuno / esattamente N persone si trovano in una stanza, riga o colonna» (N = 0: nessuno).
  // «Quante persone…»: exactly N people (0 = nobody) anywhere, in some rooms, in a row or in a column, optionally only the ones that
  // have a property. Each choice an internal form has is narrowed to it (clueUpgrade.js narrowClue); the rest has its own builder.
  peopleCount: {
    scope: "generic",
    label: t("Quante persone ci sono (ovunque, in una stanza, riga o colonna)..."),
    params: [
      ...withCompare({ name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone (0 = nessuno)") }),
      {
        name: "axis",
        kind: "enum",
        values: ["anywhere", "room", "row", "col"],
        labels: { anywhere: t("Ovunque"), room: t("Stanza"), row: t("Riga"), col: t("Colonna") },
        default: "room", // as the old «Quante persone ci sono in una stanza…»: anywhere is for counting the people with a property
        label: t("Dove"),
      },
      { name: "zoneId", kind: "zone", set: true, label: t("Stanza"), showIf: { axis: ["room"] } },
      { name: "index", kind: "number", min: 1, label: t("Numero (1 = la prima)"), showIf: { axis: ["row", "col"] } },
      { ...optionalPropertyParams[0], default: "" }, // «chiunque»: everybody counts
      ...optionalPropertyParams.slice(1),
    ],
    describe: (params, puzzle) => peopleCountSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => peopleCountSentence(params, puzzle, true),
  },
  // «Queste persone stavano in queste righe/colonne/stanze, ma non si sa come sono distribuite»: each of them is in one of the places and
  // every place has one of them.
  peopleAmong: {
    scope: "generic",
    label: t("Queste persone stanno in queste righe/colonne/stanze (non si sa chi dove)"),
    params: [
      {
        name: "personIds",
        kind: "characterOrObjectMulti",
        onlyCharacters: true,
        label: t("Persone (Ctrl/Cmd-click per sceglierne più di una)"),
      },
      {
        name: "axis",
        kind: "enum",
        values: ["row", "col", "room"],
        labels: { row: t("Righe"), col: t("Colonne"), room: t("Stanze") },
        default: "row",
        label: t("Dove"),
      },
      { name: "zoneId", kind: "zone", set: true, label: t("Stanze"), showIf: { axis: ["room"] } },
      {
        name: "lineNumbers",
        kind: "enum",
        multi: true,
        values: LINE_NUMBERS,
        labels: Object.fromEntries(LINE_NUMBERS.map((n) => [n, n])),
        label: t("Numeri (1 = la prima)"),
        showIf: { axis: ["row", "col"] },
      },
    ],
    describe: (params, puzzle) => peopleAmongSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => peopleAmongSentence(params, puzzle, true),
  },
  peopleIn: {
    scope: "generic",
    internal: true, // a form of `peopleCount` (clueUpgrade.js): its sentence and its builder
    label: t("Quante persone ci sono in una stanza, riga o colonna"),
    params: [
      {
        name: "axis",
        kind: "enum",
        values: ["room", "row", "col"],
        labels: { room: t("Stanza"), row: t("Riga"), col: t("Colonna") },
        label: t("Dove"),
      },
      { name: "zoneId", kind: "zone", set: true, label: t("Stanza"), showIf: { axis: ["room"] } },
      { name: "index", kind: "number", min: 1, label: t("Numero (1 = la prima)"), showIf: { axis: ["row", "col"] } },
      { name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone (0 = nessuno)") },
    ],
    describe: (params, puzzle) => peopleInSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => peopleInSentence(params, puzzle, true),
  },
  // «Due persone erano accanto a un tavolo»: any number of people (not just one), next to ANY of the targets, or always next to
  // the same one (`together: "same"`: one of the tables has exactly that many people around it).
  // «Era in una diligenza, accanto a cui c'era esattamente un fuorilegge»: the owner stands on a car and, around THAT car (both
  // halves), exactly N people (optionally with a property) stand, the owner and whoever is on the car itself not counted.
  carNeighbours: {
    label: t("È in un'auto, e accanto a quell'auto ci sono esattamente N persone"),
    params: [
      ...withCompare({ name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone (0 = nessuno)") }),
      ...optionalPropertyParams,
    ],
    describe: (params, puzzle) => carNeighboursSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => carNeighboursSentence(params, puzzle, true),
  },
  peopleNear: {
    scope: "generic",
    label: t("Esattamente N persone sono accanto a"),
    params: [
      ...withCompare({ name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone (0 = nessuno)") }),
      { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") },
      {
        name: "together",
        kind: "enum",
        values: ["any", "same"],
        labels: { any: t("uno qualsiasi, anche diversi"), same: t("lo stesso") },
        label: t("Accanto a"),
      },
    ],
    describe: (params, puzzle) => peopleNearSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => peopleNearSentence(params, puzzle, true),
  },
  // «C'era almeno una persona accanto a ciascun tipo di oggetto»: every type of object on the map (animals too, doors and
  // windows excluded) has somebody next to at least one of its pieces.
  exactlyNWithProperty: {
    scope: "generic",
    internal: true, // a form of `peopleCount` (clueUpgrade.js): its sentence and its builder
    label: t("Esattamente N persone hanno questa proprietà..."),
    params: [{ name: "count", kind: "number", min: 1, label: t("Quante persone") }, ...propertyParams],
    describe: (params, puzzle) => exactlyNWithPropertySentence(params, puzzle),
  },
  everyObjectTypeNear: {
    scope: "generic",
    label: t("Qualcuno è accanto a ogni tipo di oggetto"),
    params: [],
    describe: () => t("C'è almeno una persona accanto a ciascun tipo di oggetto."),
    negatedDescribe: () => t("C'è un tipo di oggetto senza nessuno accanto."),
  },
  sameRoomTogether: {
    scope: "generic",
    label: t("Due bersagli si trovano nella stessa stanza"),
    params: [
      { name: "targetAId", kind: "character", set: true, label: t("Personaggio A") },
      { name: "targetBId", kind: "character", set: true, label: t("Personaggio B") },
    ],
    describe: (params, puzzle) =>
      isIdSet(params.targetAId) || isIdSet(params.targetBId)
        ? t("{a} è nella stessa stanza di {b}.", {
            a: pairSide(puzzle, params.targetAId, true),
            b: pairSide(puzzle, params.targetBId, false),
          })
        : t("{v} e {v2} si trovano nella stessa stanza.", {
            v: targetLabel(puzzle, params.targetAId),
            v2: targetLabel(puzzle, params.targetBId),
          }),
    negatedDescribe: (params, puzzle) =>
      isIdSet(params.targetAId) || isIdSet(params.targetBId)
        ? notTrue(
            t("{a} è nella stessa stanza di {b}.", {
              a: pairSide(puzzle, params.targetAId, true),
              b: pairSide(puzzle, params.targetBId, false),
            })
          )
        : t("{v} e {v2} non si trovano nella stessa stanza.", {
            v: targetLabel(puzzle, params.targetAId),
            v2: targetLabel(puzzle, params.targetBId),
          }),
  },
  roomsWithStateCount: {
    scope: "generic",
    label: t("N stanze sono piene/vuote"),
    params: [
      ...withCompare({ name: "count", kind: "number", min: 0, label: t("Numero di stanze") }),
      {
        name: "state",
        kind: "enum",
        values: ["empty", "occupied"],
        labels: { empty: t("vuote"), occupied: t("piene (almeno una persona)") },
        label: t("Stato"),
      },
      // «fra queste stanze»: the count is taken among them only (none chosen: every room of the map)
      {
        name: "zoneIds",
        kind: "characterOrObjectMulti",
        onlyZones: true,
        optional: true,
        label: t("Solo fra queste stanze (vuoto = tutte)"),
      },
    ],
    describe: (params, puzzle) => {
      const count = params.count;
      if (Array.isArray(params.zoneIds) && params.zoneIds.length > 0) {
        const rooms = joinAnd(params.zoneIds.map((id) => targetLabel(puzzle, id)));
        if (params.state === "empty") {
          return count === 1
            ? t("Esattamente {count} stanza fra {rooms} è vuota.", { count, rooms })
            : t("Esattamente {count} stanze fra {rooms} sono vuote.", { count, rooms });
        }
        return count === 1
          ? t("Esattamente {count} stanza fra {rooms} è piena.", { count, rooms })
          : t("Esattamente {count} stanze fra {rooms} sono piene.", { count, rooms });
      }
      if (params.state === "empty") {
        return count === 1 ? t("Esattamente {count} stanza è vuota.", { count }) : t("Esattamente {count} stanze sono vuote.", { count });
      }
      return count === 1 ? t("Esattamente {count} stanza è piena.", { count }) : t("Esattamente {count} stanze sono piene.", { count });
    },
  },
  // «In tutto 2 persone erano su un tappeto, ma lui non era tra queste»: un indizio della scheda di una persona che conta chi ha una
  // proprietà su tutta la mappa e dice se lei è fra loro (non un uomo / una donna: lì lo dice già chi è).
  countAndSelf: {
    label: t("In tutto N persone sono… (e lui/lei è o non è tra queste)"),
    params: [
      ...withCompare({ name: "count", kind: "number", min: 1, default: 1, label: t("Quante persone") }),
      { ...propertyParams[0], values: propertyParams[0].values.filter((v) => v !== "male" && v !== "female") },
      ...propertyParams.slice(1),
      {
        name: "self",
        kind: "enum",
        values: ["out", "in"],
        labels: { out: t("lui/lei non è tra queste"), in: t("lui/lei è tra queste") },
        default: "out",
        label: t("E lui/lei"),
      },
    ],
    describe: (params, puzzle) => countAndSelfSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => countAndSelfSentence(params, puzzle, true),
  },
  // «In queste stanze c'era un numero diverso di persone»: fra le stanze scelte (almeno due) non ce ne sono due con lo stesso numero
  // di persone (anche zero: una sola di loro può essere vuota). Oppure «lo stesso numero di persone»: tutte quante ne hanno uguale.
  differentPeopleCounts: {
    scope: "generic",
    label: t("In queste stanze c'è un numero diverso di persone"),
    params: [
      { name: "zoneId", kind: "zone", set: true, minIds: 2, label: t("Stanze (almeno due)") },
      {
        name: "mode",
        kind: "enum",
        values: ["different", "same"],
        labels: { different: t("un numero diverso in ognuna"), same: t("lo stesso numero in tutte") },
        default: "different",
        label: t("Quante persone"),
      },
    ],
    describe: (params, puzzle) => {
      const rooms = joinAnd(idsOf(params.zoneId).map((id) => targetLabel(puzzle, id)));
      return params.mode === "same"
        ? t("Nelle stanze {rooms} c'è lo stesso numero di persone.", { rooms })
        : t("Nelle stanze {rooms} c'è un numero diverso di persone.", { rooms });
    },
  },
  // «C'era esattamente una persona su un tappeto in ogni stanza»: the same count in every room (or in each of the chosen ones),
  // optionally only of the people that have a property.
  peoplePerRoom: {
    scope: "generic",
    label: t("In ogni stanza ci sono N persone (che sono...)"),
    params: [
      ...withCompare({ name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone per stanza (0 = nessuno)") }),
      { ...optionalPropertyParams[0], default: "" }, // «chiunque»: everybody counts
      ...optionalPropertyParams.slice(1),
      {
        name: "zoneIds",
        kind: "characterOrObjectMulti",
        onlyZones: true,
        optional: true,
        label: t("Solo in queste stanze (vuoto = ogni stanza)"),
      },
    ],
    describe: (params, puzzle) => peoplePerRoomSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => peoplePerRoomSentence(params, puzzle, true),
  },
  emptyRoomsSameSize: {
    scope: "generic",
    label: t("N stanze sono vuote, con lo stesso numero di caselle"),
    params: [...withCompare({ name: "count", kind: "number", min: 0, label: t("Numero di stanze vuote") })],
    describe: (params) => {
      const count = params.count;
      if (count === 1) return t("Esattamente {count} stanza è vuota.", { count });
      return t("Esattamente {count} stanze sono vuote, e hanno tutte lo stesso numero di caselle.", { count });
    },
  },
  sameRoomSizeAs: {
    scope: "generic",
    label: t("Le stanze di due bersagli hanno lo stesso numero di caselle"),
    params: [
      { name: "targetAId", kind: "character", set: true, label: t("Personaggio A") },
      { name: "targetBId", kind: "character", set: true, label: t("Personaggio B") },
    ],
    describe: (params, puzzle) =>
      isIdSet(params.targetAId) || isIdSet(params.targetBId)
        ? t("La stanza di {a} ha lo stesso numero di caselle di quella di {b}.", {
            a: pairSide(puzzle, params.targetAId, false),
            b: pairSide(puzzle, params.targetBId, false),
          })
        : t("Le stanze di {v} e {v2} hanno lo stesso numero di caselle.", {
            v: targetLabel(puzzle, params.targetAId),
            v2: targetLabel(puzzle, params.targetBId),
          }),
    negatedDescribe: (params, puzzle) =>
      isIdSet(params.targetAId) || isIdSet(params.targetBId)
        ? notTrue(
            t("La stanza di {a} ha lo stesso numero di caselle di quella di {b}.", {
              a: pairSide(puzzle, params.targetAId, false),
              b: pairSide(puzzle, params.targetBId, false),
            })
          )
        : t("Le stanze di {v} e {v2} non hanno lo stesso numero di caselle.", {
            v: targetLabel(puzzle, params.targetAId),
            v2: targetLabel(puzzle, params.targetBId),
          }),
  },
  noOneWithProperty: {
    scope: "generic",
    internal: true, // a form of `peopleCount` (clueUpgrade.js): its sentence and its builder
    label: t("Nessuno è... (ovunque, o in una stanza specifica)"),
    params: [
      { name: "zoneId", kind: "zone", optional: true, set: true, label: t("Solo in questa stanza (vuoto = ovunque)") },
      {
        name: "onlyGender",
        kind: "enum",
        values: ["", "male", "female"],
        labels: { "": t("chiunque"), male: t("solo uomini"), female: t("solo donne") },
        label: t("Genere"),
      },
      ...propertyParams,
    ],
    // A gender in `property` ("un uomo"/"una donna") already says who; the separate gender
    // filter would repeat it ("nessuna donna che è un uomo"), so `property` wins.
    describe: (params, puzzle) => noOneWithPropertySentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => noOneWithPropertySentence(params, puzzle, true),
  },
};
