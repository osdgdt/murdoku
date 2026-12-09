// What a role lets its people do, in sentences: for the glossary and the window of the case being played.

import { ROLE_RULE_LABELS, FACING_LABELS, isChessPiece } from "./roles.js";
import { t } from "../i18n/i18n.js";

const PIECE_SIGHT = {
  pawn: t("Vede le due caselle in diagonale davanti a sé."),
  knight: t("Vede le otto caselle dove salterebbe un cavallo degli scacchi: niente gli blocca la vista."),
  king: t("Vede le otto caselle intorno a sé."),
  bishop: t("Vede lungo le diagonali, fino alla prima persona o al primo mobile su cui non si può stare."),
  rook: t("Vede lungo la riga e la colonna, fino alla prima persona o al primo mobile su cui non si può stare."),
  queen: t("Vede lungo righe, colonne e diagonali, fino alla prima persona o al primo mobile su cui non si può stare."),
};

export function roleFacts(def, { count } = {}) {
  const lines = [`${ROLE_RULE_LABELS[def.rule] ?? ROLE_RULE_LABELS.none}.`];
  if (def.rule === "inNoble" || def.rule === "notInNoble") lines.push(t("Le aree nobili sono le stanze con la corona ♛."));
  if (def.rule === "onRoleCell") lines.push(t("Le sue caselle hanno la cornice tratteggiata con la sua iniziale."));
  if (isChessPiece(def.piece)) {
    lines.push(PIECE_SIGHT[def.piece]);
    if (def.piece === "pawn") lines.push(t("Guarda {way}.", { way: FACING_LABELS[def.facing === "south" ? "south" : "north"] }));
  }
  if (Number.isInteger(count)) lines.push(t("In questo caso sono: {n}.", { n: count }));
  return lines;
}
