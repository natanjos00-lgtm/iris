"use strict";
/* ÍRIS · Agente de Conteúdo: escreve o post para cada rede, prepara a imagem (sua foto, card da ÍRIS ou imagem
   gerada por IA) e abre a rede já com tudo pronto. Quem publica é você: nada sai da ÍRIS sem o seu toque.
   Também recebe o que você compartilha (do WhatsApp ou da galeria) e decide com você para onde vai. */

const REDES = {
  linkedin:  { nome:"LinkedIn",  max:3000, url:t => "https://www.linkedin.com/feed/?shareActive=true&text=" + encodeURIComponent(t) },
  instagram: { nome:"Instagram", max:2200, url:() => "https://www.instagram.com/" },
  facebook:  { nome:"Facebook",  max:5000, url:() => "https://www.facebook.com/" },
  threads:   { nome:"Threads",   max:500,  url:t => "https://www.threads.net/intent/post?text=" + encodeURIComponent(t) },
  x:         { nome:"X",         max:280,  url:t => "https://x.com/intent/post?text=" + encodeURIComponent(t) }
};
/* como cada rede pede o texto: a IA recebe isto para nunca entregar o mesmo texto em todas */
const GUIA_REDE = {
  linkedin:  "LinkedIn: reflexivo e com repertório. As 2 primeiras linhas precisam prender (é o que aparece antes do 'ver mais'), sem frase de efeito vazia. Parágrafos de 2 a 4 frases, com uma ou outra linha curta para respiro. 900 a 1.600 caracteres. Emojis quase nenhum. Pode fechar com uma pergunta reflexiva de verdade. No máximo 3 hashtags específicas, no fim.",
  instagram: "Instagram: legenda mais próxima e pessoal, mas sem infantilizar nem perder o repertório. Primeira linha curta e forte. 400 a 1.000 caracteres. Emojis com moderação (0 a 2). Sem chamada pronta para salvar/comentar. Depois de uma linha em branco, 3 a 5 hashtags específicas.",
  facebook:  "Facebook: tom de conversa, contando a história com começo, meio e fim. 400 a 900 caracteres. Sem lista de hashtags.",
  threads:   "Threads: curto, como um pensamento em voz alta, mas com conteúdo. Até 450 caracteres. Uma ideia só. Sem hashtags ou no máximo 1.",
  x:         "X: uma ideia só, precisa. Até 270 caracteres contando tudo. Sem hashtags ou no máximo 1."
};
/* "Minha voz": guia de escrita dela, guardado em fin/voz (editável na tela e usado também pelo agente do servidor) */
let vozDoc = null;
async function vozCarregar(){ try { const { data } = await irisSb.from("fin").select("data").eq("key","voz").maybeSingle(); vozDoc = data && data.data || {}; } catch { vozDoc = vozDoc || {}; } return vozDoc; }
function vozPrompt(){
  const v = vozDoc || {}; const a = (v.aprendizados || []).slice(-15);
  return [v.guia && "GUIA DA VOZ DELA:\n" + v.guia, v.proibidos && "NUNCA FAÇA:\n" + v.proibidos, v.exemplos && "EXEMPLOS REAIS DA ESCRITA DELA (imite o ritmo e o uso de conceitos, não copie o conteúdo):\n" + v.exemplos,
    a.length && "CORREÇÕES QUE ELA JÁ FEZ (respeite todas):\n- " + a.join("\n- ")].filter(Boolean).join("\n\n");
}
async function vozAprender(t){
  t = String(t || "").trim(); if (!t) return;
  await vozCarregar(); const v = Object.assign({}, vozDoc); v.aprendizados = [...(v.aprendizados || []), t + " (" + new Date().toLocaleDateString("pt-BR") + ")"].slice(-40);
  await irisSb.from("fin").upsert({ user_id:(await irisSb.auth.getUser()).data.user.id, key:"voz", data:v, updated_at:new Date().toISOString() }); vozDoc = v;
}
const TONS = [["profissional","Profissional"],["inspirador","Inspirador"],["leve","Leve"],["didatico","Didático"],["pessoal","Pessoal, contando uma história"]];
const FORMATOS = { retrato:[1080,1350,"Retrato 4:5"], quadrado:[1080,1080,"Quadrado"], paisagem:[1200,627,"Paisagem (link)"] };
const ESTILOS = {
  perola:  { nome:"Pérola",  bg:["#FBF6FA","#EBD3E3"], ink:"#2A1630", sub:"#9C4F7E" },
  noite:   { nome:"Noite",   bg:["#1A1024","#07050B"], ink:"#FBF4F8", sub:"#E9A8CB" },
  rosa:    { nome:"Rosa",    bg:["#E9A8CB","#B9A3E3"], ink:"#24132C", sub:"#FFFFFF" }
};

const ct = { tema:"", redes:new Set(["linkedin"]), tom:"profissional", textos:{}, titulo:"", promptIA:"",
  modo:"card", formato:"retrato", estilo:"perola", tituloNaImagem:true, fotos:[], iaImg:null, iaBusy:false, txtBusy:false,
  final:null, postId:null, hist:[], histLoaded:false, compart:null };

/* ---------- histórico (tabela posts; imagens ficam no aparelho) ---------- */
async function conteudoHist(){
  if (!window.irisSb) return;
  const { data, error } = await irisSb.from("posts").select("*").order("created_at",{ ascending:false }).limit(20);
  if (!error) { ct.hist = data || []; ct.histLoaded = true; }
}
async function conteudoSalvar(patch){
  if (!window.irisSb) return;
  const row = Object.assign({ tema:ct.tema, redes:[...ct.redes], textos:ct.textos,
    imagem:{ modo:ct.modo, formato:ct.formato, estilo:ct.estilo, titulo:ct.titulo, promptIA:ct.modo === "ia" ? ct.promptIA : "", geradaPorIA:ct.modo === "ia" }, updated_at:new Date().toISOString() }, patch || {});
  try {
    if (ct.postId) { await irisSb.from("posts").update(row).eq("id", ct.postId); }
    else { const { data } = await irisSb.from("posts").insert(row).select("id").single(); if (data) ct.postId = data.id; }
    if (ct.ideiaId) { const id = ct.ideiaId; ct.ideiaId = null; await irisSb.from("ideias").update({ status:"usada", updated_at:new Date().toISOString() }).eq("id", id); ct.ideias = ct.ideias.filter(x => x.id !== id); }
  } catch {}
}

function setTema(t){ ct.contexto = ""; ct.tema = t; const e = $("ctTema"); if (e) e.value = t; }

/* ---------- ideias do Trello (o Trello só é lido; nada muda lá) ---------- */
Object.assign(ct, { trello:null, ideias:[], ideiaId:null, ideiaBusca:"", trBusy:false });
async function trelloCall(acao, extra){
  const { data, error } = await irisSb.functions.invoke("trello", { body:Object.assign({ acao }, extra || {}) });
  if (error) { let d = ""; try { d = (await error.context.json()).erro || ""; } catch {} return { ok:false, erro:d || "não consegui falar com o servidor" }; }
  return data || { ok:false, erro:"sem resposta" };
}
async function trelloCarregar(){
  if (!window.irisSb) return;
  const [st, r] = await Promise.all([trelloCall("estado"), irisSb.from("ideias").select("*").eq("status","nova").order("atualizada_em",{ ascending:false, nullsFirst:false }).limit(200)]);
  ct.trello = st && st.ok ? st : { ok:false, erro:(st && st.erro) || "falhou" };
  ct.ideias = r && !r.error ? r.data || [] : [];
  if (current === "conteudo") renderConteudo();
}
async function trelloBuscar(){
  ct.trBusy = true; renderConteudo();
  const r = await trelloCall("sincronizar");
  ct.trBusy = false;
  toast(r.ok ? `Pronto: ${r.total} ideia(s) lidas do Trello.` : "O Trello não respondeu: " + (r.erro || ""));
  await trelloCarregar();
}
/* "Criar post": a ideia do Trello vira o post inteiro de uma vez (textos + imagem); você só revisa */
function usarIdeia(i){
  setTema(i.titulo + (i.descricao ? "\n\n" + i.descricao : "")); ct.ideiaId = i.id; ct.postId = null; ct.textos = {}; ct.titulo = ""; ct.promptIA = "";
  ct.contexto = [i.quadro && `quadro "${i.quadro}"`, i.lista && `lista "${i.lista}"`, (i.etiquetas || []).length && `etiquetas: ${i.etiquetas.join(", ")}`].filter(Boolean).join(", ");
  const foto = /foto/i.test(i.lista || ""); ct.modo = foto ? "foto" : "card"; ct.fotos = [];
  scrollTo({ top:0, behavior:"smooth" });
  conteudoEscrever().then(ok => ok && toast(foto ? "Post pronto. Essa ideia é de 'Posts com fotos': escolha a sua foto em 3. A imagem." : "Post pronto: confira os textos e a imagem antes de publicar."));
}
async function arquivarIdeia(i){
  ct.ideias = ct.ideias.filter(x => x.id !== i.id); renderConteudo();
  await irisSb.from("ideias").update({ status:"arquivada", updated_at:new Date().toISOString() }).eq("id", i.id);
  toast("Ideia arquivada na ÍRIS (no Trello nada muda).", async () => { await irisSb.from("ideias").update({ status:"nova" }).eq("id", i.id); trelloCarregar(); });
}
function trelloCard(){
  const c = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"Ideias do Trello"),
    ct.trello && ct.trello.conectado ? h("button",{class:"link",type:"button",onclick:()=>abrirTrelloSetup(true)},"Listas") : null));
  const T = ct.trello;
  if (!T) { c.append(h("p",{class:"small muted"},"Carregando…")); return c; }
  if (!T.ok) { c.append(h("p",{class:"small"},"Não consegui ver o Trello agora: " + (T.erro || "")), h("div",{class:"row-end"}, h("button",{class:"btn ghost",type:"button",onclick:trelloCarregar},"Tentar de novo"))); return c; }
  if (!T.conectado) { c.append(h("p",{class:"small muted"},"Conecte o Trello e a ÍRIS traz as ideias das listas que você escolher, duas vezes por dia. Ela só lê: não cria, não move e não apaga nada lá."),
    h("div",{class:"row-end"}, h("button",{class:"btn olive",type:"button",onclick:()=>abrirTrelloSetup(false)},"Conectar o Trello"))); return c; }
  if (!T.listas.length) { c.append(h("p",{class:"small"},"Conectado como " + (T.usuario || "você") + ". Falta escolher de quais listas vêm as ideias."), h("div",{class:"row-end"}, h("button",{class:"btn olive",type:"button",onclick:()=>abrirTrelloSetup(true)},"Escolher listas"))); return c; }
  const nq = new Set(T.listas.map(l => l.quadro)).size;
  c.append(h("p",{class:"small muted",title:T.listas.map(l => l.nome + " · " + l.quadro).join("\n")}, `Lendo ${T.listas.length} lista${T.listas.length > 1 ? "s" : ""} de ${nq} quadro${nq > 1 ? "s" : ""}` + (T.ultima_sync ? " · última busca " + agWhen(T.ultima_sync) : "")));
  if (T.ultimo_erro) c.append(h("p",{class:"small ag-err"},"Última busca falhou: " + T.ultimo_erro));
  const busca = h("input",{type:"text",placeholder:"Procurar nas ideias",value:ct.ideiaBusca,oninput:e=>{ ct.ideiaBusca = e.target.value; desenharLista(); }});
  const lista = h("ul",{class:"items ct-ideias"});
  const desenharLista = () => { lista.textContent = ""; const q = ct.ideiaBusca.trim().toLowerCase();
    const vis = ct.ideias.filter(i => !q || (i.titulo + " " + i.descricao + " " + i.lista + " " + (i.etiquetas || []).join(" ")).toLowerCase().includes(q)).slice(0, 40);
    if (!vis.length) { lista.append(h("li",{class:"empty"}, ct.ideias.length ? "Nenhuma ideia com isso." : "Nenhuma ideia nova. Toque em Buscar agora.")); return; }
    for (const i of vis) lista.append(h("li",{class:"item ap"}, h("div",{style:"min-width:0"}, h("span",{class:"ttl",style:"text-decoration:none;color:var(--ink)"}, i.titulo),
      h("div",{class:"meta"}, [i.lista, (i.etiquetas || []).join(", "), i.descricao ? i.descricao.slice(0,90) + (i.descricao.length > 90 ? "…" : "") : ""].filter(Boolean).join(" · "))),
      h("div",{class:"row-end",style:"margin-top:0"}, h("button",{class:"btn olive",type:"button",disabled:ct.txtBusy,onclick:()=>usarIdeia(i)},"Criar post"), h("button",{class:"btn ghost",type:"button","aria-label":"Arquivar ideia",onclick:()=>arquivarIdeia(i)},"Arquivar")))); };
  desenharLista();
  c.append(h("div",{class:"ct-row",style:"align-items:center"}, busca, h("button",{class:"btn ghost",type:"button",disabled:ct.trBusy,onclick:trelloBuscar}, ct.trBusy ? "Buscando…" : "Buscar agora")),
    h("p",{class:"small muted",style:"margin:6px 0 0"}, `${ct.ideias.length} ideia(s) esperando`), lista);
  return c;
}

/* conectar o Trello: chave (Power-Up) -> autorização só de leitura -> token -> escolher listas */
async function abrirTrelloSetup(soListas){
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const err = h("p",{class:"err",hidden:true}); const fail = t => { err.hidden = false; err.textContent = t; };
  const f = h("form",{class:"dlg ct-tr",role:"dialog","aria-modal":"true","aria-labelledby":"trlT",autocomplete:"off"});
  const ov = h("div",{class:"overlay",onclick:x => { if (x.target === ov) close(); }}, f);
  ov.addEventListener("keydown", x => { if (x.key === "Escape") close(); });
  slot.append(ov);

  const passoListas = async () => {
    f.textContent = ""; f.append(h("h2",{class:"t",id:"trlT"},"De quais listas vêm as ideias?"), h("p",{class:"small muted"},"Carregando seus quadros…"));
    const r = await trelloCall("quadros");
    if (!r.ok) { f.append(h("p",{class:"err"}, r.erro || "falhou"), h("div",{class:"row-end"}, h("button",{class:"btn ghost",type:"button",onclick:close},"Fechar"))); return; }
    const marcadas = new Set(((ct.trello && ct.trello.listas) || []).map(l => l.id));
    f.textContent = "";
    f.append(h("h2",{class:"t",id:"trlT"},"De quais listas vêm as ideias?"), h("p",{class:"small muted"},"Marque as listas (ou toque no nome do quadro para marcar todas dele). A ÍRIS lê os cartões abertos."));
    const box = h("div",{class:"ct-trq"});
    for (const q of r.quadros) { if (!q.listas.length) continue;
      box.append(h("button",{class:"small ct-trqh",type:"button",title:"Marcar ou desmarcar todas as listas deste quadro",onclick:e=>{ const cbs = []; let n = e.currentTarget.nextElementSibling; while (n && n.tagName === "LABEL") { cbs.push(n.querySelector("input")); n = n.nextElementSibling; } const all = cbs.every(c => c.checked); cbs.forEach(c => c.checked = !all); }}, q.nome));
      for (const l of q.listas) box.append(h("label",{class:"ct-check"}, h("input",{type:"checkbox",value:l.id,"data-nome":l.nome,"data-quadro":q.nome,checked:marcadas.has(l.id)}), " " + l.nome)); }
    if (!box.childElementCount) box.append(h("p",{class:"small"},"Não achei quadros abertos nesta conta do Trello."));
    f.append(box, err, h("div",{class:"row-end",style:"margin-top:8px"}, h("button",{class:"btn ghost",type:"button",onclick:close},"Cancelar"), h("button",{class:"btn olive",type:"submit",id:"trlGo"},"Salvar e buscar")));
    f.onsubmit = async ev => { ev.preventDefault();
      const listas = [...box.querySelectorAll("input:checked")].map(x => ({ id:x.value, nome:x.dataset.nome, quadro:x.dataset.quadro }));
      if (listas.length > 60) return fail("Escolha no máximo 60 listas.");
      $("trlGo").disabled = true; $("trlGo").textContent = "Buscando…";
      const s = await trelloCall("escolher", { listas });
      if (!s.ok && s.erro) { $("trlGo").disabled = false; $("trlGo").textContent = "Salvar e buscar"; return fail(s.erro); }
      close(); toast(listas.length ? `Pronto: ${s.total || 0} ideia(s) trazidas do Trello.` : "Nenhuma lista escolhida."); trelloCarregar(); };
  };
  if (soListas) return passoListas();

  const key = h("input",{type:"text",id:"trlKey",placeholder:"32 letras e números",spellcheck:"false",autocapitalize:"off"});
  const tok = h("input",{type:"text",id:"trlTok",placeholder:"Cole aqui o token",spellcheck:"false",autocapitalize:"off"});
  f.append(h("h2",{class:"t",id:"trlT"},"Conectar o Trello"),
    h("ol",{class:"ct-passos small"},
      h("li",null,"Abra ", h("a",{href:"https://trello.com/power-ups/admin",target:"_blank",rel:"noopener noreferrer"},"trello.com/power-ups/admin"), ", toque em ", h("b",null,"Novo"), ", dê o nome ", h("b",null,"ÍRIS"), ", escolha seu espaço de trabalho e preencha seu e-mail. O campo de URL pode ficar vazio."),
      h("li",null,"Dentro do Power-Up, abra ", h("b",null,"Chave de API"), " → ", h("b",null,"Gerar uma nova chave de API"), ". Copie a ", h("b",null,"Chave de API"), " (não o Segredo) e cole aqui:")),
    h("label",null,"Chave de API", key),
    h("ol",{class:"ct-passos small",start:"3"}, h("li",null,"Toque em Autorizar: o Trello vai pedir permissão ", h("b",null,"só de leitura"), ". Toque em Permitir e copie o token que aparecer.")),
    h("div",{class:"row-end",style:"margin:0"}, h("button",{class:"btn ghost",type:"button",onclick:()=>{ const k = key.value.trim(); if (!/^[0-9a-f]{32}$/i.test(k)) return fail("Cole primeiro a Chave de API (32 letras e números).");
      err.hidden = true; window.open("https://trello.com/1/authorize?expiration=never&name=%C3%8DRIS&scope=read&response_type=token&key=" + encodeURIComponent(k), "_blank", "noopener"); }},"Autorizar no Trello")),
    h("label",null,"Token", tok), err,
    h("p",{class:"small muted"},"A chave e o token ficam guardados só no servidor da ÍRIS. Para desligar, é só revogar o token no Trello."),
    h("div",{class:"row-end",style:"margin-top:6px"}, h("button",{class:"btn ghost",type:"button",onclick:close},"Cancelar"), h("button",{class:"btn olive",type:"submit",id:"trlGo"},"Conectar")));
  f.onsubmit = async ev => { ev.preventDefault();
    $("trlGo").disabled = true; $("trlGo").textContent = "Conferindo…";
    const r = await trelloCall("salvar", { key:key.value, token:tok.value });
    if (!r.ok) { $("trlGo").disabled = false; $("trlGo").textContent = "Conectar"; return fail(r.erro || "Não deu certo."); }
    toast("Trello conectado como " + r.usuario + "."); ct.trello = Object.assign({}, ct.trello, { ok:true, conectado:true, usuario:r.usuario, listas:[] }); passoListas(); };
  setTimeout(() => key.focus(), 0);
}

/* ---------- textos ---------- */
async function conteudoEscrever(){
  const tema = ($("ctTema") || {}).value || ct.tema; ct.tema = tema.trim();
  if (ct.tema.length < 4) { toast("Conte em uma ou duas frases sobre o que é o post."); return false; }
  if (!ct.redes.size) { toast("Escolha pelo menos uma rede."); return false; }
  if (!sample || !sample.json) { toast("A IA não está disponível agora."); return false; }
  ct.txtBusy = true; renderConteudo(); let ok = false;
  await vozCarregar();
  const tom = (TONS.find(t => t[0] === ct.tom) || TONS[0])[1];
  try {
    const out = await sample.json(`Você é a ÍRIS, assistente de conteúdo de ${PERFIL.nome || "uma pessoa"}, ${PERFIL.descricao}. Escreva um post sobre a ideia abaixo, na voz dela (primeira pessoa), em português do Brasil, tom ${tom}.
Ideia: """${ct.tema}"""${ct.contexto ? `\nDe onde veio (organização dela no Trello, use como pista de pilar e formato): ${ct.contexto}. Se a lista indicar Reels, escreva a legenda e, no começo do texto do Instagram, um roteiro curto do vídeo (gancho, 3 a 5 falas, fechamento).` : ""}
${vozPrompt()}
Regras gerais: não invente fatos, números, cargos, empresas, eventos ou resultados que não estejam na ideia. Não atribua a ela experiências, atendimentos, prática clínica, títulos ou credenciais que a ideia não mencione (ela é estudante). Nada de clichês de coach.
Cada rede tem linguagem própria. Escreva um texto DIFERENTE para cada uma (não é o mesmo texto encurtado), seguindo:
${[...ct.redes].map(r => "- " + GUIA_REDE[r]).join("\n")}
Responda só com JSON: {"titulo": "frase curta e forte para escrever numa imagem (até 8 palavras)", "textos": {${[...ct.redes].map(r => `"${r}": "texto"`).join(", ")}}, "imagemPrompt": "descrição EM INGLÊS de uma imagem ilustrativa para o post, sem texto escrito na imagem, sem pessoas reais identificáveis, estilo fotográfico editorial, luz suave, tons pérola e rosados"}`, { cache:false });
    const tx = out && out.textos || {};
    for (const r of ct.redes) if (typeof tx[r] === "string") ct.textos[r] = tx[r].trim();
    if (out && out.titulo) ct.titulo = String(out.titulo).trim().slice(0,90);
    if (out && out.imagemPrompt) ct.promptIA = String(out.imagemPrompt).trim().slice(0,1200);
    ok = Object.keys(ct.textos).length > 0;
    await conteudoSalvar({ status:"rascunho" });
  } catch { toast("Não consegui escrever agora. Tente de novo em instantes."); }
  ct.txtBusy = false; renderConteudo(); conteudoDesenhar();
  return ok;
}

/* ---------- imagem ---------- */
async function conteudoGerarIA(){
  const p = (($("ctPrompt") || {}).value || ct.promptIA).trim(); ct.promptIA = p;
  if (p.length < 3) { toast("Descreva a imagem que você quer."); return; }
  ct.iaBusy = true; renderConteudo();
  try {
    const ses = (await irisSb.auth.getSession()).data.session;
    const r = await fetch("/api/imagem", { method:"POST", headers:{ "Content-Type":"application/json", Authorization:"Bearer " + (ses && ses.access_token || "") }, body:JSON.stringify({ prompt:p }) });
    if (!r.ok) { let d = ""; try { const j = await r.json(); d = j.detalhe || j.erro || ""; } catch {} throw new Error(d || ("HTTP " + r.status)); }
    ct.iaImg = await createImageBitmap(await r.blob());
  } catch (e) { toast("Não consegui gerar a imagem: " + String(e && e.message || e).slice(0,140)); }
  ct.iaBusy = false; renderConteudo(); conteudoDesenhar();
}

function ctWrap(g, text, maxW){
  const words = String(text).split(/\s+/).filter(Boolean), lines = []; let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
function ctCover(g, img, W, H){ const s = Math.max(W / img.width, H / img.height), w = img.width * s, hh = img.height * s; g.drawImage(img, (W - w) / 2, (H - hh) / 2, w, hh); }

async function conteudoDesenhar(){
  const cv = $("ctCanvas"); if (!cv) return;
  const [W, H] = FORMATOS[ct.formato]; cv.width = W; cv.height = H;
  const g = cv.getContext("2d"), E = ESTILOS[ct.estilo];
  try { await document.fonts.load('300 64px "Jost"'); await document.fonts.load('500 24px "JetBrains Mono"'); } catch {}
  const bg = ct.modo === "foto" ? ct.fotos[0] : ct.modo === "ia" ? ct.iaImg : null;
  if (bg) ctCover(g, bg, W, H);
  else { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, E.bg[0]); gr.addColorStop(1, E.bg[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.globalAlpha = .18; g.strokeStyle = E.sub; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(W * .82, H * .18, 90 + i * 70, 0, Math.PI * 2); g.stroke(); } g.globalAlpha = 1; }
  const titulo = (ct.tituloNaImagem || !bg) ? ct.titulo : "";
  if (titulo) {
    const pad = Math.round(W * .08), maxW = W - pad * 2;
    let size = Math.round(W * (bg ? .068 : .085)); g.font = `300 ${size}px Jost, sans-serif`;
    let lines = ctWrap(g, titulo, maxW); while (lines.length > 4 && size > 36) { size -= 4; g.font = `300 ${size}px Jost, sans-serif`; lines = ctWrap(g, titulo, maxW); }
    const lh = size * 1.12, blockH = lines.length * lh;
    if (bg) { const sh = g.createLinearGradient(0, H - blockH - pad * 2.6, 0, H); sh.addColorStop(0, "rgba(10,5,14,0)"); sh.addColorStop(1, "rgba(10,5,14,.78)"); g.fillStyle = sh; g.fillRect(0, H - blockH - pad * 2.6, W, blockH + pad * 2.6); }
    const y0 = bg ? H - pad - blockH + size * .85 : (H - blockH) / 2 + size * .85;
    g.fillStyle = bg ? "#FFFFFF" : E.ink; g.textBaseline = "alphabetic";
    lines.forEach((l, i) => g.fillText(l, pad, y0 + i * lh));
    g.font = `500 ${Math.round(W * .018)}px "JetBrains Mono", monospace`; g.fillStyle = bg ? "rgba(255,255,255,.85)" : E.sub;
    const nome = (PERFIL.nome || "").toUpperCase(); if (nome) g.fillText(nome.split("").join(" "), pad, bg ? y0 - size * 1.1 : pad + 10);
  }
  ct.final = null;
}
async function conteudoBlob(){ await conteudoDesenhar(); return new Promise(res => { const cv = $("ctCanvas"); if (!cv) return res(null); cv.toBlob(b => res(b), "image/jpeg", .92); }); }

/* ---------- publicar: você revisa e publica; a ÍRIS só prepara ---------- */
async function conteudoPostar(rede){
  const texto = (ct.textos[rede] || "").trim();
  if (!texto) { toast("Escreva ou gere o texto para " + REDES[rede].nome + " primeiro."); return; }
  const blob = await conteudoBlob();
  let copiou = false; try { await navigator.clipboard.writeText(texto); copiou = true; } catch {}
  const file = blob ? new File([blob], "iris-post-" + rede + ".jpg", { type:"image/jpeg" }) : null;
  let foi = false;
  try {
    if (file && navigator.canShare && navigator.canShare({ files:[file] })) { await navigator.share({ files:[file], text:texto }); foi = true; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  if (!foi) {
    if (blob) { const a = h("a",{ href:URL.createObjectURL(blob), download:"iris-post-" + rede + ".jpg" }); document.body.append(a); a.click(); a.remove(); }
    window.open(REDES[rede].url(texto), "_blank", "noopener");
  }
  toast(copiou ? "Texto copiado. Se a rede não trouxer o texto junto, é só colar." : "Imagem pronta. Confira o texto antes de publicar.");
  const pub = Object.assign({}, (ct.hist.find(p => p.id === ct.postId) || {}).publicado || {}, { [rede]: new Date().toISOString() });
  await conteudoSalvar({ status:"aprovado", publicado:pub }); conteudoHist().then(renderConteudo);
  if (window.irisPermissions) try { irisPermissions.audit("natalia", "abriu_rede_para_publicar", ct.postId, { rede }); } catch {}
}

function conteudoAbrir(p){
  ct.prop = p.proposal_id && p.status !== "publicado" ? { id:p.proposal_id, status:null } : null; ct.origemAgente = p.origem === "agente";
  if (ct.prop) irisSb.from("proposals").select("id,status,reason").eq("id", p.proposal_id).maybeSingle().then(r => { if (r.data && ct.postId === p.id) { ct.prop = r.data; if (current === "conteudo") renderConteudo(); } });
  ct.postId = p.id; setTema(p.tema || ""); ct.redes = new Set(p.redes && p.redes.length ? p.redes : ["linkedin"]); ct.textos = Object.assign({}, p.textos);
  const im = p.imagem || {}; ct.modo = im.modo === "foto" ? "card" : (im.modo || "card"); ct.formato = im.formato || "retrato"; ct.estilo = im.estilo || "perola"; ct.titulo = im.titulo || ""; ct.promptIA = im.promptIA || ""; ct.iaImg = null; ct.fotos = [];
  renderConteudo(); conteudoDesenhar(); scrollTo({ top:0, behavior:"smooth" });
}
function conteudoNovo(){ setTema(""); Object.assign(ct, { prop:null, origemAgente:false, textos:{}, titulo:"", promptIA:"", fotos:[], iaImg:null, postId:null, modo:"card" }); renderConteudo(); conteudoDesenhar(); }

/* ---------- tela ---------- */
function renderConteudo(){
  const v = $("v-conteudo"); if (!v) return;
  if (!ct.histLoaded && window.irisSb) { ct.histLoaded = true; conteudoHist().then(() => { if (current === "conteudo") renderConteudo(); }); }
  const keepTema = $("ctTema") ? $("ctTema").value : ct.tema; ct.tema = keepTema;
  v.textContent = "";
  v.append(h("div",{class:"area-h"}, h("div",null, h("div",{class:"eyebrow"},"Agente de Conteúdo"), h("h1",{class:"t"},"Conteúdo"),
    h("p",{class:"lede"},"Você conta a ideia; a ÍRIS escreve para cada rede e prepara a imagem. Quem publica é você."))));

  const grid = h("div",{class:"ct-grid"}), colA = h("div",{class:"ct-col"}), colB = h("div",{class:"ct-col ct-side"});
  // 1. ideia
  const redes = h("div",{class:"ct-chips",role:"group","aria-label":"Redes"});
  for (const [k, r] of Object.entries(REDES)) redes.append(h("button",{class:"chip"+(ct.redes.has(k)?" on":""),type:"button","aria-pressed":String(ct.redes.has(k)),onclick:()=>{ ct.tema = $("ctTema").value; ct.redes.has(k) ? ct.redes.delete(k) : ct.redes.add(k); renderConteudo(); }}, r.nome));
  const tom = h("select",{id:"ctTom",onchange:e=>{ ct.tom = e.target.value; }}, ...TONS.map(([k,l]) => h("option",{value:k,selected:k === ct.tom},l)));
  if (ct.prop && ct.prop.status === "pendente") colA.append(h("div",{class:"ct-banner",role:"status"}, h("b",null,"A ÍRIS preparou este post para você. "),
    (ct.prop.reason || "") + " Revise os textos e a imagem; nada é publicado sem o seu sim."));
  colA.append(h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"1. A ideia"), ct.postId ? h("button",{class:"link",type:"button",onclick:conteudoNovo},"Novo post") : null),
    h("label",null,"Sobre o que é o post?", h("textarea",{id:"ctTema",rows:"4",placeholder:"Ex.: aprendi no estágio que escutar antes de responder muda a conversa…"}, ct.tema)),
    h("div",{class:"small muted",style:"margin:10px 0 6px"},"Onde vai sair"), redes,
    h("label",{style:"margin-top:10px"},"Tom", tom),
    h("div",{class:"row-end"}, h("button",{class:"btn olive",type:"button",disabled:ct.txtBusy,onclick:conteudoEscrever}, ct.txtBusy ? "Escrevendo…" : (Object.keys(ct.textos).length ? "Escrever de novo" : "Escrever os textos")))));

  // ideias do Trello, ao lado da ideia
  colB.append(vozCard(), agendaCard(), linkedinCard());
  colB.append(trelloCard());
  if (!ct.trello && window.irisSb && !ct.trLoading) { ct.trLoading = true; trelloCarregar(); }

  // 2. textos
  const tx = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"2. Os textos")));
  if (!Object.keys(ct.textos).length) tx.append(h("p",{class:"small muted"},"Depois de escrever, cada rede aparece aqui para você ajustar."));
  for (const k of ct.redes) { const r = REDES[k], val = ct.textos[k] || "";
    const cnt = h("span",{class:"small muted ct-cnt"}, `${val.length}/${r.max}`);
    tx.append(h("label",{class:"ct-rede"}, h("span",{class:"ct-rh"}, r.nome, cnt),
      h("textarea",{rows:"11",oninput:e=>{ ct.textos[k] = e.target.value; cnt.textContent = `${e.target.value.length}/${r.max}`; cnt.classList.toggle("ct-over", e.target.value.length > r.max); }}, val))); }
  if (Object.keys(ct.textos).length) {
    const fb = h("input",{type:"text",id:"ctFb",placeholder:"O que soou artificial ou errado? (ex.: muito formal, frase de efeito, faltou o conceito)"});
    tx.append(h("label",{class:"ct-fb"},"Não ficou com a sua cara?", fb),
      h("div",{class:"row-end"},
        h("button",{class:"btn ghost",type:"button",onclick:()=>{ conteudoSalvar(); toast("Rascunho guardado."); }},"Guardar rascunho"),
        h("button",{class:"btn olive",type:"button",disabled:ct.txtBusy,onclick:async()=>{ const t = fb.value.trim(); if (!t) { toast("Diga em poucas palavras o que não ficou bom."); fb.focus(); return; }
          await vozAprender(t); toast("Anotei na sua voz. Reescrevendo…"); conteudoEscrever(); }}, ct.txtBusy ? "Reescrevendo…" : "Ajustar e reescrever")));
  }
  colA.append(tx);

  // 3. imagem
  const im = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"3. A imagem")));
  const modos = h("div",{class:"ct-chips",role:"group","aria-label":"Tipo de imagem"});
  for (const [k, l] of [["foto","Sua foto"],["card","Card da ÍRIS"],["ia","Gerar com IA"]]) modos.append(h("button",{class:"chip"+(ct.modo === k ? " on" : ""),type:"button","aria-pressed":String(ct.modo === k),onclick:()=>{ ct.modo = k; renderConteudo(); conteudoDesenhar(); }}, l));
  im.append(modos);
  if (ct.modo === "foto") im.append(h("label",{class:"btn ghost ct-file"},"Escolher foto", h("input",{type:"file",accept:"image/*",hidden:true,onchange:async e=>{ const f = e.target.files && e.target.files[0]; if (!f) return; try { ct.fotos = [await createImageBitmap(f)]; } catch { toast("Não consegui abrir essa foto."); } conteudoDesenhar(); }})));
  if (ct.modo === "ia") {
    im.append(h("label",null,"Descreva a imagem (a ÍRIS sugere a partir do post)", h("textarea",{id:"ctPrompt",rows:"3",oninput:e=>{ ct.promptIA = e.target.value; }}, ct.promptIA)),
      h("p",{class:"small ct-aviso"},"Imagem gerada por IA: use como ilustração, nunca como se fosse uma foto real sua ou de um acontecimento."),
      h("div",{class:"row-end"}, h("button",{class:"btn olive",type:"button",disabled:ct.iaBusy,onclick:conteudoGerarIA}, ct.iaBusy ? "Gerando… (uns 10 segundos)" : (ct.iaImg ? "Gerar outra" : "Gerar imagem"))));
  }
  const fmt = h("select",{onchange:e=>{ ct.formato = e.target.value; conteudoDesenhar(); }}, ...Object.entries(FORMATOS).map(([k,f]) => h("option",{value:k,selected:k === ct.formato},f[2])));
  const est = h("select",{onchange:e=>{ ct.estilo = e.target.value; conteudoDesenhar(); }}, ...Object.entries(ESTILOS).map(([k,s]) => h("option",{value:k,selected:k === ct.estilo},s.nome)));
  im.append(...[h("label",null,"Frase na imagem", h("input",{type:"text",value:ct.titulo,maxlength:"90",oninput:e=>{ ct.titulo = e.target.value; conteudoDesenhar(); }})),
    h("div",{class:"ct-row"}, h("label",null,"Formato", fmt), ct.modo === "card" ? h("label",null,"Cores", est) : null),
    ct.modo !== "card" ? h("label",{class:"ct-check"}, h("input",{type:"checkbox",checked:ct.tituloNaImagem,onchange:e=>{ ct.tituloNaImagem = e.target.checked; conteudoDesenhar(); }}), " Escrever a frase por cima") : null,
    h("div",{class:"ct-prev"}, h("canvas",{id:"ctCanvas","aria-label":"Prévia da imagem do post",role:"img"}))].filter(Boolean));
  colA.append(im);

  // 4. publicar
  const liOn = !!(ct.li && ct.li.conectado), pendente = ct.prop && ct.prop.status === "pendente";
  const pub = h("section",{class:"card ct-card" + (pendente ? " ct-aprovar" : "")}, h("div",{class:"card-h"}, h("h2",{class:"t"}, pendente ? "4. Aprovar" : "4. Publicar")),
    h("p",{class:"small muted"}, liOn ? "LinkedIn: publica direto no seu perfil quando você confirma. Outras redes: a ÍRIS copia o texto e abre a rede com a imagem." : "Ao tocar, a ÍRIS copia o texto e abre a rede com a imagem. Você confere e publica lá."));
  const acts = h("div",{class:"ct-pub"});
  const P = (ct.hist.find(p => p.id === ct.postId) || {}).publicado || {};
  for (const k of ct.redes) {
    if (k === "linkedin" && liOn) acts.append(h("button",{class:"btn olive",type:"button",id:"ctLiPub",disabled:!!ct.liBusy,onclick:e=>linkedinPublicarClique(e.currentTarget)}, ct.liBusy ? "Publicando…" : P.linkedin ? "Publicar de novo no LinkedIn" : pendente ? "Aprovar e publicar no LinkedIn" : "Publicar no LinkedIn"));
    else acts.append(h("button",{class:"btn "+(ct.textos[k] ? (liOn ? "ghost" : "olive") : "ghost"),type:"button",onclick:()=>conteudoPostar(k)}, (P[k] ? "Abrir de novo no " : "Postar no ") + REDES[k].nome));
  }
  pub.append(acts);
  if (pendente) pub.append(h("div",{class:"row-end ct-dec"},
    h("button",{class:"btn ghost",type:"button",disabled:ct.txtBusy,onclick:()=>conteudoEscrever()},"Pedir outra versão"),
    h("button",{class:"btn ghost",type:"button",onclick:propostaRecusar},"Recusar este post")));
  colA.append(pub);

  // histórico
  const hi = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"Posts")));
  if (!ct.hist.length) hi.append(h("p",{class:"small muted"},"Os posts que você preparar ficam aqui."));
  else hi.append(h("ul",{class:"items"}, ...ct.hist.map(p => { const env = Object.keys(p.publicado || {});
    return h("li",{class:"item ap"}, h("div",{style:"min-width:0"}, h("span",{class:"ttl",style:"text-decoration:none;color:var(--ink)"}, (p.tema || "(sem tema)").slice(0,90)),
      h("div",{class:"meta"}, [agWhen(p.created_at), env.length ? "enviado para " + env.map(r => (REDES[r] || {}).nome || r).join(", ") : "rascunho", (p.imagem || {}).geradaPorIA ? "imagem por IA" : ""].filter(Boolean).join(" · "))),
      h("div",{class:"row-end",style:"margin-top:0"}, h("button",{class:"btn ghost",type:"button",onclick:()=>conteudoAbrir(p)},"Abrir"))); })));
  colB.append(hi);
  grid.append(colA, colB); v.append(grid);
  setTimeout(conteudoDesenhar, 0);
}

/* ---------- Minha voz: o guia que a ÍRIS segue para escrever como você ---------- */
function vozCard(){
  const c = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"Minha voz")));
  if (!vozDoc) { c.append(h("p",{class:"small muted"},"Carregando…")); if (window.irisSb && !ct.vozLoading) { ct.vozLoading = true; vozCarregar().then(() => { if (current === "conteudo") renderConteudo(); }); } return c; }
  const n = (vozDoc.aprendizados || []).length;
  c.append(h("p",{class:"small muted"},"Como você escreve, o que nunca fazer e trechos seus de referência. A ÍRIS segue isso em todos os posts, inclusive no post da semana." + (n ? ` ${n} correção(ões) suas anotadas.` : "")),
    h("div",{class:"row-end"}, h("button",{class:"btn ghost",type:"button",onclick:abrirVoz},"Ver e editar")));
  return c;
}
function abrirVoz(){
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const v = vozDoc || {};
  const g = h("textarea",{rows:"10"}, v.guia || ""), p = h("textarea",{rows:"7"}, v.proibidos || ""), e = h("textarea",{rows:"7"}, v.exemplos || ""), a = h("textarea",{rows:"5"}, (v.aprendizados || []).join("\n"));
  const f = h("form",{class:"dlg ct-tr ct-voz",role:"dialog","aria-modal":"true","aria-labelledby":"vozT"},
    h("h2",{class:"t",id:"vozT"},"Minha voz"),
    h("label",null,"Como eu escrevo", g), h("label",null,"Nunca fazer", p), h("label",null,"Trechos meus de referência (cole textos que você escreveu)", e),
    h("label",null,"Correções que eu já fiz (uma por linha)", a),
    h("div",{class:"row-end",style:"margin-top:6px"}, h("button",{class:"btn ghost",type:"button",onclick:close},"Cancelar"), h("button",{class:"btn olive",type:"submit"},"Guardar")));
  f.onsubmit = async ev => { ev.preventDefault();
    const nv = { guia:g.value.trim(), proibidos:p.value.trim(), exemplos:e.value.trim(), aprendizados:a.value.split("\n").map(x => x.trim()).filter(Boolean) };
    const { error } = await irisSb.from("fin").upsert({ user_id:(await irisSb.auth.getUser()).data.user.id, key:"voz", data:nv, updated_at:new Date().toISOString() });
    if (error) { toast("Não consegui guardar agora."); return; }
    vozDoc = nv; close(); toast("Sua voz foi atualizada."); renderConteudo(); };
  const ov = h("div",{class:"overlay",onclick:x => { if (x.target === ov) close(); }}, f);
  ov.addEventListener("keydown", x => { if (x.key === "Escape") close(); });
  slot.append(ov);
}

/* ---------- post da semana: a ÍRIS toma a iniciativa e pede autorização ---------- */
async function propostaFechar(status, result){
  if (!ct.prop) return; const id = ct.prop.id;
  await irisSb.from("proposals").update({ status, decided_at:new Date().toISOString(), ...(status === "executada" ? { executed_at:new Date().toISOString(), result:result || {} } : {}) }).eq("id", id);
  if (window.irisPermissions) try { irisPermissions.audit("natalia", status === "recusada" ? "recusou" : "aprovou", id, { title:"Post da semana" }); } catch {}
  ct.prop = Object.assign({}, ct.prop, { status }); try { refreshApprovalsBadge(); } catch {}
}
async function propostaRecusar(){
  await propostaFechar("recusada"); await irisSb.from("posts").update({ status:"arquivado" }).eq("id", ct.postId);
  toast("Tudo bem, recusei este post. Na próxima terça eu preparo outro."); conteudoHist().then(renderConteudo);
}
function agendaCard(){
  const c = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"Post da semana")),
    h("p",{class:"small muted"},"Toda terça às 8h a ÍRIS escolhe uma ideia do seu Trello, escreve para LinkedIn e Instagram, monta a imagem e te pergunta se pode publicar."));
  c.append(h("div",{class:"row-end"}, h("button",{class:"btn ghost",type:"button",disabled:!!ct.agBusy,onclick:async()=>{
    ct.agBusy = true; renderConteudo();
    const { data, error } = await irisSb.functions.invoke("agente-conteudo", { body:{} });
    ct.agBusy = false;
    if (error || !data) toast("Não consegui preparar agora. Tente de novo em instantes.");
    else if (data.acao === "sem_ideias") toast("Não achei ideias novas no Trello.");
    else { const id = data.post || null; await conteudoHist(); const p = ct.hist.find(x => x.id === id) || (data.proposta ? null : null);
      if (p) conteudoAbrir(p); else if (data.acao === "lembrou") { toast("Ainda tem um post da semana esperando você."); abrirPostPendente(); } }
    renderConteudo(); }}, ct.agBusy ? "Preparando… (até 1 minuto)" : "Preparar um agora")));
  return c;
}
async function abrirPostPendente(){
  const { data } = await irisSb.from("proposals").select("payload").eq("kind","publicar_post").eq("status","pendente").order("created_at",{ ascending:false }).limit(1);
  const id = data && data[0] && data[0].payload && data[0].payload.post_id; if (id) abrirPostPorId(id);
}
async function abrirPostPorId(id){
  const { data } = await irisSb.from("posts").select("*").eq("id", id).maybeSingle();
  if (data) { if (!ct.hist.find(x => x.id === data.id)) ct.hist.unshift(data); conteudoAbrir(data); } else toast("Não achei esse post.");
}

/* ---------- LinkedIn: publicar direto, só com o seu toque ---------- */
async function liCall(acao, extra){
  const { data, error } = await irisSb.functions.invoke("linkedin", { body:Object.assign({ acao }, extra || {}) });
  if (error) { let d = ""; try { d = (await error.context.json()).erro || ""; } catch {} return { ok:false, erro:d || "não consegui falar com o servidor" }; }
  return data || { ok:false, erro:"sem resposta" };
}
async function linkedinCarregar(){ ct.li = await liCall("estado"); if (current === "conteudo") renderConteudo(); }
function linkedinCard(){
  const L = ct.li, c = h("section",{class:"card ct-card"}, h("div",{class:"card-h"}, h("h2",{class:"t"},"LinkedIn")));
  if (!L) { c.append(h("p",{class:"small muted"},"Carregando…")); if (window.irisSb && !ct.liLoading) { ct.liLoading = true; linkedinCarregar(); } return c; }
  if (L.conectado) { const dias = L.expira ? Math.round((Date.parse(L.expira) - Date.now()) / 864e5) : null;
    c.append(...[h("p",{class:"small"},"Conectado" + (L.nome ? " como " + L.nome : "") + ". Aprovar um post já publica no seu perfil."),
      dias != null ? h("p",{class:"small " + (dias < 7 ? "ag-err" : "muted")}, dias < 7 ? `A autorização vence em ${Math.max(0,dias)} dia(s). Reconecte para não parar.` : `Autorização válida por mais ${dias} dias.`) : null,
      dias != null && dias < 7 ? h("div",{class:"row-end"}, h("button",{class:"btn ghost",type:"button",onclick:linkedinAutorizar},"Reconectar")) : null].filter(Boolean));
    return c; }
  c.append(...[h("p",{class:"small muted"}, L.configurado ? "Falta autorizar a ÍRIS no LinkedIn." : "Conecte o app do LinkedIn para que aprovar um post já publique no seu perfil."),
    h("div",{class:"row-end"}, h("button",{class:"btn olive",type:"button",onclick:()=> L.configurado ? linkedinAutorizar() : abrirLinkedinSetup()}, L.configurado ? "Autorizar no LinkedIn" : "Conectar o LinkedIn")),
    L.configurado ? h("button",{class:"link",type:"button",onclick:abrirLinkedinSetup},"Trocar ID e segredo do app") : null].filter(Boolean));
  return c;
}
async function linkedinAutorizar(){
  const r = await liCall("autorizar", { origem:location.origin });
  if (!r.ok || !r.url) { toast("Não consegui abrir a autorização: " + (r.erro || "")); return; }
  location.href = r.url;
}
function abrirLinkedinSetup(){
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const err = h("p",{class:"err",hidden:true});
  const redirect = (ct.li && ct.li.redirect) || "https://dzmkqbcyiplhmdpmchii.supabase.co/functions/v1/linkedin";
  const id = h("input",{type:"text",id:"liId",placeholder:"Client ID",spellcheck:"false",autocapitalize:"off"});
  const sec = h("input",{type:"text",id:"liSec",placeholder:"Primary Client Secret",spellcheck:"false",autocapitalize:"off"});
  const f = h("form",{class:"dlg ct-tr",role:"dialog","aria-modal":"true","aria-labelledby":"liT",autocomplete:"off"},
    h("h2",{class:"t",id:"liT"},"Conectar o LinkedIn"),
    h("ol",{class:"ct-passos small"},
      h("li",null,"No app que você criou em ", h("a",{href:"https://www.linkedin.com/developers/apps",target:"_blank",rel:"noopener noreferrer"},"linkedin.com/developers/apps"), ", abra a aba ", h("b",null,"Products"), " e peça ", h("b",null,"Share on LinkedIn"), " e ", h("b",null,"Sign In with LinkedIn using OpenID Connect"), "."),
      h("li",null,"Abra a aba ", h("b",null,"Auth"), ". Em ", h("b",null,"Authorized redirect URLs"), ", clique no lápis, adicione este endereço e salve:",
        h("div",{class:"ct-copia"}, h("code",null,redirect), h("button",{class:"btn ghost",type:"button",onclick:async()=>{ try { await navigator.clipboard.writeText(redirect); toast("Endereço copiado."); } catch {} }},"Copiar"))),
      h("li",null,"Ainda na aba Auth, copie o ", h("b",null,"Client ID"), " e o ", h("b",null,"Primary Client Secret"), " (clique no olho para mostrar) e cole aqui:")),
    h("label",null,"Client ID", id), h("label",null,"Primary Client Secret", sec), err,
    h("p",{class:"small muted"},"Eles ficam guardados só no servidor da ÍRIS. A ÍRIS só publica quando você toca em publicar."),
    h("div",{class:"row-end",style:"margin-top:6px"}, h("button",{class:"btn ghost",type:"button",onclick:close},"Cancelar"), h("button",{class:"btn olive",type:"submit",id:"liGo"},"Guardar e autorizar")));
  f.onsubmit = async ev => { ev.preventDefault(); $("liGo").disabled = true; $("liGo").textContent = "Guardando…";
    const r = await liCall("salvar_app", { client_id:id.value, client_secret:sec.value });
    if (!r.ok) { $("liGo").disabled = false; $("liGo").textContent = "Guardar e autorizar"; err.hidden = false; err.textContent = r.erro || "Não deu certo."; return; }
    linkedinAutorizar(); };
  const ov = h("div",{class:"overlay",onclick:x => { if (x.target === ov) close(); }}, f);
  ov.addEventListener("keydown", x => { if (x.key === "Escape") close(); });
  slot.append(ov); setTimeout(() => id.focus(), 0);
}
let liConfirmT = null;
function linkedinPublicarClique(btn){
  if (!btn.dataset.conf) { btn.dataset.conf = "1"; btn.textContent = "Toque de novo para publicar agora"; clearTimeout(liConfirmT); liConfirmT = setTimeout(() => { delete btn.dataset.conf; renderConteudo(); }, 5000); return; }
  clearTimeout(liConfirmT); linkedinPublicar();
}
async function linkedinPublicar(){
  const texto = (ct.textos.linkedin || "").trim(); if (!texto) { toast("Falta o texto do LinkedIn."); return; }
  ct.liBusy = true; renderConteudo();
  await conteudoSalvar();
  const blob = await conteudoBlob(); let b64 = null;
  if (blob) b64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
  const r = await liCall("publicar", { texto, imagem:b64, alt:ct.titulo || ct.tema.slice(0,120), post_id:ct.postId });
  ct.liBusy = false;
  if (!r.ok) { toast("O LinkedIn não aceitou: " + (r.erro || "erro")); renderConteudo(); return; }
  const pub = Object.assign({}, (ct.hist.find(p => p.id === ct.postId) || {}).publicado || {}, { linkedin:new Date().toISOString(), linkedinUrl:r.url });
  await conteudoSalvar({ status:"publicado", publicado:pub });
  if (ct.prop && ct.prop.status === "pendente") await propostaFechar("executada", { linkedin:r.url });
  toast("Publicado no LinkedIn.", () => window.open(r.url, "_blank", "noopener"));
  conteudoHist().then(renderConteudo);
}

/* abre direto o post pedido pela notificação (?post=…) e trata a volta do LinkedIn (?linkedin=…) */
async function conteudoParametros(){
  const q = new URLSearchParams(location.search), post = q.get("post"), li = q.get("linkedin");
  if (!post && !li) return;
  history.replaceState(null, "", location.pathname + location.hash);
  if (li) { toast(li === "ok" ? "LinkedIn conectado. Agora aprovar um post já publica no seu perfil." : "O LinkedIn não concluiu a conexão (" + li + "). Confira o endereço de retorno no app e tente de novo."); ct.li = null; }
  if (post && /^[0-9a-f-]{36}$/i.test(post)) { if (location.hash !== "#conteudo") location.hash = "#conteudo"; setTimeout(() => abrirPostPorId(post), 300); }
}

/* ---------- o que chega pelo "Compartilhar" do celular (WhatsApp, galeria, outros apps) ---------- */
async function compartilhadoLer(){
  if (!/[?&]compartilhado=1/.test(location.search)) return null;
  history.replaceState(null, "", location.pathname + location.hash);
  try {
    const c = await caches.open("iris-share"), r = await c.match("/__compartilhado.json"); if (!r) return null;
    const meta = await r.json(), files = [];
    for (const f of meta.files || []) { const fr = await c.match(f.key); if (fr) files.push(new File([await fr.blob()], f.name, { type:f.type })); await c.delete(f.key); }
    await c.delete("/__compartilhado.json");
    return { texto:[meta.title, meta.text, meta.url].filter(Boolean).join("\n").trim(), files };
  } catch { return null; }
}
async function compartilhadoInicio(){
  try { await conteudoParametros(); } catch {}
  const d = await compartilhadoLer(); if (!d || (!d.texto && !d.files.length)) return;
  abrirTrazer(d);
}

/* janela "Trazer do WhatsApp": o que veio compartilhado ou colado vira post ou entrada */
function abrirTrazer(d){
  d = d || { texto:"", files:[] };
  const slot = $("dlgSlot"); slot.textContent = ""; const close = () => { slot.textContent = ""; };
  const imgs = d.files.filter(f => /^image\//.test(f.type));
  const ta = h("textarea",{id:"trTexto",rows:"6",placeholder:"Cole aqui a mensagem do WhatsApp"}, d.texto);
  const err = h("p",{class:"err",hidden:true});
  const f = h("form",{class:"dlg",role:"dialog","aria-modal":"true","aria-labelledby":"trT"},
    h("h2",{class:"t",id:"trT"},"Chegou na ÍRIS"),
    h("p",{class:"small muted"}, imgs.length ? `${imgs.length} imagem(ns) e o texto abaixo. O que você quer fazer?` : "O que você quer fazer com isso?"),
    h("label",null,"Texto", ta),
    imgs.length ? null : h("label",{class:"btn ghost ct-file"},"Juntar um print", h("input",{type:"file",accept:"image/*",hidden:true,onchange:e=>{ const x = e.target.files && e.target.files[0]; if (x) { imgs.push(x); toast("Print junto."); } }})),
    err,
    h("div",{class:"row-end",style:"margin-top:6px;flex-wrap:wrap"},
      h("button",{class:"btn ghost",type:"button",onclick:close},"Cancelar"),
      h("button",{class:"btn ghost",type:"button",onclick:async()=>{ const t = ta.value.trim();
        setTema(t); ct.fotos = []; for (const x of imgs.slice(0,1)) try { ct.fotos.push(await createImageBitmap(x)); } catch {}
        if (ct.fotos.length) ct.modo = "foto"; ct.postId = null; ct.textos = {}; close(); location.hash = "#conteudo"; setTimeout(() => { renderConteudo(); conteudoDesenhar(); }, 50); }},"Virar post"),
      h("button",{class:"btn olive",type:"submit",id:"trGo"},"Mandar para a Entrada")));
  f.onsubmit = async ev => { ev.preventDefault();
    const t = ta.value.trim(); if (!t && !imgs.length) { err.hidden = false; err.textContent = "Cole o texto ou junte um print."; return; }
    $("trGo").disabled = true; $("trGo").textContent = "Lendo…";
    const ok = await triarWhatsapp(t, imgs);
    if (ok) { close(); toast("Está na Entrada. Lá você decide se vira tarefa."); location.hash = "#entrada"; refreshEntradaBadge(); }
    else { $("trGo").disabled = false; $("trGo").textContent = "Mandar para a Entrada"; err.hidden = false; err.textContent = "Não consegui guardar agora. Tente de novo."; } };
  const ov = h("div",{class:"overlay",onclick:x => { if (x.target === ov) close(); }}, f);
  ov.addEventListener("keydown", x => { if (x.key === "Escape") close(); });
  slot.append(ov); setTimeout(() => ta.focus(), 0);
}

/* Agente de Triagem (WhatsApp): resume, sugere o que fazer e guarda na Entrada. Não responde ninguém. */
async function triarWhatsapp(texto, imgs){
  let tri = null;
  if (sample && sample.json) try {
    tri = await sample.json(`Você é a ÍRIS fazendo a triagem de algo que ${PERFIL.nome || "a usuária"} trouxe do WhatsApp (texto e/ou print). Hoje é ${today()}.
Texto: """${(texto || "").slice(0, 6000)}"""
Diga o que isso pede dela. Não invente nada que não esteja no conteúdo. Responda só com JSON: {"titulo": "ação curta começando por verbo (até 12 palavras)", "remetente": "quem mandou, se aparecer, senão vazio", "tipo": "tarefa|compromisso|responder|informacao", "data": "AAAA-MM-DD se houver prazo ou data, senão vazio", "resumo": "uma frase"}`, imgs.length ? { images:imgs.slice(0,2), cache:false } : { cache:false });
  } catch {}
  const uid = (await irisSb.auth.getUser()).data.user; if (!uid) return false;
  const row = { user_id:uid.id, source:"whatsapp", external_id:"wa-" + Date.now().toString(36) + Math.random().toString(36).slice(2,6),
    kind: tri && tri.tipo === "compromisso" ? "evento" : "mensagem",
    title: String(tri && tri.titulo || (texto || "Print do WhatsApp").split("\n")[0]).slice(0,240),
    snippet: String(tri && tri.resumo || texto || "").slice(0,500), sender: String(tri && tri.remetente || "").slice(0,120),
    occurred_at: new Date().toISOString(), data:{ texto:(texto || "").slice(0,8000), prints:imgs.length, data:tri && tri.data || null, tipo:tri && tri.tipo || null }, triage: tri || null };
  const { error } = await irisSb.from("inbox_events").insert(row);
  return !error;
}
