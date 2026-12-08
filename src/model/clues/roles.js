import { t } from "../../i18n/i18n.js";
import {
  targetLabel,
  joinOr,
  describeNestedClue,
  SHORT_DIRECTION_LABELS,
  STANDABLE_TYPE_IDS,
  OBJECT_TYPE_LABELS,
  objectTypePhrase,
} from "./shared.js";
import { isObjectTypeMount } from "../icons.js";
import { roleName } from "../roles.js";
import { propertyParams, describeProperty } from "./shared.js";
import { DIRECTIONS, DIRECTION_LABELS } from "../../util/geometry.js";

// Clues about hidden roles (see model/roles.js). The choices of `roleId` are the roles of the case, so the editor, the
// suggestions and the checks read them from the puzzle (the wizard knows the parameter by its name); the `values` here
// only say which special choices exist ("*" = any role at all).
const roleParam = (label, { any = false, multi = false } = {}) => ({
  name: "roleId",
  kind: "enum",
  ...(multi ? { multi: true } : {}),
  values: any ? ["*"] : [],
  labels: { "*": t("Un ruolo qualsiasi") },
  dynamic: "roles",
  label,
});

// «Cavaliere», «Nobile»: the author's own word for the role, between quotes so that it reads as a name.
const quoted = (puzzle, roleId) => `«${roleName(puzzle, roleId)}»`;

function roleSatisfiesSentence(params, puzzle, negated) {
  const role = quoted(puzzle, params.roleId);
  const condition = describeNestedClue(params.customClue, puzzle) ?? "?";
  if (params.quantifier === "none")
    return negated
      ? t("Non è vero che nessuna persona con il ruolo {role} {condition}.", { role, condition })
      : t("Nessuna persona con il ruolo {role} {condition}.", { role, condition });
  if (params.quantifier === "all")
    return negated
      ? t("Non è vero che ogni persona con il ruolo {role} {condition}.", { role, condition })
      : t("Ogni persona con il ruolo {role} {condition}.", { role, condition });
  return negated
    ? t("Nessuna persona con il ruolo {role} {condition}.", { role, condition })
    : t("Una persona con il ruolo {role} {condition}.", { role, condition });
}

export const ROLES_CLUES = {
  // «È l'unico del suo ruolo che…»: the owner has the property and no other person with the same role does.
  onlyOfOwnRole: {
    label: t("È l'unico del suo ruolo che..."),
    params: propertyParams,
    describe: (params, puzzle) => t("È l'unico del suo ruolo che è {property}.", { property: describeProperty(params, puzzle) }),
    negatedDescribe: (params, puzzle) => t("Non è l'unico del suo ruolo che è {property}.", { property: describeProperty(params, puzzle) }),
  },
  // Built-in rule of the cases with roles, like victimRoomRule: not offered anywhere, it only has a text for messages.
  roleRule: {
    internal: true,
    scope: "generic",
    label: t("Ruoli: ognuno sta dove il suo ruolo lo permette"),
    params: [],
    describe: () => t("Ognuno sta dove il suo ruolo lo permette: aree nobili e caselle riservate."),
  },
  hasRole: {
    label: t("Ha un certo ruolo"),
    params: [roleParam(t("Ruolo"), { any: true, multi: true })],
    describe: (params, puzzle) =>
      Array.isArray(params.roleId)
        ? t("Ha uno di questi ruoli: {roles}.", { roles: joinOr(params.roleId.map((id) => roleName(puzzle, id))) })
        : params.roleId === "*"
          ? t("Ha un ruolo.")
          : t("È un {role}.", { role: roleName(puzzle, params.roleId) }),
    negatedDescribe: (params, puzzle) =>
      Array.isArray(params.roleId)
        ? t("Non ha nessuno di questi ruoli: {roles}.", { roles: joinOr(params.roleId.map((id) => roleName(puzzle, id))) })
        : params.roleId === "*"
          ? t("Non ha nessun ruolo.")
          : t("Non è un {role}.", { role: roleName(puzzle, params.roleId) }),
  },
  // «Ha lo stesso ruolo di Julia», «Ha un ruolo diverso da quello di Gino» (the two teams of the hockey final).
  sameRole: {
    label: t("Ha lo stesso ruolo di un'altra persona (o uno diverso)"),
    params: [
      {
        name: "relation",
        kind: "enum",
        values: ["same", "notSame"],
        labels: { same: t("Lo stesso ruolo di"), notSame: t("Un ruolo diverso da") },
        default: "same",
        label: t("Relazione"),
      },
      { name: "targetId", kind: "character", label: t("Persona") },
    ],
    describe: (params, puzzle) =>
      params.relation === "notSame"
        ? t("Ha un ruolo diverso da quello di {target}.", { target: targetLabel(puzzle, params.targetId) })
        : t("Ha lo stesso ruolo di {target}.", { target: targetLabel(puzzle, params.targetId) }),
    negatedDescribe: (params, puzzle) =>
      params.relation === "notSame"
        ? t("Non ha un ruolo diverso da quello di {target}.", { target: targetLabel(puzzle, params.targetId) })
        : t("Non ha lo stesso ruolo di {target}.", { target: targetLabel(puzzle, params.targetId) }),
  },
  roleDirection: {
    label: t("È a nord/sud/est/ovest di tutte le persone con un ruolo"),
    params: [
      { name: "direction", kind: "enum", values: DIRECTIONS, labels: SHORT_DIRECTION_LABELS, label: t("Direzione") },
      roleParam(t("Ruolo")),
    ],
    describe: (params, puzzle) =>
      t("È {dir} tutte le persone con il ruolo {role}.", {
        dir: DIRECTION_LABELS[params.direction] || params.direction,
        role: quoted(puzzle, params.roleId),
      }),
  },
  // «Il fuorilegge era su un tappeto» / «Tutti i fuorilegge erano su un tappeto»: not about a person but about the role.
  roleOnObjectType: {
    scope: "generic",
    label: t("Una persona con un ruolo è su un oggetto di un certo tipo"),
    params: [
      roleParam(t("Ruolo")),
      {
        name: "objectTypeId",
        kind: "enum",
        multi: true,
        values: STANDABLE_TYPE_IDS,
        labels: OBJECT_TYPE_LABELS,
        label: t("Tipo di oggetto"),
      },
      {
        name: "quantifier",
        kind: "enum",
        values: ["some", "all"],
        labels: { some: t("almeno una"), all: t("tutte") },
        label: t("Quante persone con quel ruolo"),
      },
    ],
    describe: (params, puzzle) => {
      const vars = { role: quoted(puzzle, params.roleId), v: objectTypePhrase(params.objectTypeId) };
      const mount = [].concat(params.objectTypeId).every(isObjectTypeMount);
      if (params.quantifier === "all") {
        return mount
          ? t("Tutte le persone con il ruolo {role} sono in sella a {v}.", vars)
          : t("Tutte le persone con il ruolo {role} sono su {v}.", vars);
      }
      return mount ? t("Una persona con il ruolo {role} è in sella a {v}.", vars) : t("Una persona con il ruolo {role} è su {v}.", vars);
    },
  },
  // «Una persona con il ruolo X è accanto a un leone»: ANY clue about a person (the one inside, as in «Uno fra… soddisfa»), said of the
  // people with a role: at least one of them satisfies it, or all of them do.
  roleSatisfies: {
    scope: "generic",
    label: t("Una persona con un ruolo soddisfa un indizio qualsiasi"),
    params: [
      roleParam(t("Ruolo")),
      {
        name: "quantifier",
        kind: "enum",
        values: ["some", "all", "none"],
        labels: { some: t("almeno una"), all: t("tutte"), none: t("nessuna di loro") },
        label: t("Quante persone con quel ruolo"),
      },
      { name: "customClue", kind: "clueRef", label: t("L'indizio che soddisfa (come se fosse su ciascuna di loro)") },
    ],
    describe: (params, puzzle) => roleSatisfiesSentence(params, puzzle, false),
    negatedDescribe: (params, puzzle) => roleSatisfiesSentence(params, puzzle, true),
  },
  roleAllInRoom: {
    scope: "generic",
    label: t("Tutte le persone con un ruolo sono in una stanza"),
    params: [roleParam(t("Ruolo")), { name: "zoneId", kind: "zone", set: true, label: t("Stanza") }],
    describe: (params, puzzle) =>
      t("Tutte le persone con il ruolo {role} si trovano nella stanza {zone}.", {
        role: quoted(puzzle, params.roleId),
        zone: targetLabel(puzzle, params.zoneId),
      }),
  },
};
