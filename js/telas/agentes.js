"use strict";
/* ÍRIS · Agentes: o que cada agente fez sozinho, o que encontrou e o que não fez.
   Os relatórios vêm do documento fin/agentes, escrito pela função "agentes" no servidor. */

let agentesDoc = null, agBusy = false;
const AGENTES = [
  { id: "financas", nome: "Finanças", faz: "Confere gastos, limites, parcelas e metas duas vezes por dia e avisa quando algo novo pede atenção.", ativo: true },
  { id: "conteudo", nome: "Conteúdo", faz: "Toda terça às 8h escolhe uma ideia do seu Trello, escreve para LinkedIn e Instagram, monta a imagem e te pergunta se pode publicar. Também cria posts quando você pede.", ativo: true, link: "#conteudo", botao: "Criar um post" },
  { id: "rotina", nome: "Resumo do dia", faz: "Todo dia às 7h junta agenda, tarefas, WhatsApp, Finanças e posts num aviso só, e sugere o que remarcar e o que priorizar. Você aprova ou recusa com um toque.", ativo: true, link: "#inicio", botao: "Ver o meu dia", acaoFn: "resumoGerar", acao: "Gerar agora" },
  { id: "triagem", nome: "Triagem do WhatsApp", faz: "Você compartilha uma mensagem ou print do WhatsApp com a ÍRIS; ela resume, sugere a tarefa e a data e guarda na Entrada. Nunca responde ninguém.", ativo: true, link: "#entrada", botao: "Abrir a Entrada", acao: "Trazer do WhatsApp" },
  { id: "projetos", nome: "Projetos", faz: "Toda segunda às 8h30 olha seus projetos, encontra o que está sem próximo passo, parado ou com prazo chegando, e sugere um passo pequeno para cada. Você aprova ou recusa.", ativo: true, link: "#projetos", botao: "Ver os projetos", acaoFn: "projetosRevisar", acao: "Revisar agora" },
  { id: "agenda", nome: "Agenda e rotina", faz: "Vai achar conflitos de horário no Google Agenda e propor blocos de estudo e foco, sempre perguntando antes de marcar.", ativo: false },
  { id: "conhecimento", nome: "Memória", faz: "Guarda o que vocês combinam (preferências, decisões, projetos, aprendizados) com origem e data, e usa nas conversas. Você vê, corrige e apaga.", ativo: true, link: "#memoria", botao: "Abrir a Memória" }
];
const agWhen = iso => { try { return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); } catch { return ""; } };
const AG_STATUS = { ok: "Em dia", aguardando: "Esperando dados", erro: "Não conseguiu rodar" };

function agentesRemote(d){ agentesDoc = d || null; if (current === "agentes") renderAgentes(); if (current === "projetos") try { projetosPainel(); } catch {} if (current === "inicio") try { agentesHomeLine(); } catch {} }

async function agentesRodar(){
  if (agBusy || !window.irisSb) return; agBusy = true; renderAgentes();
  try { const { data, error } = await irisSb.functions.invoke("agentes", { body: {} }); if (error || !data || data.ok === false) throw 0; toast("Agente de Finanças atualizado."); }
  catch { toast("O agente não conseguiu rodar agora. Tente de novo em instantes."); }
  agBusy = false; renderAgentes();
}

function renderAgentes(){
  const v = $("v-agentes"); if (!v) return;
  const F = agentesDoc && agentesDoc.financas;
  v.textContent = "";
  v.append(h("div", { class: "area-h" }, h("div", null, h("div", { class: "eyebrow" }, "Trabalhando por você"), h("h1", { class: "t", id: "h-agentes" }, "Agentes"),
    h("p", { class: "lede" }, "Cada agente faz sozinho o trabalho interno e mostra aqui o que fez. Nada sai da ÍRIS sem a sua aprovação."))));
  for (const a of AGENTES) {
    const card = h("section", { class: "card ag-card" + (a.ativo ? "" : " ag-off"), "aria-labelledby": "ag-" + a.id });
    const fin = a.id === "financas";
    const st = !a.ativo ? "Em breve" : !fin ? "Pronto" : (F ? (AG_STATUS[F.status] || "Em dia") : "Ainda não rodou");
    card.append(h("div", { class: "ag-h" }, h("h2", { class: "t", id: "ag-" + a.id }, a.nome), h("span", { class: "ag-st ag-" + (!a.ativo ? "breve" : !fin ? "ok" : (F ? F.status : "nunca")) }, st)),
      h("p", { class: "small muted" }, a.faz));
    if (a.id === "financas") {
      if (F) {
        card.append(h("p", { class: "ag-resumo" }, F.resumo || ""));
        if (F.status === "erro" && F.erro) card.append(h("p", { class: "small ag-err" }, "Erro: " + F.erro));
        const al = (F.alertas || []).filter(x => x.nivel !== "info");
        if (al.length) card.append(h("ul", { class: "ag-list" }, ...al.map(x => h("li", { class: "ag-" + x.nivel }, x.texto))));
        else if (F.status === "ok") card.append(h("p", { class: "small" }, "Nada pedindo atenção agora."));
        card.append(h("details", { class: "ag-conta" }, h("summary", null, "O que eu fiz e o que não fiz"),
          h("ul", null, ...(F.fez || []).map(t => h("li", null, t)), ...(F.naoFez || []).map(t => h("li", { class: "muted" }, t)))));
        card.append(h("p", { class: "small muted" }, "Última verificação: " + agWhen(F.rodouEm) + (F.historico ? ` · ${F.historico.length} verificações registradas` : "")));
      } else card.append(h("p", { class: "small" }, "Ele roda sozinho às 7h e às 19h. Você também pode pedir agora."));
      card.append(h("div", { class: "ag-acts" }, h("button", { class: "btn olive", type: "button", disabled: agBusy || !window.irisSb, onclick: agentesRodar }, agBusy ? "Verificando…" : "Verificar agora"),
        h("a", { class: "btn ghost", href: "#financeiro" }, "Abrir Finanças")));
    }
    const R = a.id === "rotina" ? (typeof resumoDoc !== "undefined" && resumoDoc && { rodouEm: resumoDoc.geradoEm }) : agentesDoc && agentesDoc[a.id];
    if (!fin && a.ativo && R && R.rodouEm) card.append(h("p", { class: "small muted" }, "Última vez: " + agWhen(R.rodouEm) + (R.resumo ? " · " + R.resumo : "")));
    if (a.ativo && a.link) card.append(h("div", { class: "ag-acts" },
      a.acao ? h("button", { class: "btn olive", type: "button", onclick: () => (a.acaoFn ? window[a.acaoFn]() : abrirTrazer()) }, a.acao) : null,
      h("a", { class: "btn " + (a.acao ? "ghost" : "olive"), href: a.link }, a.botao)));
    v.append(card);
  }
}

/* linha discreta no Início: só quando o agente tem algo importante */
function agentesHomeLine(){
  const el = $("agHome"); if (!el) return;
  const F = agentesDoc && agentesDoc.financas, alto = F ? (F.alertas || []).filter(x => x.nivel === "alto") : [];
  el.hidden = !alto.length; if (!alto.length) return;
  el.textContent = ""; el.append(h("a", { href: "#agentes" }, h("b", null, "Agente de Finanças: "), alto[0].texto + (alto.length > 1 ? ` (+${alto.length - 1})` : "")));
}
