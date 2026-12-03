// ÍRIS · Agentes (começando pelo agente de Finanças).
//
// O que faz: roda em segundo plano (pg_cron) ou quando a usuária pede ("Rodar agora" no app).
// Lê o planejamento (fin/cfg) e os lançamentos (fintx), calcula com o MESMO código do app (js/dados.js,
// baixado da versão publicada da ÍRIS a cada execução) e guarda um relatório em fin/agentes.
// Só avisa no celular quando surge um alerta NOVO de gravidade alta.
//
// Constituição: trabalho interno, sem ação externa. Não altera lançamentos, não envia mensagens a terceiros,
// não usa IA paga (só regras). Custo adicional: R$ 0,00.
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
const VERSAO = "financas-1";
const HIST = 20;
const APP = (Deno.env.get("IRIS_APP_URL") ?? "https://iris.natanjos00.workers.dev").replace(/\/$/, "");

// o código financeiro vem do próprio app publicado: o agente nunca calcula diferente da tela
async function fonteFinanceira() {
  const r = await fetch(`${APP}/js/dados.js?agente=${Date.now()}`, { headers: { "Cache-Control": "no-cache" } });
  if (!r.ok) throw new Error("não consegui ler o app publicado (HTTP " + r.status + ")");
  const t = await r.text();
  if (!t.includes("function finSummary") || !t.includes("function finAlerts")) throw new Error("o arquivo do app não tem as contas esperadas");
  return t;
}

// mesmo mapeamento linha -> documento do adapter.js
const FINTX: Record<string, string> = { id: "id", type: "type", amount: "amount", desc: "descr", cat: "cat", method: "method", card: "card", date: "date", month: "month", fixedId: "fixed_id", inst: "inst", createdAt: "created_at" };
function rowToDoc(row: any) {
  const doc: any = { id: row.id };
  for (const [k, col] of Object.entries(FINTX)) if (k !== "id" && row[col] !== null && row[col] !== undefined) doc[k] = col === "amount" ? Number(row[col]) : row[col];
  return Object.assign(doc, row.extra || {});
}

// carrega o código financeiro do app num escopo isolado, com o "hoje" no fuso de Salvador
function motorFinanceiro(DADOS_SRC: string) {
  const pre = `const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bahia"}).format(new Date());
    const store={get:(k,d)=>d,set(){}}; const KIND_AREA={}; const toast=()=>{}; const current="";`;
  const fn = new Function(pre + DADOS_SRC + `\nreturn { carregar(c,t){ fincfg=Object.assign({ income:0, savingsPct:10, reserve:0, reserveGoalMonths:6, budgets:{}, cards:[], fixed:[] }, c||{}); fintx=t||[]; }, finSummary, finAlerts, health, curYM, brl };`);
  return fn();
}

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

async function agenteFinancas(uid: string) {
  const inicio = Date.now();
  const [{ data: cfgRow, error: e1 }, { data: rows, error: e2 }, { data: prevRow }] = await Promise.all([
    svc.from("fin").select("data").eq("user_id", uid).eq("key", "cfg").maybeSingle(),
    svc.from("fintx").select("*").eq("user_id", uid),
    svc.from("fin").select("data").eq("user_id", uid).eq("key", "agentes").maybeSingle(),
  ]);
  if (e1 || e2) throw new Error("leitura: " + (e1?.message ?? e2?.message));
  const M = motorFinanceiro(await fonteFinanceira());
  M.carregar(cfgRow?.data ?? {}, (rows ?? []).map(rowToDoc));
  const s = M.finSummary(), alerts: { k: string; t: string }[] = M.finAlerts();
  const prev = prevRow?.data ?? {}, prevF = prev.financas ?? {};
  const prevKeys = new Set<string>((prevF.alertas ?? []).map((a: any) => a.id));
  const alertas = alerts.map((a) => ({ id: hash(a.t.replace(/R\$\s?[\d.,]+|\d+%/g, "#")), nivel: a.k === "warn" ? "alto" : a.k === "soft" ? "atencao" : "info", texto: a.t }));
  const novos = alertas.filter((a) => a.nivel === "alto" && !prevKeys.has(a.id));
  const semRenda = !s.renda;
  const resumo = semRenda
    ? "Sem renda cadastrada: preencha o Planejamento para eu acompanhar seu mês."
    : (() => { const n = alertas.filter((a) => a.nivel === "alto").length; return `${M.brl(Math.abs(s.livreParaGastar))} ${s.livreParaGastar >= 0 ? "livres" : "abaixo do planejado"} até o fim do mês · ${n === 0 ? "nada pedindo atenção" : n === 1 ? "1 alerta importante" : n + " alertas importantes"}.`; })();
  const relatorio = {
    agente: "financas", versao: VERSAO, rodouEm: new Date().toISOString(), duracaoMs: Date.now() - inicio,
    status: semRenda ? "aguardando" : "ok", resumo,
    numeros: { mes: s.mes, renda: Math.round(s.renda), gasto: s.gastoRealizado, previsto: s.previstoAteFimDoMes, livre: s.livreParaGastar, parcelasProximos: s.comprometidoFuturoEmParcelas, saude: s.saude },
    alertas, novos: novos.map((a) => a.id),
    fez: ["Li o planejamento e " + (rows ?? []).length + " lançamentos", "Recalculei o mês com as mesmas contas do app", "Comparei com a última verificação"],
    naoFez: ["Não alterei nenhum lançamento", "Não enviei nada para fora da ÍRIS"],
  };
  const historico = [{ em: relatorio.rodouEm, status: relatorio.status, alertas: alertas.length, novos: novos.length }, ...((prevF.historico ?? []) as any[])].slice(0, HIST);
  const doc = { ...prev, financas: { ...relatorio, historico } };
  const { error: e3 } = await svc.from("fin").upsert({ user_id: uid, key: "agentes", data: doc, updated_at: new Date().toISOString() });
  if (e3) throw new Error("gravação: " + e3.message);
  return { relatorio, novos };
}

async function avisar(uid: string, novos: { texto: string }[]) {
  if (!novos.length) return { enviado: 0 };
  const { data: cfgRows } = await svc.from("push_cfg").select("key,value");
  const C: Record<string, string> = {}; for (const r of cfgRows ?? []) C[r.key] = r.value;
  if (!C.vapid_private) return { enviado: 0, motivo: "sem configuração de avisos" };
  const { data: subs } = await svc.from("push_subs").select("*").eq("user_id", uid);
  const body = novos.length === 1 ? novos[0].texto : `${novos[0].texto} (+${novos.length - 1})`;
  let ok = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: "ÍRIS · Finanças", body: body.slice(0, 240), url: "./#agentes", tag: "agente-financas" }),
        { TTL: 3600, vapidDetails: { subject: C.vapid_subject, publicKey: C.vapid_public, privateKey: C.vapid_private } });
      ok++;
    } catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await svc.from("push_subs").delete().eq("id", s.id); }
  }
  return { enviado: ok };
}

async function rodar(uid: string, comAviso: boolean) {
  try {
    const { relatorio, novos } = await agenteFinancas(uid);
    const aviso = comAviso ? await avisar(uid, novos) : { enviado: 0 };
    return { uid, ok: true, status: relatorio.status, alertas: relatorio.alertas.length, novos: novos.length, aviso };
  } catch (e) {
    // registra a falha no próprio relatório, para a usuária ver que o agente não conseguiu rodar
    const msg = String(e).slice(0, 160);
    const { data: prevRow } = await svc.from("fin").select("data").eq("user_id", uid).eq("key", "agentes").maybeSingle();
    const prev = prevRow?.data ?? {}, f = prev.financas ?? {};
    await svc.from("fin").upsert({ user_id: uid, key: "agentes", data: { ...prev, financas: { ...f, status: "erro", erro: msg, rodouEm: new Date().toISOString() } } });
    return { uid, ok: false, erro: msg };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    const { data: c } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (!c || cronH !== c.value) return json({ error: "forbidden" }, 403);
    const { data: us } = await svc.from("fin").select("user_id").eq("key", "cfg");
    const ids = [...new Set((us ?? []).map((u) => u.user_id))];
    const body = await req.json().catch(() => ({}));
    const res = []; for (const uid of ids) res.push(await rodar(uid, body?.silencioso !== true));
    return json({ ok: true, res });
  }
  // "Rodar agora" no app: só a conta permitida, só para ela mesma, sem aviso no celular (ela já está vendo)
  const sb = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user || (u.user.email ?? "").toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  return json(await rodar(u.user.id, false));
});
