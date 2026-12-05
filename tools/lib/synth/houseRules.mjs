// The house rules of the generated cases, in one place: the synthetic generator (synth/case.mjs) and the repair of a case made by
// the network (repair-case, later) read them from here.
//   - "is closer to X than to Y" is never used (BANNED_TYPES of the composer);
//   - clues about the victim ARE allowed (as in the book; the app's own library does without them);
//   - as many people as the map can hold (N people on an N×N map), one of them the victim;
//   - the victim's name starts with V and the suspects are listed in alphabetical order (themes.mjs castNames).
const { BANNED_TYPES } = await import("../../../src/solver/composer.js");

export const HOUSE_RULES = {
  bannedTypes: [...BANNED_TYPES],
  victimClues: true,
  peopleFillCapacity: true,
};
