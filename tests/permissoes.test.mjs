import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../js/permissoes.js", import.meta.url), "utf8");

function setup({ failSave = false, toolFails = false } = {}) {
  const state = { status: "pendente", updates: [], executions: 0, audits: 0 };
  const proposal = { id: "proposal-1", kind: "acao_teste", title: "Ação de teste", payload: { value: 1 } };
  const sb = {
    from(table) {
      return {
        update(values) {
          const filters = {};
          const q = {
            eq(key, value) { filters[key] = value; return q; },
            select() { return q; },
            async maybeSingle() {
              if (table !== "proposals" || filters.id !== proposal.id || filters.status !== "pendente" || state.status !== "pendente") return { data: null, error: null };
              state.status = values.status;
              state.updates.push({ ...values });
              return { data: { id: proposal.id }, error: null };
            },
            then(resolve, reject) {
              if (table === "audit_log") { state.audits++; return Promise.resolve({ error: null }).then(resolve, reject); }
              if (table === "proposals") {
                if (failSave && values.status === "executada") return Promise.resolve({ error: new Error("write failed") }).then(resolve, reject);
                if (filters.id === proposal.id && state.status === filters.status) {
                  state.status = values.status;
                  state.updates.push({ ...values });
                }
              }
              return Promise.resolve({ error: null }).then(resolve, reject);
            }
          };
          return q;
        },
        insert() {
          return { then(resolve, reject) { state.audits++; return Promise.resolve({ error: null }).then(resolve, reject); } };
        }
      };
    }
  };
  const tool = { name: "acao_teste", async execute() {
    state.executions++;
    if (toolFails) throw new Error("falha simulada");
    return { done: true };
  } };
  const window = { irisSb: sb };
  vm.runInNewContext(source, { window, TOOLS: [tool], Date });
  return { iris: window.irisPermissions, state, proposal };
}

test("uma proposta aprovada não pode ser executada duas vezes", async () => {
  const { iris, state, proposal } = setup();
  const first = await iris.decide(proposal, true);
  const second = await iris.decide(proposal, true);
  assert.equal(first.ok, true);
  assert.equal(second.conflict, true);
  assert.equal(state.executions, 1);
  assert.equal(state.status, "executada");
});

test("recusar muda o estado sem executar a ferramenta", async () => {
  const { iris, state, proposal } = setup();
  const result = await iris.decide(proposal, false);
  assert.equal(result.ok, true);
  assert.equal(state.status, "recusada");
  assert.equal(state.executions, 0);
});

test("falha real da ferramenta fica registrada como falhou", async () => {
  const { iris, state, proposal } = setup({ toolFails: true });
  const result = await iris.decide(proposal, true);
  assert.equal(result.ok, false);
  assert.match(result.error, /falha simulada/);
  assert.equal(state.status, "falhou");
  assert.equal(state.executions, 1);
});

test("falha ao salvar resultado gera estado incerto e bloqueia repetição", async () => {
  const { iris, state, proposal } = setup({ failSave: true });
  const first = await iris.decide(proposal, true);
  const second = await iris.decide(proposal, true);
  assert.equal(first.uncertain, true);
  assert.equal(second.conflict, true);
  assert.equal(state.executions, 1);
});

test("proposta inválida é rejeitada antes de acessar o banco", async () => {
  const { iris } = setup();
  await assert.rejects(() => iris.decide(null, true), /proposta inválida/);
});
