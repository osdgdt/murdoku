// Portraits made to measure: a character may carry a `look` (hair, colours, accessory) and is then drawn from it instead of from a
// stock icon, so a face travels inside the case itself. Every value is looked up in a table or checked: nothing of the case is
// ever pasted into the drawing as it is.
import { characterIcon } from "../../model/icons.js";
import { isSafeColor } from "../../util/safe.js";
import { frame } from "./characters.js";

const HAIR = {
  short: (c) => ["", `<path d="M19.5 25C19 13 27 9 32 9s13 4 12.5 16c-2-6-6-8-12.5-8s-10.5 2-12.5 8Z" fill="${c}"/>`],
  fringe: (c) => ["", `<path d="M19 28C17 12 26 9 32 9s15 3 13 19l-3-7-3 3-3-4-4 4-4-4-3 4-2-3Z" fill="${c}"/>`],
  parted: (c) => ["", `<path d="M19 28C18 13 26 9 32 10c6-1 14 3 13 18-2-8-7-14-13-13-6-1-11 5-13 13Z" fill="${c}"/>`],
  side: (c) => ["", `<path d="M19.5 25C18 13 27 8 34 9s12 6 10.5 16c-3-9-9-10-12-9-2 5-8 8-13 9Z" fill="${c}"/>`],
  fluffy: (c) => [
    "",
    `<path d="M18 27c-3-4-1-8 2-9-1-5 3-8 7-7 2-4 8-4 11-1 5-1 8 3 7 7 3 2 3 7 0 10-1-6-4-8-6-7-2-3-6-3-8-1-3-2-7-1-8 2-2 0-4 2-5 6Z" fill="${c}"/>`,
  ],
  long: (c) => [
    `<path d="M17 27C15 12 24 8 32 8s17 4 15 19c0 10 2 18 5 24H12c3-6 5-14 5-24Z" fill="${c}"/>`,
    `<path d="M19.5 25C22 13 42 13 44.5 25 40 19 36 17 33 15c-3 5-8 9-13.5 10Z" fill="${c}"/>`,
  ],
};

const ACCESSORY = {
  glasses: () =>
    `<g fill="none" stroke="#3b3028" stroke-width="1.5"><circle cx="27.5" cy="27" r="4.4"/><circle cx="36.5" cy="27" r="4.4"/></g>`,
  beanie: (c) =>
    `<path d="M19 21C19 10 25 6 32 6s13 4 13 15Z" fill="${c}"/><rect x="18.500" y="19" width="27" height="5" rx="2.500" fill="${c}" stroke="rgba(0,0,0,.2)"/>`,
  cap: (c) =>
    `<path d="M19 20C19 11 25 8 32 8s13 3 13 12Z" fill="${c}"/><path d="M19 19h26c8 0 9 4 4 4H19Z" fill="${c}" stroke="rgba(0,0,0,.2)"/>`,
  earring: (c) =>
    `<circle cx="19.5" cy="31.5" r="2" fill="none" stroke="${c}" stroke-width="1.4"/><circle cx="44.5" cy="31.5" r="2" fill="none" stroke="${c}" stroke-width="1.4"/>`,
  bow: (c) => `<path d="M40 13l8-4v10Zm0 0l-8-4v10Z" fill="${c}"/><circle cx="40" cy="13.500" r="2.500" fill="${c}"/>`,
  headset: (c) =>
    `<path d="M18 27C16 6 48 6 46 27" fill="none" stroke="${c}" stroke-width="2.6"/><rect x="15" y="24" width="6" height="9" rx="2.500" fill="${c}"/><rect x="43" y="24" width="6" height="9" rx="2.500" fill="${c}"/>`,
};

const colour = (value, fallback) => (isSafeColor(value) ? value : fallback);

function drawLook(look) {
  const style = Object.hasOwn(HAIR, look.hair) ? look.hair : "short";
  const [back, front] = HAIR[style](colour(look.hairColor, "#2f2420"));
  const extra = (Array.isArray(look.accessories) ? look.accessories : [])
    .filter((name) => Object.hasOwn(ACCESSORY, name))
    .map((name) => ACCESSORY[name](colour(look.accessoryColor, "#5b4a8a")))
    .join("");
  return frame(extra, { skin: colour(look.skin, "#fbd9b8"), back, front, body: colour(look.outfit, "currentColor") });
}

export function portraitOf(character) {
  if (character.look && typeof character.look === "object") return drawLook(character.look);
  return characterIcon(character.isVictim ? "victim" : character.iconId).icon;
}
