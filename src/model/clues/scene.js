import { t } from "../../i18n/i18n.js";
import {
  targetLabel,
  joinAnd,
  axisNoun,
  describeProperty,
  describeNestedClue,
  propertyParams,
  objectTypePhrase,
  lowerFirst,
} from "./shared.js";
import { isIdSet } from "../targetSets.js";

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

export const SCENE_CLUES = {
  // --- Generic clues: puzzle-wide scene facts, not owned by a character ---
  // «Nessuno / esattamente N persone si trovano in una stanza, riga o colonna» (N = 0: nessuno).
  peopleIn: {
    scope: "generic",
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
  peopleNear: {
    scope: "generic",
    label: t("Esattamente N persone sono accanto a"),
    params: [
      { name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone (0 = nessuno)") },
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
      { name: "count", kind: "number", min: 0, label: t("Numero di stanze") },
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
  emptyRoomsSameSize: {
    scope: "generic",
    label: t("N stanze sono vuote, con lo stesso numero di caselle"),
    params: [{ name: "count", kind: "number", min: 0, label: t("Numero di stanze vuote") }],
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
