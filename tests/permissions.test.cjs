const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function setup() {
  const values = new Map();
  const store = { get: (k, fallback) => values.has(k) ? values.get(k) : fallback,
    set: (k, v) => values.set(k, v) };
  const inserted = [];
  const query = {
    insert(row) { inserted.push(row); return this; },
    select() { return this; },
    maybeSingle: async () => ({ data: { id: "proposal-1" }, error: null })
  };
  const window = { irisSb: { from: () => query }, dispatchEvent() {} };
  vm.runInNewContext(fs.readFileSync("js/permissoes.js", "utf8"), {
    window, store, Event: class Event {}, items: []
  });
  return { api: window.irisPermissions, store, inserted };
}

test("leitura de fonte externa contamina a conversa e persiste o estado", async () => {
  const { api, store } = setup();
  const ctx = api.session("conversa");
  let executed = false;
  const result = await api.run({ name: "consultar_agenda", execute: async () => { executed = true; return []; } }, {}, ctx);
  assert.equal(executed, true);
  assert.equal(ctx.tainted, true);
  assert.equal(store.get("iris.chatTainted", false), true);
  assert.deepEqual(result, []);
});

test("ação interna após leitura externa vira proposta e não executa", async () => {
  const { api, inserted } = setup();
  const ctx = api.session("conversa");
  ctx.tainted = true;
  let executed = false;
  const result = await api.run({ name: "adicionar_item", execute: async () => { executed = true; } },
    { titulo: "Comprar leite" }, ctx);
  assert.equal(executed, false);
  assert.equal(result.status, "aguardando_aprovacao");
  assert.equal(inserted.some(row => row.kind === "adicionar_item" && row.risk === "baixo"), true);
});

test("ferramenta sem política conhecida sempre exige aprovação", async () => {
  const { api, inserted } = setup();
  const ctx = api.session("conversa");
  let executed = false;
  const result = await api.run({ name: "nova_acao", execute: async () => { executed = true; } }, {}, ctx);
  assert.equal(executed, false);
  assert.equal(result.status, "aguardando_aprovacao");
  assert.equal(inserted.some(row => row.kind === "nova_acao" && row.risk === "alto"), true);
});

test("reset da conversa remove a contaminação persistida", () => {
  const { api, store } = setup();
  store.set("iris.chatTainted", true);
  api.resetConversation();
  assert.equal(store.get("iris.chatTainted", true), false);
});
