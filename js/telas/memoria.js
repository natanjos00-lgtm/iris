"use strict";
/* ÍRIS · Memória: o que a ÍRIS sabe sobre você (fatos, preferências, projetos, decisões, aprendizados),
   com origem, data e confiabilidade. Você vê, corrige, arquiva e apaga. Cada mudança guarda a versão anterior.
   O chat e a voz usam essas memórias como contexto; a ÍRIS pode anotar novas quando você combina algo. */

let memorias = [], memLoaded = false, memBusca = "", memTipo = "todos";
const MEM_TIPOS = { fato:"Fatos", preferencia:"Preferências", projeto:"Projetos", decisao:"Decisões", aprendizado:"Aprendizados", referencia:"Referências", pessoa:"Pessoas", evento:"Eventos" };
const MEM_IMP = { essencial:4, alta:3, media:2, baixa:1 };
const MEM_CONF = { confirmada:"confirmada", relato:"relato dela", hipotese:"hipótese" };

async function memoriaCarregar(){
  if (!window.irisSb) return memorias;
  try { const { data, error } = await irisSb.from("memorias").select("*").eq("estado","ativa").order("updated_at",{ ascending:false }).limit(500); if (!error) { memorias = data || []; memLoaded = true; } } catch {}
  return memorias;
}

/* contexto para a IA: tudo que é essencial/alto + o que tem a ver com a conversa; sensíveis só quando o assunto aparece */
function memoriaPrompt(texto){
  if (!memorias.length) return "";
  const q = String(texto || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
  const palavras = q.split(/[^a-z0-9]+/).filter(w => w.length > 3);
  const casa = m => { const s = (m.titulo + " " + m.conteudo + " " + m.area).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,""); return palavras.some(w => s.includes(w)); };
  const sel = memorias.filter(m => m.privacidade === "sensivel" ? casa(m) : (MEM_IMP[m.importancia] >= 3 || casa(m)))
    .sort((a, b) => (MEM_IMP[b.importancia] - MEM_IMP[a.importancia])).slice(0, 35);
  if (!sel.length) return "";
  return "\nO que você já sabe sobre ela (memória dela; use com naturalidade, sem recitar; se algo parecer desatualizado ou contradizer o que ela disse agora, pergunte):\n" +
    sel.map(m => `- [${m.tipo}${m.confiabilidade !== "confirmada" ? ", " + MEM_CONF[m.confiabilidade] : ""}] ${m.titulo}${m.conteudo ? ": " + m.conteudo.slice(0, 280) : ""}`).join("\n");
}

/* ferramenta da IA: anotar algo que vale lembrar (interno; ela pode desfazer na hora) */
TOOLS.push({ name:"guardar_memoria",
  description:"Guarda na memória dela algo duradouro que vale lembrar: uma preferência, decisão, fato sobre a vida dela, projeto, aprendizado ou pessoa importante. Use quando ela disser ou combinar algo assim (ex.: 'prefiro…', 'decidi…', 'não gosto de…'). Não guarde coisas passageiras, nem dados sensíveis (saúde, documentos, valores) sem ela pedir. tipo: fato, preferencia, projeto, decisao, aprendizado, referencia, pessoa, evento. importancia: baixa, media, alta, essencial.",
  inputSchema:{ type:"object", properties:{ tipo:{type:"string"}, titulo:{type:"string"}, conteudo:{type:"string"}, area:{type:"string"}, importancia:{type:"string"} }, required:["tipo","titulo"] },
  async execute(i){
    const tipo = MEM_TIPOS[i.tipo] ? i.tipo : "fato", imp = MEM_IMP[i.importancia] ? i.importancia : "media";
    const titulo = String(i.titulo || "").trim().slice(0, 160); if (!titulo) throw new Error("sem título");
    const dup = memorias.find(m => m.titulo.toLowerCase() === titulo.toLowerCase()); if (dup) return { ok:true, jaExistia:true };
    const { data, error } = await irisSb.from("memorias").insert({ tipo, titulo, conteudo:String(i.conteudo || "").slice(0, 2000), area:String(i.area || "").slice(0, 40), importancia:imp,
      fonte:"conversa " + new Date().toLocaleDateString("pt-BR"), confiabilidade:"relato" }).select("*").single();
    if (error) throw new Error("não salvou");
    memorias.unshift(data);
    toast("Anotei na memória: " + titulo, async () => { await irisSb.from("memorias").delete().eq("id", data.id); memorias = memorias.filter(m => m.id !== data.id); if (current === "memoria") renderMemoria(); });
    if (current === "memoria") renderMemoria();
    return { ok:true, id:data.id };
  } });

/* ---------- tela ---------- */
function renderMemoria(){
  const v = $("v-memoria"); if (!v) return;
  if (!memLoaded && window.irisSb) { memLoaded = true; memoriaCarregar().then(() => { if (current === "memoria") renderMemoria(); }); }
  v.textContent = "";
  v.append(h("div",{class:"area-h"}, h("div",null, h("div",{class:"eyebrow"},"Segundo cérebro"), h("h1",{class:"t"},"Memória"),
    h("p",{class:"lede"},"O que a ÍRIS sabe sobre você, de onde veio e quando. Ela usa isso nas conversas; você corrige, arquiva ou apaga quando quiser.")),
    h("div",{class:"area-stat"}, h("div",null, h("b",null,String(memorias.length)), h("span",null,"memórias")))));
  const busca = h("input",{type:"search",placeholder:"Procurar na memória",value:memBusca,oninput:e=>{ memBusca = e.target.value; lista(); }});
  const chips = h("div",{class:"ct-chips",role:"group","aria-label":"Tipo"}, ...[["todos","Tudo"], ...Object.entries(MEM_TIPOS)].map(([k,l]) =>
    h("button",{class:"chip"+(memTipo === k ? " on" : ""),type:"button","aria-pressed":String(memTipo === k),onclick:()=>{ memTipo = k; renderMemoria(); }}, l)));
  const bar = h("section",{class:"card mem-bar"}, h("div",{class:"ct-row",style:"align-items:center"}, busca,
      h("button",{class:"btn olive",type:"button",onclick:()=>abrirMemoria(null)},"Nova memória"),
      h("button",{class:"btn ghost",type:"button",onclick:memoriaExportar},"Exportar")), chips);
  const box = h("div",{class:"mem-grid"});
  v.append(bar, box);
  function lista(){
    box.textContent = "";
    const q = memBusca.trim().toLowerCase();
    const L = memorias.filter(m => (memTipo === "todos" || m.tipo === memTipo) && (!q || (m.titulo + " " + m.conteudo + " " + m.area + " " + m.fonte).toLowerCase().includes(q)))
      .sort((a, b) => (MEM_IMP[b.importancia] - MEM_IMP[a.importancia]) || String(b.updated_at).localeCompare(String(a.updated_at)));
    if (!L.length) { box.append(h("div",{class:"empty"}, memorias.length ? "Nada com esse filtro." : "Ainda não há memórias. Conte algo à ÍRIS ou crie uma aqui.")); return; }
    for (const m of L) box.append(h("article",{class:"card mem-card mem-"+m.importancia},
      h("div",{class:"mem-top"}, h("span",{class:"mem-tipo"}, (MEM_TIPOS[m.tipo] || m.tipo).replace(/s$/,"")), m.privacidade === "sensivel" ? h("span",{class:"mem-tag"},"sensível") : null,
        m.confiabilidade !== "confirmada" ? h("span",{class:"mem-tag"}, MEM_CONF[m.confiabilidade]) : null),
      h("h3",null, m.titulo), m.conteudo ? h("p",null, m.conteudo) : null,
      h("div",{class:"mem-meta"}, [m.fonte, "atualizada " + agWhen(m.updated_at)].filter(Boolean).join(" · ")),
      h("div",{class:"row-end",style:"margin-top:6px"}, h("button",{class:"link",type:"button",onclick:()=>abrirMemoria(m)},"Editar"))));
  }
  lista();
}

function abrirMemoria(m){
  const novo = !m; m = m || { tipo:"fato", titulo:"", conteudo:"", area:"", importancia:"media", privacidade:"normal", confiabilidade:"confirmada", fonte:"você, " + new Date().toLocaleDateString("pt-BR") };
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const sel = (opts, val) => h("select",null, ...Object.entries(opts).map(([k,l]) => h("option",{value:k,selected:k === val}, l)));
  const tipo = sel(Object.fromEntries(Object.entries(MEM_TIPOS).map(([k,l]) => [k, l.replace(/s$/,"")])), m.tipo), imp = sel({ essencial:"Essencial", alta:"Alta", media:"Média", baixa:"Baixa" }, m.importancia);
  const priv = sel({ normal:"Normal", sensivel:"Sensível (só entra na conversa quando o assunto aparecer)" }, m.privacidade), conf = sel({ confirmada:"Confirmada", relato:"Relato (ela contou)", hipotese:"Hipótese" }, m.confiabilidade);
  const tit = h("input",{type:"text",value:m.titulo,maxlength:"160",required:true}), cont = h("textarea",{rows:"5"}, m.conteudo), area = h("input",{type:"text",value:m.area,maxlength:"40",placeholder:"ex.: conteúdo, finanças, faculdade"});
  const err = h("p",{class:"err",hidden:true});
  const f = h("form",{class:"dlg ct-tr ct-voz",role:"dialog","aria-modal":"true","aria-labelledby":"memT"},
    h("h2",{class:"t",id:"memT"}, novo ? "Nova memória" : "Editar memória"),
    h("label",null,"Título", tit), h("label",null,"O que lembrar", cont),
    h("div",{class:"ct-row"}, h("label",null,"Tipo", tipo), h("label",null,"Importância", imp)),
    h("div",{class:"ct-row"}, h("label",null,"Área", area), h("label",null,"Confiabilidade", conf)),
    h("label",null,"Privacidade", priv),
    !novo ? h("p",{class:"small muted"}, "Origem: " + m.fonte + ". Criada " + agWhen(m.created_at) + ". Cada edição guarda a versão anterior.") : null, err,
    h("div",{class:"row-end",style:"margin-top:6px;flex-wrap:wrap"},
      !novo ? h("button",{class:"btn ghost",type:"button",onclick:async()=>{ await irisSb.from("memorias").update({ estado:"arquivada" }).eq("id", m.id); memorias = memorias.filter(x => x.id !== m.id); close(); renderMemoria();
        toast("Memória arquivada. A ÍRIS não usa mais.", async () => { await irisSb.from("memorias").update({ estado:"ativa" }).eq("id", m.id); await memoriaCarregar(); renderMemoria(); }); }},"Arquivar") : null,
      !novo ? h("button",{class:"btn ghost",type:"button",onclick:async()=>{ const { error } = await irisSb.from("memorias").delete().eq("id", m.id); if (error) { toast("Não consegui apagar."); return; }
        memorias = memorias.filter(x => x.id !== m.id); close(); renderMemoria(); toast("Memória apagada (a versão anterior fica no histórico)."); }},"Apagar") : null,
      h("button",{class:"btn ghost",type:"button",onclick:close},"Cancelar"), h("button",{class:"btn olive",type:"submit"},"Guardar")));
  f.onsubmit = async ev => { ev.preventDefault();
    const row = { tipo:tipo.value, titulo:tit.value.trim().slice(0,160), conteudo:cont.value.trim().slice(0,4000), area:area.value.trim().slice(0,40), importancia:imp.value, privacidade:priv.value, confiabilidade:conf.value, revisado_em:new Date().toISOString() };
    if (!row.titulo) { err.hidden = false; err.textContent = "Dê um título."; return; }
    const r = novo ? await irisSb.from("memorias").insert({ ...row, fonte:m.fonte }).select("*").single() : await irisSb.from("memorias").update(row).eq("id", m.id).select("*").single();
    if (r.error) { err.hidden = false; err.textContent = "Não consegui guardar agora."; return; }
    memorias = [r.data, ...memorias.filter(x => x.id !== r.data.id)]; close(); renderMemoria(); toast(novo ? "Memória criada." : "Memória atualizada."); };
  const ov = h("div",{class:"overlay",onclick:x => { if (x.target === ov) close(); }}, f);
  ov.addEventListener("keydown", x => { if (x.key === "Escape") close(); });
  slot.append(ov); setTimeout(() => tit.focus(), 0);
}

function memoriaExportar(){
  const blob = new Blob([JSON.stringify({ exportadoEm:new Date().toISOString(), memorias }, null, 2)], { type:"application/json" });
  const a = h("a",{ href:URL.createObjectURL(blob), download:"iris-memoria-" + today() + ".json" }); document.body.append(a); a.click(); a.remove();
}
