// `node tools/synth-cases.mjs --count 100 --seed 1 [--theme house] [--level expert] [--rows 9 --cols 9] [--layout train]
//   [--workers 4] [--out cases.jsonl]` — synthetic cases for the network that generates cases (tools/lib/synth/). One JSON line per
// case kept: { puzzle, meta }. Seeds run from --seed to --seed + count - 1, so a run can be split and resumed: a case is a
// function of its seed (and of SYNTH_VERSION). A seed that gives no case (no level match, not unique) is reported on stderr.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createWriteStream } from "node:fs";
import { fileURLToPath } from "node:url";
globalThis.__MURDOKU_LANG__ = "it";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  return out;
}

if (!isMainThread) {
  const { synthCase } = await import("./lib/synth/case.mjs");
  for (const seed of workerData.seeds) parentPort.postMessage(synthCase({ ...workerData.options, seed }));
  parentPort.postMessage(null);
} else {
  const args = parseArgs(process.argv.slice(2));
  const count = Number(args.count ?? 10);
  const first = Number(args.seed ?? 1);
  const workers = Math.max(1, Number(args.workers ?? 1));
  const options = {
    theme: args.theme ?? null,
    level: args.level ?? null,
    rows: args.rows ? Number(args.rows) : null,
    cols: args.cols ? Number(args.cols) : null,
    layout: args.layout ?? null,
    timeMs: args.timeMs ? Number(args.timeMs) : 60_000,
  };
  const out = args.out ? createWriteStream(args.out, { flags: "a" }) : process.stdout;
  const seeds = Array.from({ length: count }, (_, i) => first + i);
  let kept = 0;
  let done = 0;
  let running = workers;
  for (let w = 0; w < workers; w++) {
    const mine = seeds.filter((_, i) => i % workers === w);
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { seeds: mine, options } });
    worker.on("message", (result) => {
      if (result === null) {
        if (--running === 0) {
          process.stderr.write(`\n${kept} casi tenuti su ${done} semi\n`);
          if (out !== process.stdout) out.end();
        }
        return;
      }
      done++;
      if (result.puzzle) {
        kept++;
        out.write(`${JSON.stringify(result)}\n`);
      }
      const m = result.meta;
      process.stderr.write(
        `${m.seed} ${m.theme} ${m.level} ${result.puzzle ? `ok ${m.size.join("x")} ${m.clues} indizi` : `scartato (${result.failed})`}\n`
      );
    });
    worker.on("error", (error) => {
      process.stderr.write(`errore: ${error.stack ?? error}\n`);
      process.exitCode = 1;
    });
  }
}
