import { customClueText } from "./clueText.js";
import { currentClue, narrowClue } from "./clueUpgrade.js";
import { PLACEMENT_CLUES } from "./clues/placement.js";
import { ROOMS_CLUES } from "./clues/rooms.js";
import { SCENE_CLUES } from "./clues/scene.js";
import { LOGIC_CLUES } from "./clues/logic.js";
import { ROLES_CLUES } from "./clues/roles.js";
import { TERRAIN_CLUES } from "./clues/terrain.js";
import { PLACE_NAME_CLUES } from "./clues/placeNames.js";
import { FLOOR_CLUES } from "./clues/floors.js";
import { PIECE_CLUES } from "./clues/pieces.js";
import { t, getLanguage, withTense, getTense } from "../i18n/i18n.js";

// Each clue type declares its label, the shape of its params (for the builder UI),
// and a describe() function for human-readable text. Predicate logic lives in
// solver/predicates/ (kept separate so the solver module has no DOM/UI concerns).
//
// `scope` says who can hold this clue type:
// - "character" (default, omitted): attached to one character's card, describes
//   that character's own position ("È accanto a...").
// - "generic": a puzzle-wide scene fact, not owned by any character
//   (clue.characterId is null) — e.g. "Nessuno si trova in questa stanza."
//
// Every clue — whatever its type — can also be flipped to its negation via
// `clue.negate` (a checkbox in the builder UI, not a param), instead of
// registering a mirror-image type for each one; see describeClue() below and
// buildPredicate() in predicates.js. (Older "not…" types, and the ones a more
// general type fully subsumes, no longer exist: model/migrations.js rewrites
// the clues of old puzzles into the unified form when they are loaded.)
//
// Sentences are always written in the PRESENT here; describeClue() puts them in
// the tense the puzzle asks for (`puzzle.tense`, see i18n/tense.js).

export const CLUE_TYPES = {
  ...PLACEMENT_CLUES,
  ...ROOMS_CLUES,
  ...SCENE_CLUES,
  ...LOGIC_CLUES,
  ...ROLES_CLUES,
  ...PIECE_CLUES,
  ...TERRAIN_CLUES,
  ...PLACE_NAME_CLUES,
  ...FLOOR_CLUES,
};

export function characterClueTypeIds() {
  return Object.keys(CLUE_TYPES).filter((id) => CLUE_TYPES[id].scope !== "generic" && !CLUE_TYPES[id].internal);
}

export function genericClueTypeIds() {
  return Object.keys(CLUE_TYPES).filter((id) => CLUE_TYPES[id].scope === "generic" && !CLUE_TYPES[id].internal);
}

// Turns "È accanto a X." into "Non è accanto a X." — a plain "Non " prefix
// (lowercasing the first letter) reads correctly for the vast majority of
// phrasings, which all open with a verb (È.../Si trova.../Condivide...), in any
// tense. The few built around a quantifier or a subject ("Nessuno...", "A e
// B...") override this with their own `negatedDescribe` instead, since a blind
// prefix would misplace the negation or double it up ("non nessuno...").
function negateText(text) {
  if (!text) return text;
  if (getLanguage() === "en") return negateEnglish(text);
  // A sentence that opens with a quantity ("Esattamente una persona...", "2 stanze...")
  // cannot take a bare "Non" ("Non esattamente..."): it is denied as a whole.
  const first = text.split(" ")[0].toLowerCase();
  if (first === "esattamente" || /^\d/.test(first))
    return t("Non è vero che {text}", { text: text.charAt(0).toLowerCase() + text.slice(1) });
  return "Non " + text.charAt(0).toLowerCase() + text.slice(1);
}

// English clue sentences are all written to open with one of these verbs, so
// negating is a plain substitution of the opening word. Anything unexpected
// falls back to an explicit (if wordier) wrapper instead of a wrong sentence.
const EN_NEGATIONS = {
  Is: "Is not",
  Was: "Was not",
  Shares: "Does not share",
  Stands: "Does not stand",
  Sits: "Does not sit",
  Has: "Does not have",
  Faces: "Does not face",
  Lies: "Does not lie",
  Stood: "Did not stand",
  Sat: "Did not sit",
  Shared: "Did not share",
  Had: "Did not have",
};
function negateEnglish(text) {
  const [first, ...rest] = text.split(" ");
  if (EN_NEGATIONS[first]) return [EN_NEGATIONS[first], ...rest].join(" ");
  if (first === "Will") return ["Will not", ...rest].join(" "); // "Will be…" -> "Will not be…"
  const tense = getTense();
  const opener = tense === "past" ? "It was not true that " : tense === "future" ? "It will not be true that " : "It is not true that ";
  return opener + text.charAt(0).toLowerCase() + text.slice(1);
}

// The sentence for a clue, in the tense of the puzzle (present when it has no
// preference). Passing no puzzle gives the present.
// A clue may carry its own words (`clue.text`, chosen by the author): they replace the automatic sentence everywhere the clue is
// shown (editor, game, print). They are shown as written: no tense change, no translation, no negation prefix (the author wrote the
// whole sentence). `{ auto: true }` asks for the automatic sentence anyway (what the editor shows as the suggestion).
export function describeClue(original, puzzle, { auto = false } = {}) {
  const clue = currentClue(original); // an old clue met outside a document says what it says today
  const custom = auto ? "" : customClueText(clue);
  if (custom) return custom;
  if (!CLUE_TYPES[clue.type]) return t("Indizio sconosciuto.");
  // a merged type speaks with the words of its internal form (the same sentence as before the merge), when it has one
  const narrow = narrowClue(clue);
  const said = narrow !== clue && CLUE_TYPES[narrow.type] && !CLUE_TYPES[clue.type].ownSentence?.(clue.params || {}) ? narrow : clue;
  const def = CLUE_TYPES[said.type];
  return withTense(puzzle?.tense, () => {
    try {
      if (clue.negate) {
        if (def.negatedDescribe) return def.negatedDescribe(said.params || {}, puzzle);
        return negateText(def.describe(said.params || {}, puzzle));
      }
      return def.describe(said.params || {}, puzzle);
    } catch {
      return t("Indizio incompleto.");
    }
  });
}
