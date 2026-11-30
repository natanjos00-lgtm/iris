const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/dados.js", "utf8");
const start = source.indexOf("async function txSetCat(");
const end = source.indexOf("\nasync function txDel(", start);
const normStart = source.indexOf("const normDesc =", end);
const normEnd = source.indexOf("\nfunction instTimeline(", normStart);
if (start < 0 || end < 0 || normStart < 0 || normEnd < 0) throw new Error("não foi possível localizar txSetCat/normDesc");
const implementation = source.slice(start, end) + "\n" + source.slice(normStart, normEnd) + "\nthis.txSetCat = txSetCat;";

function harness({ failIds = [], rollbackFailIds = [] } = {}) {
  const state = {
    fintx: [
      { id: "a", cat: "Outros", type: "saida", amount: 100, card: "cartao", desc: "Compra", inst: { k: 1, n: 3 } },
      { id: "b", cat: "Outros", type: "saida", amount: 100, card: "cartao", desc: "Compra", inst: { k: 2, n: 3 } },
      { id: "c", cat: "Outros", type: "saida", amount: 100, card: "cartao", desc: "Compra", inst: { k: 3, n: 3 } }
    ],
    messages: [], renders: 0
  };
  const sandbox = {
    fintx: state.fintx,
    normDesc: undefined,
    txUpdate: async (id, patch) => {
      const target = state.fintx.find(x => x.id === id);
      if (failIds.includes(id) && patch.cat !== "Outros") return false;
      if (rollbackFailIds.includes(id) && patch.cat === "Outros") return false;
      if (!target) return false;
      Object.assign(target, patch);
      return true;
    },
    toast: message => state.messages.push(message),
    renderFinIfOpen: () => { state.renders++; }
  };
  vm.runInNewContext(implementation, sandbox);
  return { txSetCat: sandbox.txSetCat, state };
}

test("txSetCat atualiza todas as parcelas correspondentes", async () => {
  const { txSetCat, state } = harness();
  assert.equal(await txSetCat("a", "Transporte"), true);
  assert.deepEqual(state.fintx.map(x => x.cat), ["Transporte", "Transporte", "Transporte"]);
  assert.equal(state.renders, 1);
});

test("txSetCat desfaz parcelas anteriores se uma atualização falhar", async () => {
  const { txSetCat, state } = harness({ failIds: ["c"] });
  assert.equal(await txSetCat("a", "Transporte"), false);
  assert.deepEqual(state.fintx.map(x => x.cat), ["Outros", "Outros", "Outros"]);
  assert.match(state.messages.at(-1), /alterações anteriores foram desfeitas/);
});

test("txSetCat alerta quando não consegue concluir a reversão", async () => {
  const { txSetCat, state } = harness({ failIds: ["c"], rollbackFailIds: ["a"] });
  assert.equal(await txSetCat("a", "Transporte"), false);
  assert.match(state.messages.at(-1), /atualização ficou incompleta/);
});
