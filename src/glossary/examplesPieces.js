// Glossary entries of the chess pieces (see examples.js for the format of an entry). Kept apart so that examples.js stays small.
import { t } from "../i18n/i18n.js";

const OPEN = [".....", ".....", ".....", ".....", "....."];
const FOUR_ROOMS = ["AAABB", "AAABB", "CCCDD", "CCCDD", "CCCDD"];
const ROOM_NAMES = () => ({ A: t("Cucina"), B: t("Salotto"), C: t("Studio"), D: t("Bagno") });

export const PIECE_ENTRIES = [
  {
    id: "hasPiece",
    type: "hasPiece",
    family: "pieces",
    owner: "a",
    params: { piece: ["knight"] },
    board: false,
    explain: () =>
      t(
        "Alcuni ruoli sono pezzi degli scacchi (pedone, cavallo, alfiere, torre, regina, re). Nessuno dice che pezzo è chi: si deduce dagli indizi. Questo indizio lo dice apertamente: il personaggio è proprio quel pezzo."
      ),
    world: {
      map: OPEN,
      roles: {
        defs: { knight: ["Cavallo (scacchi)", "none", "knight"], bishop: ["Alfiere", "none", "bishop"] },
        who: { a: "knight", b: "bishop", c: null },
      },
      cast: { b: { at: [1, 3] }, c: { at: [3, 1] } },
    },
  },
  {
    id: "seesCount",
    type: "seesCount",
    family: "pieces",
    owner: "a",
    params: { what: "people", comparison: "exactly", count: 1 },
    explain: () =>
      t(
        "Il personaggio è un pezzo degli scacchi e vede un certo numero di persone, oggetti, altre stanze o celle libere. L'alfiere vede lungo le diagonali, la torre lungo righe e colonne, la regina in tutte e due; si fermano alla prima persona o al primo mobile su cui nessuno può stare (che vedono). Il cavallo salta, il re vede le 8 caselle intorno, il pedone le 2 diagonali davanti a sé. Chi non è un pezzo non vede niente."
      ),
    tip: () => t("Anche «almeno» e «al massimo»: e, negato, «non vede esattamente»."),
    world: {
      map: OPEN,
      roles: { defs: { bishop: ["Alfiere", "none", "bishop"] }, who: { a: "bishop", b: null, c: null, d: null } },
      cast: { b: { at: [1, 1] }, c: { at: [3, 3] }, d: { at: [0, 4] } },
    },
  },
  {
    id: "seesTarget",
    type: "seesTarget",
    family: "pieces",
    owner: "a",
    params: { targetId: "@c:b" },
    explain: () => t("Il personaggio è un pezzo degli scacchi e tra quello che vede c'è proprio quella persona (o quell'oggetto)."),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { bishop: ["Alfiere", "none", "bishop"] }, who: { a: "bishop", b: null, c: null } },
      cast: { b: { at: [4, 2] }, c: { at: [2, 0] } },
    },
  },
];
