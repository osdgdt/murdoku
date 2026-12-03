import { t } from "../../i18n/i18n.js";
import { targetLabel, joinOr } from "./shared.js";
import { CHESS_PIECES, PIECE_LABELS, PIECE_NOUNS } from "../roles.js";
import { idsOf } from "../targetSets.js";

// Clues about the chess pieces that some hidden roles are (see model/roles.js `piece`, and model/sight.js for what a piece sees).
// `pieces: true` marks a type that only makes sense in a case with such roles (the editor and the suggestions leave it out
// otherwise, like the clues about floors).

export const SEES_WHAT = ["people", "objects", "rooms", "cells"];
export const SEES_COMPARISONS = ["exactly", "atLeast", "atMost"];

// «1 persona» / «3 persone»: the thing that is counted, in the right number.
function countedThings(what, n) {
  const one = n === 1;
  switch (what) {
    case "objects":
      return one ? t("{n} oggetto", { n }) : t("{n} oggetti", { n });
    case "rooms":
      return one ? t("{n} stanza", { n }) : t("{n} stanze", { n });
    case "cells":
      return one ? t("{n} cella libera", { n }) : t("{n} celle libere", { n });
    default:
      return one ? t("{n} persona", { n }) : t("{n} persone", { n });
  }
}

// «un cavallo né un alfiere»: the words of a list that is all denied.
function joinNor(items) {
  if (items.length <= 1) return items[0] ?? "";
  return t("{list} né {last}", { list: items.slice(0, -1).join(", "), last: items[items.length - 1] });
}

const nouns = (pieces) => idsOf(pieces).map((p) => PIECE_NOUNS[p] || "?");

export const PIECE_CLUES = {
  // «È un cavallo» / «Non è una torre»: the piece the person is, said openly (the role is still to be deduced from the others).
  hasPiece: {
    pieces: true,
    label: t("È un certo pezzo degli scacchi"),
    params: [
      {
        name: "piece",
        kind: "enum",
        multi: true,
        values: CHESS_PIECES,
        labels: PIECE_LABELS,
        label: t("Pezzo"),
      },
    ],
    describe: (params) =>
      idsOf(params.piece).length > 1
        ? t("È {pieces}.", { pieces: joinOr(nouns(params.piece)) })
        : t("È {pieces}.", { pieces: nouns(params.piece)[0] ?? "?" }),
    negatedDescribe: (params) => t("Non è {pieces}.", { pieces: joinNor(nouns(params.piece)) }),
  },
  // «Vede esattamente 2 persone»: how many people / objects / other rooms / free cells the piece sees from where it stands.
  // Only a piece can see: a person without a piece role makes the clue false.
  seesCount: {
    pieces: true,
    label: t("Vede un certo numero di persone, oggetti, stanze o celle"),
    params: [
      {
        name: "what",
        kind: "enum",
        values: SEES_WHAT,
        labels: { people: t("Persone"), objects: t("Oggetti"), rooms: t("Altre stanze"), cells: t("Celle libere") },
        label: t("Che cosa"),
      },
      {
        name: "comparison",
        kind: "enum",
        values: SEES_COMPARISONS,
        labels: { exactly: t("Esattamente"), atLeast: t("Almeno"), atMost: t("Al massimo") },
        label: t("Quante"),
      },
      { name: "count", kind: "number", min: 0, suggestMax: 6, label: t("Numero") },
    ],
    describe: (params) => {
      const things = countedThings(params.what, params.count);
      if (params.comparison === "atLeast") return t("Vede almeno {things}.", { things });
      if (params.comparison === "atMost") return t("Vede al massimo {things}.", { things });
      return t("Vede esattamente {things}.", { things });
    },
    negatedDescribe: (params) => {
      const things = countedThings(params.what, params.count);
      if (params.comparison === "atLeast") return t("Vede meno di {things}.", { things });
      if (params.comparison === "atMost") return t("Vede più di {things}.", { things });
      return t("Non vede esattamente {things}.", { things });
    },
  },
  // «Vede Anna» / «Vede una sedia»: somebody or something is among what the piece sees.
  seesTarget: {
    pieces: true,
    label: t("Vede una persona o un oggetto"),
    params: [{ name: "targetId", kind: "characterOrObject", noZone: true, set: true, label: t("Bersaglio") }],
    describe: (params, puzzle) => t("Vede {v}.", { v: targetLabel(puzzle, params.targetId) }),
    negatedDescribe: (params, puzzle) => t("Non vede {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
};
