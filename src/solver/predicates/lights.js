import { lightReaches } from "../../model/lights.js";
import { idsOf } from "../../model/targetSets.js";
import { posOfCharacter, countVerdict } from "./helpers.js";

// The victim carries no light (so no clue depends on where she is).

// How many of the others light the owner: at least those already placed there (lo), at most those plus whoever is still to be
// placed (hi). Null while the owner is not on the map.
function lightsOn(puzzle, ownerId, pm, isComplete) {
  const at = posOfCharacter(pm, ownerId);
  if (!at) return null;
  let lo = 0;
  let open = 0;
  for (const character of puzzle.characters) {
    if (character.id === ownerId || character.isVictim) continue;
    const pos = posOfCharacter(pm, character.id);
    if (!pos) open++;
    else if (lightReaches(puzzle.grid, pos, at)) lo++;
  }
  return { lo, hi: isComplete ? lo : lo + open };
}

export const builders = {
  // (the target may be a set of people: in the light of any of them)
  litBy: ({ puzzle, ownerId, params }) => {
    const dark = puzzle.characters.find((c) => c.isVictim)?.id;
    const targets = idsOf(params.targetId).filter((id) => id !== ownerId && id !== dark);
    return (pm) => {
      const at = posOfCharacter(pm, ownerId);
      if (!at || targets.length === 0) return undefined;
      let open = false;
      for (const id of targets) {
        const pos = posOfCharacter(pm, id);
        if (!pos) open = true;
        else if (lightReaches(puzzle.grid, pos, at)) return true;
      }
      return open ? undefined : false;
    };
  },
  inPurple: ({ puzzle, ownerId }) => {
    return (pm, isComplete) => {
      const seen = lightsOn(puzzle, ownerId, pm, isComplete);
      return seen ? countVerdict(seen.lo, seen.hi, 1, "atLeast") : undefined;
    };
  },
  lightsSeen: ({ puzzle, ownerId, params }) => {
    const wanted = Number.isFinite(params.count) ? params.count : 1;
    return (pm, isComplete) => {
      const seen = lightsOn(puzzle, ownerId, pm, isComplete);
      return seen ? countVerdict(seen.lo, seen.hi, wanted, params.countCompare) : undefined;
    };
  },
};
