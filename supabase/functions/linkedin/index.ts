// ÍRIS · Conector do LinkedIn (publicar no perfil da usuária, só depois da aprovação dela).
//
// Usa o app de desenvolvedora DELA (produtos "Sign In with LinkedIn using OpenID Connect" e "Share on LinkedIn",
// gratuitos). O ID e o segredo do app e o token ficam em conector_segredos (só o servidor lê).
// Escopos: openid profile w_member_social. O token dura cerca de 60 dias; depois é preciso autorizar de novo.
// Esta função NUNCA publica por iniciativa própria: só a ação "publicar", chamada pelo app quando ela toca em
// "Aprovar e publicar". Custo adicional: R$ 0,00.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const ALLOWED = (Deno.env.get("ALLOWED_EMAIL") ?? "natanjos00@gmail.com").toLowerCase();
const URL_ = Deno.env.get("SUPABASE_URL")!;
const svcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")!).default; } catch { return ""; } })();
const svc = createClient(URL_, svcKey);
const APP = (Deno.env.get("IRIS_APP_URL") ?? "https://iris.natanjos00.workers.dev").replace(/\/$/, "");
const REDIRECT = `${URL_}/functions/v1/linkedin`;
const VERSAO = Deno.env.get("LINKEDIN_VERSION") ?? "202609";
const SCOPES = "openid profile w_member_social";
// endereços da ÍRIS para onde a volta do LinkedIn pode ir (a Cloudflare é bloqueada em algumas redes)
const ORIGENS = [APP, "https://iris-natanjos.vercel.app"];
const origemOk = (o: unknown) => typeof o === "string" && ORIGENS.includes(o.replace(/\/$/, "")) ? o.replace(/\/$/, "") : APP;

async function ler(uid: string) {
  const { data } = await svc.from("conector_segredos").select("*").eq("user_id", uid).eq("servico", "linkedin").maybeSingle();
  return data;
}
const salvar = (uid: string, dados: any, config: any = undefined) =>
  svc.from("conector_segredos").upsert({ user_id: uid, servico: "linkedin", dados, ...(config !== undefined ? { config } : {}), updated_at: new Date().toISOString() });

// formato "little text" dos posts: caracteres reservados precisam de barra; hashtags viram hashtags de verdade
function littleText(t: string) {
  const partes = t.split(/(#[\p{L}\p{N}_]+)/u);
  return partes.map((p) => /^#[\p{L}\p{N}_]+$/u.test(p) ? `{hashtag|\\#|${p.slice(1)}}` : p.replace(/[\\|{}@\[\]()<>#*_~]/g, (c) => "\\" + c)).join("");
}

async function li(token: string, path: string, init: RequestInit = {}) {
  const r = await fetch("https://api.linkedin.com" + path, { ...init, headers: { Authorization: `Bearer ${token}`, "LinkedIn-Version": VERSAO, "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(30000) });
  return r;
}

async function publicar(uid: string, texto: string, imagemB64: string | null, alt: string) {
  const row = await ler(uid);
  const d = row?.dados ?? {};
  if (!d.token) throw new Error("LinkedIn não conectado");
  if (d.expira && Date.parse(d.expira) < Date.now()) throw new Error("a autorização do LinkedIn venceu: conecte de novo");
  let mediaId: string | null = null;
  if (imagemB64) {
    const ini = await li(d.token, "/rest/images?action=initializeUpload", { method: "POST", body: JSON.stringify({ initializeUploadRequest: { owner: d.urn } }) });
    const ij: any = await ini.json().catch(() => ({}));
    if (!ini.ok) throw new Error("imagem (início) " + ini.status + " " + String(ij?.message ?? "").slice(0, 120));
    const up = await fetch(ij.value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${d.token}` }, body: Uint8Array.from(atob(imagemB64), (c) => c.charCodeAt(0)), signal: AbortSignal.timeout(60000) });
    if (!up.ok) throw new Error("imagem (envio) " + up.status);
    mediaId = ij.value.image;
  }
  const post: any = { author: d.urn, commentary: littleText(texto), visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false };
  if (mediaId) post.content = { media: { id: mediaId, altText: alt.slice(0, 300) } };
  const r = await li(d.token, "/rest/posts", { method: "POST", body: JSON.stringify(post) });
  if (r.status !== 201) { const t = await r.text(); throw new Error("post " + r.status + " " + t.slice(0, 160)); }
  const urn = r.headers.get("x-restli-id") ?? "";
  return { urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : "https://www.linkedin.com/feed/" };
}

// aviso no celular quando a autorização do LinkedIn estiver para vencer (uma vez por autorização)
async function avisarVencimento() {
  const { data: rows } = await svc.from("conector_segredos").select("*").eq("servico", "linkedin");
  const { data: cfgRows } = await svc.from("push_cfg").select("key,value");
  const C: Record<string, string> = {}; for (const r of cfgRows ?? []) C[r.key] = r.value;
  const res: any[] = [];
  for (const row of rows ?? []) {
    const d = row.dados ?? {}; if (!d.token || !d.expira) continue;
    const dias = Math.floor((Date.parse(d.expira) - Date.now()) / 864e5);
    if (dias > 7 || row.config?.avisado === d.expira) { res.push({ dias, aviso: false }); continue; }
    let ok = 0;
    if (C.vapid_private) {
      const { data: subs } = await svc.from("push_subs").select("*").eq("user_id", row.user_id);
      const body = dias <= 0 ? "A autorização do LinkedIn venceu. Toque para reconectar (dois cliques)." : `A autorização do LinkedIn vence em ${dias} dia(s). Toque para reconectar e não parar os posts.`;
      for (const s of subs ?? []) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: "ÍRIS · LinkedIn", body, url: "./#conteudo", tag: "linkedin-vence" }),
          { TTL: 86400, vapidDetails: { subject: C.vapid_subject, publicKey: C.vapid_public, privateKey: C.vapid_private } }); ok++; }
        catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await svc.from("push_subs").delete().eq("id", s.id); }
      }
    }
    await svc.from("conector_segredos").update({ config: { ...(row.config ?? {}), avisado: d.expira } }).eq("user_id", row.user_id).eq("servico", "linkedin");
    res.push({ dias, aviso: true, enviados: ok });
  }
  return res;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);

  // volta do LinkedIn depois que ela autoriza: troca o código pelo token e devolve para a ÍRIS
  if (req.method === "GET") {
    const code = url.searchParams.get("code"), state = url.searchParams.get("state") ?? "";
    const { data: rows } = await svc.from("conector_segredos").select("*").eq("servico", "linkedin");
    const row = (rows ?? []).find((r: any) => r.config?.state && r.config.state === state);
    const base = origemOk(row?.config?.volta);
    const volta = (q: string) => Response.redirect(`${base}/?linkedin=${q}#conteudo`, 302);
    if (!code) return volta(encodeURIComponent(url.searchParams.get("error") ?? "cancelado"));
    if (!row) return volta("estado_invalido");
    const d = row.dados ?? {};
    const tk = await fetch("https://www.linkedin.com/oauth/v2/accessToken", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: d.client_id, client_secret: d.client_secret }) });
    const tj: any = await tk.json().catch(() => ({}));
    if (!tk.ok || !tj.access_token) return volta("token_" + tk.status);
    const me = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${tj.access_token}` } });
    const mj: any = await me.json().catch(() => ({}));
    if (!me.ok || !mj.sub) return volta("perfil_" + me.status);
    await salvar(row.user_id, { ...d, token: tj.access_token, expira: new Date(Date.now() + (tj.expires_in ?? 5184000) * 1000).toISOString(), urn: `urn:li:person:${mj.sub}`, nome: mj.name ?? "" }, { state: null });
    await svc.from("audit_log").insert({ user_id: row.user_id, actor: "natalia", action: "conectou_linkedin", detail: { nome: mj.name ?? "" } });
    return volta("ok");
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    const { data: c } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (!c || cronH !== c.value) return json({ error: "forbidden" }, 403);
    return json({ ok: true, res: await avisarVencimento() });
  }

  const sb = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user || (u.user.email ?? "").toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  const uid = u.user.id;
  const body = await req.json().catch(() => ({}));
  try {
    switch (body.acao) {
      case "estado": {
        const d = (await ler(uid))?.dados ?? {};
        return json({ ok: true, configurado: !!d.client_id, conectado: !!d.token && (!d.expira || Date.parse(d.expira) > Date.now()), nome: d.nome ?? null, expira: d.expira ?? null, redirect: REDIRECT });
      }
      case "salvar_app": {
        const id = String(body.client_id ?? "").trim(), sec = String(body.client_secret ?? "").trim();
        if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return json({ ok: false, erro: "O ID do cliente parece errado. Copie o 'Client ID' da aba Auth." });
        if (sec.length < 10) return json({ ok: false, erro: "Cole o 'Primary Client Secret' inteiro (aba Auth, clique no olho para mostrar)." });
        const prev = (await ler(uid))?.dados ?? {};
        const { error } = await salvar(uid, { ...prev, client_id: id, client_secret: sec });
        if (error) throw new Error(error.message);
        return json({ ok: true });
      }
      case "autorizar": {
        const row = await ler(uid); const d = row?.dados ?? {};
        if (!d.client_id) return json({ ok: false, erro: "Guarde primeiro o ID e o segredo do app." });
        const state = crypto.randomUUID();
        await salvar(uid, d, { ...(row?.config ?? {}), state, volta: origemOk(body.origem) });
        const q = new URLSearchParams({ response_type: "code", client_id: d.client_id, redirect_uri: REDIRECT, state, scope: SCOPES });
        return json({ ok: true, url: "https://www.linkedin.com/oauth/v2/authorization?" + q.toString() });
      }
      case "publicar": {
        const texto = String(body.texto ?? "").trim();
        if (!texto) return json({ ok: false, erro: "texto vazio" });
        if (texto.length > 3000) return json({ ok: false, erro: "o texto passa de 3.000 caracteres" });
        const img = typeof body.imagem === "string" && body.imagem.length < 8_000_000 ? body.imagem : null;
        const r = await publicar(uid, texto, img, String(body.alt ?? ""));
        await svc.from("audit_log").insert({ user_id: uid, actor: "natalia", action: "publicou_linkedin", target: body.post_id ?? null, detail: { url: r.url } });
        return json({ ok: true, ...r });
      }
      case "desconectar": { await svc.from("conector_segredos").delete().eq("user_id", uid).eq("servico", "linkedin"); return json({ ok: true }); }
      default: return json({ ok: false, erro: "ação desconhecida" }, 400);
    }
  } catch (e) { return json({ ok: false, erro: String((e as Error).message ?? e).slice(0, 240) }); }
});
