const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/telas/financeiro.js", "utf8");
const start = source.indexOf("async function importFaturas(ids){");
const end = source.indexOf("\n}\n", start) + 3;
if (start < 0 || end < 3) throw new Error("não foi possível localizar importFaturas");
const implementation = source.slice(start, end) + "\nthis.importFaturas = importFaturas;";

function harness({ failDescriptions = [] } = {}) {
  const draft = { id:"f1", cardSel:"Cartão", month:"2026-11", lines:[
    { on:true, amount:25, desc:"Mercado", cat:"Mercado", date:"2026-11-10" },
    { on:true, amount:40, desc:"Gasolina", cat:"Transporte", date:"2026-11-11" }
  ] };
  const state = { drafts:[draft], calls:[], messages:[], rendered:0, tab:"fatura", month:null };
  const failures = new Set(failDescriptions);
  const sandbox = {
    document:{ querySelectorAll:()=>[] },
    faturaDrafts:state.drafts,
    fincfg:{ cards:[{name:"Cartão"}] },
    finTab:state.tab, finMonth:state.month,
    cfgSave:async()=>true,
    newId:()=>"new-card",
    txAdd:async tx=>{ state.calls.push(tx.desc); if (failures.has(tx.desc)) { failures.delete(tx.desc); return null; } return "saved-"+tx.desc; },
    plural:(n,a,b)=> n+" "+(n===1?a:b),
    toast:m=>state.messages.push(m),
    renderFin:()=>{state.rendered++;},
  };
  vm.runInNewContext(implementation,sandbox);
  return { run:sandbox.importFaturas, state, sandbox, drafts:()=>sandbox.faturaDrafts };
}

test("importFaturas mantém no rascunho apenas os lançamentos que falharam", async()=>{
  const {run,state,drafts}=harness({failDescriptions:["Gasolina"]});
  await run(["f1"]);
  assert.equal(drafts().length,1);
  assert.equal(drafts()[0].lines[0].on,false);
  assert.equal(drafts()[0].lines[1].on,true);
  assert.equal(state.messages.some(m=>m.includes("mantive os pendentes")),true);
});

test("nova tentativa não duplica o lançamento que já foi salvo", async()=>{
  const {run,state,drafts}=harness({failDescriptions:["Gasolina"]});
  await run(["f1"]);
  await run(["f1"]);
  assert.deepEqual(state.calls,["Mercado","Gasolina","Gasolina"]);
  assert.equal(drafts().length,0);
});

test("importFaturas não tenta lançar itens se o cartão não puder ser salvo", async()=>{
  const {run,state,sandbox,drafts}=harness();
  sandbox.fincfg.cards=[];
  drafts()[0].cardSel=null;
  sandbox.cfgSave=async()=>false;
  await run(["f1"]);
  assert.deepEqual(state.calls,[]);
  assert.equal(drafts().length,1);
  assert.equal(state.messages.some(m=>m.includes("não foi salvo")),true);
});

test("importFaturas remove o rascunho quando todos os itens selecionados salvam", async()=>{
  const {run,state,drafts}=harness();
  await run(["f1"]);
  assert.equal(drafts().length,0);
  assert.equal(state.messages.some(m=>m.includes("2 lançamentos guardados")),true);
});
