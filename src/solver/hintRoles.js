// Hints about hidden roles. A case with roles hides who is what as well as where they stand; the human solver (techniques/engine.js,
// «roleDeduction») works out whose role is certain from the clues and what the player has placed. Each such fact becomes a step
// of the hint chain, `roleKnown`, so the help also says "Anna is a bishop" and why. Never throws: a hint without it is still a hint.
import { hasRoles, roleName } from "../model/roles.js";
import { humanSolve } from "./techniques/engine.js";
import { resolveWitnessClues } from "./hintExplain.js";
import { t } from "../i18n/i18n.js";

// Work the human solver may spend on this (the same order of magnitude as attachTechniques).
const ROLE_HINT_WORK = 1_000_000;
// More than this many role facts at once is a wall of text: the first ones come first, the rest follow on the next hint.
const MAX_ROLE_STEPS = 4;
// The steps that say "nothing more" (they come last in a chain); the role facts go before them.
const TERMINAL_TYPES = new Set(["noHint", "noFurtherDeduction", "tooComplex"]);

export function roleKnownMessage(puzzle, character, roleId) {
  return roleId
    ? t("{name} ha il ruolo: {role}.", { name: character.name, role: roleName(puzzle, roleId) })
    : t("{name} non ha nessun ruolo.", { name: character.name });
}

// The facts about roles the human solver reaches from `placements`: [{ characterId, roleId (null: no role), clueIds }]
export function roleFacts(puzzle, placements, { maxWork = ROLE_HINT_WORK } = {}) {
  if (!hasRoles(puzzle)) return [];
  let result;
  try {
    result = humanSolve(puzzle, { placements, maxLevel: "hard", maxWork });
  } catch {
    return [];
  }
  const facts = new Map();
  for (const step of result.steps) {
    if (step.technique !== "roleDeduction" || step.role === undefined || facts.has(step.characterId)) continue;
    facts.set(step.characterId, {
      characterId: step.characterId,
      roleId: step.role === "" ? null : step.role,
      clueIds: step.clueIds ?? [],
    });
  }
  return [...facts.values()];
}

// Adds a `roleKnown` step per fact (a person whose role the player cannot know yet) to the chain, before its closing notes.
export function attachRoleSteps(puzzle, steps, placements, options) {
  const facts = roleFacts(puzzle, placements, options).slice(0, MAX_ROLE_STEPS);
  if (facts.length === 0) return;
  const added = facts.map(({ characterId, roleId, clueIds }) => {
    const character = puzzle.characters.find((c) => c.id === characterId);
    return {
      type: "roleKnown",
      variant: "info",
      characterId,
      roleId,
      technique: "roleDeduction",
      involvedClues: resolveWitnessClues(puzzle, clueIds),
      message: roleKnownMessage(puzzle, character, roleId),
    };
  });
  // "no deduction" is no longer true: drop it
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i].type === "noHint") steps.splice(i, 1);
  const at = steps.findIndex((s) => TERMINAL_TYPES.has(s.type));
  steps.splice(at < 0 ? steps.length : at, 0, ...added);
}
