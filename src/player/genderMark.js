// The ♂/♀ beside a character's name. Many clues speak of men and women, and the avatar alone does not always say which is which.
// A character with no gender recorded shows nothing.
import { el } from "../util/dom.js";
import { t } from "../i18n/i18n.js";

const MARKS = { male: "♂", female: "♀" };

export const genderWord = (character) => (character.gender === "male" ? t("uomo") : character.gender === "female" ? t("donna") : null);

// The symbol alone (for a button, whose label says the word), or followed by the word for a screen reader.
export function genderMarks(character, { spoken = true } = {}) {
  const word = genderWord(character);
  if (!word) return [];
  const mark = el("span", { class: "gender-mark", "aria-hidden": "true", title: word }, MARKS[character.gender]);
  return spoken ? [mark, el("span", { class: "visually-hidden" }, ` (${word})`)] : [mark];
}
