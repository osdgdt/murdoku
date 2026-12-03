import { idsOf } from "../../model/targetSets.js";
// Clue types about the floors of a skyscraper (model/clues/floors.js). Floor 0 is the highest.
import { floorOf } from "../../model/sectors.js";
import { posOfCharacter, anyOf } from "./helpers.js";

export const builders = {
  // (the target may be a set of people: the same floor as any of them)
  sameFloor: ({ puzzle, ownerId, params }) => {
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      const ids = idsOf(params.targetId);
      if (!a || ids.length === 0) return undefined;
      const floor = floorOf(puzzle.grid, a.row);
      return anyOf(
        ids.map((id) => {
          const b = posOfCharacter(pm, id);
          return b ? floor >= 0 && floor === floorOf(puzzle.grid, b.row) : undefined;
        })
      );
    };
  },

  floorOrder: ({ puzzle, ownerId, params }) => {
    const order = (mine, theirs) => {
      if (mine < 0 || theirs < 0) return false;
      switch (params.relation) {
        case "higher":
          return mine < theirs;
        case "lower":
          return mine > theirs;
        case "justAbove":
          return mine === theirs - 1;
        case "justBelow":
          return mine === theirs + 1;
        default:
          return false;
      }
    };
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      const ids = idsOf(params.targetId);
      if (!a || ids.length === 0) return undefined;
      const mine = floorOf(puzzle.grid, a.row);
      return anyOf(
        ids.map((id) => {
          const b = posOfCharacter(pm, id);
          return b ? order(mine, floorOf(puzzle.grid, b.row)) : undefined;
        })
      );
    };
  },

  onFloor: ({ puzzle, ownerId, params }) => {
    // one floor, or several: on any of them
    const indexes = idsOf(params.floorId).map((id) => (puzzle.grid.sectors ? puzzle.grid.sectors.findIndex((s) => s.id === id) : -1));
    return (pm) => {
      const a = posOfCharacter(pm, ownerId);
      if (!a) return undefined;
      const floor = floorOf(puzzle.grid, a.row);
      return indexes.some((index) => index >= 0 && floor === index);
    };
  },
};
