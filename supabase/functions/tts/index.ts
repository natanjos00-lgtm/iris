import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const ALLOWED = (Deno.env.get("ALLOWED_EMAIL") ?? "natanjos00@gmail.com").toLowerCase();
const MODELS = (Deno.env.get("GEMINI_TTS_MODELS") ?? "gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts").split(",").map((s) => s.trim()).filter(Boolean);
const VOICES = ["Kore","Leda","Aoede","Zephyr","Sulafat","Achernar","Puck","Charon","Callirrhoe","Vindemiatrix"];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function findAudio(o: any): string | null {
  if (!o || typeof o !== "object") return null;
  if (typeof o.data === "string" && o.data.length > 200) return o.data;
  if (o.inlineData?.data) return o.inlineData.data;
  for (const v of Object.values(o)) { const r = findAudio(v); if (r) return r; }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await sb.auth.getUser();
  if (!u.user?.email || u.user.email.toLowerCase() !== ALLOWED) return json({ error: "forbidden" }, 403);
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "no_key" }, 503);

  let text = "", voice = "Kore";
  try { const b = await req.json(); text = String(b.text ?? "").trim(); voice = VOICES.includes(b.voice) ? b.voice : "Kore"; } catch { return json({ error: "bad_json" }, 400); }
  if (!text) return json({ error: "empty" }, 400);
  if (text.length > 600) text = text.slice(0, 600);

  let lastErr: any = null;
  for (const model of MODELS) {
    // 1) formato Interactions (modelos 3.x)  2) formato generateContent (modelos preview mais antigos)
    const attempts: [string, any][] = [
      ["https://generativelanguage.googleapis.com/v1beta/interactions", { model, input: [{ type: "user_input", content: [{ type: "text", text }] }], response_format: { type: "audio" }, generation_config: { speech_config: [{ voice }] } }],
      [`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }],
    ];
    for (const [url, body] of attempts) {
      for (let i = 0; i < 2; i++) {
        let r: Response;
        try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) }); }
        catch (e) { lastErr = { status: 0, detail: String(e) }; await sleep(500); continue; }
        const out: any = await r.json().catch(() => ({}));
        if (r.ok) {
          const audio = findAudio(out);
          if (audio) { // generateContent devolve PCM cru; Interactions devolve WAV
            return json({ audio_base64: audio, mime: url.includes("interactions") ? "audio/wav" : "audio/pcm;rate=24000", model });
          }
          lastErr = { status: 502, detail: "sem áudio na resposta" }; break;
        }
        lastErr = { status: r.status, detail: out?.error?.message ?? null };
        if ([429, 500, 502, 503, 504].includes(r.status)) { await sleep(600); continue; }
        break;
      }
    }
  }
  return json({ error: "gemini", status: lastErr?.status ?? 0, detail: lastErr?.detail ?? null }, 502);
});
