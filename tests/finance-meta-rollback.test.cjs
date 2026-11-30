const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/dados.js", "utf8");

function compile(name, endMarker, sandbox) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(endMarker, start);
  if (start < 0 || end < 0) throw new Error(`não foi possível localizar ${name}`);
  vm.runInNewContext(source.slice(start, end) + `\nthis.fn = ${name};`, sandbox);
  return sandbox.fn;
}

test("cfgSave restaura a configuração anterior se o armazenamento local falhar", async () => {
  const sandbox = {
    fincfg: { income: 1000 }, finMeta: null,
    finLocal: { save: () => { throw new Error("storage"); } },
    toast: () => {}, renderFinIfOpen: () => {}
  };
  const cfgSave = compile("cfgSave", "\nasync function anSave", sandbox);
  assert.equal(await cfgSave({ income: 2000 }), false);
  assert.equal(sandbox.fincfg.income, 1000);
});

test("anSave restaura a análise anterior se o armazenamento local falhar", async () => {
  const original = { "2026-11": { text: "Anterior", at: "2026-11-01" } };
  const sandbox = {
    finAn: original, finMeta: null,
    finLocal: { save: () => { throw new Error("storage"); } },
    toast: () => {}
  };
  const anSave = compile("anSave", "\n/* cálculos */", sandbox);
  assert.equal(await anSave("2026-11", "Nova"), false);
  assert.equal(sandbox.finAn["2026-11"].text, "Anterior");
});
