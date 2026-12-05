// English dictionary: Italian source text -> English. Split by area only to
// keep the files reviewable; merged here. Missing entries fall back to the
// Italian text — `npm run i18n` lists them.
import campaign from "./en/campaign.js";
import clues from "./en/clues.js";
import ui from "./en/ui.js";
import privacy from "./en/privacy.js";
import glossary from "./en/glossary.js";
import tutorial from "./en/tutorial.js";
import medieval from "./en/medieval.js";
import community from "./en/community.js";
import reasoning from "./en/reasoning.js";
import deductions from "./en/deductions.js";

export default {
  ...campaign,
  ...clues,
  ...ui,
  ...privacy,
  ...glossary,
  ...tutorial,
  ...medieval,
  ...community,
  ...reasoning,
  ...deductions,
};
