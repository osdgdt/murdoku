// A clue can target «chi ha il ruolo X» (e.g. «tre colonne a ovest dell'Acrobata») wherever it takes a person, a room or an
// object: the target is the synthetic id `role:<roleId>`, in the same slot of the parameters as a character id. It stands for
// every person who has that role (which of them it is stays hidden until the roles are deduced).
const ROLE_TARGET_PREFIX = "role:";

export const roleTargetId = (roleId) => ROLE_TARGET_PREFIX + roleId;
export const isRoleTarget = (targetId) => typeof targetId === "string" && targetId.startsWith(ROLE_TARGET_PREFIX);
export const parseRoleTarget = (targetId) => (isRoleTarget(targetId) ? targetId.slice(ROLE_TARGET_PREFIX.length) : null);
