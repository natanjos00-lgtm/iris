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


function setupDecision(tool, options = {}) {
  const proposal = { id: "proposal-1", kind: "acao", payload: {}, title: "Ação teste", status: "pendente" };
  const audit = [];
  const window = { irisSb: { from(table) {
    const state = { table, filters: [], patch: null, action: "select" };
    const q = {
      update(patch) { state.action = "update"; state.patch = patch; return q; },
      insert(row) { audit.push({ table, row }); return q; },
      select() { return q; },
      eq(key, value) { state.filters.push([key, value]); return q; },
      maybeSingle: async () => {
        if (state.table !== "proposals" || state.action !== "update") return { data: null, error: null };
        const matches = state.filters.every(([k, v]) => proposal[k] === v);
        if (!matches) return { data: null, error: null };
        Object.assign(proposal, state.patch);
        return { data: { id: proposal.id }, error: null };
      },
      then(resolve, reject) {
        if (state.table === "proposals" && state.action === "update") {
          const matches = state.filters.every(([k, v]) => proposal[k] === v);
          if (matches && options.failExecutedRecord && state.patch.status === "executada") {
            return Promise.resolve({ error: { message: "falha de banco simulada" } }).then(resolve, reject);
          }
          if (matches) Object.assign(proposal, state.patch);
          return Promise.resolve({ error: null }).then(resolve, reject);
        }
        return Promise.resolve({ error: null }).then(resolve, reject);
      }
    };
    return q;
  } } };
  vm.runInNewContext(fs.readFileSync("js/permissoes.js", "utf8"), {
    window, store: { get: () => false, set() {} }, Event: class Event {}, items: [],
    TOOLS: [tool], Date
  });
  return { api: window.irisPermissions, proposal, audit };
}

test("aprovação concorrente não executa a mesma ação duas vezes", async () => {
  let executions = 0;
  const { api, proposal } = setupDecision({ name: "acao", execute: async () => { executions++; return { ok: true }; } });
  const first = await api.decide(proposal, true);
  const second = await api.decide(proposal, true);
  assert.equal(first.ok, true);
  assert.equal(second.alreadyDecided, true);
  assert.equal(executions, 1);
  assert.equal(proposal.status, "executada");
});

test("falha na execução fica registrada como falhou", async () => {
  const { api, proposal } = setupDecision({ name: "acao", execute: async () => { throw new Error("falha simulada"); } });
  const result = await api.decide(proposal, true);
  assert.equal(result.ok, false);
  assert.equal(proposal.status, "falhou");
  assert.equal(proposal.result.erro, "falha simulada");
});


test("ação executada com falha ao salvar histórico fica incerta e não é repetida", async () => {
  let executions = 0;
  const { api, proposal } = setupDecision(
    { name: "acao", execute: async () => { executions++; return { ok: true }; } },
    { failExecutedRecord: true }
  );
  const first = await api.decide(proposal, true);
  const second = await api.decide(proposal, true);
  assert.equal(first.ok, false);
  assert.equal(first.uncertain, true);
  assert.equal(second.alreadyDecided, true);
  assert.equal(executions, 1);
  assert.equal(proposal.status, "incerta");
});


function setupReadFailure(failedTable) {
  const window = { irisSb: { from(table) {
    const q = {
      select() { return q; }, eq() { return q; }, neq() { return q; },
      order() { return q; }, limit() { return q; },
      then(resolve, reject) {
        const result = table === failedTable
          ? { data: null, error: { message: "falha de leitura simulada" } }
          : { data: [], error: null };
        return Promise.resolve(result).then(resolve, reject);
      }
    };
    return q;
  } } };
  vm.runInNewContext(fs.readFileSync("js/permissoes.js", "utf8"), {
    window, store: { get: () => false, set() {} }, Event: class Event {}, items: []
  });
  return window.irisPermissions;
}

test("falha ao consultar propostas não é exibida como central vazia", async () => {
  const api = setupReadFailure("proposals");
  await assert.rejects(api.list(), /propostas pendentes/);
});

test("falha ao consultar o histórico não é exibida como histórico vazio", async () => {
  const api = setupReadFailure("audit_log");
  await assert.rejects(api.history(20), /histórico de atividades/);
});


test("falha na contagem preserva o estado anterior do indicador", async () => {
  const api = setupReadFailure("proposals");
  assert.equal(await api.count(), null);
});
