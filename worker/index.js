// ÍRIS · Worker da Cloudflare.
// Os arquivos do app (index.html, js, css, assets) continuam servidos direto como assets estáticos;
// este código só roda para os endereços que não são arquivos, ou seja, /api/*.
//
// /api/imagem: gera uma imagem com o Workers AI (modelo FLUX.1 schnell) para o Agente de Conteúdo.
// Custo: usa a cota gratuita diária do Workers AI. No plano gratuito, quando a cota acaba o pedido
// falha com erro (não há cobrança). Só a dona da ÍRIS, logada, pode pedir.

const MODELO = "@cf/black-forest-labs/flux-1-schnell";
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

async function quemPede(req, env) {
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: env.SUPABASE_KEY } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id ? u : null;
}

async function gerarImagem(req, env) {
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  const u = await quemPede(req, env);
  if (!u || u.id !== env.OWNER_ID) return json({ erro: "sem permissão" }, 403);
  if (!env.AI) return json({ erro: "IA de imagem não está ligada neste projeto" }, 503);
  const body = await req.json().catch(() => ({}));
  const prompt = String(body.prompt || "").trim().slice(0, 1800);
  if (prompt.length < 3) return json({ erro: "descreva a imagem" }, 400);
  try {
    const out = await env.AI.run(MODELO, { prompt, steps: 6 });
    if (!out || !out.image) return json({ erro: "a IA não devolveu imagem" }, 502);
    const bin = Uint8Array.from(atob(out.image), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Iris-Modelo": MODELO } });
  } catch (e) {
    const msg = String((e && e.message) || e);
    // cota do dia esgotada (plano gratuito bloqueia em vez de cobrar)
    if (/limit|quota|neuron|429|exceed/i.test(msg)) return json({ erro: "cota", detalhe: "A cota gratuita de imagens de hoje acabou. Ela volta às 21h (horário de Salvador)." }, 429);
    return json({ erro: "falhou", detalhe: msg.slice(0, 200) }, 502);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/imagem") return gerarImagem(req, env);
    if (url.pathname.startsWith("/api/")) return json({ erro: "não encontrado" }, 404);
    return env.ASSETS.fetch(req);
  },
};
