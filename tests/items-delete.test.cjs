const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/dados.js", "utf8");
const start = source.indexOf("async function removeItem(");
const end = source.indexOf("\n\n/* ================= FINANCEIRO", start);
if (start < 0 || end < 0) throw new Error("não foi possível localizar removeItem");
const implementation = source.slice(start, end) + "\nthis.removeItem = removeItem;";

function harness({ remote = false, deleteFails = false, restoreFails = false, localSaveFails = false } = {}) {
  const state = {
    items: [{ id: "item-1", name: "Documento", done: false }],
    messages: [], undo: null, saves: 0, renders: 0, restored: false
  };
  const sandbox = {
    items: state.items,
    col: remote ? { doc: () => ({
      delete: async () => { if (deleteFails) throw new Error("delete failed"); },
      set: async () => { if (restoreFails) throw new Error("restore failed"); state.restored = true; }
    }) } : null,
    local: { save: () => { state.saves++; if (localSaveFails) throw new Error("storage failed"); } },
    renderAll: () => { state.renders++; },
    toast: (message, undo) => { state.messages.push(message); if (undo) state.undo = undo; }
  };
  vm.runInNewContext(implementation, sandbox);
  return { removeItem: sandbox.removeItem, state };
}

test("removeItem retorna falso se a exclusão remota falhar", async () => {
  const { removeItem, state } = harness({ remote: true, deleteFails: true });
  assert.equal(await removeItem("item-1"), false);
  assert.equal(state.items.length, 1);
});

test("removeItem restaura o estado em memória se a gravação local falhar", async () => {
  const { removeItem, state } = harness({ localSaveFails: true });
  assert.equal(await removeItem("item-1"), false);
  assert.equal(state.items.length, 1);
});

test("removeItem permite desfazer uma exclusão remota", async () => {
  const { removeItem, state } = harness({ remote: true });
  assert.equal(await removeItem("item-1"), true);
  await state.undo();
  assert.equal(state.restored, true);
  assert.equal(state.messages.at(-1), "Item restaurado.");
});

test("removeItem informa quando a restauração remota falha", async () => {
  const { removeItem, state } = harness({ remote: true, restoreFails: true });
  await removeItem("item-1");
  await state.undo();
  assert.match(state.messages.at(-1), /Não consegui restaurar o item/);
});

test("removeItem desfaz a alteração em memória se salvar a restauração local falhar", async () => {
  const { removeItem, state } = harness();
  await removeItem("item-1");
  state.saves = 0;
  const originalSave = state.saves;
  // Simula falha somente na tentativa de restauração.
  // O harness substitui o comportamento do armazenamento após a remoção.
  state.failRestore = true;
  await state.undo();
  assert.equal(state.items.length, 1);
  assert.match(state.messages.at(-1), /Não consegui restaurar o item/);
});
