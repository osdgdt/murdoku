// The switch of the aids: with it off the game shows only the basics (place, notes, crosses, eraser, undo, check). It turns off the
// cells that light up for a person or a clue, and the counts and summaries that work things out for the player (free cells beside
// rows and columns, the rooms' counters, the shaded lines, «Metti tutte le note»). The hint button stays. One choice for the
// device, the same on every page that plays a case.
import { readJson, writeJson } from "../storage/storage.js";
import { t } from "../i18n/i18n.js";

const KEY = "murdoku:aids";
export const AIDS_CHANGED = "murdoku:aids-changed";

export const aidsOn = () => readJson(KEY, true) !== false;

export function setAids(on) {
  try {
    writeJson(KEY, !!on);
  } catch {
    /* the choice just won't be remembered */
  }
  if (typeof document !== "undefined") document.dispatchEvent(new CustomEvent(AIDS_CHANGED));
}

// Every button marked `data-aids-toggle` shows the state and switches it.
export function wireAidsToggle() {
  const buttons = [...document.querySelectorAll("[data-aids-toggle]")];
  const paint = () => {
    const on = aidsOn();
    for (const btn of buttons) {
      btn.textContent = on ? t("💡 Aiuti: sì") : t("💡 Aiuti: no");
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? t("Spegni gli aiuti: restano solo le funzioni base") : t("Riaccendi gli aiuti");
    }
  };
  for (const btn of buttons) btn.addEventListener("click", () => setAids(!aidsOn()));
  document.addEventListener(AIDS_CHANGED, paint);
  paint();
}
