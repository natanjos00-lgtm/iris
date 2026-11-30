const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const window = {};
vm.runInNewContext(fs.readFileSync("js/privacidade.js", "utf8"), { window, isFinite, Number, Map, String, Object, Array, RegExp });
const privacy = window.irisPrivacy;

test("mascara CPF, cartão válido e valores monetários sem perder a restauração", () => {
  const p = privacy.session();
  const original = "CPF 123.456.789-09, cartão 4111 1111 1111 1111 e compra de R$ 1.234,56";
  const masked = p.mask(original);
  assert.match(masked, /\[CPF_1\]/);
  assert.match(masked, /\[CARTAO_1\]/);
  assert.match(masked, /\[VALOR_1\]/);
  assert.equal(p.unmask(masked), original);
});

test("não mascara sequência que não passa na validação de Luhn", () => {
  const p = privacy.session();
  const value = "cartão 4111 1111 1111 1112";
  assert.equal(p.mask(value), value);
});

test("mascara valores numéricos em campos financeiros aninhados", () => {
  const p = privacy.session();
  const input = { saldo: 1234.5, pessoa: { nome: "Ana", renda: 2500 }, quantidade: 3 };
  const masked = p.maskDeep(input);
  assert.match(masked.saldo, /^\[VALOR_/);
  assert.match(masked.pessoa.renda, /^\[VALOR_/);
  assert.equal(masked.quantidade, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(p.unmaskDeep(masked))), {
    saldo: "R$ 1.234,50", pessoa: { nome: "Ana", renda: "R$ 2.500,00" }, quantidade: 3
  });
});

test("converte valores em formato brasileiro para número", () => {
  assert.equal(privacy.toNumber("R$ 1.234,56"), 1234.56);
  assert.equal(privacy.toNumber("42,50"), 42.5);
  assert.equal(privacy.toNumber("-R$ 18,90"), -18.9);
  assert.equal(privacy.toNumber("inválido"), 0);
});

test("mascara texto de mensagens e respostas de ferramentas", () => {
  const p = privacy.session();
  const input = [{ role: "user", parts: [{ text: "Meu saldo é R$ 90,00" }] },
    { role: "user", parts: [{ functionResponse: { name: "saldo", response: { valor: 90 } } }] }];
  const masked = p.maskContents(input);
  assert.match(masked[0].parts[0].text, /\[VALOR_1\]/);
  assert.match(masked[1].parts[0].functionResponse.response.valor, /^\[VALOR_/);
  assert.equal(p.unmask(masked[0].parts[0].text), "Meu saldo é R$ 90,00");
});
