// Combinators that wrap other clues.
// Each builder: ({ clue, puzzle, ownerId, params }) -> predicate (pm, isComplete) -> true|false|undefined.
import { buildPredicate } from "./index.js";
import { characterHasProperty } from "./helpers.js";

// "A and B": false as soon as either side is known-false, undefined while one is undecided and none is false, true when both hold.
function andBuilder({ puzzle, ownerId, params }) {
  return (pm, isComplete) => {
    const subA = { characterId: ownerId, type: params.a?.type, params: params.a?.params || {}, negate: params.a?.negate };
    const subB = { characterId: ownerId, type: params.b?.type, params: params.b?.params || {}, negate: params.b?.negate };
    const resA = buildPredicate(subA, puzzle)(pm, isComplete);
    const resB = buildPredicate(subB, puzzle)(pm, isComplete);
    if (resA === false || resB === false) return false;
    if (resA === undefined || resB === undefined) return undefined;
    return true;
  };
}

export const builders = {
  // one condition of «più condizioni», on its own (the editor's check of a draft, the tests): the property of the owner
  hasProperty:
    ({ puzzle, ownerId, params }) =>
    (pm, isComplete) =>
      characterHasProperty(puzzle, pm, ownerId, params, isComplete),
  // A set of people: true as soon as one of them satisfies the nested (person) clue, false only when all of them settle on false,
  // undecided while one is and none holds. «no» (outside, in buildPredicate) is «none of them».
  someoneOfSet: ({ puzzle, params }) => {
    const nested = params.customClue;
    const ids = Array.isArray(params.personIds) ? params.personIds : [];
    if (!nested?.type || ids.length === 0) return () => undefined;
    const parts = ids.map((id) =>
      buildPredicate({ characterId: id, type: nested.type, params: nested.params || {}, negate: nested.negate }, puzzle)
    );
    return (pm, isComplete) => {
      let undecided = false;
      for (const part of parts) {
        const result = part(pm, isComplete);
        if (result === true) return true;
        if (result === undefined) undecided = true;
      }
      return undecided ? undefined : false;
    };
  },
  orGeneral: (args) => builders.orClue(args),
  orClue: ({ clue, puzzle, ownerId, params }) => {
    if (params.joiner === "and") return andBuilder({ puzzle, ownerId, params });
    // Sound three-way OR over two whole sub-clues (see clueTypes.js): true
    // as soon as either side is already known-true, undefined only while
    // BOTH sides are still undecided, false only once both are settled and
    // neither holds. Reuses buildPredicate() (not just the positive half)
    // so a sub-clause can itself be negated.
    return (pm, isComplete) => {
      const subA = { characterId: ownerId, type: params.a?.type, params: params.a?.params || {}, negate: params.a?.negate };
      const subB = { characterId: ownerId, type: params.b?.type, params: params.b?.params || {}, negate: params.b?.negate };
      const resA = buildPredicate(subA, puzzle)(pm, isComplete);
      const resB = buildPredicate(subB, puzzle)(pm, isComplete);
      if (resA === true || resB === true) return true;
      if (resA === undefined || resB === undefined) return undefined;
      return false;
    };
  },
};
