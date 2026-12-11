import { t } from "../../i18n/i18n.js";
import { targetLabel, withCompare } from "./shared.js";

// Clues about the LIGHTS of a case in the dark (see model/lights.js). Only offered when the case has lights.
export const LIGHT_CLUES = {
  litBy: {
    lights: true,
    label: t("È nella luce di"),
    params: [{ name: "targetId", kind: "character", set: true, label: t("Personaggio") }],
    describe: (params, puzzle) => t("È nella luce di {v}.", { v: targetLabel(puzzle, params.targetId) }),
  },
  inPurple: {
    lights: true,
    label: t("Sta nel viola"),
    params: [],
    describe: () => t("Sta nel viola."),
  },
  lightsSeen: {
    lights: true,
    label: t("Vede la luce di N persone"),
    params: withCompare({ name: "count", kind: "number", min: 0, default: 1, label: t("Quante persone") }),
    describe: (params) => {
      const count = Number.isFinite(params.count) ? params.count : 1;
      if (count === 0 && !params._loose) return t("Non vede nessuna luce degli altri.");
      return count === 1 ? t("Vede esattamente una luce degli altri.") : t("Vede esattamente {count} luci degli altri.", { count });
    },
    negatedDescribe: (params) => {
      const count = Number.isFinite(params.count) ? params.count : 1;
      if (count === 0 && !params._loose) return t("Vede almeno una luce degli altri.");
      return count === 1 ? t("Non vede esattamente una luce degli altri.") : t("Non vede esattamente {count} luci degli altri.", { count });
    },
  },
};
