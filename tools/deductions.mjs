// `node tools/deductions.mjs <input> [--out file] [--workers 4] [--verify] [--check-only] [--maxWork N]`
//
// Adds to cases the way they are solved, as formal deductions (src/model/deductions.js), taken from the human solver
// (src/solver/deductions/fromSolver.js).
//   <input> a case (.murdoku.json), a record of the reading tool ({ puzzle, … }: its `puzzle` is used), or a JSONL file of
//           synthetic cases ({ puzzle, meta } per line, tools/synth-cases.mjs).
//   --out   where to write: the case with `deductions` added (JSON), or the same lines with `puzzle.deductions` and
//           `meta.deductions` (JSONL). Without it, standard output. The input file is never written.
//   --verify      check the path just made with the strict verifier (src/solver/deductions/verify.js) too
//   --check-only  make nothing: verify the paths the cases already have
// A line whose case the human solver cannot solve is written unchanged, and reported on stderr.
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

// One case: { puzzle, report } (report: what was done, for meta and for the log).
async function processCase(puzzle, options) {
  const { deductionsFromSolver } = await import("../src/solver/deductions/fromSolver.js");
  const { verifyDeductions } = await import("../src/solver/deductions/verify.js");
  const maxWork = options.maxWork ?? undefined;
  const started = Date.now();
  if (options.checkOnly) {
    const v = verifyDeductions(puzzle, puzzle.deductions, { maxWork });
    return {
      puzzle,
      report: {
        verified: v.valid,
        notProved: v.steps.filter((s) => s.status !== "proved").length,
        problems: v.problems,
        ms: Date.now() - started,
      },
    };
  }
  const made = deductionsFromSolver(puzzle, { maxWork });
  if (made.status !== "solved") return { puzzle, report: { status: made.status, ms: Date.now() - started } };
  const out = { ...puzzle, deductions: made.deductions };
  const report = {
    status: "solved",
    level: made.report.level,
    steps: made.report.steps,
    checks: made.report.checks,
    unproved: made.report.unproved,
    trialsUndecided: made.report.trialsUndecided,
  };
  if (options.verify) {
    const v = verifyDeductions(out, out.deductions, { maxWork });
    report.verified = v.valid;
  }
  report.ms = Date.now() - started;
  return { puzzle: out, report };
}

async function loadCase(raw) {
  const { migratePuzzle } = await import("../src/model/migrations.js");
  return migratePuzzle(raw.puzzle && raw.grid === undefined ? raw.puzzle : raw);
}

const describe = (report) =>
  report.status && report.status !== "solved"
    ? `non risolto dal solver umano (${report.status})`
    : report.verified === undefined
      ? `${report.steps} passi, ${report.checks} controlli, ${report.unproved.length} non dimostrati, ${report.ms} ms`
      : `${report.steps ?? ""} ${report.verified ? "verificato" : `NON verificato${report.notProved ? ` (${report.notProved} passi)` : ""}`}, ${report.ms} ms`;

if (!isMainThread) {
  for (const { index, line } of workerData.lines) {
    const item = JSON.parse(line);
    const { puzzle, report } = await processCase(await loadCase(item.puzzle), workerData.options);
    parentPort.postMessage({ index, line: JSON.stringify({ ...item, puzzle, meta: { ...item.meta, deductions: report } }), report });
  }
  parentPort.postMessage(null);
} else {
  const args = parseArgs(process.argv.slice(2));
  const input = args._[0];
  if (!input) {
    process.stderr.write("uso: node tools/deductions.mjs <caso.json | casi.jsonl> [--out file] [--workers N] [--verify] [--check-only]\n");
    process.exit(2);
  }
  const options = { verify: !!args.verify, checkOnly: !!args["check-only"], maxWork: args.maxWork ? Number(args.maxWork) : null };
  if (!input.endsWith(".jsonl")) {
    const { puzzle, report } = await processCase(await loadCase(JSON.parse(readFileSync(input, "utf8"))), options);
    process.stderr.write(`${input}: ${describe(report)}\n`);
    const text = `${JSON.stringify(puzzle, null, 2)}\n`;
    if (options.checkOnly) process.exitCode = report.verified ? 0 : 1;
    else if (args.out) writeFileSync(args.out, text);
    else process.stdout.write(text);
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
    for (let w = 0; w < workers; w++) {
      const mine = lines.filter((_, i) => i % workers === w);
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { lines: mine, options } });
      worker.on("message", (message) => {
        if (message === null) {
          if (--running === 0 && out !== process.stdout) out.end();
          return;
        }
        process.stderr.write(`riga ${message.index + 1}: ${describe(message.report)}\n`);
        ready.set(message.index, message.line);
        while (ready.has(next)) {
          if (!options.checkOnly) out.write(`${ready.get(next)}\n`);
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
