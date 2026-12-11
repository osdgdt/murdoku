// The words of a case that is not a murder (`puzzle.story = "theft"`): the same rules, no dead body.
import { t } from "../i18n/i18n.js";

export const isTheft = (puzzle) => puzzle?.story === "theft";

export const culpritLine = (puzzle, name) =>
  isTheft(puzzle) ? t("Il furto è opera di: {murderer}", { murderer: name }) : t("L'assassino è: {murderer}", { murderer: name });

// What follows the name of the one the case is about.
export function victimTag(puzzle, character) {
  if (!character.isVictim) return "";
  if (!isTheft(puzzle)) return t(" (Vittima)");
  return character.gender === "female" ? t(" (Derubata)") : t(" (Derubato)");
}
