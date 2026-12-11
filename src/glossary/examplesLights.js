// Glossary entries of the lights in the dark (see examples.js for the format of an entry).
import { t } from "../i18n/i18n.js";

const TWO_ROOMS = ["AAABB", "AAABB", "AAABB", "AAABB", "AAABB"];
const ROOM_NAMES = () => ({ A: t("Cucina"), B: t("Salotto") });

export const LIGHT_ENTRIES = [
  {
    id: "litBy",
    type: "litBy",
    family: "lights",
    owner: "a",
    params: { targetId: "@c:b" },
    explain: () =>
      t(
        "Al buio ognuno ha una luce che illumina le caselle vicine, anche in diagonale, senza passare i muri. Il personaggio sta in una casella illuminata dalla luce dell'altro."
      ),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, lights: 2, cast: { b: { at: [1, 1] }, c: { at: [3, 4] } } },
  },
  {
    id: "inPurple",
    type: "inPurple",
    family: "lights",
    owner: "a",
    params: {},
    explain: () => t("Dove due luci si toccano diventa viola: il personaggio vede la luce di almeno un'altra persona."),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, lights: 2, cast: { b: { at: [1, 1] }, c: { at: [3, 4] } } },
  },
  {
    id: "lightsSeen",
    type: "lightsSeen",
    family: "lights",
    owner: "a",
    params: { count: 2 },
    explain: () => t("Conta le luci degli altri che arrivano sulla casella del personaggio: la sua non conta."),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, lights: 2, cast: { b: { at: [1, 0] }, c: { at: [3, 1] } } },
  },
];
