// ÍRIS · Resumo do dia (agente de Rotina).
//
// Todo dia às 7h (pg_cron) a ÍRIS olha tudo de uma vez — agenda, tarefas, Entrada (WhatsApp), Finanças,
// posts esperando aprovação, conectores — e manda UM aviso com o que importa hoje.
// Também toma a iniciativa: cria até 3 sugestões em Aprovações (remarcar o que atrasou, escolher o foco do dia),
// que ela aprova ou recusa com um toque. Nada é alterado sem o sim dela. Custo adicional: R$ 0,00 (só regras).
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
const TZ = "America/Bahia";
const ORIGEM = "agente:resumo";

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const somaDias = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay();
const proxUtil = (iso: string) => { let d = somaDias(iso, 1); while ([0, 6].includes(diaSemana(d))) d = somaDias(d, 1); return d; };
const nomeDia = (iso: string, t: string) => iso === t ? "hoje" : iso === somaDias(t, 1) ? "amanhã" : new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
const curto = (s: string, n = 60) => (s = String(s ?? "").trim()).length > n ? s.slice(0, n - 1) + "…" : s;

async function cfg() {
  const { data } = await svc.from("push_cfg").select("key,value");
  const o: Record<string, string> = {}; for (const r of data ?? []) o[r.key] = r.value; return o;
}
async function eventos(uid: string, C: Record<string, string>): Promise<any[]> {
  try {
    const r = await fetch(`${URL_}/functions/v1/agenda`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": C.cron_secret }, body: JSON.stringify({ user_id: uid }), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); return Array.isArray(j.events) ? j.events : [];
  } catch { return []; }
}

async function montar(uid: string, C: Record<string, string>) {
  const t = hoje(), amanha = somaDias(t, 1);
  const [ev, { data: items }, { data: finRows }, { data: wa }, { data: props }, { count: nIdeias }, { data: li }] = await Promise.all([
    eventos(uid, C),
    svc.from("items").select("id,area,kind,title,date,focus,done,created_at").eq("user_id", uid).eq("done", false),
    svc.from("fin").select("key,data").eq("user_id", uid).in("key", ["prefs", "agentes", "cfg"]),
    svc.from("inbox_events").select("id,title,sender,data").eq("user_id", uid).eq("source", "whatsapp").eq("status", "novo"),
    svc.from("proposals").select("id,kind,title,origin,payload,created_at").eq("user_id", uid).eq("status", "pendente"),
    svc.from("ideias").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("status", "nova"),
    svc.from("conector_segredos").select("dados").eq("user_id", uid).eq("servico", "linkedin").maybeSingle(),
  ]);
  const prefs: any = finRows?.find((r) => r.key === "prefs")?.data ?? {};
  const ag: any = finRows?.find((r) => r.key === "agentes")?.data ?? {};
  const nome = String(prefs.name || "Natália").split(" ")[0];
  const pend = (items ?? []).filter((i) => i.kind !== "ritual");

  const evHoje = ev.filter((e) => e.day === t).sort((a, b) => String(a.time ?? "").localeCompare(String(b.time ?? "")));
  const atrasados = pend.filter((i) => i.date && i.date < t).sort((a, b) => a.date.localeCompare(b.date));
  const paraHoje = pend.filter((i) => i.date === t);
  const amanhaItens = pend.filter((i) => i.date === amanha);
  const foco = pend.filter((i) => i.focus);
  const altos = (ag.financas?.alertas ?? []).filter((a: any) => a.nivel === "alto");
  const postPend = (props ?? []).find((p) => p.kind === "publicar_post");
  const liDias = li?.dados?.expira ? Math.floor((Date.parse(li.dados.expira) - Date.now()) / 864e5) : null;

  // o que ela precisa saber, em ordem de importância
  const linhas: { k: string; t: string; href?: string }[] = [];
  if (evHoje.length) linhas.push({ k: "agenda", t: evHoje.length === 1 ? `Agenda: ${evHoje[0].allDay ? "" : evHoje[0].time + " "}${curto(evHoje[0].title)}.` : `Agenda: ${evHoje.length} compromissos, o primeiro ${evHoje[0].allDay ? "o dia todo" : "às " + evHoje[0].time}: ${curto(evHoje[0].title, 40)}.`, href: "#inicio" });
  else linhas.push({ k: "agenda", t: "Agenda livre hoje.", href: "#inicio" });
  if (paraHoje.length) linhas.push({ k: "hoje", t: `Para hoje: ${paraHoje.slice(0, 2).map((i) => curto(i.title, 40)).join(", ")}${paraHoje.length > 2 ? ` e mais ${paraHoje.length - 2}` : ""}.` });
  if (atrasados.length) linhas.push({ k: "atraso", t: `${plural(atrasados.length, "item atrasado", "itens atrasados")}: ${curto(atrasados[0].title, 45)}${atrasados.length > 1 ? ` e mais ${atrasados.length - 1}` : ""}.` });
  if (wa?.length) linhas.push({ k: "whatsapp", t: `${plural(wa.length, "coisa do WhatsApp esperando", "coisas do WhatsApp esperando")} na Entrada.`, href: "#entrada" });
  if (postPend) linhas.push({ k: "post", t: `Post da semana esperando seu ok.`, href: `?post=${postPend.payload?.post_id ?? ""}#conteudo` });
  if (altos.length) linhas.push({ k: "financas", t: `Finanças: ${curto(altos[0].texto, 90)}`, href: "#financeiro" });
  // contas: faturas que vencem em até 3 dias e fixas ainda não pagas que vencem em até 2 dias (como o aviso antigo)
  const fincfg: any = finRows?.find((r) => r.key === "cfg")?.data ?? {};
  const diasAte = (dia: number) => { const [y, m, d] = t.split("-").map(Number); const b = Date.UTC(y, m - 1, d); let alvo = Date.UTC(y, m - 1, dia); if (dia < d) alvo = Date.UTC(y, m, dia); return Math.round((alvo - b) / 864e5); };
  const quando = (n: number) => n === 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`;
  const contas: string[] = [];
  for (const c of (fincfg.cards ?? [])) if (+c.dueDay) { const n = diasAte(+c.dueDay); if (n <= 3) contas.push(`fatura do ${c.name} vence ${quando(n)}`); }
  const { data: pagos } = await svc.from("fintx").select("fixed_id").eq("user_id", uid).eq("month", t.slice(0, 7)).not("fixed_id", "is", null);
  const pagoSet = new Set((pagos ?? []).map((p: any) => p.fixed_id));
  for (const f of (fincfg.fixed ?? [])) if (+f.day && f.freq !== "semanal" && !pagoSet.has(f.id)) { const n = diasAte(+f.day); if (n <= 2 && +f.day >= +t.slice(8)) contas.push(`${f.desc} vence ${quando(n)}`); }
  if (contas.length) linhas.push({ k: "contas", t: "Contas: " + contas.slice(0, 3).join("; ") + (contas.length > 3 ? ` e mais ${contas.length - 3}` : "") + ".", href: "#financeiro" });
  if (amanhaItens.length) linhas.push({ k: "amanha", t: `Amanhã: ${amanhaItens.slice(0, 2).map((i) => curto(i.title, 40)).join(", ")}.` });
  if (liDias !== null && liDias <= 7) linhas.push({ k: "linkedin", t: liDias <= 0 ? "A autorização do LinkedIn venceu: reconecte em Conteúdo." : `A autorização do LinkedIn vence em ${liDias} dia(s).`, href: "#conteudo" });

  // iniciativa: sugestões que ela aprova com um toque (no máximo 3, sem repetir o que já está esperando)
  const jaSugerido = new Set((props ?? []).filter((p) => p.origin === ORIGEM).map((p) => p.kind + ":" + (p.payload?.id ?? "foco")));
  const sugestoes: any[] = [];
  for (const it of atrasados.slice(0, 2)) {
    const nova = paraHoje.length >= 3 ? proxUtil(t) : t;
    if (jaSugerido.has("remarcar_item:" + it.id)) continue;
    sugestoes.push({ kind: "remarcar_item", title: `Remarcar "${curto(it.title, 60)}" para ${nomeDia(nova, t)}`, payload: { id: it.id, data: nova, titulo: it.title, de: it.date },
      reason: `Está atrasado desde ${it.date.split("-").reverse().join("/")}. Se não fizer mais sentido, recuse e eu não insisto.` });
  }
  if (!foco.length && !jaSugerido.has("definir_foco:foco")) {
    const cand = [...paraHoje, ...atrasados, ...pend.filter((i) => i.date && i.date > t).sort((a, b) => a.date.localeCompare(b.date))]
      .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i).slice(0, 3);
    if (cand.length) sugestoes.push({ kind: "definir_foco", title: `Foco de hoje: ${cand.map((i) => curto(i.title, 30)).join(" · ")}`, payload: { ids: cand.map((i) => i.id) },
      reason: "Você ainda não escolheu as prioridades de hoje. Sugeri o que vence primeiro." });
  }
  return { t, nome, linhas, sugestoes: sugestoes.slice(0, 3), numeros: { eventos: evHoje.length, paraHoje: paraHoje.length, atrasados: atrasados.length, whatsapp: wa?.length ?? 0, ideias: nIdeias ?? 0, foco: foco.length } };
}

async function rodar(uid: string, comAviso: boolean) {
  const C = await cfg();
  const R = await montar(uid, C);
  // sugestões antigas do resumo que ficaram sem resposta saem da fila (não acumulam)
  await svc.from("proposals").update({ status: "recusada", decided_at: new Date().toISOString(), result: { expirou: true } })
    .eq("user_id", uid).eq("origin", ORIGEM).eq("status", "pendente").lt("created_at", R.t + "T00:00:00-03:00");
  const ids: string[] = [];
  for (const s of R.sugestoes) {
    const { data, error } = await svc.from("proposals").insert({ user_id: uid, kind: s.kind, title: s.title, payload: s.payload, origin: ORIGEM, reason: s.reason, risk: "baixo" }).select("id").single();
    if (!error && data) ids.push(data.id);
  }
  if (ids.length) await svc.from("audit_log").insert({ user_id: uid, actor: "ia", action: "propos:resumo_do_dia", detail: { title: `${ids.length} sugestão(ões) no resumo do dia`, ids } });
  const doc = { geradoEm: new Date().toISOString(), dia: R.t, linhas: R.linhas, sugestoes: ids, numeros: R.numeros };
  await svc.from("fin").upsert({ user_id: uid, key: "resumo", data: doc, updated_at: new Date().toISOString() });

  let avisos = 0;
  if (comAviso && C.vapid_private) {
    const corpo = R.linhas.slice(0, 3).map((l) => l.t).join("\n") + (ids.length ? `\n${plural(ids.length, "sugestão esperando", "sugestões esperando")} seu ok.` : "");
    const { data: subs } = await svc.from("push_subs").select("*").eq("user_id", uid);
    for (const s of subs ?? []) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: `Bom dia, ${R.nome}`, body: corpo.slice(0, 300), url: "./#inicio", tag: "resumo-do-dia" }),
        { TTL: 6 * 3600, vapidDetails: { subject: C.vapid_subject, publicKey: C.vapid_public, privateKey: C.vapid_private } }); avisos++; }
      catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await svc.from("push_subs").delete().eq("id", s.id); }
    }
  }
  return { ok: true, linhas: R.linhas.length, sugestoes: ids.length, avisos };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => ({}));
  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    const { data: c } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (!c || cronH !== c.value) return json({ error: "forbidden" }, 403);
    const { data: us } = await svc.from("push_subs").select("user_id");
    const { data: us2 } = await svc.from("fin").select("user_id").eq("key", "cfg");
    const ids = [...new Set([...(us ?? []), ...(us2 ?? [])].map((u) => u.user_id))];
    const res = []; for (const uid of ids) { try { res.push(await rodar(uid, body?.silencioso !== true)); } catch (e) { res.push({ ok: false, erro: String(e).slice(0, 160) }); } }
    return json({ ok: true, res });
  }
  const sb = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user || (u.user.email ?? "").toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  try { return json(await rodar(u.user.id, false)); } catch (e) { return json({ ok: false, erro: String(e).slice(0, 160) }); }
});
