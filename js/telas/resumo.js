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

/* ---------- os cartões do dia, numa pilha 3D: o da frente sai e o próximo vem ---------- */
const RD_LABEL = { agenda:"Agenda", hoje:"Para hoje", atraso:"Atrasado", whatsapp:"WhatsApp", post:"Conteúdo", financas:"Finanças", contas:"Contas", amanha:"Amanhã", linkedin:"LinkedIn", sug:"Posso fazer isso?", convite:"Seu dia" };
const RD_COV = { agenda:["#C9B8F0","#9B7BE0"], hoje:["#FFD9BE","#E89AB4"], atraso:["#F7C1C1","#E07A8E"], whatsapp:["#C6E9D8","#86C6A8"], post:["#FFD9BE","#E89AB4"], financas:["#F7E3B5","#F2B48F"], contas:["#F7E3B5","#F2B48F"], amanha:["#BFE6E4","#9CB8E8"], linkedin:["#C6D7F3","#8EA8E0"], sug:["#DCCBF6","#A88BE6"], convite:["#EADCF3","#C7B3E6"] };
let dkCur = 0, dkEls = [], dkLock = 0;
const dkReduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

function rdCards(){
  const D = resumoDoc, out = [];
  if (!D || D.dia !== today()) { out.push({ k:"convite", t:"Ainda não montei o resumo de hoje.", sub:"Eu junto agenda, tarefas, WhatsApp, Finanças e posts aqui, e sugiro o que ajustar.", acts:[["Montar agora", resumoGerar, "olive"]] }); return out; }
  for (const l of D.linhas || []) out.push({ k:l.k, t:l.t, href:l.href && l.href !== "#inicio" ? l.href : null });
  for (const p of resumoProps) out.push({ k:"sug", t:p.title, sub:p.reason, p });
  return out;
}
function dkPos(c, k){
  c.classList.toggle("front", k === 0); c.style.zIndex = String(20 - k); c.setAttribute("aria-hidden", String(k !== 0));
  c.querySelectorAll("button,a").forEach(b => b.tabIndex = k === 0 ? 0 : -1);
  c.style.transform = k === 0 ? "none" : `translateY(${-k * 32}px) translateZ(${-k * 66}px) rotateX(${14 + k * 4}deg) scale(${1 - k * .03})`;
  c.style.opacity = String(k === 0 ? 1 : Math.max(0, 1 - k * .24));
}
function dkLayout(){ const n = dkEls.length; dkEls.forEach((c, i) => dkPos(c, (i - dkCur + n) % n)); document.querySelectorAll(".dk3-dots button").forEach((d, i) => d.setAttribute("aria-current", String(i === dkCur))); }
function dkGo(i){
  const n = dkEls.length; if (n < 2) return; i = (i + n) % n; if (i === dkCur) return;
  const now = Date.now(); if (now - dkLock < 380) return; dkLock = now;
  const old = dkEls[dkCur], fwd = i === (dkCur + 1) % n; dkCur = i;
  if (fwd && !dkReduce) {
    old.style.transition = "transform .5s cubic-bezier(.5,0,.75,0),opacity .4s"; old.style.transform = "translateY(150px) rotateX(-75deg) scale(.95)"; old.style.opacity = "0";
    dkEls.forEach((c, j) => { if (c !== old) dkPos(c, (j - dkCur + n) % n); });
    document.querySelectorAll(".dk3-dots button").forEach((d, j) => d.setAttribute("aria-current", String(j === dkCur)));
    setTimeout(() => { old.style.transition = "none"; dkPos(old, (dkEls.indexOf(old) - dkCur + n) % n); void old.offsetWidth; old.style.transition = ""; }, 460);
  } else dkLayout();
  try { perola.setState("speak"); setTimeout(() => { try { if (coreMode === "idle") perola.setState("idle"); } catch {} }, 900); } catch {}
}

function renderResumo(){
  const el = $("resumoDia"); if (!el) return;
  el.hidden = false; el.textContent = "";
  const D = resumoDoc, fresh = !!(D && D.dia === today()), cs = rdCards();
  if (dkCur >= cs.length) dkCur = 0;
  const nome = (typeof userName === "string" && userName) ? ", " + userName.split(" ")[0] : "";
  try { perolaDizer(`${greet()}${nome}. ${fresh ? (cs.length ? `Separei ${["","uma coisa","duas coisas","três coisas","quatro coisas","cinco coisas","seis coisas","sete coisas","oito coisas","nove coisas","dez coisas"][cs.length] || cs.length + " coisas"} para você.` : "Tudo calmo por aqui.") : "Quer que eu monte o seu dia?"}`); } catch {}
  el.append(h("div", { class:"dk3-bar" }, h("span", null, fresh ? "Seu dia · às " + rdHora(D.geradoEm) : "Seu dia"),
    h("button", { class:"link", type:"button", disabled:resumoBusy, onclick:resumoGerar }, resumoBusy ? "Montando…" : fresh ? "Atualizar" : "Montar agora")));
  dkEls = cs.map((c, i) => {
    const cov = RD_COV[c.k] || RD_COV.convite;
    const acts = c.p ? [h("button", { class:"btn olive", type:"button", onclick:e => { e.stopPropagation(); resumoDecidir(c.p, true, e.currentTarget); } }, "Pode"),
                        h("button", { class:"btn ghost", type:"button", onclick:e => { e.stopPropagation(); resumoDecidir(c.p, false, e.currentTarget); } }, "Não")]
      : c.acts ? c.acts.map(([l, fn, cl]) => h("button", { class:"btn " + cl, type:"button", onclick:e => { e.stopPropagation(); fn(); } }, l))
      : c.href ? [h("a", { class:"btn ghost", href:c.href, onclick:e => e.stopPropagation() }, "Abrir")] : [];
    const card = h("article", { class:"c3", "aria-label":(RD_LABEL[c.k] || "Hoje") + ": " + c.t },
      h("div", { class:"cov", style:`background:linear-gradient(160deg,${cov[0]},${cov[1]})` }),
      h("div", { class:"tx" }, h("small", null, RD_LABEL[c.k] || "Hoje"), h("b", null, c.t), c.sub ? h("em", null, c.sub) : null, acts.length ? h("div", { class:"acts" }, ...acts) : null));
    card.addEventListener("click", () => { if (dkEls.indexOf(card) === dkCur) dkGo(dkCur + 1); else dkGo(dkEls.indexOf(card)); });
    return card;
  });
  const deck = h("div", { class:"dk3", tabindex:"0", role:"region", "aria-roledescription":"pilha de cartões", "aria-label":"Cartões do seu dia. Use as setas para passar." }, ...dkEls);
  deck.addEventListener("wheel", e => { if (dkEls.length < 2) return; e.preventDefault(); dkGo(dkCur + (e.deltaY > 0 ? 1 : -1)); }, { passive:false });
  let ty = null; deck.addEventListener("touchstart", e => { ty = e.touches[0].clientY; }, { passive:true });
  deck.addEventListener("touchend", e => { if (ty == null) return; const d = e.changedTouches[0].clientY - ty; if (Math.abs(d) > 30) dkGo(dkCur + (d < 0 ? 1 : -1)); ty = null; });
  deck.addEventListener("keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); dkGo(dkCur + 1); } if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); dkGo(dkCur - 1); } });
  el.append(deck);
  if (dkEls.length > 1) el.append(h("div", { class:"dk3-dots", role:"group", "aria-label":"Escolher cartão" }, ...dkEls.map((_, i) => h("button", { type:"button", "aria-label":"Cartão " + (i + 1), onclick:() => dkGo(i) }))));
  dkLayout();
}
