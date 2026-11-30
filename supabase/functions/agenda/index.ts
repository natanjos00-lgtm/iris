/* Cópia versionada da função ativa no Supabase (versão 3) para auditoria e reprodutibilidade. Não publicar sem validação explícita. */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const SP = "America/Sao_Paulo";
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const svcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")!).default; } catch { return ""; } })();

/* ---------- fuso horário ---------- */
function partsIn(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = +p.value;
  return o;
}
function offsetMs(ms: number, tz: string) { const p = partsIn(ms, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; }
function wallToUtc(wall: number, tz: string) { let u = wall - offsetMs(wall, tz); u = wall - offsetMs(u, tz); return u; }
function safeTz(tz?: string) { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return tz!; } catch { return SP; } }
const pad = (n: number) => String(n).padStart(2, "0");
function spDay(ms: number) { const p = partsIn(ms, SP); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; }
function spTime(ms: number) { const p = partsIn(ms, SP); return `${pad(p.hour)}:${pad(p.minute)}`; }

/* ---------- ICS ---------- */
type Prop = { name: string; params: Record<string, string>; value: string };
function parseLine(l: string): Prop | null {
  const i = l.indexOf(":"); if (i < 0) return null;
  const [name, ...ps] = l.slice(0, i).split(";"); const params: Record<string, string> = {};
  for (const p of ps) { const [k, v] = p.split("="); if (k) params[k.toUpperCase()] = (v ?? "").replace(/"/g, ""); }
  return { name: name.toUpperCase(), params, value: l.slice(i + 1) };
}
const unescapeTxt = (s: string) => s.replace(/\\n/gi, " ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");

function parseDate(p: Prop) {
  const v = p.value.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const allDay = !m[4];
  const wallParts = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  if (allDay) return { wall: wallParts, tz: SP, allDay: true };
  if (m[7]) { const p2 = partsIn(wallParts, SP); return { wall: Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, 0), tz: SP, allDay: false }; }
  return { wall: wallParts, tz: safeTz(p.params.TZID), allDay: false };
}

type Ev = { uid: string; start: number; end: number | null; tz: string; allDay: boolean; title: string; location: string; rrule: Record<string, string> | null; exdates: Set<number>; recId: number | null };

function parseEvents(ics: string): Ev[] {
  const lines = ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const evs: Ev[] = []; let cur: Prop[] | null = null;
  for (const l of lines) {
    if (l === "BEGIN:VEVENT") cur = [];
    else if (l === "END:VEVENT" && cur) {
      const g = (n: string) => cur!.find((p) => p.name === n);
      const ds = g("DTSTART"); const d = ds && parseDate(ds); if (d) {
        const de = g("DTEND"); const dd = de && parseDate(de);
        const rr = g("RRULE"); const rule: Record<string, string> | null = rr ? Object.fromEntries(rr.value.split(";").map((x) => x.split("=") as [string, string])) : null;
        const ex = new Set<number>(); for (const p of cur.filter((p) => p.name === "EXDATE")) for (const v of p.value.split(",")) { const e = parseDate({ ...p, value: v }); if (e) ex.add(e.wall); }
        const rid = g("RECURRENCE-ID"); const rd = rid && parseDate(rid);
        evs.push({ uid: g("UID")?.value ?? "", start: d.wall, end: dd ? dd.wall : null, tz: d.tz, allDay: d.allDay, title: unescapeTxt(g("SUMMARY")?.value ?? "(sem título)"), location: unescapeTxt(g("LOCATION")?.value ?? ""), rrule: rule, exdates: ex, recId: rd ? rd.wall : null });
      }
      cur = null;
    } else if (cur) { const p = parseLine(l); if (p) cur.push(p); }
  }
  return evs;
}

function occurrences(e: Ev, fromMs: number, toMs: number): number[] {
  const inWin = (wall: number) => { const u = e.allDay ? wall : wallToUtc(wall, e.tz); return u >= fromMs - 86400000 && u <= toMs; };
  if (!e.rrule) return inWin(e.start) ? [e.start] : [];
  const r = e.rrule; const freq = r.FREQ; const iv = Math.max(1, +(r.INTERVAL ?? 1)); const count = r.COUNT ? +r.COUNT : Infinity;
  let until = Infinity; if (r.UNTIL) { const u = parseDate({ name: "UNTIL", params: {}, value: r.UNTIL }); if (u) until = u.wall + (u.allDay ? 86400000 : 0); }
  const out: number[] = []; let n = 0;
  const s = new Date(e.start); const tod = e.start % 86400000;
  const byday = r.BYDAY ? r.BYDAY.split(",").map((x) => DAYS.indexOf(x.slice(-2))).filter((x) => x >= 0) : null;
  const push = (wall: number) => { if (wall < e.start || wall > until || n >= count) return false; n++; if (!e.exdates.has(wall) && inWin(wall)) out.push(wall); return true; };
  for (let i = 0; i < 6000; i++) {
    if (n >= count) break;
    let any = false;
    if (freq === "DAILY") { any = push(e.start + i * iv * 86400000); if (e.start + i * iv * 86400000 > toMs + 3 * 86400000) break; }
    else if (freq === "WEEKLY") {
      const weekStart = e.start - tod - s.getUTCDay() * 86400000 + i * iv * 7 * 86400000;
      const days = byday ?? [s.getUTCDay()];
      for (const d of [...days].sort((a, b) => a - b)) { if (push(weekStart + d * 86400000 + tod)) any = true; }
      if (weekStart > toMs + 8 * 86400000) break;
    } else if (freq === "MONTHLY") {
      const dt = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + i * iv, s.getUTCDate())); const w = dt.getTime() + tod;
      if (dt.getUTCDate() === s.getUTCDate()) any = push(w);
      if (w > toMs + 40 * 86400000) break;
    } else if (freq === "YEARLY") {
      const dt = new Date(Date.UTC(s.getUTCFullYear() + i * iv, s.getUTCMonth(), s.getUTCDate())); any = push(dt.getTime() + tod);
      if (dt.getTime() > toMs + 400 * 86400000) break;
    } else break;
    void any;
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let row: any = null;
  const cronH = req.headers.get("x-cron-secret");
  if (cronH) {
    // chamada interna (avisos automáticos): confere o segredo guardado no banco
    const svc = createClient(Deno.env.get("SUPABASE_URL")!, svcKey);
    const { data: c, error: cfgError } = await svc.from("push_cfg").select("value").eq("key", "cron_secret").maybeSingle();
    if (cfgError) return json({ error: "config_unavailable" }, 500);
    if (!c || c.value !== cronH) return json({ error: "forbidden" }, 403);
    const body = await req.json().catch(() => ({}));
    if (!body.user_id) return json({ error: "bad_request" }, 400);
    const r = await svc.from("fin").select("data").eq("user_id", body.user_id).eq("key", "agenda").maybeSingle();
    if (r.error) return json({ error: "agenda_unavailable" }, 500);
    row = r.data;
  } else {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: u } = await sb.auth.getUser();
    if (!u.user) return json({ error: "forbidden" }, 403);
    const r = await sb.from("fin").select("data").eq("key", "agenda").maybeSingle();
    if (r.error) return json({ error: "agenda_unavailable" }, 500);
    row = r.data;
  }
  const link = String(row?.data?.ics ?? "").trim();
  if (!link) return json({ error: "no_ics" });
  let host = ""; try { const uu = new URL(link); if (uu.protocol !== "https:") throw 0; host = uu.hostname; } catch { return json({ error: "bad_ics" }); }
  if (!/(^|\.)(google\.com|outlook\.live\.com|office365\.com|outlook\.office365\.com|icloud\.com)$/.test(host)) return json({ error: "bad_host" });

  const r = await fetch(link, { headers: { Accept: "text/calendar" }, redirect: "manual" });
  if (!r.ok) return json({ error: "fetch", status: r.status });
  const declaredLength = Number(r.headers.get("content-length") ?? 0);
  if (declaredLength > 2 * 1024 * 1024) return json({ error: "ics_too_large" }, 413);
  const ics = await r.text();
  if (ics.length > 2 * 1024 * 1024) return json({ error: "ics_too_large" }, 413);
  if (!ics.includes("BEGIN:VCALENDAR")) return json({ error: "not_ics" });

  const now = Date.now(); const today = spDay(now); const fromMs = now - 86400000; const toMs = now + 9 * 86400000;
  const limit = spDay(now + 8 * 86400000);
  const all = parseEvents(ics);
  const overridden = new Set(all.filter((e) => e.recId !== null).map((e) => `${e.uid}|${e.recId}`));
  const events: any[] = [];
  for (const e of all) {
    for (const wall of occurrences(e, fromMs, toMs)) {
      if (e.recId === null && overridden.has(`${e.uid}|${wall}`)) continue;
      const startUtc = e.allDay ? wall : wallToUtc(wall, e.tz);
      const day = e.allDay ? new Date(wall).toISOString().slice(0, 10) : spDay(startUtc);
      if (day < today || day > limit) continue;
      let endIso = ""; if (e.end !== null) { const dur = e.end - e.start; endIso = new Date((e.allDay ? wall : startUtc) + dur).toISOString(); }
      events.push({ title: e.title, day, time: e.allDay ? "" : spTime(startUtc), allDay: e.allDay, end: endIso, location: e.location });
    }
  }
  events.sort((a, b) => (a.day + (a.time || "00:00")) < (b.day + (b.time || "00:00")) ? -1 : 1);
  return json({ events: events.slice(0, 60) });
});
