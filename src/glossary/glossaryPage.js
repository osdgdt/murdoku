// The clue glossary page: one card per clue type, with a plain explanation, the
// clue as the game words it, and a tiny board where the cells that make the clue
// true are lit up (computed by the game's own solver predicates — see
// examples.js). Search box + table of contents on top.
import "../i18n/i18n.js";
import { el, qs, clear } from "../util/dom.js";
import { wireThemeToggle } from "../util/theme.js";
import { t } from "../i18n/i18n.js";
import { buildReasoningExample } from "./reasoning.js";
import { LEVELS, TECHNIQUES } from "../solver/techniques/catalog.js";
import { techniqueName, techniqueText, techniqueExample, levelLabel } from "../solver/techniques/names.js";
import { builderMenu, builderFormOf } from "../model/clueBuilder.js";
import { FAMILIES, ENTRIES, castName } from "./examples.js";
import { miniBoard, castRow, legendItem, renderCard } from "./cards.js";
import { ROLE_PRESETS, ROLE_RULE_LABELS } from "../model/roles.js";
import { roleFacts } from "../model/roleText.js";

wireThemeToggle();

const root = qs("#glossary-root");

// The reasonings the solver (and the hints) use, by level: how hard a case is depends on the hardest one it cannot do without.
const LEVEL_BLURBS = {
  easy: () => t("I ragionamenti di base: ogni indizio si legge da solo, senza guardare dove sono gli altri."),
  medium: () => t("Servono più indizi insieme, oppure si guarda dove sono già gli altri e come sono fatte le stanze."),
  hard: () => t("Indizi che legano più personaggi ancora aperti, indizi «oppure» e indizi sull'intera scena."),
  expert: () => t("Nessuna deduzione diretta basta: si prova un'ipotesi e si guarda se porta a una contraddizione."),
};

// The figure of a reasoning: a tiny real case and the step the solver makes on it, with the cells it keeps (green) and the
// ones it rules out (×), and the clues it rests on.
function reasoningFigure(tech) {
  const example = buildReasoningExample(tech.id);
  if (!example) return null;
  const { puzzle, grid, focus, remaining, eliminated, placed, rings, clues, withNames } = example;
  const statusByCell = new Map();
  for (const key of remaining) statusByCell.set(key, "ok");
  for (const { row, col } of eliminated) statusByCell.set(`${row},${col}`, "rule");
  const fixed = new Map(example.placedBefore);
  if (placed) fixed.set(focus.id, placed);
  const built = { puzzle, grid };
  const figure = el("figure", { class: "gl-figure" });
  figure.appendChild(el("p", { class: "gl-sentence-label" }, t("Un esempio vero")));
  figure.appendChild(castRow(built));
  figure.appendChild(miniBoard(built, { statusByCell, fixed, targets: rings, labels: false }));
  const items = [
    legendItem(
      "ok",
      placed ? t("Qui {name} deve stare.", { name: focus.name }) : t("Qui {name} può ancora stare.", { name: focus.name }),
      "✓"
    ),
  ];
  if (eliminated.length > 0) items.push(legendItem("rule", t("Esclusa da questo ragionamento."), "×"));
  if (rings.length > 0) items.push(legendItem("target", t("Ciò a cui punta un indizio.")));
  figure.appendChild(el("ul", { class: "gl-legend" }, items));
  if (withNames.length > 0) {
    figure.appendChild(el("p", { class: "gl-caption" }, t("Il ragionamento guarda anche: {names}.", { names: withNames.join(", ") })));
  }
  figure.appendChild(el("p", { class: "gl-caption" }, t("Le altre caselle erano già escluse, da un indizio o da chi è già collocato.")));
  if (clues.length > 0) {
    figure.appendChild(
      el("figcaption", { class: "gl-caption" }, [
        el("strong", {}, t("Indizi usati:")),
        el(
          "ul",
          { class: "gl-clue-list" },
          clues.map((c) => el("li", {}, c.text))
        ),
      ])
    );
  }
  return figure;
}

function renderTechniqueCard(tech) {
  const name = techniqueName(tech.id);
  const text = techniqueText(tech.id);
  const example = techniqueExample(tech.id);
  const card = el("article", { class: "gl-card", id: `reasoning-${tech.id}` }, [
    el("header", { class: "gl-card-head" }, [el("h3", {}, name), el("span", { class: "gl-badge general" }, levelLabel(tech.level))]),
    el("div", { class: "gl-body" }, [
      el("div", { class: "gl-text" }, [
        el("p", { class: "gl-explain" }, text),
        el("blockquote", { class: "gl-sentence" }, [el("span", { class: "gl-sentence-label" }, t("Esempio")), el("p", {}, example)]),
      ]),
      reasoningFigure(tech),
    ]),
  ]);
  card.dataset.search = [name, text, example, levelLabel(tech.level)].join(" ").toLowerCase();
  return card;
}

function howToRead() {
  const items = [
    legendItem("ok", t("Verde: le caselle in cui {name} può stare perché l'indizio sia vero.", { name: castName("a") }), "✓"),
    legendItem("rule", t("×: caselle già escluse dalla regola «una persona per riga e per colonna», a causa di chi è già collocato."), "×"),
    legendItem("target", t("Tratteggio dorato: l'oggetto o la persona a cui si riferisce l'indizio.")),
  ];
  return el("section", { class: "gl-howto" }, [
    el("h2", {}, t("Come leggere gli esempi")),
    el(
      "p",
      {},
      t(
        "Ogni esempio è un piccolo caso vero, con mappa, stanze, oggetti e personaggi. Per gli indizi su un personaggio, le caselle verdi sono tutte quelle in cui {name} potrebbe trovarsi: sono calcolate dal gioco stesso, con le stesse regole che usa per controllare le soluzioni. Gli indizi generali, invece, sono mostrati in due scene: una in cui sono veri e una in cui no.",
        { name: castName("a") }
      )
    ),
    el("ul", { class: "gl-legend" }, items),
  ]);
}

// The sections of the glossary: first the ideas to read any clue (and the cases that are not a clue type: train, skyscraper), then
// the clue types by the clue builder's menu (who the sentence is about · what it says), the same tiles as the editor's wizard.
function glossarySections() {
  const own = (id) => FAMILIES.find((f) => f.id === id);
  const typed = ENTRIES.filter((e) => e.type && e.family !== "concepts");
  const sections = [{ ...own("concepts"), entries: ENTRIES.filter((e) => e.family === "concepts") }];
  const menu = builderMenu();
  const many = menu.length > 1;
  const tileOf = new Map();
  for (const subject of menu)
    for (const group of subject.groups) {
      const id = subject.id + "-" + group.id;
      const title = () => (many ? subject.label() + " · " + group.label() : group.label());
      sections.push({ id, title, blurb: () => subject.blurb(), entries: [] });
      for (const form of group.forms) tileOf.set(form.id, sections[sections.length - 1]);
    }
  for (const e of typed) {
    const form = builderFormOf({ type: e.type, params: e.params || {} });
    (form && tileOf.get(form.id) ? tileOf.get(form.id) : sections[0]).entries.push(e);
  }
  sections.push({ ...own("floors"), entries: ENTRIES.filter((e) => e.family === "floors" && !e.type) });
  return sections.filter((section) => section.entries.length > 0);
}

function renderRoleSet(set) {
  const roles = set.roles.map(([name, rule, piece, facing]) =>
    el("div", { class: "gl-role" }, [
      el("h4", {}, name),
      el(
        "ul",
        {},
        roleFacts({ name, rule: ROLE_RULE_LABELS[rule] ? rule : "none", piece, facing }).map((line) => el("li", {}, line))
      ),
    ])
  );
  const card = el("article", { class: "gl-card text-only" }, [
    el("header", { class: "gl-card-head" }, [el("h3", {}, set.label)]),
    ...roles,
  ]);
  card.dataset.search = card.textContent.toLowerCase();
  return card;
}

function build() {
  clear(root);
  root.appendChild(
    el("section", { class: "gl-hero" }, [
      el("span", { class: "eyebrow" }, t("Guida")),
      el("h1", {}, t("Glossario degli indizi")),
      el(
        "p",
        { class: "lede" },
        t(
          "Ogni tipo di indizio, spiegato in parole semplici e con un piccolo esempio da guardare. Cerca un termine, o scorri per famiglia."
        )
      ),
    ])
  );

  const search = el("input", {
    type: "search",
    class: "gl-search",
    placeholder: t("Cerca un indizio (es. «accanto», «stanza», «riga»…)"),
    "aria-label": t("Cerca un indizio"),
  });
  const count = el("span", { class: "gl-count", "aria-live": "polite" });
  root.appendChild(el("div", { class: "gl-tools" }, [search, count]));
  root.appendChild(howToRead());

  const toc = el("nav", { class: "gl-toc", "aria-label": t("Famiglie di indizi") });
  const content = el("div", { class: "gl-content" });
  root.appendChild(el("div", { class: "gl-layout" }, [toc, content]));

  const sections = [];
  for (const family of glossarySections()) {
    const entries = family.entries;
    const cards = entries.map(renderCard);
    const section = el("section", { class: "gl-section", id: `family-${family.id}` }, [
      el("h2", {}, family.title()),
      el("p", { class: "gl-blurb" }, family.blurb()),
      ...cards,
    ]);
    content.appendChild(section);
    sections.push({ section, cards, family });
    toc.appendChild(el("a", { href: `#family-${family.id}` }, [family.title(), el("span", { class: "gl-toc-n" }, String(entries.length))]));
  }
  // the roles of the book's chapters: what each one may do
  {
    const cards = Object.values(ROLE_PRESETS).map(renderRoleSet);
    const section = el("section", { class: "gl-section", id: "role-sets" }, [
      el("h2", {}, t("Ruoli")),
      el("p", { class: "gl-blurb" }, t("I ruoli pronti e le loro regole. In partita il pulsante del glossario mostra quelli del caso.")),
      ...cards,
    ]);
    content.appendChild(section);
    sections.push({ section, cards });
    toc.appendChild(el("a", { href: "#role-sets" }, [t("Ruoli"), el("span", { class: "gl-toc-n" }, String(cards.length))]));
  }
  // the reasonings of the human solver, by level
  for (const level of LEVELS) {
    const techniques = TECHNIQUES.filter((tech) => tech.level === level);
    const cards = techniques.map(renderTechniqueCard);
    const title = t("Ragionamenti: {level}", { level: levelLabel(level) });
    const section = el("section", { class: "gl-section", id: `reasoning-level-${level}` }, [
      el("h2", {}, title),
      el("p", { class: "gl-blurb" }, LEVEL_BLURBS[level]()),
      ...cards,
    ]);
    content.appendChild(section);
    sections.push({ section, cards });
    toc.appendChild(el("a", { href: `#reasoning-level-${level}` }, [title, el("span", { class: "gl-toc-n" }, String(techniques.length))]));
  }
  const empty = el("p", { class: "gl-empty hidden" }, t("Nessun indizio corrisponde alla ricerca."));
  content.appendChild(empty);

  function applyFilter() {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const { section, cards } of sections) {
      let any = false;
      for (const card of cards) {
        const hit = !q || card.dataset.search.includes(q);
        card.classList.toggle("hidden", !hit);
        if (hit) {
          any = true;
          shown++;
        }
      }
      section.classList.toggle("hidden", !any);
    }
    empty.classList.toggle("hidden", shown > 0);
    count.textContent = q ? t("{n} risultati", { n: shown }) : t("{n} voci", { n: ENTRIES.length + TECHNIQUES.length });
  }
  search.addEventListener("input", applyFilter);
  applyFilter();

  // Opening the page on a #clue-… link scrolls to that card once it exists.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

build();
