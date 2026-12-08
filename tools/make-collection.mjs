// Builds a private collection file (src/storage/collectionStore.js) from the verified records of the correction tool:
//   node tools/make-collection.mjs <records folder> <output file> [title]
// Each case gets the printed solution (and the roles that go with it), so the player can check an answer at once. A case whose
// solution does not satisfy its clues is left out and reported. The file is NOT to be committed: this repository is public.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { migratePuzzle } from "../src/model/migrations.js";
import { validatePuzzleShape } from "../src/model/puzzle.js";
import { hasRoles } from "../src/model/roles.js";
import { solvePuzzle } from "../src/solver/solver.js";
import { validateSolution } from "../src/solver/validator.js";
import { COLLECTION_FORMAT, COLLECTION_ID_PREFIX } from "../src/storage/collectionStore.js";

const ICONS = ["person1", "person2", "hat", "glasses", "detective", "chef", "gardener", "driver", "professor", "artist", "doctor", "pilot"];
const LEVELS = ["easy", "medium", "hard", "expert"];

export function collectionCase(record) {
  const puzzle = structuredClone(record.puzzle);
  migratePuzzle(puzzle);
  const number = String(record.source.number).padStart(3, "0");
  puzzle.id = `${COLLECTION_ID_PREFIX}${number}`;
  puzzle.title = `${record.source.number}. ${record.source.title}`;
  const level = record.extraction?.report?.human?.level;
  if (LEVELS.includes(level)) puzzle.difficulty = level;
  puzzle.characters.forEach((c, i) => (c.iconId = c.isVictim ? "victim" : ICONS[i % ICONS.length]));
  const idOf = new Map(puzzle.characters.map((c) => [c.name, c.id]));
  const placements = (record.printed?.placements ?? []).map((p) => ({ characterId: idOf.get(p.name), row: p.row, col: p.col }));
  puzzle.solution = { placements };
  if (hasRoles(puzzle) && placements.length === puzzle.characters.length) {
    const fixed = new Map(placements.map((p) => [p.characterId, { row: p.row, col: p.col }]));
    const [found] = solvePuzzle(puzzle, { maxSolutions: 1, fixedPlacements: fixed });
    if (found) puzzle.solution.roles = Object.fromEntries(found.map((p) => [p.characterId, p.role ?? null]));
  }
  puzzle.verifiedSolution = true;
  const problems = [...validatePuzzleShape(puzzle).errors, ...validateSolution(puzzle).violations.map((v) => v.message)];
  return { puzzle, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, output, title = "La mia raccolta"] = process.argv.slice(2);
  if (!folder || !output) throw new Error("uso: node tools/make-collection.mjs <cartella dei record> <file di uscita> [titolo]");
  const repository = resolve(fileURLToPath(new URL("..", import.meta.url)));
  if (resolve(output).startsWith(repository + sep)) throw new Error("il file della raccolta va fuori dal repository (è pubblico)");
  const cases = [];
  for (const file of readdirSync(folder)
    .filter((f) => f.endsWith(".record.json"))
    .sort()) {
    const record = JSON.parse(readFileSync(join(folder, file), "utf8"));
    // a record that is not verified may not even have a case (a page the reader could not read)
    if (record.extraction?.status !== "verificato") {
      console.log(`${file}: ESCLUSO — stato «${record.extraction?.status}»`);
      continue;
    }
    const { puzzle, problems } = collectionCase(record);
    if (problems.length > 0) console.log(`${file}: ESCLUSO — ${problems.join(" | ")}`);
    else cases.push(puzzle);
  }
  writeFileSync(output, JSON.stringify({ format: COLLECTION_FORMAT, version: 1, title, cases }));
  console.log(`${cases.length} casi in ${output}`);
}
