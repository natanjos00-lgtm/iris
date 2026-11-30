const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/dados.js", "utf8");
const start = source.indexOf("async function txDel(");
const end = source.indexOf("\nasync function cfgSave(", start);
if (start < 0 || end < 0) throw new Error("não foi possível localizar txDel");
const implementation = source.slice(start, end) + "\nthis.txDel = txDel;";

function harness({ remote = false, deleteFails = false, restoreFails = false, localSaveFails = false } = {}) {
  const state = {
    fintx: [{ id: "tx-1", amount: 42, desc: "Gasolina" }],
    messages: [], undo: null, renders: 0, restored: false
  };
  const sandbox = {
    fintx: state.fintx,
    finCol: remote ? { doc: id => ({
      delete: async () => { if (deleteFails) throw new Error("delete failed"); },
      set: async () => { if (restoreFails) throw new Error("restore failed"); state.restored = true; }
    }) } : null,
    finLocal: { save: () => { if (localSaveFails) throw new Error("storage failed"); } },
    renderFinIfOpen: () => { state.renders++; },
    toast: (message, undo) => { state.messages.push(message); if (undo) state.undo = undo; }
  };
  vm.runInNewContext(implementation, sandbox);
  return { txDel: sandbox.txDel, state };
}

test("txDel retorna falso quando a exclusão remota falha", async () => {
  const { txDel, state } = harness({ remote: true, deleteFails: true });
  assert.equal(await txDel("tx-1"), false);
  assert.equal(state.fintx.length, 1);
});

test("txDel restaura a lista local se a gravação da exclusão falhar", async () => {
  const { txDel, state } = harness({ localSaveFails: true });
  assert.equal(await txDel("tx-1"), false);
  assert.equal(state.fintx.length, 1);
});

test("txDel permite desfazer uma exclusão remota", async () => {
  const { txDel, state } = harness({ remote: true });
  assert.equal(await txDel("tx-1"), true);
  await state.undo();
  assert.equal(state.restored, true);
  assert.equal(state.messages.at(-1), "Lançamento restaurado.");
});

test("txDel informa quando a restauração remota falha", async () => {
  const { txDel, state } = harness({ remote: true, restoreFails: true });
  await txDel("tx-1");
  await state.undo();
  assert.match(state.messages.at(-1), /Não consegui restaurar/);
});
