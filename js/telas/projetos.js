"use strict";
/* ÍRIS · Projetos: o painel dos projetos dela (status, prioridade, próximo passo, há quanto tempo parado)
   no topo da área Projetos, e o Agente de Projetos, que toda segunda aponta o que travou e sugere um passo.
   Nada muda sem o sim dela: a sugestão só vira tarefa quando ela toca em "Pode". */

let projetos = [], projLoaded = false, projProps = [], projBusy = false;
const PJ_STATUS = { ideia:"Ideia", planejamento:"Planejando", em_andamento:"Em andamento", pausado:"Pausado", concluido:"Concluído" };
const PJ_PRIO = { alta:"Alta", media:"Média", baixa:"Baixa" };
const pjDias = iso => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 864e5));
const pjQuando = d => d === 0 ? "atualizado hoje" : d === 1 ? "atualizado ontem" : `parado há ${d} dias`;

async function projetosCarregar(){
  if (!window.irisSb) return projetos;
  try {
    const [a, b] = await Promise.all([
      irisSb.from("projetos").select("*").order("ultima_atualizacao", { ascending:false }).limit(200),
      irisSb.from("proposals").select("*").eq("origin", "agente:projetos").eq("status", "pendente").order("created_at", { ascending:false })]);
    if (!a.error) { projetos = a.data || []; projLoaded = true; }
    if (!b.error) projProps = b.data || [];
  } catch {}
  return projetos;
}

/* aprovada: grava o passo no projeto e cria a tarefa na área Projetos */
TOOLS.push({ name:"proximo_passo_projeto",
  description:"Registra o próximo passo de um projeto dela (projeto_id da tabela de projetos) e cria a tarefa correspondente na área Projetos. data opcional AAAA-MM-DD.",
  inputSchema:{ type:"object", properties:{ projeto_id:{type:"string"}, passo:{type:"string"}, data:{type:"string"} }, required:["projeto_id","passo"] },
  async execute(i){
    const passo = String(i.passo || "").trim().slice(0, 200); if (!passo) throw new Error("sem passo");
    const { data: p, error } = await irisSb.from("projetos").update({ proxima_acao:passo, ultima_atualizacao:new Date().toISOString() }).eq("id", String(i.projeto_id)).select("*").single();
    if (error || !p) throw new Error("projeto não encontrado");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(i.data || "")) ? String(i.data) : null;
    const id = await addItem({ kind:"iniciativa", area:"projetos", title:`${p.nome}: ${passo}`, date, projetoId:p.id });
    projetos = projetos.map(x => x.id === p.id ? p : x);
    return { ok:true, item:id };
  } });

async function projetosRevisar(){
  if (projBusy || !window.irisSb) return; projBusy = true; projetosPainel();
  try { const { data, error } = await irisSb.functions.invoke("projetos", { body:{} }); if (error || !data || data.ok === false) throw 0;
    await projetosCarregar(); toast(data.sugestoes ? `Sugeri um próximo passo para ${data.sugestoes} projeto(s).` : "Nenhum projeto pedindo atenção agora.");
  } catch { toast("Não consegui revisar os projetos agora. Tente de novo em instantes."); }
  projBusy = false; projetosPainel();
}

async function projetosDecidir(p, sim, btn){
  const li = btn && btn.closest("li"); if (li) li.querySelectorAll("button").forEach(b => b.disabled = true);
  try { const r = await irisPermissions.decide(p, sim); toast(!sim ? "Tudo bem, deixei como estava." : r.ok ? "Anotei o passo e criei a tarefa." : "Não deu certo: " + r.error); }
  catch { toast("Não consegui registrar agora."); }
  projProps = projProps.filter(x => x.id !== p.id); try { refreshApprovalsBadge(); } catch {}
  await projetosCarregar(); projetosPainel();
}

async function projetoSalvar(id, patch){
  const { data, error } = await irisSb.from("projetos").update(patch).eq("id", id).select("*").single();
  if (error) { toast("Não consegui salvar agora."); return null; }
  projetos = projetos.map(x => x.id === id ? data : x); projetosPainel(); return data;
}

function projetoLinha(p){
  const d = pjDias(p.ultima_atualizacao), parado = (p.status === "em_andamento" && d >= 14) || (p.status === "planejamento" && d >= 21);
  return h("li", { class:"pj-li" + (parado ? " pj-parado" : "") },
    h("div", { class:"pj-main" },
      h("div", { class:"pj-top" }, h("b", null, p.nome),
        h("span", { class:"mem-tag" }, PJ_STATUS[p.status] || p.status),
        p.prioridade === "alta" ? h("span", { class:"mem-tag pj-alta" }, "prioridade alta") : null,
        p.prazo ? h("span", { class:"mem-tag" }, "prazo " + prettyDay(p.prazo)) : null),
      h("div", { class:"small" }, p.proxima_acao ? "Próximo passo: " + p.proxima_acao : h("span", { class:"muted" }, "Sem próximo passo definido")),
      h("div", { class:"mem-meta" }, (p.status === "pausado" && p.pausado_ate ? "pausado até " + prettyDay(p.pausado_ate) + " · " : "") + pjQuando(d))),
    h("div", { class:"pj-b" },
      ["em_andamento","planejamento"].includes(p.status) ? h("button", { class:"btn ghost", type:"button", title:"Marca que você mexeu no projeto hoje",
        onclick:async () => { await projetoSalvar(p.id, { ultima_atualizacao:new Date().toISOString() }); toast("Anotado: você mexeu em " + p.nome + " hoje."); } }, "Mexi hoje") : null,
      h("button", { class:"btn ghost", type:"button", onclick:() => abrirProjeto(p) }, "Editar")));
}

function projetosPainel(){
  const v = $("v-projetos"); if (!v) return;
  if (!projLoaded && window.irisSb) { projLoaded = true; projetosCarregar().then(() => { if (current === "projetos") projetosPainel(); }); }
  let el = $("pjPainel");
  if (!el) { el = h("section", { class:"card pj-painel", id:"pjPainel", "aria-labelledby":"pjT" }); const hd = v.querySelector(".area-h"); if (hd) hd.after(el); else v.prepend(el); }
  el.textContent = "";
  const ativos = projetos.filter(p => ["em_andamento","planejamento"].includes(p.status)).sort((a, b) => (a.status === b.status ? 0 : a.status === "em_andamento" ? -1 : 1) || ((PJ_PRIO[a.prioridade] ? ["alta","media","baixa"].indexOf(a.prioridade) : 1) - ["alta","media","baixa"].indexOf(b.prioridade)));
  const outros = projetos.filter(p => !["em_andamento","planejamento"].includes(p.status));
  const ag = agentesDoc && agentesDoc.projetos;
  el.append(h("div", { class:"rd-h" }, h("h2", { class:"t", id:"pjT" }, "Seus projetos"),
      ag && ag.rodouEm ? h("span", { class:"small muted" }, "revisados " + agWhen(ag.rodouEm)) : null,
      h("button", { class:"link", type:"button", disabled:projBusy, onclick:projetosRevisar }, projBusy ? "Revisando…" : "Revisar agora"),
      h("button", { class:"link", type:"button", onclick:() => abrirProjeto(null) }, "Novo projeto")),
    h("p", { class:"small muted" }, "Toda segunda às 8h30 a ÍRIS olha o que está sem próximo passo ou parado e sugere um passo pequeno. Você decide."));
  if (projProps.length) el.append(h("p", { class:"rd-s" }, "Posso registrar estes próximos passos?"),
    h("ul", { class:"rd-sug" }, ...projProps.map(p => h("li", null,
      h("div", null, h("b", null, p.title), p.reason ? h("div", { class:"small muted" }, p.reason) : null),
      h("div", { class:"rd-b" },
        h("button", { class:"btn ghost", type:"button", onclick:e => projetosDecidir(p, false, e.currentTarget) }, "Não"),
        h("button", { class:"btn olive", type:"button", onclick:e => projetosDecidir(p, true, e.currentTarget) }, "Pode"))))));
  el.append(ativos.length ? h("ul", { class:"pj-l" }, ...ativos.map(projetoLinha)) : h("div", { class:"empty" }, projLoaded ? "Nenhum projeto ativo." : "Carregando…"));
  if (outros.length) el.append(h("details", { class:"pj-outros" }, h("summary", null, `Ideias, pausados e concluídos (${outros.length})`), h("ul", { class:"pj-l" }, ...outros.map(projetoLinha))));
}

function abrirProjeto(p){
  const novo = !p; p = p || { nome:"", area:"", objetivo:"", status:"planejamento", prioridade:"media", prazo:null, proxima_acao:"", pausado_ate:null };
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const sel = (opts, val) => h("select", null, ...Object.entries(opts).map(([k, l]) => h("option", { value:k, selected:k === val }, l)));
  const nome = h("input", { type:"text", value:p.nome, maxlength:"120", required:true }), obj = h("textarea", { rows:"4", placeholder:"Onde você quer chegar com isso e como vai saber que deu certo" }, p.objetivo || "");
  const prox = h("input", { type:"text", value:p.proxima_acao || "", maxlength:"200", placeholder:"Uma ação pequena e concreta" }), area = h("input", { type:"text", value:p.area || "", maxlength:"40" });
  const st = sel(PJ_STATUS, p.status), pr = sel(PJ_PRIO, p.prioridade), prazo = h("input", { type:"date", value:p.prazo || "" }), pausa = h("input", { type:"date", value:p.pausado_ate || "" });
  const err = h("p", { class:"err", hidden:true });
  const f = h("form", { class:"dlg ct-tr ct-voz", role:"dialog", "aria-modal":"true", "aria-labelledby":"pjD" },
    h("h2", { class:"t", id:"pjD" }, novo ? "Novo projeto" : "Editar projeto"),
    h("label", null, "Nome", nome), h("label", null, "Objetivo", obj), h("label", null, "Próximo passo", prox),
    h("div", { class:"ct-row" }, h("label", null, "Status", st), h("label", null, "Prioridade", pr)),
    h("div", { class:"ct-row" }, h("label", null, "Área", area), h("label", null, "Prazo", prazo)),
    h("label", null, "Pausar avisos até (opcional)", pausa),
    !novo && p.origem ? h("p", { class:"small muted" }, "Origem: " + p.origem + ".") : null, err,
    h("div", { class:"row-end", style:"margin-top:6px;flex-wrap:wrap" },
      !novo ? h("button", { class:"btn ghost", type:"button", onclick:async () => { const { error } = await irisSb.from("projetos").delete().eq("id", p.id); if (error) { toast("Não consegui apagar."); return; }
        projetos = projetos.filter(x => x.id !== p.id); close(); projetosPainel(); toast("Projeto apagado."); } }, "Apagar") : null,
      h("button", { class:"btn ghost", type:"button", onclick:close }, "Cancelar"), h("button", { class:"btn olive", type:"submit" }, "Guardar")));
  f.onsubmit = async ev => { ev.preventDefault();
    const row = { nome:nome.value.trim().slice(0, 120), objetivo:obj.value.trim().slice(0, 4000), proxima_acao:prox.value.trim().slice(0, 200), area:area.value.trim().slice(0, 40),
      status:st.value, prioridade:pr.value, prazo:prazo.value || null, pausado_ate:pausa.value || null, ultima_atualizacao:new Date().toISOString() };
    if (!row.nome) { err.hidden = false; err.textContent = "Dê um nome."; return; }
    const r = novo ? await irisSb.from("projetos").insert({ ...row, origem:"você, " + new Date().toLocaleDateString("pt-BR") }).select("*").single() : await irisSb.from("projetos").update(row).eq("id", p.id).select("*").single();
    if (r.error) { err.hidden = false; err.textContent = "Não consegui guardar agora."; return; }
    projetos = [r.data, ...projetos.filter(x => x.id !== r.data.id)]; close(); projetosPainel(); toast(novo ? "Projeto criado." : "Projeto atualizado."); };
  const ov = h("div", { class:"overlay", onclick:x => { if (x.target === ov) close(); } }, f);
  ov.addEventListener("keydown", x => { if (x.key === "Escape") close(); });
  slot.append(ov); setTimeout(() => nome.focus(), 0);
}
