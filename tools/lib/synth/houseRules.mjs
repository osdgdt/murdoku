// The house rules of the generated cases live in the app (src/solver/houseRules.js), where the repair of a case made by the
// network reads them too; the synthetic generator (synth/case.mjs) takes them from here.
export const { HOUSE_RULES, houseRuleProblems, clueBreaksHouseRules } = await import("../../../src/solver/houseRules.js");
