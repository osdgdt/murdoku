// The families the clue pickers are organized in (the editor's "+ Indizio" window and the review page of the reader): first the
// question (where is she? compared with what? who is with her? how many people?), then the clue. Not the glossary's families, which are ordered for teaching; these are ordered for choosing.
// Every clue type (but the internal rules) is in exactly one family: test/test-clue-families.js fails when a new type is not listed here.
import { t } from "../i18n/i18n.js";

export const CLUE_FAMILIES = [
  {
    id: "where",
    title: () => t("Dov'è"),
    blurb: () => t("In quale stanza, in un angolo, accanto a un muro, davanti a una finestra, su un oggetto, in quale riga o colonna."),
    types: [
      "inRoom",
      "zoneAdjacentTo",
      "nextToEmptyRoom",
      "splitRooms",
      "neighbourRoom",
      "nextToEmptyCar",
      "inCorner",
      "nextToWall",
      "edgeLine",
      "inFrontOfWindow",
      "onObjectType",
      "inRowOrCol",
    ],
  },
  {
    id: "relative",
    title: () => t("Rispetto a qualcuno o qualcosa"),
    blurb: () =>
      t("Accanto, in diagonale, tra due, di fronte, più vicino a…, a nord/sud/est/ovest di…, la stessa riga, colonna, stanza o piano."),
    types: [
      "adjacent",
      "nextToSameKind",
      "carNeighbours",
      "diagonal",
      "between",
      "facing",
      "closerTo",
      "directionDistance",
      "directionOfOnlyOne",
      "directionOfAll",
      "directionOfRoomPerson",
      "lineAtOffset",
      "rowOrColAdjacentTo",
      "sharesWith",
      "onlyLineWith",
      "extremeInDirection",
    ],
  },
  {
    id: "company",
    title: () => t("Chi c'è con lei o vicino a lei"),
    blurb: () => t("Chi è nella sua stanza (nessuno, qualcuno, quanti, tutti), qualcuno a nord/sud/est/ovest, l'unica persona che…"),
    types: ["inOwnRoom", "someoneAtOffset", "onlyOneWithProperty", "onlyPersonNear", "countAndSelf"],
  },
  {
    id: "count",
    title: () => t("Quante persone (la scena)"),
    blurb: () => t("Indizi generali, su tutta la scena: quante persone in un posto o con una proprietà, le stanze piene o vuote."),
    types: [
      "peopleCount",
      "peopleAmong",
      "peopleNear",
      "everyObjectTypeNear",
      "sameRoomTogether",
      "roomsWithStateCount",
      "differentPeopleCounts",
      "peoplePerRoom",
      "emptyRoomsSameSize",
      "sameRoomSizeAs",
    ],
  },
  {
    id: "logic",
    title: () => t("Combinare"),
    blurb: () => t("Due indizi uniti da «oppure» o da «e inoltre», o un indizio su uno fra più persone."),
    types: ["orClue", "orGeneral", "someoneOfSet"],
  },
  {
    id: "roles",
    title: () => t("Ruoli nascosti"),
    blurb: () => t("Nobili, villici, cavalieri, fuorilegge, mansioni: ruoli che nessuno dichiara e che si deducono."),
    types: ["hasRole", "sameRole", "roleDirection", "roleOnObjectType", "roleSatisfies", "roleAllInRoom", "onlyOfOwnRole"],
  },
  {
    id: "pieces",
    title: () => t("Pezzi degli scacchi"),
    blurb: () => t("Pedone, cavallo, alfiere, torre, regina, re: che pezzo è e che cosa vede (persone, oggetti, stanze, celle)."),
    types: ["hasPiece", "seesCount", "seesTarget"],
  },
  {
    id: "places",
    title: () => t("Luoghi speciali"),
    blurb: () => t("Chi è in mare, su una nave o a terra; i luoghi da identificare; i sigilli."),
    types: ["inSea", "onShip", "inPlaceNamed", "onSeal"],
  },
  {
    id: "lights",
    title: () => t("Al buio"),
    blurb: () => t("Chi è illuminato da chi, e quante luci vede."),
    types: ["litBy", "inPurple", "lightsSeen"],
  },
  {
    id: "floors",
    title: () => t("Treno e grattacielo"),
    blurb: () => t("Su quale vagone o piano si trova, rispetto agli altri."),
    types: ["floorOrder", "onFloor"],
  },
];

const OTHER = { id: "other", title: () => t("Altri indizi"), blurb: () => "", types: [] };

// The family a clue type is in ("other" when it is in none).
export function familyIdOf(typeId) {
  return CLUE_FAMILIES.find((family) => family.types.includes(typeId))?.id ?? OTHER.id;
}

// `typeIds` grouped in families, in the order above; only the families that have one. Each: { id, title, blurb, ids }.
export function familiesFor(typeIds) {
  const wanted = new Set(typeIds);
  const grouped = [...CLUE_FAMILIES, OTHER]
    .map((family) => ({
      ...family,
      ids: family === OTHER ? typeIds.filter((id) => familyIdOf(id) === OTHER.id) : family.types.filter((id) => wanted.has(id)),
    }))
    .filter((family) => family.ids.length > 0);
  return grouped;
}
