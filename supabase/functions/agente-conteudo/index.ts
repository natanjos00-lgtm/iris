// ÍRIS · Agente de Conteúdo proativo (post da semana).
//
// Toda terça às 8h (pg_cron), sem a usuária pedir:
//   1. escolhe uma ideia nova do Trello (tabela "ideias"), preferindo as listas de ordem de postagem e
//      evitando repetir a lista das últimas semanas;
//   2. escreve o post para LinkedIn e Instagram (texto diferente para cada rede), com a IA já configurada
//      no projeto (Gemini, com reserva no Groq), sem inventar fatos;
//   3. guarda o rascunho em "posts" e cria uma proposta em "proposals" (Aprovações);
//   4. avisa no celular: "Post da semana pronto. Posso publicar?".
// NUNCA publica sozinho: publicar só acontece quando ela aprova no app. Custo adicional: R$ 0,00.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const ALLOWED = (Deno.env.get("ALLOWED_EMAIL") ?? "natanjos00@gmail.com").toLowerCase();
const URL_ = Deno.env.get("SUPABASE_URL")!;
const svcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")!).default; } catch { return ""; } })();
const svc = createClient(URL_, svcKey);
const APP = (Deno.env.get("IRIS_APP_URL") ?? "https://iris.natanjos00.workers.dev").replace(/\/$/, "");
const MODELS = (Deno.env.get("GEMINI_MODELS") ?? "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-3.6-flash,gemini-3.1-flash-lite").split(",").map((s) => s.trim()).filter(Boolean);
const GROQ_MODELS = (Deno.env.get("GROQ_MODELS") ?? "llama-3.3-70b-versatile,openai/gpt-oss-120b").split(",").map((s) => s.trim()).filter(Boolean);
const REDES = ["linkedin", "instagram"];

// mesmos guias da tela Conteúdo (js/telas/conteudo.js, GUIA_REDE)
const GUIA: Record<string, string> = {
  linkedin: "LinkedIn: reflexivo e com repertório. As 2 primeiras linhas precisam prender (é o que aparece antes do 'ver mais'), sem frase de efeito vazia. Parágrafos de 2 a 4 frases, com uma ou outra linha curta para respiro. 900 a 1.600 caracteres. Emojis quase nenhum. Pode fechar com uma pergunta reflexiva de verdade. No máximo 3 hashtags específicas, no fim.",
  instagram: "Instagram: legenda mais próxima e pessoal, mas sem infantilizar nem perder o repertório. Primeira linha curta e forte. 400 a 1.000 caracteres. Emojis com moderação (0 a 2). Sem chamada pronta para salvar/comentar. Depois de uma linha em branco, 3 a 5 hashtags específicas.",
};

// "Minha voz" (fin/voz): o mesmo guia que a tela Conteúdo usa
async function voz(uid: string) {
  const { data } = await svc.from("fin").select("data").eq("user_id", uid).eq("key", "voz").maybeSingle();
  const v: any = data?.data ?? {}; const a = (v.aprendizados ?? []).slice(-15);
  return [v.guia && "GUIA DA VOZ DELA:\n" + v.guia, v.proibidos && "NUNCA FAÇA:\n" + v.proibidos,
    v.exemplos && "EXEMPLOS REAIS DA ESCRITA DELA (imite o ritmo e o uso de conceitos, não copie o conteúdo):\n" + v.exemplos,
    a.length && "CORREÇÕES QUE ELA JÁ FEZ (respeite todas):\n- " + a.join("\n- ")].filter(Boolean).join("\n\n");
}

// privacidade mínima no servidor: CPF e números de cartão nunca vão para a IA
const mascarar = (t: string) => t.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[cpf]").replace(/\b(?:\d[ -]?){13,19}\b/g, "[cartão]");

async function perfil() {
  try {
    const t = await (await fetch(`${APP}/config.js?agente=${Date.now()}`)).text();
    const w: any = {}; new Function("window", t)(w);
    return w.IRIS_CONFIG?.PERFIL ?? {};
  } catch { return {}; }
}

async function ia(prompt: string): Promise<any> {
  const key = Deno.env.get("GEMINI_API_KEY"); const erros: string[] = [];
  const parse = (t: string) => { try { return JSON.parse(t); } catch { const m = t.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } };
  if (key) for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 6000, temperature: 0.7, responseMimeType: "application/json" } }), signal: AbortSignal.timeout(40000) });
      const out: any = await r.json().catch(() => ({}));
      const text = (out?.candidates?.[0]?.content?.parts ?? []).filter((p: any) => typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("");
      if (r.ok && text) { const j = parse(text); if (j) return j; }
      erros.push(`${model}: ${r.status}`);
    } catch (e) { erros.push(`${model}: ${String(e).slice(0, 40)}`); }
  }
  const g = Deno.env.get("GROQ_API_KEY");
  if (g) for (const model of GROQ_MODELS) {
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${g}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], max_tokens: 4000, temperature: 0.7, response_format: { type: "json_object" } }), signal: AbortSignal.timeout(40000) });
      const out: any = await r.json().catch(() => ({}));
      const j = r.ok ? parse(out?.choices?.[0]?.message?.content ?? "") : null; if (j) return j;
      erros.push(`groq ${model}: ${r.status}`);
    } catch (e) { erros.push(`groq ${model}: ${String(e).slice(0, 40)}`); }
  }
  throw new Error("IA indisponível (" + erros.join(" | ").slice(0, 200) + ")");
}

async function escolherIdeia(uid: string) {
  const [{ data: ideias }, { data: ult }] = await Promise.all([
    svc.from("ideias").select("*").eq("user_id", uid).eq("status", "nova").limit(1000),
    svc.from("posts").select("ideia_id, ideias(lista)").eq("user_id", uid).eq("origem", "agente").order("created_at", { ascending: false }).limit(3),
  ]);
  if (!ideias?.length) return null;
  const recentes = new Set((ult ?? []).map((p: any) => p.ideias?.lista).filter(Boolean));
  const nota = (i: any) => (/ordem de postage/i.test(i.lista) ? 3 : 0) + (i.descricao ? 1 : 0) - (/reels|stories|foto|compras|brownie|pudim|promts?/i.test(i.lista) ? 3 : 0) - (recentes.has(i.lista) ? 2 : 0) + (i.titulo.length > 15 ? 0.5 : 0);
  const ord = ideias.map((i: any) => ({ i, n: nota(i) + Math.random() * 0.8 })).sort((a: any, b: any) => b.n - a.n);
  return ord[0].i;
}

async function avisar(uid: string, titulo: string, body: string, url: string) {
  const { data: cfgRows } = await svc.from("push_cfg").select("key,value");
  const C: Record<string, string> = {}; for (const r of cfgRows ?? []) C[r.key] = r.value;
  if (!C.vapid_private) return 0;
  const { data: subs } = await svc.from("push_subs").select("*").eq("user_id", uid);
  let ok = 0;
  for (const s of subs ?? []) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: titulo, body: body.slice(0, 240), url, tag: "agente-conteudo" }),
      { TTL: 86400, vapidDetails: { subject: C.vapid_subject, publicKey: C.vapid_public, privateKey: C.vapid_private } }); ok++; }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await svc.from("push_subs").delete().eq("id", s.id); }
  }
  return ok;
}

async function postDaSemana(uid: string, comAviso: boolean) {
  // não empilha: se ainda há um post da semana esperando, só lembra dele
  const { data: pend } = await svc.from("proposals").select("id,title,payload").eq("user_id", uid).eq("kind", "publicar_post").eq("status", "pendente").limit(1);
  if (pend?.length) {
    const p = pend[0]; const avisos = comAviso ? await avisar(uid, "ÍRIS · Conteúdo", "O post da semana passada ainda espera sua decisão: " + p.title, `./?post=${p.payload?.post_id}#conteudo`) : 0;
    return { ok: true, acao: "lembrou", proposta: p.id, avisos };
  }
  const ideia = await escolherIdeia(uid);
  if (!ideia) {
    const avisos = comAviso ? await avisar(uid, "ÍRIS · Conteúdo", "Era dia do post da semana, mas não achei ideias novas no Trello. Quer me passar um tema?", "./#conteudo") : 0;
    return { ok: false, acao: "sem_ideias", avisos };
  }
  const [P, V] = await Promise.all([perfil(), voz(uid)]);
  const prompt = `Você é a ÍRIS, assistente de conteúdo de ${P.nome || "uma pessoa"}, ${P.descricao || ""}. Escreva o post da semana sobre a ideia abaixo, na voz dela (primeira pessoa), em português do Brasil.
Ideia (cartão do Trello dela): """${mascarar(ideia.titulo + (ideia.descricao ? "\n\n" + ideia.descricao : "")).slice(0, 5000)}"""
De onde veio: quadro "${ideia.quadro}", lista "${ideia.lista}"${(ideia.etiquetas ?? []).length ? ", etiquetas: " + ideia.etiquetas.join(", ") : ""}. Use como pista de pilar e formato.
${V}
Regras gerais: não invente fatos, números, cargos, empresas, eventos ou resultados que não estejam na ideia. Não atribua a ela experiências, atendimentos, prática clínica, títulos ou credenciais que a ideia não mencione (ela é estudante). Nada de clichês de coach.
Cada rede tem linguagem própria. Escreva um texto DIFERENTE para cada uma (não é o mesmo texto encurtado), seguindo:
${REDES.map((r) => "- " + GUIA[r]).join("\n")}
Responda só com JSON: {"titulo": "frase curta e forte para escrever numa imagem (até 8 palavras)", "textos": {"linkedin": "texto", "instagram": "texto"}, "imagemPrompt": "descrição EM INGLÊS de uma imagem ilustrativa, sem texto, sem pessoas reais identificáveis, estilo fotográfico editorial, luz suave, tons pérola e rosados"}`;
  const out = await ia(prompt);
  const textos: Record<string, string> = {};
  for (const r of REDES) if (typeof out?.textos?.[r] === "string" && out.textos[r].trim()) textos[r] = out.textos[r].trim();
  if (!Object.keys(textos).length) throw new Error("a IA não devolveu os textos");
  const titulo = String(out.titulo ?? ideia.titulo).trim().slice(0, 90);

  const { data: post, error: e1 } = await svc.from("posts").insert({ user_id: uid, tema: ideia.titulo + (ideia.descricao ? "\n\n" + ideia.descricao : ""), redes: REDES, textos,
    imagem: { modo: "card", formato: "retrato", estilo: "perola", titulo, promptIA: String(out.imagemPrompt ?? "").slice(0, 1200), geradaPorIA: false },
    status: "rascunho", origem: "agente", ideia_id: ideia.id }).select("id").single();
  if (e1) throw new Error("post: " + e1.message);
  const { data: prop, error: e2 } = await svc.from("proposals").insert({ user_id: uid, kind: "publicar_post", title: "Post da semana: " + titulo,
    payload: { post_id: post.id, redes: REDES }, origin: "agente:conteudo", risk: "medio",
    reason: "Toda terça às 8h você pediu um post para LinkedIn e Instagram. Escolhi a ideia \"" + ideia.titulo.slice(0, 80) + "\" (" + ideia.lista + ")." }).select("id").single();
  if (e2) throw new Error("proposta: " + e2.message);
  await Promise.all([
    svc.from("posts").update({ proposal_id: prop.id }).eq("id", post.id),
    svc.from("ideias").update({ status: "usada", updated_at: new Date().toISOString() }).eq("id", ideia.id),
    svc.from("audit_log").insert({ user_id: uid, actor: "ia", action: "propos:publicar_post", target: post.id, detail: { title: "Post da semana: " + titulo, ideia: ideia.titulo.slice(0, 120) } }),
  ]);
  const avisos = comAviso ? await avisar(uid, "ÍRIS · Post da semana pronto", `"${titulo}". Posso publicar no LinkedIn? Toque para revisar.`, `./?post=${post.id}#conteudo`) : 0;
  return { ok: true, acao: "preparou", post: post.id, proposta: prop.id, avisos };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => ({}));
  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    const { data: c } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (!c || cronH !== c.value) return json({ error: "forbidden" }, 403);
    const { data: us } = await svc.from("conector_segredos").select("user_id").eq("servico", "trello");
    const res = [];
    for (const u of us ?? []) { try { res.push(await postDaSemana(u.user_id, body?.silencioso !== true)); } catch (e) { res.push({ ok: false, erro: String((e as Error).message ?? e).slice(0, 200) }); } }
    return json({ ok: true, res });
  }
  // "Preparar agora" no app
  const sb = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user || (u.user.email ?? "").toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  try { return json(await postDaSemana(u.user.id, false)); }
  catch (e) { return json({ ok: false, erro: String((e as Error).message ?? e).slice(0, 200) }); }
});
