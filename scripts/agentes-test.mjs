// Teste do agente de Finanças com dados sintéticos (sem banco, sem rede).  npm run agentes:test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const mod = await readFile(new URL("../supabase/functions/agentes/dados_src.ts", import.meta.url), "utf8");
const src = JSON.parse(mod.slice(mod.indexOf("export default ") + 15, mod.lastIndexOf(";")));
const live = await readFile(new URL("../js/dados.js", import.meta.url), "utf8");
assert.equal(src, live, "dados_src.ts está desatualizado: rode npm run agentes:sync");
const pre = `const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bahia"}).format(new Date()); const store={get:(k,d)=>d,set(){}}; const KIND_AREA={}; const toast=()=>{}; const current="";`;
const M = new Function(pre + src + `\nreturn { carregar(c,t){ fincfg=Object.assign({ income:0, savingsPct:10, reserve:0, reserveGoalMonths:6, budgets:{}, cards:[], fixed:[] }, c||{}); fintx=t||[]; }, finSummary, finAlerts };`)();
const m = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date()).slice(0, 7);

// 1) sem renda: pede o planejamento
M.carregar({}, []);
assert.ok(M.finAlerts().some(a => /renda mensal/.test(a.t)), "sem renda deve pedir o planejamento");

// 2) passou do limite: alerta alto
M.carregar({ income: 2000, savingsPct: 5, reserve: 9000, budgets: { Delivery: 100 } }, [{ id: "a", type: "saida", amount: 160, cat: "Delivery", month: m, date: m + "-02", desc: "ifood" }]);
const al = M.finAlerts();
assert.ok(al.some(a => a.k === "warn" && /Delivery/.test(a.t)), "limite estourado deve virar alerta alto");
assert.equal(M.finSummary().gastoRealizado, 160);

// 3) mês no vermelho
M.carregar({ income: 1000, savingsPct: 0, reserve: 9000 }, [{ id: "b", type: "saida", amount: 1300, cat: "Compras", month: m, date: m + "-03", desc: "loja" }]);
assert.ok(M.finSummary().livreParaGastar < 0, "gasto maior que a renda deve dar livre negativo");
assert.ok(M.finAlerts().some(a => a.k === "warn" && /abaixo do planejado/.test(a.t)));

// 4) dinheiro separado para meta não conta como livre
M.carregar({ income: 2000, savingsPct: 0, reserve: 9000, goals: [{ id: "casa", nome: "Casa", alvo: 3000 }] },
  [{ id: "c", type: "entrada", amount: 1300, cat: "13º salário", goal: "casa", month: m, date: m + "-05", desc: "13" }]);
assert.equal(Math.round(M.finSummary().renda), 2000, "13º separado para a casa não vira renda livre");
console.log("agentes: 4 testes do agente de Finanças passaram.");
