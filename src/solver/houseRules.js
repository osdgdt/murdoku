// The house rules of the cases the app makes for the network that generates cases, in one place: the synthetic generator
// (tools/lib/synth/) and the repair of a case the network wrote (tools/lib/repair.mjs) read them from here.
//   - "is closer to X than to Y" is never used (BANNED_TYPES of the composer), not even inside another clue;
//   - clues about the victim ARE allowed (as in the book; the app's own library does without them);
//   - as many people as the map can hold (N people on an N×N map: capacityOf), exactly one of them the victim.
// The names (the victim's starts with V, the suspects in alphabetical order) are the generator's business (synth/themes.mjs):
// the repair never renames anybody.
import { BANNED_TYPES } from "./composer.js";
import { capacityOf } from "../model/sectors.js";

export const HOUSE_RULES = Object.freeze({
  bannedTypes: Object.freeze([...BANNED_TYPES]),
  victimClues: true,
  peopleFillCapacity: true,
});

// The types of a clue and of the clues inside it (either-or, conditions, a clue it refers to).
export function clueTypesIn(clue) {
  const types = [];
  const walk = (spec) => {
    if (!spec || typeof spec !== "object") return;
    if (typeof spec.type === "string") types.push(spec.type);
    for (const value of Object.values(spec.params ?? {})) {
      for (const item of Array.isArray(value) ? value : [value])
        if (item && typeof item === "object" && typeof item.type === "string") walk(item);
    }
  };
  walk(clue);
  return types;
}

const victimOf = (puzzle) => puzzle.characters.find((c) => c.isVictim) ?? null;

// Does this clue break a house rule? (a banned type somewhere in it, or it names the victim when that is not allowed)
export function clueBreaksHouseRules(clue, puzzle) {
  if (clueTypesIn(clue).some((type) => HOUSE_RULES.bannedTypes.includes(type))) return true;
  if (HOUSE_RULES.victimClues) return false;
  const victim = victimOf(puzzle);
  return !!victim && (clue.characterId === victim.id || JSON.stringify(clue.params ?? {}).includes(JSON.stringify(victim.id)));
}

// What breaks the house rules, in short Italian sentences ([] when nothing does).
export function houseRuleProblems(puzzle) {
  const problems = [];
  for (const clue of puzzle.clues ?? []) {
    if (clueBreaksHouseRules(clue, puzzle))
      problems.push(`l'indizio ${clue.id} non rispetta le regole di casa (${clueTypesIn(clue).join(", ")})`);
  }
  const victims = (puzzle.characters ?? []).filter((c) => c.isVictim).length;
  if (victims !== 1) problems.push(`le vittime sono ${victims}, deve essercene una`);
  if (HOUSE_RULES.peopleFillCapacity && puzzle.grid?.size) {
    const capacity = capacityOf(puzzle.grid);
    if ((puzzle.characters ?? []).length !== capacity)
      problems.push(`le persone sono ${puzzle.characters.length}, la mappa ne tiene ${capacity}`);
  }
  return problems;
}
