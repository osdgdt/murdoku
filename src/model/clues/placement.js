import { t } from "../../i18n/i18n.js";
import {
  targetLabel,
  axisNoun,
  distancePhrase,
  objectTypePhrase,
  STANDABLE_TYPE_IDS,
  OBJECT_TYPE_LABELS,
  SHORT_DIRECTION_LABELS,
  SUPERLATIVE_DIRECTION_LABELS,
  describeProperty,
  describeNestedClue,
  optionalPropertyParams,
  propertyAfterSomeone,
} from "./shared.js";
import { isObjectTypeMount, carPartOf } from "../icons.js";
import { DIRECTIONS, DIRECTION_LABELS } from "../../util/geometry.js";

// Who "the westernmost ..." is about, with the right article and agreement: "l'uomo", "la
// donna", "la persona accanto a X", "la persona seduta su una sedia", "la persona".
function extremePerson(params, puzzle) {
  switch (params.property) {
    case "male":
      return t("l'uomo");
    case "female":
      return t("la donna");
    case "adjacentTo":
      return t("la persona accanto a {target}", { target: targetLabel(puzzle, params.targetId) });
    case "sittingOn":
      return t("la persona seduta su {object}", { object: objectTypePhrase(params.objectTypeId) });
    case "seated":
      return t("la persona seduta");
    case "standing":
      return t("la persona in piedi");
    case "several":
      return t("la persona che è {property}", { property: describeProperty(params, puzzle) });
    default:
      return t("la persona");
  }
}

// «a 1 colonna a ovest e a 2 righe a nord di lui/lei»: what `someoneAtOffset` says about where the person is. A side without a distance
// is just «a ovest»; a distance without a side is «a 2 righe di distanza»; an axis with neither is not mentioned.
function offsetAxisPart(dir, dist, axis, last) {
  if (dir && dist) return distancePhrase(dir, dist, last ? DIRECTION_LABELS[dir] : SUPERLATIVE_DIRECTION_LABELS[dir]);
  if (dir) return last ? DIRECTION_LABELS[dir] : SUPERLATIVE_DIRECTION_LABELS[dir];
  if (dist) {
    const unit = axisNoun(axis, dist !== 1);
    return last
      ? t("a {distance} {unit} di distanza da", { distance: dist, unit })
      : t("a {distance} {unit} di distanza", { distance: dist, unit });
  }
  return "";
}
function offsetWhere(params) {
  const hasRow = Boolean(params.rowDirection || params.rows);
  const cols = offsetAxisPart(params.colDirection, params.cols, "col", !hasRow);
  const rows = offsetAxisPart(params.rowDirection, params.rows, "row", true);
  const both = cols && rows ? t("{cols} e {rows}", { cols, rows }) : cols || rows || t("da qualche parte rispetto a");
  return `${both} ${t("lui/lei")}`;
}
function offsetWho(params, puzzle) {
  if (!params.property) return t("qualcuno");
  if (params.property === "male") return t("un uomo");
  if (params.property === "female") return t("una donna");
  return t("qualcuno {property}", { property: propertyAfterSomeone(params, puzzle) });
}

export const PLACEMENT_CLUES = {
  adjacent: {
    label: t("È accanto a"),
    params: [{ name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("È accanto a {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  diagonal: {
    label: t("È in diagonale rispetto a"),
    // `noZone`: una stanza non è un bersaglio valido (non ha una "diagonale"
    // sensata): né l'editor né il generatore la propongono.
    params: [{ name: "targetId", kind: "characterOrObject", noZone: true, set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("È in diagonale rispetto a {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  onObjectType: {
    label: t("Si trova su un oggetto di un certo tipo"),
    params: [
      {
        name: "objectTypeId",
        kind: "enum",
        multi: true,
        values: STANDABLE_TYPE_IDS,
        labels: OBJECT_TYPE_LABELS,
        label: t("Tipo di oggetto"),
      },
    ],
    // on a horse a person rides: "È in sella a un cavallo" (the book's wording), not "Si trova su un cavallo"
    describe: (params) => {
      // in a car: «È in un'auto», «È nella parte posteriore di un'auto»
      const types = [].concat(params.objectTypeId);
      if (types.length > 0 && types.every((id) => carPartOf(id))) {
        const parts = new Set(types.map(carPartOf));
        if (parts.size === 2) return t("È in un'auto.");
        return parts.has("front") ? t("È nella parte anteriore di un'auto.") : t("È nella parte posteriore di un'auto.");
      }
      return isObjectTypeMount(params.objectTypeId)
        ? t("È in sella a {v}.", { v: objectTypePhrase(params.objectTypeId) })
        : t("Si trova su {v}.", { v: objectTypePhrase(params.objectTypeId) });
    },
  },
  inFrontOfWindow: {
    label: t("È davanti a una finestra"),
    // Una finestra separa due caselle (quella in cui sta e quella oltre il suo
    // lato): vale stare in una delle due, oppure nella sua casella se dall'altra
    // parte non c'è una stanza. Nessun parametro: una finestra qualsiasi.
    params: [],
    describe: () => t("È davanti a una finestra."),
  },
  seated: {
    label: t("È seduto/a (su una sedia, uno sgabello, o altro oggetto simile)"),
    // Nessun parametro: a differenza di "si trova su un oggetto di un certo
    // tipo" (che richiede di sceglierne uno), questo vale per qualunque
    // seduta — sedia, sgabello, e ogni futuro tipo di seduta, senza doverli
    // elencare uno per uno o combinarli con "o uno o l'altro". Un tappeto non
    // è una seduta: ci si sta sopra, non ci si siede.
    params: [],
    describe: () => t("È seduto/a."),
  },
  between: {
    label: t("Si trova tra due bersagli"),
    params: [
      { name: "targetAId", kind: "characterOrObject", set: true, label: t("Bersaglio A") },
      { name: "targetBId", kind: "characterOrObject", set: true, label: t("Bersaglio B") },
    ],
    describe: (params, puzzle) =>
      t("Si trova tra {v} e {v2}.", { v: targetLabel(puzzle, params.targetAId), v2: targetLabel(puzzle, params.targetBId) }),
  },
  directionDistance: {
    label: t("È a nord/sud/est/ovest di (a distanza precisa o generica)"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      { name: "distance", kind: "number", min: 1, optional: true, label: t("Distanza esatta (vuoto = una qualsiasi)") },
      { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") },
    ],
    describe: (params, puzzle) => {
      const dirLabel = DIRECTION_LABELS[params.direction] || params.direction;
      const target = targetLabel(puzzle, params.targetId);
      if (!params.distance) return t("È {dir} {target}.", { dir: dirLabel, target });
      return t("È {where} {target}.", { where: distancePhrase(params.direction, params.distance, dirLabel), target });
    },
  },
  inRowOrCol: {
    label: t("Si trova nella riga/colonna"),
    params: [
      { name: "axis", kind: "enum", values: ["row", "col"], labels: { row: t("Riga"), col: t("Colonna") }, label: t("Riga o colonna") },
      { name: "index", kind: "number", min: 1, label: t("Numero (1 = la prima)") },
    ],
    describe: (params) => t("Si trova nella {axis} {index}.", { axis: axisNoun(params.axis), index: params.index }),
  },
  rowOrColParity: {
    label: t("Si trova in una riga/colonna pari/dispari"),
    params: [
      { name: "axis", kind: "enum", values: ["row", "col"], labels: { row: t("Riga"), col: t("Colonna") }, label: t("Riga o colonna") },
      { name: "parity", kind: "enum", values: ["odd", "even"], labels: { odd: t("Dispari"), even: t("Pari") }, label: t("Parità") },
    ],
    describe: (params) =>
      t("Si trova in una {axis} {parity} (contando da 1, come le etichette {labels}).", {
        axis: axisNoun(params.axis),
        parity: params.parity === "odd" ? t("dispari") : t("pari"),
        labels: params.axis === "row" ? "R1, R2..." : "C1, C2...",
      }),
  },
  rowOrColAdjacentTo: {
    label: t("Si trova in una riga/colonna adiacente a"),
    params: [
      { name: "axis", kind: "enum", values: ["row", "col"], labels: { row: t("Riga"), col: t("Colonna") }, label: t("Asse") },
      { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") },
    ],
    describe: (params, puzzle) =>
      t("Si trova nella {axis} subito accanto a quella di {target}.", {
        axis: axisNoun(params.axis),
        target: targetLabel(puzzle, params.targetId),
      }),
  },
  inCorner: {
    label: t("Si trova in un angolo"),
    params: [],
    describe: () => t("Si trova in un angolo della mappa."),
  },
  nextToWall: {
    label: t("È accanto a un muro"),
    params: [],
    describe: () => t("È accanto a un muro."),
  },
  onSeal: {
    label: t("Sta su una casella sigillo"),
    // Seals (Egypt / Rome) are drawn on the map by the author; the clue says only which kind
    // the person stands on, or any of them.
    params: [
      {
        name: "sealKind",
        kind: "enum",
        values: ["any", "anubis", "ra"],
        labels: { any: t("Un sigillo qualsiasi"), anubis: t("Sigillo di Anubi"), ra: t("Sigillo di Ra") },
        label: t("Sigillo"),
      },
    ],
    describe: (params) =>
      params.sealKind === "anubis"
        ? t("È sul sigillo di Anubi.")
        : params.sealKind === "ra"
          ? t("È sul sigillo di Ra.")
          : t("È su una casella sigillo."),
  },
  // «Era nella stessa diagonale di Anna»: like `facing` for rows and columns, but along a diagonal, at any distance.
  sameDiagonal: {
    label: t("È sulla stessa diagonale di"),
    params: [{ name: "targetId", kind: "characterOrObject", noZone: true, set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("È sulla stessa diagonale di {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  facing: {
    label: t("È di fronte a"),
    params: [{ name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("È di fronte a {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  closerTo: {
    label: t("È più vicino a un bersaglio che a un altro"),
    params: [
      { name: "targetAId", kind: "characterOrObject", set: true, label: t("Bersaglio più vicino") },
      { name: "targetBId", kind: "characterOrObject", set: true, label: t("Bersaglio più lontano") },
    ],
    describe: (params, puzzle) =>
      t("È più vicino a {v} che a {v2}.", { v: targetLabel(puzzle, params.targetAId), v2: targetLabel(puzzle, params.targetBId) }),
  },
  someoneAtDirectionDistance: {
    label: t("C'è qualcuno a N righe/colonne a nord/sud/est/ovest di lui/lei"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      { name: "distance", kind: "number", min: 1, optional: true, label: t("Distanza esatta (vuoto = una qualsiasi)") },
      ...optionalPropertyParams,
    ],
    describe: (params, puzzle) => {
      const dirLabel = DIRECTION_LABELS[params.direction] || params.direction;
      const where = params.distance ? distancePhrase(params.direction, params.distance, dirLabel) : dirLabel;
      if (params.property === "custom") {
        const nested = describeNestedClue(params.customClue, puzzle);
        return nested
          ? t("C'è qualcuno {where} lui/lei che verifica: {nested}.", { where, nested })
          : t("C'è qualcuno {where} lui/lei.", { where });
      }
      const who = params.property
        ? params.property === "male"
          ? t("un uomo")
          : params.property === "female"
            ? t("una donna")
            : t("qualcuno {property}", { property: propertyAfterSomeone(params, puzzle) })
        : t("qualcuno");
      return t("C'è {who} {where} lui/lei.", { who, where });
    },
    negatedDescribe: (params, puzzle) => {
      const dirLabel = DIRECTION_LABELS[params.direction] || params.direction;
      const where = params.distance ? distancePhrase(params.direction, params.distance, dirLabel) : dirLabel;
      if (params.property === "custom") {
        const nested = describeNestedClue(params.customClue, puzzle);
        return nested
          ? t("Nessuno {where} lui/lei verifica: {nested}.", { where, nested })
          : t("Nessuno si trova {where} lui/lei.", { where });
      }
      if (params.property === "male") return t("Nessun uomo si trova {where} lui/lei.", { where });
      if (params.property === "female") return t("Nessuna donna si trova {where} lui/lei.", { where });
      if (params.property)
        return t("Nessuno {property} si trova {where} lui/lei.", { property: propertyAfterSomeone(params, puzzle), where });
      return t("Nessuno si trova {where} lui/lei.", { where });
    },
  },
  // «C'era una donna 1 colonna a ovest e 2 righe a nord di lui»: someone at a given column offset AND row offset. Everything is
  // flexible: each axis may have a side (or either side), an exact distance (or any), and the person can be filtered (a woman, a man…).
  someoneAtOffset: {
    lightSuggestions: true, // the suggested clues stay few: up to 3 columns/rows, and only «un uomo»/«una donna» as filter
    label: t("C'è qualcuno a N colonne e M righe da lui/lei"),
    params: [
      {
        name: "colDirection",
        kind: "enum",
        values: ["west", "east", ""],
        labels: { west: t("Ovest"), east: t("Est"), "": t("da una parte o dall'altra") },
        label: t("Colonne: da che parte"),
      },
      { name: "cols", kind: "number", min: 1, suggestMax: 3, optional: true, label: t("Colonne di distanza (vuoto = una qualsiasi)") },
      {
        name: "rowDirection",
        kind: "enum",
        values: ["north", "south", ""],
        labels: { north: t("Nord"), south: t("Sud"), "": t("da una parte o dall'altra") },
        label: t("Righe: da che parte"),
      },
      { name: "rows", kind: "number", min: 1, suggestMax: 3, optional: true, label: t("Righe di distanza (vuoto = una qualsiasi)") },
      ...optionalPropertyParams,
    ],
    describe: (params, puzzle) => {
      const where = offsetWhere(params);
      if (params.property === "custom") {
        const nested = describeNestedClue(params.customClue, puzzle);
        return nested ? t("C'è qualcuno {where} che verifica: {nested}.", { where, nested }) : t("C'è qualcuno {where}.", { where });
      }
      return t("C'è {who} {where}.", { who: offsetWho(params, puzzle), where });
    },
    negatedDescribe: (params, puzzle) => {
      const where = offsetWhere(params);
      if (params.property === "custom") {
        const nested = describeNestedClue(params.customClue, puzzle);
        return nested ? t("Nessuno {where} verifica: {nested}.", { where, nested }) : t("Nessuno si trova {where}.", { where });
      }
      if (params.property === "male") return t("Nessun uomo si trova {where}.", { where });
      if (params.property === "female") return t("Nessuna donna si trova {where}.", { where });
      if (params.property) return t("Nessuno {property} si trova {where}.", { property: propertyAfterSomeone(params, puzzle), where });
      return t("Nessuno si trova {where}.", { where });
    },
  },
  extremeInDirection: {
    label: t("È la persona più a nord/sud/est/ovest"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      {
        name: "scope",
        kind: "enum",
        values: ["map", "room", "floor"],
        floorValues: ["floor"], // «of their floor» only with floors; «of the whole map» takes in every floor
        labels: { map: t("su tutta la mappa"), room: t("nella sua stanza"), floor: t("nel suo piano") },
        label: t("Tra chi"),
      },
      ...optionalPropertyParams,
    ],
    describe: (params, puzzle) => {
      const where = params.scope === "room" ? t(" nella sua stanza") : params.scope === "floor" ? t(" nel suo piano") : "";
      const superlative = SUPERLATIVE_DIRECTION_LABELS[params.direction] || params.direction;
      if (params.property === "custom") {
        const nested = describeNestedClue(params.customClue, puzzle);
        if (nested) return t("È la persona più {superlative}{where} tra chi verifica: {nested}.", { superlative, where, nested });
      }
      return t("È {who} più {superlative}{where}.", { who: extremePerson(params, puzzle), superlative, where });
    },
  },
};
