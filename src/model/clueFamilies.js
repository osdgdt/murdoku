// The families the clue pickers are organized in (the editor's "+ Indizio" window and the review page of the reader): first the
// subject, then the clue. Not the glossary's families, which are ordered for teaching; these are ordered for choosing.
// Every clue type (but the internal rules) is in exactly one family: test/test-clue-families.js fails when a new type is not listed here.
import { t } from "../i18n/i18n.js";

export const CLUE_FAMILIES = [
  {
    id: "near",
    title: () => t("Vicino a qualcosa o a qualcuno"),
    blurb: () => t("Accanto, in diagonale, tra due, di fronte, più vicino a uno che a un altro."),
    types: ["adjacent", "diagonal", "sameDiagonal", "between", "facing", "closerTo", "onlyPersonNear"],
  },
  {
    id: "objects",
    title: () => t("Su un oggetto, a un muro, in un angolo"),
    blurb: () => t("Su una sedia o un tappeto, davanti a una finestra, accanto a un muro, negli angoli."),
    types: ["onObjectType", "seated", "onSeal", "inFrontOfWindow", "nextToWall", "inCorner", "inRoomCorner"],
  },
  {
    id: "direction",
    title: () => t("Direzioni"),
    blurb: () => t("Nord, sud, est, ovest: a quale distanza e rispetto a chi."),
    types: ["directionDistance", "someoneAtDirectionDistance", "someoneAtOffset", "extremeInDirection"],
  },
  {
    id: "lines",
    title: () => t("Righe e colonne"),
    blurb: () => t("Una riga o una colonna precisa, pari o dispari, o la stessa di qualcun altro."),
    types: ["inRowOrCol", "rowOrColParity", "rowOrColAdjacentTo", "sharesWith"],
  },
  {
    id: "rooms",
    title: () => t("Stanze"),
    blurb: () => t("In quale stanza (o gruppo di stanze) si trova un personaggio."),
    types: ["inRoom", "inRooms", "zoneAdjacentTo", "objectInRoom", "aloneInRoom"],
  },
  {
    id: "people",
    title: () => t("Da solo o con altre persone"),
    blurb: () => t("Da solo con qualcuno, l'unico che…, qualcun altro nella stanza che…"),
    types: [
      "onlyTheseInRoom",
      "aloneWithPerson",
      "aloneWithPersonProperty",
      "onlyOneWithProperty",
      "someoneInRoomWithProperty",
      "peopleInOwnRoom",
      "allInOwnRoom",
    ],
  },
  {
    id: "scene",
    title: () => t("Fatti sulla scena"),
    blurb: () => t("Indizi generali: non riguardano un personaggio solo, ma tutta la scena."),
    types: [
      "peopleIn",
      "peopleNear",
      "noOneWithProperty",
      "exactlyNWithProperty",
      "everyObjectTypeNear",
      "sameRoomTogether",
      "roomsWithStateCount",
      "emptyRoomsSameSize",
      "sameRoomSizeAs",
    ],
  },
  {
    id: "roles",
    title: () => t("Ruoli nascosti"),
    blurb: () => t("Nobili, villici, cavalieri, fuorilegge, mansioni: ruoli che nessuno dichiara e che si deducono."),
    types: ["hasRole", "roleDirection", "roleOnObjectType", "roleAllInRoom"],
  },
  {
    id: "pieces",
    title: () => t("Pezzi degli scacchi"),
    blurb: () => t("Pedone, cavallo, alfiere, torre, regina, re: che pezzo è e che cosa vede (persone, oggetti, stanze, celle)."),
    types: ["hasPiece", "seesCount", "seesTarget"],
  },
  {
    id: "sea",
    title: () => t("Mare e luoghi"),
    blurb: () => t("Chi è in mare, su una nave o a terra; i luoghi da identificare."),
    types: ["inSea", "onShip", "inPlaceNamed"],
  },
  {
    id: "floors",
    title: () => t("Treno e grattacielo"),
    blurb: () => t("Su quale vagone o piano si trova, rispetto agli altri."),
    types: ["sameFloor", "floorOrder", "onFloor"],
  },
  {
    id: "logic",
    title: () => t("Combinare gli indizi"),
    blurb: () => t("Due indizi uniti da «oppure» o da «e inoltre», o un indizio su un insieme di persone."),
    types: ["orClue", "orGeneral", "someoneOfSet"],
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
