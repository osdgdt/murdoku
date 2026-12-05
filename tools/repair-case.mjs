// `node tools/repair-case.mjs <input> [--out file] [--level expert] [--seed 1] [--timeMs 60000] [--no-deductions] [--workers 4]`
//
// Repairs cases the network wrote (tools/lib/repair.mjs): one solution, of the level asked for, the house rules kept, the
// solution path checked or made, changed as little as it can.
//   <input> a case (.murdoku.json), a record of the reading tool ({ puzzle, … }: its `puzzle` is used), or a JSONL file
//           ({ puzzle, meta } per line, like tools/synth-cases.mjs writes).
//   --out   where to write: the repaired case (JSON), or the same lines with the repaired `puzzle` and `meta.repair` (JSONL;
//           a case that cannot be repaired is left out, and reported on stderr). Without it, standard output.
//   --level the level asked for (else the case's own `difficulty`, else whatever it comes out); --no-deductions: no path.
// The report of every case (what was changed) goes to stderr. The input file is never written.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, writeFileSync, createWriteStream } from "node:fs";
import { fileURLToPath } from "node:url";
globalThis.__MURDOKU_LANG__ = "it";

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) {
      out._.push(argv[i]);
      continue;
    }
    out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return out;
}

async function repairOne(raw, options) {
  const { migratePuzzle } = await import("../src/model/migrations.js");
  const { repairCase, describeChange } = await import("./lib/repair.mjs");
  const started = Date.now();
  const puzzle = migratePuzzle(raw.puzzle && raw.grid === undefined ? raw.puzzle : raw);
  const result = repairCase(puzzle, options);
  const lines = result.changes.map((change) => `  - ${describeChange(change, result.puzzle)}`);
  const head =
    result.status === "ok"
      ? `riparato (${result.level}; tolti ${result.cost.cluesRemoved} indizi, aggiunti ${result.cost.cluesAdded}, spostate ${result.cost.peopleMoved} persone)`
      : `NON riparato (${result.reason})${result.problems ? `: ${result.problems.join("; ")}` : ""}`;
  const report = {
    status: result.status,
    ...(result.reason ? { reason: result.reason } : {}),
    ...(result.cost ? { cost: result.cost, level: result.level } : {}),
    changes: result.changes,
    ms: Date.now() - started,
  };
  return { result, text: [`${head}, ${report.ms} ms`, ...lines].join("\n"), report };
}

const optionsFrom = (args) => ({
  level: typeof args.level === "string" ? args.level : null,
  seed: args.seed ? Number(args.seed) : 1,
  timeMs: args.timeMs ? Number(args.timeMs) : 60_000,
  deductions: !args["no-deductions"],
});

if (!isMainThread) {
  for (const { index, line } of workerData.lines) {
    const item = JSON.parse(line);
    const { result, text, report } = await repairOne(item.puzzle, workerData.options);
    const out = result.status === "ok" ? JSON.stringify({ ...item, puzzle: result.puzzle, meta: { ...item.meta, repair: report } }) : null;
    parentPort.postMessage({ index, line: out, text });
  }
  parentPort.postMessage(null);
} else {
  const args = parseArgs(process.argv.slice(2));
  const input = args._[0];
  if (!input) {
    process.stderr.write(
      "uso: node tools/repair-case.mjs <caso.json | casi.jsonl> [--out file] [--level L] [--seed N] [--no-deductions] [--workers N]\n"
    );
    process.exit(2);
  }
  const options = optionsFrom(args);
  if (!input.endsWith(".jsonl")) {
    const { result, text } = await repairOne(JSON.parse(readFileSync(input, "utf8")), options);
    process.stderr.write(`${input}: ${text}\n`);
    if (result.status !== "ok") process.exitCode = 1;
    const json = `${JSON.stringify(result.puzzle, null, 2)}\n`;
    if (result.status === "ok") {
      if (args.out) writeFileSync(args.out, json);
      else process.stdout.write(json);
    }
  } else {
    const lines = readFileSync(input, "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .map((line, index) => ({ index, line }));
    const workers = Math.max(1, Math.min(Number(args.workers ?? 1), lines.length));
    const out = args.out ? createWriteStream(args.out) : process.stdout;
    // the lines are written in the order they came, whichever worker finishes first
    const ready = new Map();
    let next = 0;
    let running = workers;
    let repaired = 0;
    for (let w = 0; w < workers; w++) {
      const mine = lines.filter((_, i) => i % workers === w);
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { lines: mine, options } });
      worker.on("message", (message) => {
        if (message === null) {
          if (--running === 0) {
            process.stderr.write(`${repaired} / ${lines.length} casi riparati\n`);
            if (out !== process.stdout) out.end();
          }
          return;
        }
        process.stderr.write(`riga ${message.index + 1}: ${message.text}\n`);
        if (message.line) repaired++;
        ready.set(message.index, message.line);
        while (ready.has(next)) {
          if (ready.get(next)) out.write(`${ready.get(next)}\n`);
          ready.delete(next++);
        }
      });
      worker.on("error", (error) => {
        process.stderr.write(`errore: ${error.stack ?? error}\n`);
        process.exitCode = 1;
      });
    }
  }
}
