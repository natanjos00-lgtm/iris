// ÍRIS · Conector do Trello (somente leitura).
//
// Traz os cartões das listas que a usuária escolher para a tabela "ideias", onde viram ponto de partida de posts.
// A chave e o token ficam em conector_segredos (só o servidor lê). O token é pedido com escopo "read":
// a ÍRIS não consegue criar, mover nem apagar nada no Trello.
// Roda sob pedido (app) e duas vezes por dia (pg_cron). API do Trello: gratuita. Custo adicional: R$ 0,00.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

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
const API = "https://api.trello.com/1";
const MAX_LISTAS = 12;

type Cred = { key: string; token: string };
async function trello(c: Cred, path: string) {
  const r = await fetch(API + path, { headers: { Authorization: `OAuth oauth_consumer_key="${c.key}", oauth_token="${c.token}"`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  if (r.status === 401 || r.status === 403) throw new Error("o Trello recusou a autorização (token inválido ou revogado)");
  if (r.status === 429) throw new Error("o Trello pediu para esperar um pouco (limite de pedidos)");
  if (!r.ok) throw new Error("Trello respondeu " + r.status);
  return r.json();
}

async function ler(uid: string) {
  const { data } = await svc.from("conector_segredos").select("*").eq("user_id", uid).eq("servico", "trello").maybeSingle();
  return data;
}

async function sincronizar(uid: string) {
  const row = await ler(uid);
  if (!row?.dados?.token) return { ok: false, erro: "Trello não conectado" };
  const listas: { id: string; nome: string; quadro: string }[] = row.config?.listas ?? [];
  if (!listas.length) return { ok: false, erro: "nenhuma lista escolhida" };
  let total = 0, erro: string | null = null;
  try {
    for (const l of listas.slice(0, MAX_LISTAS)) {
      const cards: any[] = await trello(row.dados, `/lists/${encodeURIComponent(l.id)}/cards?fields=name,desc,shortUrl,dateLastActivity,labels,closed&limit=300`);
      const rows = cards.filter((c) => !c.closed && c.name).map((c) => ({
        user_id: uid, origem: "trello", external_id: c.id,
        titulo: String(c.name).slice(0, 300), descricao: String(c.desc ?? "").slice(0, 4000), url: c.shortUrl ?? null,
        quadro: l.quadro, lista: l.nome, etiquetas: (c.labels ?? []).map((x: any) => x.name).filter(Boolean).slice(0, 10),
        atualizada_em: c.dateLastActivity ?? null, updated_at: new Date().toISOString(),
      }));
      if (rows.length) { const { error } = await svc.from("ideias").upsert(rows, { onConflict: "user_id,origem,external_id" }); if (error) throw new Error("gravação: " + error.message); }
      total += rows.length;
    }
  } catch (e) { erro = String((e as Error).message ?? e).slice(0, 200); }
  await svc.from("conector_segredos").update({ ultima_sync: new Date().toISOString(), ultimo_erro: erro, updated_at: new Date().toISOString() }).eq("user_id", uid).eq("servico", "trello");
  return erro ? { ok: false, erro, total } : { ok: true, total };
}

async function estado(uid: string) {
  const row = await ler(uid);
  const { count } = await svc.from("ideias").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("origem", "trello");
  return { ok: true, conectado: !!row?.dados?.token, usuario: row?.dados?.usuario ?? null, listas: row?.config?.listas ?? [], ultima_sync: row?.ultima_sync ?? null, ultimo_erro: row?.ultimo_erro ?? null, total: count ?? 0 };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    const { data: c } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (!c || cronH !== c.value) return json({ error: "forbidden" }, 403);
    const { data: us } = await svc.from("conector_segredos").select("user_id").eq("servico", "trello");
    const res = []; for (const u of us ?? []) res.push({ uid: u.user_id, ...(await sincronizar(u.user_id)) });
    return json({ ok: true, res });
  }

  const sb = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user || (u.user.email ?? "").toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  const uid = u.user.id;
  const body = await req.json().catch(() => ({}));
  try {
    switch (body.acao) {
      case "estado": return json(await estado(uid));
      case "salvar": {
        const key = String(body.key ?? "").trim(), token = String(body.token ?? "").trim();
        if (!/^[0-9a-f]{32}$/i.test(key)) return json({ ok: false, erro: "A chave do Trello tem 32 letras e números. Confira se copiou a chave (API key), e não o segredo." });
        if (token.length < 40) return json({ ok: false, erro: "O token parece incompleto. Copie o texto inteiro que o Trello mostrou." });
        const me = await trello({ key, token }, "/members/me?fields=username,fullName");
        const { error } = await svc.from("conector_segredos").upsert({ user_id: uid, servico: "trello", dados: { key, token, usuario: me.fullName || me.username }, updated_at: new Date().toISOString() });
        if (error) throw new Error(error.message);
        return json({ ok: true, usuario: me.fullName || me.username });
      }
      case "quadros": {
        const row = await ler(uid); if (!row?.dados?.token) return json({ ok: false, erro: "Trello não conectado" });
        const boards: any[] = await trello(row.dados, "/members/me/boards?filter=open&fields=name&lists=open&list_fields=name");
        return json({ ok: true, quadros: boards.map((b) => ({ id: b.id, nome: b.name, listas: (b.lists ?? []).map((l: any) => ({ id: l.id, nome: l.name })) })) });
      }
      case "escolher": {
        const listas = (Array.isArray(body.listas) ? body.listas : []).slice(0, MAX_LISTAS)
          .filter((l: any) => l && /^[0-9a-f]{24}$/i.test(String(l.id)))
          .map((l: any) => ({ id: String(l.id), nome: String(l.nome ?? "").slice(0, 120), quadro: String(l.quadro ?? "").slice(0, 120) }));
        const { error } = await svc.from("conector_segredos").update({ config: { listas }, updated_at: new Date().toISOString() }).eq("user_id", uid).eq("servico", "trello");
        if (error) throw new Error(error.message);
        return json({ ok: true, ...(listas.length ? await sincronizar(uid) : { total: 0 }) });
      }
      case "sincronizar": return json(await sincronizar(uid));
      case "desconectar": {
        await svc.from("conector_segredos").delete().eq("user_id", uid).eq("servico", "trello");
        return json({ ok: true });
      }
      default: return json({ ok: false, erro: "ação desconhecida" }, 400);
    }
  } catch (e) { return json({ ok: false, erro: String((e as Error).message ?? e).slice(0, 200) }); }
});
