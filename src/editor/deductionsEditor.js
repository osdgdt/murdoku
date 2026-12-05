// The «Percorso» tab of the editor: the solution path (model/deductions.js) written, read and checked by hand.
//
// The panel lists the steps of the path in words (solver/deductions/describe.js), each with what the strict check said of it
// (✓ it follows from its premises, ✗ it does not, ? undecided, · not checked yet); a step opens to be changed or removed, a
// hypothesis holds the steps of its proof. A new step is written in a form: what it concludes (somebody is in a cell, is in none
// of some cells, or — as the last step of a proof — a contradiction), with the cells clicked on the map, the reasoning it uses,
// and its premises (clues and earlier steps, ticked; or found by «Trova le premesse»). While it is written the strict check runs
// on its own worker and says at once whether the conclusion follows from those premises alone; when it does not, the map shows
// a counterexample: where everybody can be with the premises kept and the conclusion broken.
//
// The path can also be made by the human solver (it replaces the one there is) and checked whole. Every change goes through
// `onChange` (undo, saving); the form, the check and the selection are the page's own, not the case's.
import { el, clear, onActivateKey } from "../util/dom.js";
import { renderBoard } from "../util/boardRender.js";
import { characterIcon } from "../model/icons.js";
import { characterColor } from "../model/puzzle.js";
import { isOccupiable } from "../model/grid.js";
import { describeClue } from "../model/clueTypes.js";
import { TECHNIQUES, LEVELS } from "../solver/techniques/catalog.js";
import { techniqueName, levelLabel } from "../solver/techniques/names.js";
import { FREE_RULE } from "../model/deductions.js";
import { describeDeductions, cellName } from "../solver/deductions/describe.js";
import {
  emptyDeductions,
  isHypothesis,
  isClosed,
  locate,
  scopeForNew,
  scopeForStep,
  appendStep,
  replaceStep,
  removeStep,
  appendHypothesis,
  domainsFrom,
  placedByPath,
  factsOfPremises,
} from "../model/deductionsEdit.js";
import { entailsAsync, findPremisesAsync, verifyDeductionsAsync, deductionsFromSolverAsync, cancelSolver } from "../solver/solverClient.js";
import { startProgress } from "../util/progressBanner.js";
import { t } from "../i18n/i18n.js";

// the reasonings an author can name for a step (a hypothesis is made with its own button; the exhaustive search is the solver's)
const NOT_BY_HAND = new Set(["hypothesis", "nestedHypothesis", "exhaustive"]);
const LIVE_DELAY_MS = 300;
const LIVE_TIME_MS = 30_000;

// ---- the page's own state (kept across renders; an undo does not touch it) ----------------------------------------------
// draft: the step being written, or null
//   { mode: "step" | "hypothesis", parentId (the hypothesis whose proof it goes into; null: the path), editingId (null: a new
//     step), kind: "at" | "not" | "false", characterId, cells: [{ row, col }], rule, clueIds: [], stepIds: [] }
let draft = null;
// live: what the strict check says of the draft { state: "idle" | "checking" | "yes" | "no" | "unknown" | "nothing" | "error",
// counterexample, message } ("nothing": «find the premises» found that even all of them are not enough)
let live = { state: "idle" };
let liveTimer = null;
let liveToken = 0;
let liveRunning = false;
let selectedId = null; // a step picked in the list: its conclusion is shown on the map
// what the strict check said of each step, by what the step asks (see checkKey): it stays true while the step, the facts and
// clues it cites and the map do not change
const verdicts = new Map();
let job = null; // a long job running: { progress }
let notice = null; // what the last long job found: { kind: "ok-message" | "violation" | "info-message", text }
let view = null; // the arguments of the last render, for what comes back from the workers

function rerender() {
  if (view) renderDeductionsEditor(view.panelEl, view.boardEl, view.puzzle, view.onChange);
}

// ---- keys and statuses --------------------------------------------------------------------------------------------------
function mapKeyOf(puzzle) {
  return JSON.stringify([puzzle.grid, puzzle.characters.map((c) => [c.id, c.gender ?? null, !!c.isVictim]), puzzle.roles ?? null]);
}

function checkKey(puzzle, mapKey, facts, clueIds, conclusion) {
  const clues = clueIds.map((id) => {
    const clue = puzzle.clues.find((c) => c.id === id);
    return clue ? [clue.characterId ?? null, clue.type, clue.params ?? {}, !!clue.negate] : null;
  });
  return JSON.stringify([mapKey, facts, clues, conclusion]);
}

// status of every step: "proved" | "refuted" | "unknown" | "unchecked" | "open" (a hypothesis whose proof is not finished)
function statusesOf(puzzle, deductions) {
  const mapKey = mapKeyOf(puzzle);
  const facts = factsOfPremises(deductions);
  const out = new Map();
  const visit = (list) => {
    for (const step of list) {
      if (isHypothesis(step)) {
        visit(step.proof);
        const inner = step.proof.map((s) => out.get(s.id));
        out.set(
          step.id,
          !isClosed(step)
            ? "open"
            : inner.includes("refuted")
              ? "refuted"
              : inner.every((s) => s === "proved")
                ? "proved"
                : inner.includes("unknown")
                  ? "unknown"
                  : "unchecked"
        );
      } else {
        out.set(step.id, verdicts.get(checkKey(puzzle, mapKey, facts.get(step.id), step.premises.clues, step.conclusion)) ?? "unchecked");
      }
    }
  };
  visit(deductions.steps);
  return out;
}

const STATUS_MARK = { proved: "✓", refuted: "✗", unknown: "?", unchecked: "·", open: "…" };
function statusTitle(status) {
  return {
    proved: t("Segue dalle sue premesse"),
    refuted: t("Non segue dalle sue premesse"),
    unknown: t("Il controllo non è arrivato a una risposta"),
    unchecked: t("Non ancora controllato"),
    open: t("Ipotesi aperta: la dimostrazione non arriva ancora a una contraddizione"),
  }[status];
}

// ---- the draft --------------------------------------------------------------------------------------------------------------
function draftScope(deductions) {
  if (!deductions) return [];
  return draft.editingId !== null ? scopeForStep(deductions, draft.editingId) : scopeForNew(deductions, draft.parentId);
}

function draftConclusion() {
  if (draft.kind === "false") return { type: "false" };
  if (!draft.characterId || draft.cells.length === 0) return null;
  if (draft.kind === "at") return draft.cells.length === 1 ? { type: "at", characterId: draft.characterId, cell: draft.cells[0] } : null;
  return { type: "not", characterId: draft.characterId, cells: draft.cells };
}

function draftQuery(puzzle) {
  const conclusion = draftConclusion();
  if (!conclusion) return null;
  const byId = new Map(draftScope(puzzle.deductions).map((entry) => [entry.id, entry.fact]));
  return { facts: draft.stepIds.map((id) => byId.get(id)).filter(Boolean), clueIds: draft.clueIds, conclusion };
}

function scheduleLive(puzzle) {
  clearTimeout(liveTimer);
  const query = draft?.mode === "step" ? draftQuery(puzzle) : null;
  if (!query) {
    live = { state: "idle" };
    return;
  }
  const key = checkKey(puzzle, mapKeyOf(puzzle), query.facts, query.clueIds, query.conclusion);
  const known = verdicts.get(key);
  if (known === "proved") {
    live = { state: "yes" };
    return;
  }
  live = { state: "checking" };
  const token = ++liveToken;
  liveTimer = setTimeout(() => {
    if (liveRunning) cancelSolver("entails");
    liveRunning = true;
    entailsAsync(puzzle, query, { timeMs: LIVE_TIME_MS }).then(
      ({ answer, counterexample }) => {
        if (token !== liveToken) return;
        liveRunning = false;
        if (answer !== "unknown") verdicts.set(key, answer === "yes" ? "proved" : "refuted");
        live = { state: answer, counterexample };
        rerender();
      },
      (error) => {
        if (token !== liveToken) return;
        liveRunning = false;
        live = error?.name === "AbortError" ? { state: "idle" } : { state: "error", message: error.message };
        rerender();
      }
    );
  }, LIVE_DELAY_MS);
}

function startDraft(puzzle, fields) {
  draft = {
    mode: "step",
    parentId: null,
    editingId: null,
    kind: "not",
    characterId: null,
    cells: [],
    rule: FREE_RULE,
    clueIds: [],
    stepIds: [],
    ...fields,
  };
  selectedId = null;
  scheduleLive(puzzle);
}

function editDraft(puzzle, step) {
  const where = locate(puzzle.deductions, step.id);
  const c = step.conclusion;
  startDraft(puzzle, {
    parentId: where.ancestors.at(-1)?.id ?? null,
    editingId: step.id,
    kind: c.type === "false" ? "false" : c.type,
    characterId: c.characterId ?? null,
    cells: c.type === "at" ? [c.cell] : c.type === "not" ? c.cells.map((cell) => ({ ...cell })) : [],
    rule: step.rule,
    clueIds: [...step.premises.clues],
    stepIds: [...step.premises.steps],
  });
}

function closeDraft() {
  draft = null;
  live = { state: "idle" };
  clearTimeout(liveTimer);
  liveToken++;
  if (liveRunning) cancelSolver("entails");
  liveRunning = false;
}

function saveDraft(puzzle, onChange) {
  const conclusion = draftConclusion();
  if (!conclusion) return;
  if (!puzzle.deductions) puzzle.deductions = emptyDeductions();
  const order = puzzle.clues.map((c) => c.id);
  const step = {
    rule: draft.rule,
    premises: {
      clues: [...draft.clueIds].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
      steps: [...draft.stepIds].sort((a, b) => a - b),
    },
    conclusion,
  };
  const saved =
    draft.editingId !== null
      ? replaceStep(puzzle.deductions, { ...step, id: draft.editingId })
      : appendStep(puzzle.deductions, draft.parentId, step);
  if (!saved) return;
  closeDraft();
  onChange();
}

// ---- long jobs ----------------------------------------------------------------------------------------------------------
function runJob(label, work) {
  notice = null;
  const progress = startProgress({ label, onCancel: () => cancelSolver("path"), className: "info-message" });
  job = { progress };
  rerender();
  work(progress.update)
    .then(
      (message) => (notice = message),
      (error) =>
        (notice =
          error?.name === "AbortError"
            ? { kind: "info-message", text: t("Operazione annullata.") }
            : { kind: "violation", text: error.message })
    )
    .finally(() => {
      progress.stop();
      job = null;
      rerender();
    });
}

function verifyAll(puzzle) {
  const deductions = puzzle.deductions;
  runJob(t("Controllo tutti i passi del percorso…"), async (update) => {
    const result = await verifyDeductionsAsync(puzzle, deductions, { onProgress: update });
    if (result.problems.length > 0)
      return { kind: "violation", text: t("Il percorso non è ben formato: {list}", { list: result.problems.join("; ") }) };
    const mapKey = mapKeyOf(puzzle);
    const facts = factsOfPremises(deductions);
    const byId = new Map(result.steps.map((s) => [s.id, s.status]));
    const record = (list) => {
      for (const step of list) {
        if (isHypothesis(step)) record(step.proof);
        else {
          const status = byId.get(step.id);
          if (status === "proved" || status === "refuted" || status === "unknown")
            verdicts.set(checkKey(puzzle, mapKey, facts.get(step.id), step.premises.clues, step.conclusion), status);
        }
      }
    };
    record(deductions.steps);
    if (result.valid)
      return { kind: "ok-message", text: t("✓ Ogni passo segue dalle sue premesse e il percorso mette tutti al posto della soluzione.") };
    const wrong = result.steps.filter((s) => s.status !== "proved").length;
    const parts = [];
    if (wrong > 0) parts.push(t("passi da sistemare: {n}", { n: wrong }));
    if (!result.complete) parts.push(t("il percorso non mette ancora tutti al loro posto"));
    if (result.matchesSolution === false) parts.push(t("il percorso non arriva alla soluzione dichiarata"));
    return { kind: "violation", text: t("Il percorso non è ancora completo: {list}.", { list: parts.join("; ") }) };
  });
}

function makeWithSolver(puzzle, onChange) {
  if (puzzle.deductions?.steps?.length > 0 && !confirm(t("Il percorso attuale verrà sostituito da quello del solver. Continuare?"))) return;
  closeDraft();
  runJob(t("Il solver scrive il percorso…"), async (update) => {
    const made = await deductionsFromSolverAsync(puzzle, { onProgress: update });
    if (made.status !== "solved")
      return { kind: "violation", text: t("Il solver non riesce a risolvere questo caso: prima serve una soluzione unica.") };
    puzzle.deductions = made.deductions;
    // the solver's steps are proved as they are made (but the ones it could not prove)
    const mapKey = mapKeyOf(puzzle);
    const facts = factsOfPremises(made.deductions);
    const unproved = new Set(made.report.unproved);
    const record = (list) => {
      for (const step of list) {
        if (isHypothesis(step)) record(step.proof);
        else if (!unproved.has(step.id))
          verdicts.set(checkKey(puzzle, mapKey, facts.get(step.id), step.premises.clues, step.conclusion), "proved");
      }
    };
    record(made.deductions.steps);
    onChange();
    return { kind: "ok-message", text: t("Percorso scritto dal solver: {n} passi.", { n: made.report.steps }) };
  });
}

// ---- rendering --------------------------------------------------------------------------------------------------------------
const nameOf = (puzzle, id) => puzzle.characters.find((c) => c.id === id)?.name ?? "?";

function token(character, extra = "") {
  const node = el("div", {
    class: `char-token${extra}`,
    style: `color:${character.isVictim ? "var(--danger)" : characterColor(character)}`,
    title: character.name,
  });
  node.innerHTML = characterIcon(character.isVictim ? "victim" : character.iconId).icon;
  return node;
}

function personChips(puzzle, onPick) {
  const chips = el("div", { class: "player-toolbar" });
  for (const character of puzzle.characters) {
    const pick = () => onPick(character.id);
    chips.appendChild(
      el(
        "div",
        {
          class: "char-chip" + (draft.characterId === character.id ? " selected" : ""),
          "data-key": `person:${character.id}`,
          tabindex: "0",
          role: "button",
          "aria-pressed": draft.characterId === character.id ? "true" : "false",
          "aria-label": character.name + (character.isVictim ? t(" (vittima)") : ""),
          onClick: pick,
          onKeydown: onActivateKey(pick),
        },
        character.name + (character.isVictim ? " (V)" : "")
      )
    );
  }
  return chips;
}

function ruleSelect() {
  const select = el("select", {
    "aria-label": t("Ragionamento usato"),
    "data-key": "rule",
    onChange: (e) => {
      draft.rule = e.target.value;
    },
  });
  select.appendChild(el("option", { value: FREE_RULE }, t("Ragionamento libero")));
  for (const level of LEVELS) {
    const group = el("optgroup", { label: levelLabel(level) });
    for (const technique of TECHNIQUES.filter((x) => x.level === level && !NOT_BY_HAND.has(x.id)))
      group.appendChild(el("option", { value: technique.id }, techniqueName(technique.id)));
    select.appendChild(group);
  }
  select.value = draft.rule;
  return select;
}

// the clues and the earlier steps to tick as premises
function premisesBox(puzzle, labels) {
  const box = el("div", { class: "path-premises" });
  const tick = (list, id, on) => (on ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id));
  const changed = () => {
    scheduleLive(puzzle);
    rerender();
  };
  box.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Premesse: indizi")));
  const clues = el("div", { class: "path-checklist" });
  if (puzzle.clues.length === 0) clues.appendChild(el("p", { class: "muted" }, t("Il caso non ha ancora indizi.")));
  for (const clue of puzzle.clues) {
    const owner = clue.characterId ? nameOf(puzzle, clue.characterId) : t("Indizio generale");
    clues.appendChild(
      el("label", { class: "path-check" }, [
        el("input", {
          type: "checkbox",
          "data-key": `clue:${clue.id}`,
          checked: draft.clueIds.includes(clue.id),
          onChange: (e) => {
            draft.clueIds = tick(draft.clueIds, clue.id, e.target.checked);
            changed();
          },
        }),
        el("span", {}, `${owner}: ${describeClue(clue, puzzle)}`),
      ])
    );
  }
  box.appendChild(clues);
  const scope = draftScope(puzzle.deductions);
  box.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Premesse: passi precedenti")));
  const steps = el("div", { class: "path-checklist" });
  if (scope.length === 0) steps.appendChild(el("p", { class: "muted" }, t("Nessun passo prima di questo.")));
  // the newest first: they are the likeliest to be needed
  for (const entry of [...scope].reverse()) {
    const line = labels.get(entry.id);
    const text = entry.assumption
      ? t("ipotesi {n}: {name} in {cell}", {
          n: line?.label ?? "?",
          name: nameOf(puzzle, entry.fact.characterId),
          cell: cellName(puzzle, entry.fact.cell),
        })
      : `${line?.label ?? "?"}. ${line?.text ?? ""}`;
    steps.appendChild(
      el("label", { class: "path-check" }, [
        el("input", {
          type: "checkbox",
          "data-key": `step:${entry.id}`,
          checked: draft.stepIds.includes(entry.id),
          onChange: (e) => {
            draft.stepIds = tick(draft.stepIds, entry.id, e.target.checked);
            changed();
          },
        }),
        el("span", {}, text),
      ])
    );
  }
  box.appendChild(steps);
  return box;
}

function liveLine() {
  const say = {
    idle: ["muted", t("Scegli la conclusione: il controllo parte da solo.")],
    checking: ["muted", t("Controllo in corso…")],
    yes: ["ok-message", t("✓ La conclusione segue dalle premesse scelte (e dalle regole del gioco).")],
    no: ["violation", t("✗ Non segue: sulla mappa c'è una disposizione che rispetta le premesse ma non la conclusione.")],
    unknown: ["info-message", t("? Il controllo è troppo lungo: prova a scegliere più premesse.")],
    nothing: [
      "violation",
      t("✗ Non segue nemmeno da tutti gli indizi e i passi precedenti: la conclusione è sbagliata, o manca un passo prima."),
    ],
    error: ["violation", t("Il controllo non è riuscito: {message}", { message: live.message ?? "" })],
  }[live.state];
  return el("p", { class: `path-live ${say[0]}`, role: "status", "aria-live": "polite" }, say[1]);
}

function renderDraft(puzzle, onChange, labels) {
  const box = el("div", { class: "clue-card path-draft" });
  const where = draft.parentId === null ? null : labels.get(draft.parentId)?.label;
  const title =
    draft.mode === "hypothesis"
      ? where
        ? t("Nuova ipotesi dentro l'ipotesi {n}", { n: where })
        : t("Nuova ipotesi")
      : draft.editingId !== null
        ? t("Modifica del passo {n}", { n: labels.get(draft.editingId)?.label ?? "?" })
        : where
          ? t("Nuovo passo dentro l'ipotesi {n}", { n: where })
          : t("Nuovo passo in fondo al percorso");
  box.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, title));
  const pick = (id) => {
    draft.characterId = id;
    draft.cells = [];
    scheduleLive(puzzle);
    rerender();
  };
  const cancel = el("button", { type: "button", onClick: () => (closeDraft(), rerender()) }, t("Annulla"));

  if (draft.mode === "hypothesis") {
    box.appendChild(
      el("p", { class: "muted" }, t("Supponi che una persona sia in una casella: scegli la persona, poi clicca la casella sulla mappa."))
    );
    box.appendChild(personChips(puzzle, pick));
    const cell = draft.cells[0];
    box.appendChild(
      el(
        "p",
        {},
        cell && draft.characterId
          ? t("Se {name} fosse in {cell}…", { name: nameOf(puzzle, draft.characterId), cell: cellName(puzzle, cell) })
          : t("Nessuna casella scelta.")
      )
    );
    const create = el(
      "button",
      {
        type: "button",
        class: "primary",
        disabled: !(cell && draft.characterId),
        onClick: () => {
          if (!puzzle.deductions) puzzle.deductions = emptyDeductions();
          const made = appendHypothesis(puzzle.deductions, draft.parentId, draft.characterId, cell);
          closeDraft();
          if (made) startDraft(puzzle, { parentId: made.id, stepIds: [made.id] });
          onChange();
        },
      },
      t("Crea l'ipotesi")
    );
    box.appendChild(el("div", { class: "row" }, [create, cancel]));
    return box;
  }

  // what the step concludes
  const kinds = [
    ["at", t("è in")],
    ["not", t("non è in")],
  ];
  if (draft.parentId !== null) kinds.push(["false", t("contraddizione (chiude l'ipotesi)")]);
  const kindRow = el("div", { class: "row path-kinds", role: "radiogroup", "aria-label": t("Conclusione") });
  for (const [kind, label] of kinds) {
    kindRow.appendChild(
      el("label", { class: "path-check" }, [
        el("input", {
          type: "radio",
          name: "path-kind",
          "data-key": `kind:${kind}`,
          checked: draft.kind === kind,
          onChange: () => {
            draft.kind = kind;
            if (kind === "at") draft.cells = draft.cells.slice(0, 1);
            scheduleLive(puzzle);
            rerender();
          },
        }),
        el("span", {}, label),
      ])
    );
  }
  box.appendChild(kindRow);
  if (draft.kind !== "false") {
    box.appendChild(personChips(puzzle, pick));
    const cells = draft.cells.length > 0 ? draft.cells.map((cell) => cellName(puzzle, cell)).join(", ") : t("nessuna");
    box.appendChild(
      el("p", {}, [
        el("span", {}, t("Caselle: {list}", { list: cells })),
        " ",
        el(
          "span",
          { class: "muted" },
          draft.kind === "at" ? t("(clicca la casella sulla mappa)") : t("(clicca le caselle sulla mappa, di nuovo per toglierle)")
        ),
      ])
    );
  }
  box.appendChild(el("label", { class: "path-rule" }, [el("span", {}, t("Ragionamento: ")), ruleSelect()]));
  box.appendChild(premisesBox(puzzle, labels));

  const find = el(
    "button",
    {
      type: "button",
      disabled: !draftConclusion(),
      title: t("Cerca le premesse che bastano, togliendo quelle che non servono"),
      onClick: () => {
        const conclusion = draftConclusion();
        if (!conclusion) return;
        const scope = draftScope(puzzle.deductions).map(({ id, fact }) => ({ id, fact }));
        live = { state: "checking" };
        const ticket = ++liveToken;
        if (liveRunning) cancelSolver("entails");
        liveRunning = true;
        rerender();
        findPremisesAsync(puzzle, { conclusion, scope, clueIds: draft.clueIds }, { timeMs: 120_000 }).then(
          (found) => {
            if (ticket !== liveToken || !draft) return;
            liveRunning = false;
            if (!found) live = { state: "nothing" };
            else {
              draft.clueIds = found.clues;
              draft.stepIds = found.steps;
              scheduleLive(puzzle);
            }
            rerender();
          },
          (error) => {
            if (ticket !== liveToken) return;
            liveRunning = false;
            live = error?.name === "AbortError" ? { state: "idle" } : { state: "error", message: error.message };
            rerender();
          }
        );
      },
    },
    t("🔎 Trova le premesse")
  );
  box.appendChild(liveLine());
  const save = el(
    "button",
    { type: "button", class: "primary", disabled: !draftConclusion(), onClick: () => saveDraft(puzzle, onChange) },
    draft.editingId !== null ? t("Salva le modifiche") : t("Aggiungi il passo")
  );
  box.appendChild(el("div", { class: "row" }, [save, find, cancel]));
  if (live.state === "no" && live.counterexample)
    box.appendChild(
      el("p", { class: "muted" }, t("Sulla mappa, le figure trasparenti sono il controesempio: dove tutti potrebbero stare."))
    );
  return box;
}

function renderSteps(puzzle, onChange, steps, lines, statuses, depth) {
  const list = el("ol", { class: "path-steps" + (depth > 0 ? " path-proof" : "") });
  steps.forEach((step, i) => {
    const line = lines[i];
    const status = statuses.get(step.id);
    const select = () => {
      selectedId = selectedId === step.id ? null : step.id;
      rerender();
    };
    const head = el(
      "div",
      {
        class: "path-step-head",
        "data-key": `head:${step.id}`,
        tabindex: "0",
        role: "button",
        "aria-pressed": selectedId === step.id ? "true" : "false",
        onClick: select,
        onKeydown: onActivateKey(select),
      },
      [
        el(
          "span",
          { class: `path-status path-${status}`, title: statusTitle(status), "aria-label": statusTitle(status) },
          STATUS_MARK[status]
        ),
        el("span", { class: "path-label" }, `${line.label}.`),
        el("strong", {}, `${line.rule}: `),
        el("span", {}, line.text),
      ]
    );
    const actions = el("div", { class: "clue-card-actions" });
    if (!isHypothesis(step))
      actions.appendChild(
        el(
          "button",
          { type: "button", title: t("Modifica il passo {n}", { n: line.label }), onClick: () => (editDraft(puzzle, step), rerender()) },
          "✎"
        )
      );
    actions.appendChild(
      el(
        "button",
        {
          type: "button",
          class: "clue-remove",
          title: t("Togli il passo {n}", { n: line.label }),
          onClick: () => {
            if (
              isHypothesis(step) &&
              step.proof.length > 0 &&
              !confirm(t("Togliere l'ipotesi {n} con tutti i suoi passaggi?", { n: line.label }))
            )
              return;
            if (draft && (draft.editingId === step.id || draft.parentId === step.id)) closeDraft();
            removeStep(puzzle.deductions, step.id);
            onChange();
          },
        },
        "×"
      )
    );
    const item = el("li", { class: "path-step" + (selectedId === step.id ? " selected" : "") }, [
      el("div", { class: "path-step-row" }, [head, actions]),
    ]);
    if (isHypothesis(step)) {
      item.appendChild(renderSteps(puzzle, onChange, step.proof, line.proof ?? [], statuses, depth + 1));
      if (!isClosed(step)) {
        item.appendChild(
          el("div", { class: "row path-proof-actions" }, [
            el(
              "button",
              { type: "button", onClick: () => (startDraft(puzzle, { parentId: step.id, stepIds: [step.id] }), rerender()) },
              t("+ Passo nell'ipotesi")
            ),
            el(
              "button",
              { type: "button", onClick: () => (startDraft(puzzle, { mode: "hypothesis", parentId: step.id }), rerender()) },
              t("+ Ipotesi dentro")
            ),
          ])
        );
      }
    }
    list.appendChild(item);
  });
  return list;
}

function renderMap(puzzle, boardEl) {
  const people = new Map(puzzle.characters.map((c) => [c.id, c]));
  const at = new Map(); // "r:c" -> [token nodes]
  const marks = new Set(); // "r:c" with an x
  const dim = new Set(); // "r:c" the draft's person can no longer be in
  const k = (row, col) => `${row}:${col}`;
  const put = (characterId, cell, extra = "") => {
    const character = people.get(characterId);
    if (!character) return;
    const list = at.get(k(cell.row, cell.col)) ?? [];
    list.push(token(character, extra));
    at.set(k(cell.row, cell.col), list);
  };
  if (draft) {
    const scope = draftScope(puzzle.deductions);
    const cells = [];
    for (let r = 0; r < puzzle.grid.size.rows; r++)
      for (let c = 0; c < puzzle.grid.size.cols; c++) if (isOccupiable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
    const domains = domainsFrom(
      puzzle.characters,
      cells,
      scope.map((e) => e.fact)
    );
    if (draft.characterId)
      for (const cell of cells) if (!domains.get(draft.characterId)?.has(k(cell.row, cell.col))) dim.add(k(cell.row, cell.col));
    // who is placed at this point of the path
    for (const [id, set] of domains) {
      if (set.size !== 1) continue;
      const [row, col] = [...set][0].split(":").map(Number);
      put(id, { row, col });
    }
    if (draft.characterId && draft.kind === "at" && draft.cells[0]) put(draft.characterId, draft.cells[0], " path-chosen");
    if (draft.kind === "not") for (const cell of draft.cells) marks.add(k(cell.row, cell.col));
    if (live.state === "no" && live.counterexample) for (const p of live.counterexample) put(p.characterId, p, " path-ghost");
  } else {
    for (const [id, cell] of placedByPath(puzzle.deductions)) put(id, cell);
    const where = selectedId !== null ? locate(puzzle.deductions, selectedId) : null;
    const c = where?.step.conclusion;
    if (c?.type === "not") for (const cell of c.cells) marks.add(k(cell.row, cell.col));
    if (c?.type === "at") put(c.characterId, c.cell, " path-chosen");
    if (where?.step.hypothesis) put(where.step.hypothesis.characterId, where.step.hypothesis.cell, " path-ghost");
  }
  renderBoard(boardEl, puzzle.grid, {
    roles: puzzle.roles,
    decorateCell: (cellNode, row, col) => {
      if (dim.has(k(row, col))) cellNode.classList.add("path-out");
      if (marks.has(k(row, col))) cellNode.classList.add("x-mark");
      for (const node of at.get(k(row, col)) ?? []) cellNode.appendChild(node);
    },
    onCellClick: (row, col) => {
      if (!draft || draft.kind === "false" || !draft.characterId || !isOccupiable(puzzle.grid, row, col)) return;
      const same = (cell) => cell.row === row && cell.col === col;
      if (draft.kind === "at" || draft.mode === "hypothesis") draft.cells = draft.cells.some(same) ? [] : [{ row, col }];
      else draft.cells = draft.cells.some(same) ? draft.cells.filter((cell) => !same(cell)) : [...draft.cells, { row, col }];
      scheduleLive(puzzle);
      rerender();
    },
  });
}

export function renderDeductionsEditor(panelEl, boardEl, puzzle, onChange) {
  view = { panelEl, boardEl, puzzle, onChange };
  // the panel is drawn again after every tick and every answer of the check: the lists keep their scroll and the control in
  // use keeps the focus (found again by its data-key)
  const scrolls = [...panelEl.querySelectorAll(".path-checklist")].map((node) => node.scrollTop);
  const focusKey = panelEl.contains(document.activeElement) ? (document.activeElement.dataset?.key ?? null) : null;
  const deductions = puzzle.deductions;
  // a draft about something that is gone (an undo, a step removed) is dropped
  if (draft) {
    const gone =
      (draft.editingId !== null && !locate(deductions, draft.editingId)) ||
      (draft.parentId !== null &&
        (!locate(deductions, draft.parentId) || (isClosed(locate(deductions, draft.parentId).step) && draft.editingId === null))) ||
      (draft.characterId && !puzzle.characters.some((c) => c.id === draft.characterId));
    if (gone) closeDraft();
    else {
      draft.clueIds = draft.clueIds.filter((id) => puzzle.clues.some((c) => c.id === id));
      const scope = new Set(draftScope(deductions).map((e) => e.id));
      draft.stepIds = draft.stepIds.filter((id) => scope.has(id));
    }
  }
  if (selectedId !== null && !locate(deductions, selectedId)) selectedId = null;

  const lines = deductions ? describeDeductions(puzzle, deductions) : [];
  const labels = new Map();
  const index = (list) => list.forEach((l) => (labels.set(l.id, l), l.proof && index(l.proof)));
  index(lines);
  const statuses = deductions ? statusesOf(puzzle, deductions) : new Map();

  clear(panelEl);
  panelEl.appendChild(el("h3", { "aria-level": "2" }, t("Percorso di soluzione")));
  panelEl.appendChild(
    el(
      "p",
      { class: "muted" },
      t(
        "Il modo in cui si risolve il caso, un passo dopo l'altro: ogni passo dice dove una persona è (o non è) e da quali indizi e passi precedenti lo si ricava. Il controllo verifica che la conclusione segua davvero da quelle premesse, e dalle regole del gioco."
      )
    )
  );
  const source = !deductions
    ? t("Nessun percorso: scrivilo tu, oppure fallo scrivere al solver.")
    : deductions.source === "solver"
      ? t("Percorso scritto dal solver.")
      : t("Percorso scritto da te.");
  const placed = placedByPath(deductions).size;
  panelEl.appendChild(
    el(
      "p",
      {},
      [
        el("span", {}, source),
        " ",
        deductions
          ? el(
              "span",
              { class: "muted" },
              t("Persone messe al loro posto: {placed} su {total}.", { placed, total: puzzle.characters.length })
            )
          : null,
      ].filter(Boolean)
    )
  );

  const busy = !!job;
  const toolbar = el("div", { class: "row path-toolbar" }, [
    el("button", { type: "button", disabled: busy, onClick: () => (startDraft(puzzle, {}), rerender()) }, t("+ Aggiungi passo")),
    el(
      "button",
      { type: "button", disabled: busy, onClick: () => (startDraft(puzzle, { mode: "hypothesis" }), rerender()) },
      t("+ Ipotesi")
    ),
    el("button", { type: "button", disabled: busy || !deductions?.steps.length, onClick: () => verifyAll(puzzle) }, t("✓ Controlla tutto")),
    el("button", { type: "button", disabled: busy, onClick: () => makeWithSolver(puzzle, onChange) }, t("🧮 Fallo scrivere al solver")),
    el(
      "button",
      {
        type: "button",
        class: "danger",
        disabled: busy || !deductions,
        onClick: () => {
          if (!confirm(t("Cancellare tutto il percorso di soluzione?"))) return;
          closeDraft();
          delete puzzle.deductions;
          onChange();
        },
      },
      t("🗑 Cancella il percorso")
    ),
  ]);
  panelEl.appendChild(toolbar);
  if (job) panelEl.appendChild(job.progress.node);
  if (notice) panelEl.appendChild(el("p", { class: notice.kind, role: "status" }, notice.text));
  if (draft) panelEl.appendChild(renderDraft(puzzle, onChange, labels));
  if (deductions?.steps.length > 0) panelEl.appendChild(renderSteps(puzzle, onChange, deductions.steps, lines, statuses, 0));
  else if (deductions) panelEl.appendChild(el("p", { class: "muted" }, t("Il percorso non ha ancora passi.")));
  panelEl.querySelectorAll(".path-checklist").forEach((node, i) => (node.scrollTop = scrolls[i] ?? 0));
  if (focusKey) [...panelEl.querySelectorAll("[data-key]")].find((node) => node.dataset.key === focusKey)?.focus();
  renderMap(puzzle, boardEl);
}
