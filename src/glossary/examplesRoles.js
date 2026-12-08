// Glossary entries of the hidden roles (see examples.js for the format of an entry). Kept apart so that examples.js stays small.
import { t } from "../i18n/i18n.js";

const OPEN = [".....", ".....", ".....", ".....", "....."];
const TWO_ROOMS = ["AAABB", "AAABB", "AAABB", "AAABB", "AAABB"];
const ONE_ROOM = ["AAAAA", "AAAAA", "AAAAA", "AAAAA", "AAAAA"];
const FOUR_ROOMS = ["AAABB", "AAABB", "CCCDD", "CCCDD", "CCCDD"];
const ROOM_NAMES = () => ({ A: t("Cucina"), B: t("Salotto"), C: t("Studio"), D: t("Bagno") });

export const ROLE_ENTRIES = [
  {
    id: "hasRole",
    type: "hasRole",
    family: "roles",
    owner: "a",
    params: { roleId: "@r:noble" },
    board: false,
    explain: () =>
      t(
        "Il personaggio ha un certo ruolo (nobile, villico, cavaliere, fuorilegge, una mansione…). Nessuno dice i ruoli apertamente: si deducono dagli indizi, e un ruolo decide dove si può stare (le aree nobili ♛, le caselle riservate). Si può anche dire solo «ha un ruolo»."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      roles: {
        defs: { noble: ["Nobile", "inNoble"], villager: ["Villico", "notInNoble"], knight: ["Cavaliere", "none"] },
        noble: ["A"],
        everyone: true,
        who: { a: "noble", b: "villager", c: "knight" },
      },
      cast: { b: { at: [1, 3] }, c: { at: [3, 2] } },
    },
  },
  {
    id: "sameRole",
    type: "sameRole",
    family: "roles",
    owner: "a",
    params: { relation: "same", targetId: "@c:b" },
    board: false,
    explain: () =>
      t(
        "Il personaggio e l'altra persona hanno lo stesso ruolo (la stessa squadra, per esempio), oppure uno diverso. Quale ruolo, va dedotto."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      roles: {
        defs: { knight: ["Cavaliere", "none"], villager: ["Villico", "none"] },
        everyone: true,
        who: { a: "knight", b: "knight", c: "villager" },
      },
      cast: { b: { at: [1, 3] }, c: { at: [3, 2] } },
    },
  },
  {
    id: "roleDirection",
    type: "roleDirection",
    family: "roles",
    owner: "a",
    params: { direction: "north", roleId: "@r:knight" },
    explain: () =>
      t(
        "Il personaggio sta da quella parte (a nord, a sud, a est o a ovest) di tutte le altre persone con un certo ruolo: ognuna, senza eccezioni, e ce ne dev'essere almeno una."
      ),
    world: {
      map: OPEN,
      labels: true,
      roles: {
        defs: { knight: ["Cavaliere", "none"] },
        who: { a: null, b: "knight", c: "knight", d: null },
      },
      cast: { b: { at: [3, 1] }, c: { at: [4, 3] }, d: { at: [0, 4] } },
    },
  },

  {
    id: "roleOnObjectType",
    type: "roleOnObjectType",
    family: "roles",
    owner: null,
    params: { roleId: "@r:knight", objectTypeId: "carpet", quantifier: "some" },
    explain: () => t("Almeno una persona con quel ruolo sta sopra un oggetto di quel tipo (o, con «tutte», lo fanno tutte)."),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: null, b: "knight", c: "knight" } },
      objects: [{ type: "carpet", at: [2, 0] }],
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [3, 2] } },
    },
    falseCast: { b: [2, 3] },
  },

  {
    id: "roleSatisfies",
    type: "roleSatisfies",
    family: "roles",
    owner: null,
    params: { roleId: "@r:knight", quantifier: "some", customClue: { type: "adjacent", params: { targetId: "@o:0" } } },
    explain: () =>
      t(
        "Dice di chi ha un certo ruolo una cosa qualsiasi, scelta fra tutti gli indizi su una persona (accanto a un oggetto, in una stanza, a nord di qualcuno…). Basta che la soddisfi almeno una persona con quel ruolo, oppure, con «tutte», devono soddisfarla tutte."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: null, b: "knight", c: "knight" } },
      objects: [{ type: "lamp", at: [2, 1] }],
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [4, 3] } },
    },
    falseCast: { b: [3, 4] },
  },
  {
    id: "onlyOfOwnRole",
    type: "onlyOfOwnRole",
    family: "roles",
    owner: "a",
    params: { property: "sittingOn", objectTypeId: "chair" },
    explain: () =>
      t(
        "Il personaggio ha una certa caratteristica (qui: è seduto su una sedia) e nessun altro con il suo stesso ruolo ce l'ha. Chi ha un altro ruolo può averla."
      ),
    world: {
      map: ONE_ROOM,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: "knight", b: "knight", c: null } },
      objects: [
        { type: "chair", at: [1, 1] },
        { type: "chair", at: [2, 2] },
      ],
      cast: { a: { at: [1, 1] }, b: { at: [3, 0] }, c: { at: [4, 4] } },
    },
    falseCast: { b: [2, 2] },
  },
  {
    id: "roleAllInRoom",
    type: "roleAllInRoom",
    family: "roles",
    owner: null,
    params: { roleId: "@r:knight", zoneId: "@z:C" },
    explain: () => t("Tutte le persone con un certo ruolo, senza eccezioni, si trovano in quella stanza."),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: null, b: "knight", c: "knight" } },
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [3, 2] } },
    },
    falseCast: { c: [1, 4] },
  },
];
