"use strict";
/* ÍRIS · Integrações: avisos por push. */

/* ---------- avisos (notificações push) ---------- */
const pushOk = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64u = s => { const p = "=".repeat((4 - s.length % 4) % 4), b = (s + p).replace(/-/g, "+").replace(/_/g, "/"), r = atob(b); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function pushState(){ if (!pushOk()) return "unsupported"; if (Notification.permission === "denied") return "denied"; try { if (localStorage.getItem("iris.push.disabled") === "1") return "off"; const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); return sub && Notification.permission === "granted" ? "on" : "off"; } catch { return "off"; } }
async function pushEnable(){
  const key = window.IRIS_CONFIG && window.IRIS_CONFIG.VAPID_PUBLIC_KEY; if (!key) throw new Error("A chave dos avisos não está no config.js.");
  const perm = await Notification.requestPermission(); if (perm !== "granted") throw new Error("A permissão não foi dada. Libere as notificações para este app nas configurações do aparelho.");
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:b64u(key) });
  const j = sub.toJSON();
  const { error } = await window.irisSb.from("push_subs").upsert({ endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, ua:navigator.userAgent.slice(0,180) }, { onConflict:"endpoint" });
  if (error) throw new Error("Não consegui guardar este aparelho: " + (error.message || "erro"));
  try { localStorage.removeItem("iris.push.disabled"); } catch {}
}
async function pushDisable(){ const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { const { error } = await window.irisSb.from("push_subs").delete().eq("endpoint", sub.endpoint); if (error) throw new Error("Não consegui remover o cadastro deste aparelho: " + (error.message || "erro")); } try { localStorage.setItem("iris.push.disabled","1"); } catch {} if (sub) { const ok = await sub.unsubscribe(); if (!ok) throw new Error("O cadastro foi removido, mas o navegador não confirmou a desativação. Confira as permissões do aparelho."); } }
async function pushCall(mode){ const { data, error } = await window.irisSb.functions.invoke("notify", { body:{ mode } }); if (error) { let d = ""; try { d = (await error.context.json()).error || ""; } catch {} throw new Error(d || error.message || "falhou"); } return data; }
async function openNotif(){
  document.body.classList.remove("menu");
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const st = h("p",{class:"muted",style:"margin:0"}), out = h("p",{class:"small",style:"margin:0;min-height:20px"});
  const bOn = h("button",{class:"btn",type:"button"},"Ativar avisos neste aparelho"), bTest = h("button",{class:"btn ghost",type:"button"},"Enviar um aviso de teste"), bNow = h("button",{class:"btn ghost",type:"button"},"Ver o resumo de hoje"), bOff = h("button",{class:"btn ghost",type:"button"},"Desativar neste aparelho");
  const f = h("form",{class:"dlg",role:"dialog","aria-modal":"true",autocomplete:"off"},
    h("h2",{class:"t"},"Avisos no celular"),
    h("p",{class:"muted small",style:"margin:0"},"A ÍRIS manda um resumo às 7h30, avisa cerca de 1 hora antes de cada compromisso do Google Agenda e nos horários da sua rotina (como o plano de horas extras)."),
    st, bOn, bTest, bNow, bOff, out,
    h("div",{class:"row-end"}, h("button",{class:"btn ghost",type:"button",style:"margin-right:auto",onclick:()=>{ close(); toAgenda(); }},"Compromissos de hoje"), h("button",{class:"btn ghost",type:"button",onclick:close},"Fechar")));
  const ov = h("div",{class:"overlay",onclick:e => { if (e.target === ov) close(); }}, f); slot.append(ov);
  const refresh = async () => { const s = await pushState();
    st.textContent = s === "on" ? "Avisos ativados neste aparelho." : s === "denied" ? "As notificações estão bloqueadas para este app. Libere nas configurações do aparelho." : s === "unsupported" ? "Este navegador não permite avisos. No iPhone, instale o app: Compartilhar > Adicionar à Tela de Início, abra pelo ícone e volte aqui (precisa do iOS 16.4 ou mais novo)." : "Avisos desativados neste aparelho.";
    bOn.hidden = s === "on" || s === "unsupported" || s === "denied"; bTest.hidden = bNow.hidden = bOff.hidden = s !== "on"; };
  const run = async (fn, okMsg) => { out.textContent = "Um instante…"; try { const r = await fn(); out.textContent = typeof okMsg === "function" ? okMsg(r) : okMsg; } catch (e) { out.textContent = "Não deu: " + (e && e.message || "erro"); } refresh(); };
  bOn.onclick = () => run(pushEnable, "Pronto! Avisos ativados. Toque em \"Enviar um aviso de teste\".");
  bTest.onclick = () => run(() => pushCall("test"), r => r && r.ok ? "Enviei. Deve chegar em alguns segundos." : "Não chegou a enviar" + (r && r.errs && r.errs.length ? " (" + r.errs.join(", ") + ")" : "") + ".");
  bNow.onclick = () => run(() => pushCall("digest_now"), r => r && r.sent ? "Enviei o resumo de hoje." : "Nada para avisar hoje.");
  bOff.onclick = () => run(pushDisable, "Avisos desativados neste aparelho.");
  refresh();
}
$("notifBtn").onclick = openNotif;

/* ao abrir o app com avisos permitidos, confirma a inscrição deste aparelho (o iPhone às vezes troca o endereço sem avisar) */
addEventListener("load", () => setTimeout(async () => {
  try {
    if (!pushOk() || Notification.permission !== "granted" || !window.irisSb || localStorage.getItem("iris.push.disabled") === "1") return;
    const key = window.IRIS_CONFIG && window.IRIS_CONFIG.VAPID_PUBLIC_KEY; if (!key) return;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:b64u(key) });
    const j = sub.toJSON();
    await window.irisSb.from("push_subs").upsert({ endpoint:j.endpoint, p256dh:j.keys.p256dh, auth:j.keys.auth, ua:navigator.userAgent.slice(0,180) }, { onConflict:"endpoint" });
  } catch {}
}, 4000));
