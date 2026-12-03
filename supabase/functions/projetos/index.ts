// ÍRIS · Agente de Projetos.
//
// Toda segunda às 8h30 (pg_cron) — e quando ela pede "Revisar agora" — olha os projetos ativos e encontra
// os que estão sem próximo passo, parados há tempo demais ou com prazo chegando. Para até 3 deles,
// sugere UM próximo passo concreto (com a IA do projeto, sem inventar fatos) e cria a sugestão em Aprovações.
// Ao aprovar, o app grava o passo no projeto e cria a tarefa. Nada muda sem o sim dela. Custo adicional: R$ 0,00.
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
const MODELS = (Deno.env.get("GEMINI_MODELS") ?? "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-3.6-flash,gemini-3.1-flash-lite").split(",").map((s) => s.trim()).filter(Boolean);
const GROQ_MODELS = (Deno.env.get("GROQ_MODELS") ?? "llama-3.3-70b-versatile,openai/gpt-oss-120b").split(",").map((s) => s.trim()).filter(Boolean);
const ORIGEM = "agente:projetos";
const TZ = "America/Bahia";
const PRIO: Record<string, number> = { alta: 3, media: 2, baixa: 1 };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const diasDesde = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 864e5);
const mascarar = (t: string) => t.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[cpf]").replace(/\b(?:\d[ -]?){13,19}\b/g, "[cartão]");

async function ia(prompt: string): Promise<any> {
  const key = Deno.env.get("GEMINI_API_KEY"); const erros: string[] = [];
  const parse = (t: string) => { try { return JSON.parse(t); } catch { const m = t.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } };
  if (key) for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 2000, temperature: 0.4, responseMimeType: "application/json" } }), signal: AbortSignal.timeout(30000) });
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
        body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], max_tokens: 1500, temperature: 0.4, response_format: { type: "json_object" } }), signal: AbortSignal.timeout(30000) });
      const out: any = await r.json().catch(() => ({}));
      const j = r.ok ? parse(out?.choices?.[0]?.message?.content ?? "") : null; if (j) return j;
      erros.push(`groq ${model}: ${r.status}`);
    } catch (e) { erros.push(`groq ${model}: ${String(e).slice(0, 40)}`); }
  }
  throw new Error("IA indisponível (" + erros.join(" | ").slice(0, 160) + ")");
}

async function revisar(uid: string, comAviso: boolean) {
  const t = hoje();
  const [{ data: projs }, { data: pend }, { data: mems }, { data: itens }] = await Promise.all([
    svc.from("projetos").select("*").eq("user_id", uid).in("status", ["planejamento", "em_andamento"]),
    svc.from("proposals").select("id,payload").eq("user_id", uid).eq("origin", ORIGEM).eq("status", "pendente"),
    svc.from("memorias").select("tipo,titulo,conteudo,area,privacidade").eq("user_id", uid).eq("estado", "ativa"),
    svc.from("items").select("title,done,extra").eq("user_id", uid).eq("done", false),
  ]);
  const esperando = new Set((pend ?? []).map((p: any) => p.payload?.projeto_id));
  const candidatos = (projs ?? []).filter((p: any) => !(p.pausado_ate && p.pausado_ate > t) && !esperando.has(p.id)).map((p: any) => {
    const dias = diasDesde(p.ultima_atualizacao), limite = p.status === "em_andamento" ? 14 : 21;
    const prazoDias = p.prazo ? Math.round((Date.parse(p.prazo + "T12:00:00Z") - Date.parse(t + "T12:00:00Z")) / 864e5) : null;
    const motivos: string[] = [];
    if (!p.proxima_acao) motivos.push("está sem próximo passo definido");
    if (dias >= limite) motivos.push(`está sem atualização há ${dias} dias`);
    if (prazoDias !== null && prazoDias >= 0 && prazoDias <= 7) motivos.push(`o prazo é em ${prazoDias} dia(s)`);
    return { p, dias, motivos, nota: motivos.length * 10 + (PRIO[p.prioridade] ?? 2) * 3 + Math.min(dias, 60) / 10 };
  }).filter((c) => c.motivos.length).sort((a, b) => b.nota - a.nota).slice(0, 3);

  const ids: string[] = [];
  for (const c of candidatos) {
    const p = c.p;
    const nomeN = p.nome.toLowerCase();
    const ctxMem = (mems ?? []).filter((m: any) => m.privacidade !== "sensivel" || (m.titulo + m.conteudo).toLowerCase().includes(nomeN))
      .filter((m: any) => (m.titulo + " " + m.conteudo + " " + m.area).toLowerCase().includes(nomeN) || m.tipo === "fato").slice(0, 8)
      .map((m: any) => `- ${m.titulo}: ${String(m.conteudo).slice(0, 200)}`).join("\n");
    const ctxItens = (itens ?? []).filter((i: any) => i.extra?.projetoId === p.id || String(i.title).toLowerCase().includes(nomeN)).slice(0, 6).map((i: any) => "- " + i.title).join("\n");
    let passo = "", porque = "";
    try {
      const out = await ia(`Você é a ÍRIS, assistente pessoal da Natália (estudante de Psicologia em transição de carreira, trabalha de dia e estuda à noite, tempo e orçamento curtos).
Projeto: "${p.nome}" (área: ${p.area || "não informada"}; status: ${p.status}; prioridade: ${p.prioridade}${p.prazo ? "; prazo: " + p.prazo : ""}).
Objetivo registrado: ${p.objetivo ? mascarar(p.objetivo).slice(0, 800) : "(não registrado)"}
Próximo passo registrado: ${p.proxima_acao || "(nenhum)"}
Tarefas abertas ligadas: ${ctxItens || "(nenhuma)"}
O que a ÍRIS sabe dela:
${mascarar(ctxMem) || "(pouco)"}
Por que estou olhando este projeto: ${c.motivos.join(" e ")}.
Sugira UM próximo passo concreto, pequeno (até 30-60 minutos), que destrave o projeto. Comece por verbo, no máximo 12 palavras. Não invente fatos sobre o projeto: se faltar informação (por exemplo, não há objetivo registrado), o passo deve ser justamente esclarecer isso (ex.: "Escrever em 3 linhas o objetivo e o resultado esperado do projeto").
Responda só com JSON: {"passo": "...", "porque": "uma frase curta explicando por que esse passo"}`);
      passo = String(out?.passo ?? "").trim().slice(0, 140); porque = String(out?.porque ?? "").trim().slice(0, 240);
    } catch { /* sem IA: passo padrão honesto */ }
    if (!passo) { passo = p.objetivo ? "Definir o próximo passo concreto do projeto" : "Escrever em 3 linhas o objetivo e o resultado esperado"; porque = ""; }
    const { data, error } = await svc.from("proposals").insert({ user_id: uid, kind: "proximo_passo_projeto", title: `${p.nome}: ${passo}`,
      payload: { projeto_id: p.id, nome: p.nome, passo }, origin: ORIGEM, risk: "baixo",
      reason: `O projeto ${c.motivos.join(" e ")}.${porque ? " " + porque : ""} Se não for a hora, recuse ou pause o projeto.` }).select("id").single();
    if (!error && data) ids.push(data.id);
  }

  const ativos = (projs ?? []).length, parados = candidatos.filter((c) => c.motivos.some((m) => m.includes("atualização"))).length;
  const resumo = ativos ? (ids.length ? `${ids.length} projeto(s) pedem um próximo passo.` : "Projetos em dia: nada pedindo atenção agora.") : "Nenhum projeto ativo.";
  const { data: agRow } = await svc.from("fin").select("data").eq("user_id", uid).eq("key", "agentes").maybeSingle();
  await svc.from("fin").upsert({ user_id: uid, key: "agentes", data: { ...(agRow?.data ?? {}), projetos: { rodouEm: new Date().toISOString(), status: "ok", resumo, ativos, parados, sugestoes: ids } }, updated_at: new Date().toISOString() });
  if (ids.length) await svc.from("audit_log").insert({ user_id: uid, actor: "ia", action: "propos:revisao_projetos", detail: { title: resumo, ids } });

  let avisos = 0;
  if (comAviso && ids.length) {
    const { data: cfgRows } = await svc.from("push_cfg").select("key,value"); const C: Record<string, string> = {}; for (const r of cfgRows ?? []) C[r.key] = r.value;
    if (C.vapid_private) {
      const { data: subs } = await svc.from("push_subs").select("*").eq("user_id", uid);
      const body = candidatos.map((c) => c.p.nome).join(", ") + ": sugeri um próximo passo para cada. Posso registrar?";
      for (const s of subs ?? []) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: "ÍRIS · Projetos", body: body.slice(0, 240), url: "./#projetos", tag: "agente-projetos" }),
          { TTL: 86400, vapidDetails: { subject: C.vapid_subject, publicKey: C.vapid_public, privateKey: C.vapid_private } }); avisos++; }
        catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await svc.from("push_subs").delete().eq("id", s.id); }
      }
    }
  }
  return { ok: true, ativos, sugestoes: ids.length, avisos };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => ({}));
  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    const { data: c } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (!c || cronH !== c.value) return json({ error: "forbidden" }, 403);
    const { data: us } = await svc.from("projetos").select("user_id");
    const ids = [...new Set((us ?? []).map((u) => u.user_id))];
    const res = []; for (const uid of ids) { try { res.push(await revisar(uid, body?.silencioso !== true)); } catch (e) { res.push({ ok: false, erro: String(e).slice(0, 160) }); } }
    return json({ ok: true, res });
  }
  const sb = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user || (u.user.email ?? "").toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  try { return json(await revisar(u.user.id, false)); } catch (e) { return json({ ok: false, erro: String(e).slice(0, 160) }); }
});
