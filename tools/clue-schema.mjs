// `node tools/clue-schema.mjs > schema.json` — the clue types, object types and levels of the app as data, for the network that
// generates cases (see tools/lib/clue-schema.mjs).
globalThis.__MURDOKU_LANG__ = "it";
const { clueSchema } = await import("./lib/clue-schema.mjs");
process.stdout.write(`${JSON.stringify(clueSchema(), null, 1)}\n`);
