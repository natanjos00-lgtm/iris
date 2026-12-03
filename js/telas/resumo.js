"use strict";
/* ÍRIS · Resumo do dia: o que o agente de Rotina juntou às 7h (fin/resumo) e as sugestões dele,
   que ela aprova ou recusa aqui mesmo, no Início. Nada muda sem o toque dela. */

let resumoDoc = null, resumoProps = [], resumoBusy = false;
const rdHora = iso => { try { return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); } catch { return ""; } };

function resumoRemote(d){ resumoDoc = d || null; resumoCarregarProps().then(() => { if (current === "inicio") renderResumo(); }); }

async function resumoCarregarProps(){
  resumoProps = [];
  const ids = (resumoDoc && resumoDoc.sugestoes) || [];
  if (!ids.length || !window.irisSb) return;
  try { const { data } = await irisSb.from("proposals").select("*").in("id", ids).eq("status", "pendente"); resumoProps = data || []; } catch {}
}

async function resumoGerar(){
  if (resumoBusy || !window.irisSb) return; resumoBusy = true; renderResumo();
  try { const { data, error } = await irisSb.functions.invoke("resumo", { body:{} }); if (error || !data || data.ok === false) throw 0;
    const { data: row } = await irisSb.from("fin").select("data").eq("key", "resumo").maybeSingle(); resumoDoc = row && row.data || resumoDoc; await resumoCarregarProps();
    toast(data.sugestoes ? `Resumo pronto, com ${data.sugestoes} sugestão(ões).` : "Resumo pronto.");
    if (current !== "inicio") location.hash = "#inicio";
  } catch { toast("Não consegui montar o resumo agora. Tente de novo em instantes."); }
  resumoBusy = false; renderResumo();
}

async function resumoDecidir(p, sim, btn){
  const li = btn && btn.closest("li"); if (li) li.querySelectorAll("button").forEach(b => b.disabled = true);
  try { const r = await irisPermissions.decide(p, sim); toast(!sim ? "Tudo bem, deixei como estava." : r.ok ? "Feito." : "Não deu certo: " + r.error); }
  catch { toast("Não consegui registrar agora."); }
  resumoProps = resumoProps.filter(x => x.id !== p.id); try { refreshApprovalsBadge(); } catch {} renderResumo();
}

function renderResumo(){
  const el = $("resumoDia"); if (!el) return;
  const D = resumoDoc, hoje = today();
  if (!D || D.dia !== hoje) {           // ainda não rodou hoje: um convite discreto
    el.hidden = false; el.textContent = "";
    el.append(h("div", { class: "rd-h" }, h("h2", null, "Seu dia"), h("button", { class: "link", type: "button", disabled: resumoBusy, onclick: resumoGerar }, resumoBusy ? "Montando…" : "Montar resumo agora")),
      h("p", { class: "small muted" }, "Todo dia às 7h a ÍRIS junta agenda, tarefas, WhatsApp, Finanças e posts aqui, e sugere o que ajustar."));
    return;
  }
  el.hidden = false; el.textContent = "";
  el.append(h("div", { class: "rd-h" }, h("h2", null, "Seu dia"), h("span", { class: "small muted" }, "às " + rdHora(D.geradoEm)),
    h("button", { class: "link", type: "button", disabled: resumoBusy, onclick: resumoGerar, "aria-label": "Atualizar o resumo" }, resumoBusy ? "Atualizando…" : "Atualizar")));
  el.append(h("ul", { class: "rd-l" }, ...(D.linhas || []).map(l => h("li", { class: "rd-" + l.k }, l.href && l.href !== "#inicio" ? h("a", { href: l.href }, l.t) : l.t))));
  if (resumoProps.length) {
    el.append(h("p", { class: "rd-s" }, "Posso fazer isso?"),
      h("ul", { class: "rd-sug" }, ...resumoProps.map(p => h("li", null,
        h("div", null, h("b", null, p.title), p.reason ? h("div", { class: "small muted" }, p.reason) : null),
        h("div", { class: "rd-b" },
          h("button", { class: "btn ghost", type: "button", onclick: e => resumoDecidir(p, false, e.currentTarget) }, "Não"),
          h("button", { class: "btn olive", type: "button", onclick: e => resumoDecidir(p, true, e.currentTarget) }, "Pode"))))));
  }
}
