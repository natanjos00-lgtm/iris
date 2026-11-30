const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/dados.js", "utf8");
const start = source.indexOf("async function updateItem(");
const end = source.indexOf("\nasync function removeItem(", start);
if (start < 0 || end < 0) throw new Error("não foi possível localizar updateItem");
const implementation = source.slice(start, end) + "\nthis.updateItem = updateItem;";

function harness({ remote = false, fail = false, initial = [] } = {}) {
  const state = { items: initial.map(x => ({ ...x })), saved: false, rendered: false, toasted: false };
  const sandbox = {
    items: state.items,
    col: remote ? { doc: () => ({ update: async () => { if (fail) throw new Error("falha simulada"); } }) } : null,
    toast: () => { state.toasted = true; },
    local: { save: () => { state.saved = true; } },
    renderAll: () => { state.rendered = true; }
  };
  vm.runInNewContext(implementation, sandbox);
  return { updateItem: sandbox.updateItem, state };
}

test("updateItem confirma quando a gravação remota termina", async () => {
  const { updateItem } = harness({ remote: true });
  assert.equal(await updateItem("a", { done: true }), true);
});

test("updateItem não confirma uma gravação remota que falhou", async () => {
  const { updateItem, state } = harness({ remote: true, fail: true });
  assert.equal(await updateItem("a", { done: true }), false);
  assert.equal(state.toasted, true);
});

test("updateItem retorna falso quando o item local não existe", async () => {
  const { updateItem, state } = harness({ initial: [] });
  assert.equal(await updateItem("ausente", { done: true }), false);
  assert.equal(state.saved, false);
});

test("updateItem salva e renderiza a alteração local", async () => {
  const { updateItem, state } = harness({ initial: [{ id: "a", done: false }] });
  assert.equal(await updateItem("a", { done: true }), true);
  assert.equal(state.items[0].done, true);
  assert.equal(state.saved, true);
  assert.equal(state.rendered, true);
});
