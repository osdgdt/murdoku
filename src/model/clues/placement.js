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
  propertyParams,
  propertyAfterSomeone,
  withCompare,
  isSeatPhrase,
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
      return isSeatPhrase(params.objectTypeId)
        ? t("la persona seduta su {object}", { object: objectTypePhrase(params.objectTypeId) })
        : t("la persona su {object}", { object: objectTypePhrase(params.objectTypeId) });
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
// «a 2 colonne a ovest» + «dell'unica persona su un letto» / «dell'unico uomo» (la persona è femminile: «seduta su una sedia»)
function directionOfOnlyOneParts(params, puzzle) {
  const side = SUPERLATIVE_DIRECTION_LABELS[params.direction] || params.direction;
  const where = params.distance ? distancePhrase(params.direction, params.distance, side) : side;
  let who;
  if (params.property === "male") who = t("dell'unico uomo");
  else if (params.property === "female") who = t("dell'unica donna");
  else if (params.property === "custom") {
    const nested = describeNestedClue(params.customClue, puzzle);
    who = nested ? t("dell'unica persona per cui vale: {condition}", { condition: nested }) : t("dell'unica persona che ?");
  } else if (params.property === "oneOf" || params.property === "several")
    who = t("dell'unica persona che è {property}", { property: describeProperty({ ...params, onlyGender: "female" }, puzzle) });
  else who = t("dell'unica persona {property}", { property: describeProperty({ ...params, onlyGender: "female" }, puzzle) });
  return { where, who };
}
// «a nord di ogni uomo», «… di ogni persona seduta su una sedia»: who «every» stands for
function eachPersonPhrase(params, puzzle) {
  switch (params.property) {
    case "male":
      return t("ogni uomo");
    case "female":
      return t("ogni donna");
    case "seated":
      return t("ogni persona seduta");
    case "standing":
      return t("ogni persona in piedi");
    case "sittingOn":
      return isSeatPhrase(params.objectTypeId)
        ? t("ogni persona seduta su {object}", { object: objectTypePhrase(params.objectTypeId) })
        : t("ogni persona su {object}", { object: objectTypePhrase(params.objectTypeId) });
    case "adjacentTo":
      return t("ogni persona accanto a {target}", { target: targetLabel(puzzle, params.targetId) });
    case "oneOf":
    case "several":
      return t("ogni persona che è {property}", { property: describeProperty(params, puzzle) });
    case "custom": {
      const nested = describeNestedClue(params.customClue, puzzle);
      return nested ? t("ogni persona per cui vale: {condition}", { condition: nested }) : t("ogni persona che ?");
    }
    default:
      return t("ogni persona");
  }
}
function directionOfAllParts(params, puzzle) {
  return { side: SUPERLATIVE_DIRECTION_LABELS[params.direction] || params.direction, who: eachPersonPhrase(params, puzzle) };
}
function directionOfRoomPersonParts(params, puzzle) {
  const side = SUPERLATIVE_DIRECTION_LABELS[params.direction] || params.direction;
  const where = params.distance ? distancePhrase(params.direction, params.distance, side) : side;
  return { where, who: t("della persona nella stanza {room}", { room: targetLabel(puzzle, params.zoneId) }) };
}

// «seconda», «terza»… for a row or a column (both feminine); the first one is «subito»
const ORDINALS = [
  "",
  "",
  t("seconda"),
  t("terza"),
  t("quarta"),
  t("quinta"),
  t("sesta"),
  t("settima"),
  t("ottava"),
  t("nona"),
  t("decima"),
];
function linePhrase(params) {
  const dist = Number.isFinite(params.distance) ? params.distance : 1;
  const unit = axisNoun(params.direction === "north" || params.direction === "south" ? "row" : "col");
  const side = SUPERLATIVE_DIRECTION_LABELS[params.direction] || params.direction;
  if (dist <= 1) return t("{unit} subito {side} della sua", { unit, side });
  const ordinal = ORDINALS[dist] || t("{n}ª", { n: dist });
  return t("{ordinal} {unit} {side} della sua", { ordinal, unit, side });
}
function lineAtOffsetSentence(params, puzzle, negated) {
  const line = linePhrase(params);
  if (params.what === "someone") {
    let who = params.property ? offsetWho(params, puzzle) : t("qualcuno");
    if (params.where === "otherRoom") who += " " + t("in un'altra stanza");
    return negated ? t("Nella {line} non c'è {who}.", { line, who }) : t("Nella {line} c'è {who}.", { line, who });
  }
  return negated ? t("La {line} non è vuota.", { line }) : t("La {line} è vuota.", { line });
}
function offsetWho(params, puzzle) {
  if (!params.property) return t("qualcuno");
  if (params.property === "male") return t("un uomo");
  if (params.property === "female") return t("una donna");
  return t("qualcuno {property}", { property: propertyAfterSomeone(params, puzzle) });
}

// un lato solo di «È accanto a», con la sua posizione sulla mappa (in alto c'è il nord)
const SIDE_LABELS = {
  north: t("a nord (sopra)"),
  south: t("a sud (sotto)"),
  east: t("a est (a destra)"),
  west: t("a ovest (a sinistra)"),
};

// «Si trova su un tappeto», «È seduto/a», «È in un'auto»; on a horse a person rides: «È in sella a un cavallo» (the book's wording)
function onObjectSentence(params) {
  const types = [].concat(params.objectTypeId);
  // any seat: «È seduto/a.»
  if (types.length === 1 && types[0] === "anySeat") return t("È seduto/a.");
  // in a car: «È in un'auto», «È nella parte posteriore di un'auto»
  if (types.length > 0 && types.every((id) => carPartOf(id))) {
    const parts = new Set(types.map(carPartOf));
    if (parts.size === 2) return t("È in un'auto.");
    return parts.has("front") ? t("È nella parte anteriore di un'auto.") : t("È nella parte posteriore di un'auto.");
  }
  return isObjectTypeMount(params.objectTypeId)
    ? t("È in sella a {v}.", { v: objectTypePhrase(params.objectTypeId) })
    : t("Si trova su {v}.", { v: objectTypePhrase(params.objectTypeId) });
}

export const PLACEMENT_CLUES = {
  // «È accanto a esattamente due oggetti o animali uguali»: among the things next to the person, some kind (the plant, the horse…)
  // has exactly that many.
  nextToSameKind: {
    label: t("È accanto a più oggetti o animali uguali"),
    params: [...withCompare({ name: "count", kind: "number", min: 2, default: 2, label: t("Quanti") })],
    describe: (params) => t("È accanto a esattamente {n} oggetti o animali uguali.", { n: params.count ?? 2 }),
    negatedDescribe: (params) => t("Non è accanto a esattamente {n} oggetti o animali uguali.", { n: params.count ?? 2 }),
  },
  // «È accanto a un letto», e se serve da che lato: «…, direttamente a nord o a sud» (stessa colonna), «…a est o a ovest» (stessa riga)
  // o un lato solo («…, direttamente a ovest»: la persona è a ovest del bersaglio, cioè alla sua sinistra sulla mappa).
  adjacent: {
    label: t("È accanto a"),
    params: [
      { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") },
      {
        name: "side",
        kind: "enum",
        values: ["", "vertical", "horizontal", ...DIRECTIONS],
        labels: { "": t("da qualunque lato"), vertical: t("a nord o a sud"), horizontal: t("a est o a ovest"), ...SIDE_LABELS },
        default: "",
        noSuggest: true, // the suggested clues say only «accanto a» (as before the side existed)
        label: t("Da che lato"),
      },
      // «…, insieme a qualcun altro»: un'altra persona (da qualunque lato) è accanto allo STESSO bersaglio — la stessa pianta, non
      // una pianta qualsiasi
      {
        name: "withOther",
        kind: "flag",
        default: false,
        noSuggest: true,
        label: t("Insieme a qualcun altro (accanto allo stesso bersaglio)"),
      },
      {
        name: "otherWho",
        kind: "enum",
        values: ["", "male", "female"],
        labels: { "": t("una persona qualsiasi"), male: t("un uomo"), female: t("una donna") },
        default: "",
        noSuggest: true,
        label: t("Chi altro"),
        showIf: { withOther: [true] },
      },
    ],
    describe: (params, puzzle) => {
      const v = targetLabel(puzzle, params.targetId);
      const parts = [];
      if (params.side === "vertical") parts.push(t("direttamente a nord o a sud"));
      else if (params.side === "horizontal") parts.push(t("direttamente a est o a ovest"));
      else if (DIRECTIONS.includes(params.side)) parts.push(t("direttamente {side}", { side: SUPERLATIVE_DIRECTION_LABELS[params.side] }));
      if (params.withOther)
        parts.push(
          params.otherWho === "female"
            ? t("insieme a una donna")
            : params.otherWho === "male"
              ? t("insieme a un uomo")
              : t("insieme a qualcun altro")
        );
      if (!parts.length) return t("È accanto a {v}.", { v });
      return t("È accanto a {v}, {details}.", { v, details: parts.join(", ") });
    },
  },
  // «È in diagonale rispetto a Anna» (la casella vicina in diagonale) o «È sulla stessa diagonale di Anna» (a qualunque distanza).
  diagonal: {
    label: t("È in diagonale rispetto a (nella casella accanto o sulla stessa diagonale)"),
    // `noZone`: una stanza non è un bersaglio valido (non ha una "diagonale"
    // sensata): né l'editor né il generatore la propongono.
    params: [
      { name: "targetId", kind: "characterOrObject", noZone: true, set: true, label: t("Bersaglio") },
      {
        name: "reach",
        kind: "enum",
        values: ["near", "any"],
        labels: { near: t("nella casella accanto"), any: t("a qualunque distanza") },
        default: "near",
        label: t("Quanto lontano"),
      },
    ],
    describe: (params, puzzle) =>
      params.reach === "any"
        ? t("È sulla stessa diagonale di {v}.", { v: targetLabel(puzzle, params.targetId) })
        : t("È in diagonale rispetto a {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  onObjectType: {
    label: t("Si trova su un oggetto (o è seduto/a)"),
    params: [
      {
        name: "objectTypeId",
        kind: "enum",
        multi: true,
        // «una seduta qualsiasi» first: any seat (a chair, a stool… and every seat type to come), never a rug
        values: ["anySeat", ...STANDABLE_TYPE_IDS],
        labels: { anySeat: t("una seduta qualsiasi (sedia, sgabello…)"), ...OBJECT_TYPE_LABELS },
        label: t("Tipo di oggetto"),
      },
      // «…, come anche una donna in un'altra stanza»: qualcun altro (un uomo, una donna) è su un oggetto dello stesso tipo, ovunque,
      // nella sua stanza o in un'altra
      {
        name: "also",
        kind: "enum",
        values: ["", "anywhere", "sameRoom", "otherRoom"],
        labels: {
          "": t("nessun altro"),
          anywhere: t("anche qualcun altro, ovunque"),
          sameRoom: t("anche qualcun altro nella sua stanza"),
          otherRoom: t("anche qualcun altro in un'altra stanza"),
        },
        default: "",
        noSuggest: true,
        label: t("Come anche"),
      },
      {
        name: "alsoWho",
        kind: "enum",
        values: ["", "male", "female"],
        labels: { "": t("una persona qualsiasi"), male: t("un uomo"), female: t("una donna") },
        default: "",
        noSuggest: true,
        label: t("Chi altro"),
        showIf: { also: ["anywhere", "sameRoom", "otherRoom"] },
      },
    ],
    describe: (params) => {
      const base = onObjectSentence(params);
      if (!["anywhere", "sameRoom", "otherRoom"].includes(params.also)) return base;
      const who = params.alsoWho === "male" ? t("un uomo") : params.alsoWho === "female" ? t("una donna") : t("qualcun altro");
      const where = params.also === "sameRoom" ? t(" nella sua stanza") : params.also === "otherRoom" ? t(" in un'altra stanza") : "";
      return t("{base}, come anche {who}{where}.", { base: base.replace(/\.$/, ""), who, where });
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
      ...withCompare({ name: "distance", kind: "number", min: 1, optional: true, label: t("Distanza esatta (vuoto = una qualsiasi)") }),
      { name: "targetId", kind: "characterOrObject", set: true, label: t("Bersaglio") },
    ],
    describe: (params, puzzle) => {
      const dirLabel = DIRECTION_LABELS[params.direction] || params.direction;
      const target = targetLabel(puzzle, params.targetId);
      if (!params.distance) return t("È {dir} {target}.", { dir: dirLabel, target });
      return t("È {where} {target}.", { where: distancePhrase(params.direction, params.distance, dirLabel), target });
    },
  },
  // «Era due colonne a ovest dell'unica persona su un letto»: fra tutti c'è una sola persona con quella caratteristica, e lui è da
  // quella parte di lei (alla distanza data, se c'è; come «È a nord/sud/est/ovest di»: conta solo quella riga o colonna).
  directionOfOnlyOne: {
    label: t("È a nord/sud/est/ovest dell'unica persona che è..."),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      ...withCompare({ name: "distance", kind: "number", min: 1, optional: true, label: t("Distanza esatta (vuoto = una qualsiasi)") }),
      ...propertyParams,
    ],
    describe: (params, puzzle) => t("È {where} {who}.", directionOfOnlyOneParts(params, puzzle)),
    negatedDescribe: (params, puzzle) => t("Non è vero che è {where} {who}.", directionOfOnlyOneParts(params, puzzle)),
  },
  // «Era a nord di ogni uomo»: the person is on that side of EVERY other person with the property (and there is at least one).
  directionOfAll: {
    label: t("È a nord/sud/est/ovest di ogni persona che è..."),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      ...propertyParams,
    ],
    describe: (params, puzzle) => t("È {side} di {who}.", directionOfAllParts(params, puzzle)),
    negatedDescribe: (params, puzzle) => t("Non è {side} di {who}.", directionOfAllParts(params, puzzle)),
  },
  // «Era quattro colonne a ovest della persona nella stanza A»: the room holds exactly one person, and the owner is on that side of them.
  directionOfRoomPerson: {
    label: t("È a nord/sud/est/ovest della persona che sta in una stanza"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      ...withCompare({ name: "distance", kind: "number", min: 1, optional: true, label: t("Distanza esatta (vuoto = una qualsiasi)") }),
      { name: "zoneId", kind: "zone", label: t("Stanza") },
    ],
    describe: (params, puzzle) => t("È {where} {who}.", directionOfRoomPersonParts(params, puzzle)),
    negatedDescribe: (params, puzzle) => t("Non è vero che è {where} {who}.", directionOfRoomPersonParts(params, puzzle)),
  },
  // «La riga direttamente sotto alla sua era vuota», «La terza colonna a destra di lei aveva un uomo»: a row or a column at a distance
  // from the person's own, empty or with somebody (optionally with a property).
  lineAtOffset: {
    label: t("La riga/colonna a una certa distanza dalla sua è vuota (o c'è qualcuno)"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Da che parte") },
      { name: "distance", kind: "number", min: 1, default: 1, label: t("A quante righe/colonne di distanza (1 = quella accanto)") },
      {
        name: "what",
        kind: "enum",
        values: ["empty", "someone"],
        labels: { empty: t("è vuota"), someone: t("c'è qualcuno (che è...)") },
        default: "empty",
        label: t("Com'è"),
      },
      { ...optionalPropertyParams[0], default: "", showIf: { what: ["someone"] } },
      ...optionalPropertyParams.slice(1),
      {
        name: "where",
        kind: "enum",
        values: ["anywhere", "otherRoom"],
        labels: { anywhere: t("in una stanza qualsiasi"), otherRoom: t("in un'altra stanza") },
        default: "anywhere",
        label: t("In che stanza"),
        showIf: { what: ["someone"] },
      },
    ],
    describe: (params, puzzle) => lineAtOffsetSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => lineAtOffsetSentence(params, puzzle, true),
  },
  // «Si trova nella riga 3», «Si trova in una colonna pari», «Si trova in una delle colonne da 1 a 6».
  inRowOrCol: {
    label: t("Si trova nella riga/colonna (numero, da… a…, pari o dispari)"),
    params: [
      { name: "axis", kind: "enum", values: ["row", "col"], labels: { row: t("Riga"), col: t("Colonna") }, label: t("Riga o colonna") },
      {
        name: "parity",
        kind: "enum",
        values: ["index", "range", "odd", "even"],
        // a range is chosen by hand: suggesting every pair of numbers would flood the suggestions
        unsuggested: ["range"],
        laterValues: ["range"], // (the random cases of the tests leave it out, like `unsuggested`)
        labels: { index: t("un numero preciso"), range: t("da… a…"), odd: t("Dispari"), even: t("Pari") },
        default: "index",
        label: t("Quale"),
      },
      { name: "index", kind: "number", min: 1, label: t("Numero (1 = la prima)"), showIf: { parity: ["index", undefined] } },
      { name: "from", kind: "number", min: 1, label: t("Dalla numero"), showIf: { parity: "range" } },
      { name: "to", kind: "number", min: 1, label: t("Alla numero (compresa)"), showIf: { parity: "range" } },
    ],
    describe: (params) =>
      params.parity === "range"
        ? t("Si trova in una delle {axes} da {from} a {to}.", {
            axes: params.axis === "row" ? t("righe") : t("colonne"),
            from: params.from,
            to: params.to,
          })
        : params.parity === "odd" || params.parity === "even"
          ? t("Si trova in una {axis} {parity} (contando da 1, come le etichette {labels}).", {
              axis: axisNoun(params.axis),
              parity: params.parity === "odd" ? t("dispari") : t("pari"),
              labels: params.axis === "row" ? "R1, R2..." : "C1, C2...",
            })
          : t("Si trova nella {axis} {index}.", { axis: axisNoun(params.axis), index: params.index }),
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
  // «In un angolo della mappa» (i 4 angoli del suo piano) o «in un angolo della sua stanza» (qualunque forma abbia la stanza).
  inCorner: {
    label: t("Si trova in un angolo (della mappa o della sua stanza)"),
    params: [
      {
        name: "scope",
        kind: "enum",
        values: ["map", "room"],
        labels: { map: t("della mappa"), room: t("della sua stanza") },
        default: "map",
        label: t("Angolo"),
      },
    ],
    describe: (params) =>
      params.scope === "room" ? t("Si trova in un angolo della sua stanza.") : t("Si trova in un angolo della mappa."),
  },
  // «Era nella riga in fondo della sua stanza»: la riga più a sud (o a nord, o la colonna più a est / a ovest, o una delle due) della
  // sua stanza, di una stanza scelta (e allora è in quella stanza) o della mappa (del suo piano, in un grattacielo).
  edgeLine: {
    label: t("È nella riga/colonna più a nord/sud/est/ovest (della sua stanza, di una stanza o della mappa)"),
    params: [
      {
        name: "side",
        kind: "enum",
        values: ["south", "north", "east", "west", "vertical", "horizontal"],
        labels: {
          south: t("la riga più a sud (in fondo)"),
          north: t("la riga più a nord (in cima)"),
          east: t("la colonna più a est (a destra)"),
          west: t("la colonna più a ovest (a sinistra)"),
          vertical: t("la prima o l'ultima riga"),
          horizontal: t("la prima o l'ultima colonna"),
        },
        default: "south",
        label: t("Quale"),
      },
      {
        name: "of",
        kind: "enum",
        values: ["ownRoom", "room", "map"],
        labels: { ownRoom: t("della sua stanza"), room: t("di una stanza scelta"), map: t("della mappa") },
        default: "ownRoom",
        label: t("Di che cosa"),
      },
      { name: "zoneId", kind: "zone", label: t("Stanza"), showIf: { of: ["room"] } },
    ],
    describe: (params, puzzle) => {
      const what =
        {
          south: t("nella riga più a sud"),
          north: t("nella riga più a nord"),
          east: t("nella colonna più a est"),
          west: t("nella colonna più a ovest"),
          vertical: t("nella prima o nell'ultima riga"),
          horizontal: t("nella prima o nell'ultima colonna"),
        }[params.side] ?? t("nella riga più a sud");
      if (params.of === "map") return t("È {what} della mappa.", { what });
      if (params.of === "room") return t("È {what} della stanza {room}.", { what, room: targetLabel(puzzle, params.zoneId) });
      return t("È {what} della sua stanza.", { what });
    },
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
      {
        name: "where",
        kind: "enum",
        values: ["on", "next"],
        labels: { on: t("Ci sta sopra"), next: t("Ci sta accanto") },
        label: t("Dove"),
        default: "on",
      },
    ],
    describe: (params) =>
      params.where === "next"
        ? params.sealKind === "anubis"
          ? t("È accanto al sigillo di Anubi.")
          : params.sealKind === "ra"
            ? t("È accanto al sigillo di Ra.")
            : t("È accanto a una casella sigillo.")
        : params.sealKind === "anubis"
          ? t("È sul sigillo di Anubi.")
          : params.sealKind === "ra"
            ? t("È sul sigillo di Ra.")
            : t("È su una casella sigillo."),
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
  // «C'era una donna 1 colonna a ovest e 2 righe a nord di lui»: someone at a given column offset AND row offset. Everything is
  // flexible: each axis may have a side (or either side), an exact distance (or any), and the person can be filtered (a woman, a man…).
  someoneAtOffset: {
    lightSuggestions: true, // the suggested clues stay few: up to 3 columns/rows, and only «un uomo»/«una donna» as filter
    label: t("C'è qualcuno a nord/sud/est/ovest di lui/lei (a N righe e/o colonne)"),
    params: [
      {
        name: "colDirection",
        kind: "enum",
        values: ["west", "east", ""],
        labels: { west: t("Ovest"), east: t("Est"), "": t("da una parte o dall'altra") },
        label: t("Colonne: da che parte"),
      },
      ...withCompare({
        name: "cols",
        kind: "number",
        min: 1,
        suggestMax: 3,
        optional: true,
        label: t("Colonne di distanza (vuoto = una qualsiasi)"),
      }),
      {
        name: "rowDirection",
        kind: "enum",
        values: ["north", "south", ""],
        labels: { north: t("Nord"), south: t("Sud"), "": t("da una parte o dall'altra") },
        label: t("Righe: da che parte"),
      },
      ...withCompare({
        name: "rows",
        kind: "number",
        min: 1,
        suggestMax: 3,
        optional: true,
        label: t("Righe di distanza (vuoto = una qualsiasi)"),
      }),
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
