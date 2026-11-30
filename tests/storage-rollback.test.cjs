const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/dados.js", "utf8");

function extract(name, nextMarker, expose) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(nextMarker, start);
  if (start < 0 || end < 0) throw new Error(`não foi possível localizar ${name}`);
  return source.slice(start, end) + `\nthis.fn = ${name};`;
}

function run(code, sandbox) {
  vm.runInNewContext(code, sandbox);
  return sandbox.fn;
}

test("addItem remove da memória o item quando o armazenamento local falha", async () => {
  const state = { items: [], messages: [] };
  const sandbox = {
    items: state.items, col: null, KIND_AREA: {}, newId: () => "new-1",
    local: { save: () => { throw new Error("storage"); } },
    renderAll: () => {}, toast: m => state.messages.push(m)
  };
  Object.defineProperty(state, "items", { get: () => sandbox.items });
  const addItem = run(extract("addItem", "\nasync function updateItem"), sandbox);
  assert.equal(await addItem({ title: "Tarefa", kind: "tarefa" }), null);
  assert.equal(state.items.length, 0);
});

test("updateItem restaura os valores anteriores quando o armazenamento local falha", async () => {
  const state = { items: [{ id: "a", title: "Antes" }], messages: [] };
  const updateItem = run(extract("updateItem", "\nasync function removeItem"), {
    items: state.items, col: null,
    local: { save: () => { throw new Error("storage"); } },
    renderAll: () => {}, toast: m => state.messages.push(m)
  });
  assert.equal(await updateItem("a", { title: "Depois" }), false);
  assert.equal(state.items[0].title, "Antes");
});

test("txAdd remove da memória o lançamento quando o armazenamento local falha", async () => {
  const state = { fintx: [], messages: [] };
  const sandbox = {
    fintx: state.fintx, finCol: null, newId: () => "tx-1",
    today: () => "2026-11-30", ym: d => d.slice(0, 7),
    finLocal: { save: () => { throw new Error("storage"); } },
    renderFinIfOpen: () => {}, toast: m => state.messages.push(m)
  };
  Object.defineProperty(state, "fintx", { get: () => sandbox.fintx });
  const txAdd = run(extract("txAdd", "\nasync function txUpdate"), sandbox);
  assert.equal(await txAdd({ amount: 50, desc: "Mercado" }), null);
  assert.equal(state.fintx.length, 0);
});

test("txUpdate restaura os valores anteriores quando o armazenamento local falha", async () => {
  const state = { fintx: [{ id: "tx-1", amount: 50, desc: "Antes" }], messages: [] };
  const txUpdate = run(extract("txUpdate", "\n/* mudar a categoria"), {
    fintx: state.fintx, finCol: null,
    finLocal: { save: () => { throw new Error("storage"); } },
    toast: m => state.messages.push(m)
  });
  assert.equal(await txUpdate("tx-1", { desc: "Depois" }), false);
  assert.equal(state.fintx[0].desc, "Antes");
});
