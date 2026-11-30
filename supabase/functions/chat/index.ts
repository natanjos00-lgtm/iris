import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const ALLOWED = (Deno.env.get("ALLOWED_EMAIL") ?? "natanjos00@gmail.com").toLowerCase();
const MODELS = (Deno.env.get("GEMINI_MODELS") ?? "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-3.6-flash,gemini-3.1-flash-lite").split(",").map((s) => s.trim()).filter(Boolean);
const GROQ_MODELS = (Deno.env.get("GROQ_MODELS") ?? "llama-3.3-70b-versatile,openai/gpt-oss-120b").split(",").map((s) => s.trim()).filter(Boolean);
const PER_TRY_MS = 30000;
const TOTAL_MS = 105000;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastGood: string | null = null;

async function authorized(req: Request): Promise<boolean> {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data } = await sb.auth.getUser();
  return !!data.user?.email && data.user.email.toLowerCase() === ALLOWED;
}

const lower = (s: any): any => Array.isArray(s) ? s.map(lower) : s && typeof s === "object" ? Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === "type" && typeof v === "string" ? v.toLowerCase() : lower(v)])) : s;

// Converte o formato Gemini para o formato OpenAI (usado pelo Groq)
function toOpenAI(contents: any[], decls: any[]) {
  const messages: any[] = [{ role: "system", content: "Responda sempre em português do Brasil, com clareza e de forma breve." }];
  let n = 0; let queue: string[] = [];
  for (const c of contents) {
    const parts: any[] = c.parts ?? [];
    if (c.role === "model") {
      const text = parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
      const calls = parts.filter((p) => p.functionCall);
      const m: any = { role: "assistant", content: text || null };
      if (calls.length) { queue = []; m.tool_calls = calls.map((p) => { const id = `call_${++n}`; queue.push(id); return { id, type: "function", function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args ?? {}) } }; }); }
      if (m.content || m.tool_calls) messages.push(m);
    } else {
      for (const p of parts.filter((p) => p.functionResponse)) messages.push({ role: "tool", tool_call_id: queue.shift() ?? `call_${n}`, name: p.functionResponse.name, content: JSON.stringify(p.functionResponse.response ?? {}).slice(0, 30000) });
      const text = parts.filter((p) => typeof p.text === "string").map((p) => p.text).join("\n");
      if (text) messages.push({ role: "user", content: text });
    }
  }
  const tools = decls.length ? decls.map((d) => ({ type: "function", function: { name: d.name, description: d.description ?? "", parameters: lower(d.parameters ?? { type: "object", properties: {} }) } })) : undefined;
  return { messages, tools };
}

async function tryGroq(contents: any[], body: any, wantJson: boolean, tried: string[]): Promise<Response | null> {
  const gkey = Deno.env.get("GROQ_API_KEY");
  if (!gkey) return null;
  if (JSON.stringify(contents).includes("inlineData")) { tried.push("groq: pulado (imagem)"); return null; }
  const decls: any[] = !wantJson && Array.isArray(body.tools) ? (body.tools[0]?.functionDeclarations ?? []) : [];
  const { messages, tools } = toOpenAI(contents, decls);
  for (const model of GROQ_MODELS) {
    const req: any = { model, messages, max_tokens: wantJson ? 6000 : 3000, temperature: wantJson ? 0.2 : 0.7 };
    if (tools) req.tools = tools;
    if (wantJson) req.response_format = { type: "json_object" };
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${gkey}` }, body: JSON.stringify(req), signal: AbortSignal.timeout(25000) });
      const out: any = await r.json().catch(() => ({}));
      if (!r.ok) { tried.push(`groq ${model}: ${r.status} ${String(out?.error?.message ?? "").slice(0, 60)}`); continue; }
      const msg = out?.choices?.[0]?.message;
      const tcs: any[] = msg?.tool_calls ?? [];
      if (tcs.length) {
        const calls = tcs.map((t) => { let a = {}; try { a = JSON.parse(t.function.arguments || "{}"); } catch { /* ignora */ } return { name: t.function.name, args: a }; });
        return json({ functionCalls: calls, modelContent: { role: "model", parts: calls.map((c) => ({ functionCall: c })) }, text: msg?.content ?? "", model: "groq:" + model });
      }
      if (msg?.content) return json({ text: msg.content, truncated: out?.choices?.[0]?.finish_reason === "length", model: "groq:" + model });
      tried.push(`groq ${model}: vazio`);
    } catch (e) { tried.push(`groq ${model}: ${(e as Error).name === "TimeoutError" ? "demorou demais" : String(e).slice(0, 50)}`); }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!(await authorized(req))) return json({ error: "forbidden", detail: "conta não autorizada" }, 403);
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "no_key", detail: "a chave do Gemini não está guardada no Supabase" }, 503);

  let body: any;
  try {
    const raw = await req.arrayBuffer();
    if (raw.byteLength > 4 * 1024 * 1024) return json({ error: "too_large", detail: "pedido acima de 4 MB" }, 413);
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch { return json({ error: "bad_json", detail: "pedido ilegível" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad_body" }, 400);
  const wantJson = !!body.json;

  let contents: any[] = [];
  if (Array.isArray(body.contents) && body.contents.length) {
    contents = body.contents;
  } else {
    const msgs: { role: string; content: string }[] = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m: any) => m && typeof m.content === "string" && m.content.trim())
      .map((m: any) => ({ role: m.role === "assistant" ? "model" : "user", content: m.content.slice(0, 40000) }));
    for (const m of msgs) {
      const last = contents[contents.length - 1];
      if (last && last.role === m.role) last.parts.push({ text: m.content }); else contents.push({ role: m.role, parts: [{ text: m.content }] });
    }
    const images: { mime: string; data: string }[] = (Array.isArray(body.images) ? body.images : []).slice(0, 4)
      .filter((i: any) => i && typeof i.data === "string" && /^image\/|application\/pdf/.test(i.mime ?? ""));
    if (images.length && contents.length) { const lastUser = [...contents].reverse().find((c) => c.role === "user"); for (const im of images) lastUser.parts.push({ inlineData: { mimeType: im.mime, data: im.data } }); }
  }
  if (!contents.length) return json({ error: "empty", detail: "mensagem vazia" }, 400);
  if (contents.length > 80) return json({ error: "too_many_messages", detail: "limite de 80 mensagens por pedido" }, 413);
  if (new TextEncoder().encode(JSON.stringify(contents)).byteLength > 3 * 1024 * 1024)
    return json({ error: "contents_too_large", detail: "conteúdo acima de 3 MB" }, 413);

  const gen: any = { maxOutputTokens: wantJson ? 8192 : 4096, temperature: wantJson ? 0.2 : 0.8 };
  if (wantJson) gen.responseMimeType = "application/json";
  const reqBody: any = { contents, generationConfig: gen };
  if (Array.isArray(body.tools) && body.tools.length && !wantJson) reqBody.tools = body.tools;
  const payload = JSON.stringify(reqBody);

  const order = lastGood ? [lastGood, ...MODELS.filter((m) => m !== lastGood)] : MODELS;
  const started = Date.now();
  const tried: string[] = [];
  for (const model of order) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (Date.now() - started > TOTAL_MS - 30000) break;
      let r: Response;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: payload, signal: AbortSignal.timeout(PER_TRY_MS),
        });
      } catch (e) { tried.push(`${model}: ${(e as Error).name === "TimeoutError" ? "demorou demais" : String(e).slice(0, 60)}`); console.error("gemini fetch", model, String(e)); break; }
      const out: any = await r.json().catch(() => ({}));
      if (r.ok) {
        const cand = out?.candidates?.[0];
        const parts: any[] = cand?.content?.parts ?? [];
        const calls = parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name, args: p.functionCall.args ?? {} }));
        const text = parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
        if (calls.length) { lastGood = model; return json({ functionCalls: calls, modelContent: cand.content, text, model }); }
        if (text) { lastGood = model; return json({ text, truncated: cand?.finishReason === "MAX_TOKENS", model }); }
        tried.push(`${model}: resposta vazia (${out?.promptFeedback?.blockReason ?? cand?.finishReason ?? "?"})`);
        break;
      }
      const msg = String(out?.error?.message ?? "").slice(0, 80);
      tried.push(`${model}: ${r.status}${msg ? " " + msg : ""}`);
      console.error("gemini http", model, r.status, msg);
      if ([429, 500, 502, 503, 504].includes(r.status)) { await sleep(600); continue; }
      break;
    }
  }
  // Reserva: Groq (só se a chave GROQ_API_KEY existir)
  const g = await tryGroq(contents, body, wantJson, tried);
  if (g) return g;
  return json({ error: "gemini", detail: tried.join(" | ").slice(0, 700) || "sem resposta" }, 502);
});
