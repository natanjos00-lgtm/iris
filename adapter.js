/* Adaptador: faz o Supabase responder com a mesma interface que a ÍRIS já usa
   (claude.use("db"|"user"|"sample"|"mcp")). Assim o código do app não muda. */
(function () {
  const cfg = window.IRIS_CONFIG;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  window.irisSb = sb;

  /* ---------- login por link no e-mail (gratuito) ---------- */
  function loginScreen() {
    return new Promise(resolve => {
      const st = document.createElement("style");
      st.textContent = `
        .lg{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;color:#f5e9d7;font-family:"Figtree",system-ui,sans-serif;
          background:radial-gradient(55% 45% at 50% 40%,rgba(255,150,60,.18),transparent 70%),radial-gradient(30% 30% at 8% 6%,rgba(255,190,110,.14),transparent 70%),linear-gradient(180deg,#120d09,#1c140e 60%,#140e0a)}
        .lg form{width:100%;max-width:340px;display:grid;gap:14px;justify-items:center;text-align:center}
        .lg .orb{width:120px;height:120px;border-radius:50%;position:relative;margin-bottom:6px;background:radial-gradient(circle,rgba(44,28,15,.95) 40%,rgba(224,150,70,.22) 75%,transparent 76%)}
        .lg .orb::before,.lg .orb::after{content:"";position:absolute;inset:6px;border-radius:50%;border:2px solid transparent;border-top-color:#f0b05f;border-right-color:rgba(240,176,95,.35);animation:lgspin 7s linear infinite}
        .lg .orb::after{inset:20px;border-top-color:rgba(255,214,160,.8);border-right-color:transparent;border-left-color:rgba(240,176,95,.5);animation-duration:11s;animation-direction:reverse}
        @keyframes lgspin{to{transform:rotate(360deg)}}
        .lg h1{font-family:"Cormorant Garamond",Georgia,serif;font-weight:500;font-size:44px;letter-spacing:.14em;margin:0;line-height:1}
        .lg p{margin:0;color:#d3c0a7;font-size:14.5px;line-height:1.5}
        .lg input{width:100%;box-sizing:border-box;padding:13px 16px;border:1px solid rgba(224,164,88,.45);border-radius:999px;font-size:16px;background:rgba(30,22,15,.8);color:#f5e9d7;outline:none;text-align:center}
        .lg input::placeholder{color:#b39d85}
        .lg input:focus{border-color:#e0a458;box-shadow:0 0 18px rgba(224,140,60,.2)}
        .lg button{width:100%;padding:13px;border:0;border-radius:999px;background:#e0a458;color:#1d130b;font-size:16px;font-weight:500;cursor:pointer}
        .lg button.g{background:#f5e9d7;color:#2a1d12;display:flex;align-items:center;justify-content:center;gap:10px}
        .lg button.e{background:transparent;color:#e6b57c;box-shadow:inset 0 0 0 1px rgba(224,164,88,.5)}
        .lg .or{color:#b39d85;font-size:12.5px;letter-spacing:.1em;text-transform:uppercase}
        .lg .m{min-height:1.3em;font-size:13.5px;color:#e6b57c}`;
      document.head.appendChild(st);
      const box = document.createElement("div"); box.className = "lg";
      box.innerHTML = '<form><div class="orb" aria-hidden="true"></div><h1>ÍRIS</h1><p>Digite seu e-mail. Você recebe um link para entrar, sem senha.</p><button type="button" class="g" id="lgGoogle"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.5-4.1 7-10.2 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Entrar com Google</button><div class="or">ou</div><input type="email" required placeholder="seu@email.com" autocomplete="email" inputmode="email"><button class="e">Enviar link por e-mail</button><p class="m" aria-live="polite"></p></form>';
      document.body.appendChild(box);
      const f = box.querySelector("form"), m = box.querySelector(".m");
      box.querySelector("#lgGoogle").onclick = async () => {
        m.textContent = "Abrindo o Google…";
        const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
        if (error) m.textContent = "Não consegui abrir o Google. Use o e-mail por enquanto.";
      };
      f.onsubmit = async e => {
        e.preventDefault(); m.textContent = "Enviando…";
        const { error } = await sb.auth.signInWithOtp({ email: f.querySelector("input").value.trim(), options: { emailRedirectTo: location.origin + location.pathname } });
        m.textContent = error ? "Não consegui enviar. Confira o e-mail e tente de novo." : "Link enviado. Abra o e-mail neste aparelho.";
      };
      sb.auth.onAuthStateChange((_ev, session) => { if (session) { box.remove(); st.remove(); resolve(session.user.id); } });
    });
  }
  const userId = (async () => {
    const { data } = await sb.auth.getSession();
    return data.session ? data.session.user.id : loginScreen();
  })();

  /* ---------- mapeamento documento <-> linha ---------- */
  const SPECS = {
    items: { table: "items",
      toRow: { id:"id", area:"area", kind:"kind", title:"title", date:"date", focus:"focus", done:"done", doneAt:"done_at", steps:"steps", doneDates:"done_dates", createdAt:"created_at" } },
    fintx: { table: "fintx",
      toRow: { id:"id", type:"type", amount:"amount", desc:"descr", cat:"cat", method:"method", card:"card", date:"date", month:"month", fixedId:"fixed_id", inst:"inst", createdAt:"created_at" } }
  };
  const uuid = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function") throw new Error("gerador criptográfico indisponível");
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
  };
  const isUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

  function docToRow(spec, doc) {
    const row = {}, extra = {};
    for (const [k, v] of Object.entries(doc)) {
      if (k === "id") continue;
      if (spec.toRow[k]) row[spec.toRow[k]] = v === undefined ? null : v; else extra[k] = v;
    }
    row.extra = extra; return row;
  }
  function rowToDoc(spec, row) {
    const doc = { id: row.id };
    for (const [k, col] of Object.entries(spec.toRow)) if (k !== "id" && row[col] !== null && row[col] !== undefined) doc[k] = col === "amount" ? Number(row[col]) : row[col];
    return Object.assign(doc, row.extra || {});
  }

  /* ---------- coleção estilo Firestore ---------- */
  function collection(path) {
    const name = path.split("/").pop();
    const listeners = new Set();
    const notify = async () => { for (const l of listeners) await l.run(); };
    const snapOf = docs => ({ docs: docs.map(d => ({ id: d.id, data: () => d.data })), empty: !docs.length });

    async function fetchAll() {
      const uid = await userId;
      if (name === "fin") {
        const { data, error } = await sb.from("fin").select("key,data").eq("user_id", uid);
        if (error) throw error; return data.map(r => ({ id: r.key, data: r.data }));
      }
      const spec = SPECS[name];
      const { data, error } = await sb.from(spec.table).select("*").eq("user_id", uid);
      if (error) throw error;
      return data.map(r => { const d = rowToDoc(spec, r); const { id, ...rest } = d; return { id, data: rest }; });
    }

    function doc(id) {
      const key = id || uuid();
      return {
        id: key,
        async set(body) {
          const uid = await userId;
          if (name === "fin") { const { error } = await sb.from("fin").upsert({ user_id: uid, key, data: body, updated_at: new Date().toISOString() }); if (error) throw error; }
          else { const spec = SPECS[name]; const row = docToRow(spec, body); row.id = isUuid(key) ? key : uuid(); row.user_id = uid; const { error } = await sb.from(spec.table).upsert(row); if (error) throw error; }
          await notify();
        },
        async update(patch) {
          const uid = await userId;
          if (name === "fin") {
            const cur = await sb.from("fin").select("data").eq("user_id", uid).eq("key", key).maybeSingle();
            if (cur.error) throw cur.error;
            if (!cur.data) throw new Error("registro financeiro não encontrado");
            const { data, error } = await sb.from("fin")
              .update({ data:Object.assign({}, cur.data.data, patch), updated_at:new Date().toISOString() })
              .eq("user_id", uid).eq("key", key).select("key").maybeSingle();
            if (error) throw error;
            if (!data) throw new Error("registro financeiro não encontrado para atualização");
          } else {
            const spec = SPECS[name]; const row = {}; const extra = {};
            for (const [k, v] of Object.entries(patch)) { if (k === "id") continue; if (spec.toRow[k]) row[spec.toRow[k]] = v === undefined ? null : v; else extra[k] = v; }
            if (Object.keys(extra).length) {
              const cur = await sb.from(spec.table).select("extra").eq("user_id", uid).eq("id", key).maybeSingle();
              if (cur.error) throw cur.error;
              if (!cur.data) throw new Error("registro não encontrado");
              row.extra = Object.assign({}, cur.data.extra, extra);
            }
            const { data, error } = await sb.from(spec.table).update(row)
              .eq("user_id", uid).eq("id", key).select("id").maybeSingle();
            if (error) throw error;
            if (!data) throw new Error("registro não encontrado para atualização");
          }
          await notify();
        },
        async delete() {
          const uid = await userId;
          const q = name === "fin" ? sb.from("fin").delete().eq("user_id", uid).eq("key", key) : sb.from(SPECS[name].table).delete().eq("user_id", uid).eq("id", key);
          const { error } = await q; if (error) throw error; await notify();
        }
      };
    }

    function onSnapshot(ok, fail) {
      const l = { async run() { try { ok(snapOf(await fetchAll())); } catch (e) { if (fail) fail(e); } } };
      listeners.add(l); l.run();
      let channel = null, connecting = false, active = true, retryTimer = null;
      async function connectRealtime() {
        if (!active || channel || connecting) return;
        connecting = true;
        try {
          const uid = await userId;
          if (!active) return;
          const ch = sb.channel("iris-" + name + "-" + uid + "-" + uuid());
          channel = ch;
          ch.on("postgres_changes", { event:"*", schema:"public", table:name, filter:"user_id=eq." + uid }, () => {
            if (active) l.run();
          }).subscribe(status => {
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
              if (channel === ch) channel = null;
              /* Remove o canal encerrado antes de tentar novamente, evitando
                 acumular inscrições zumbis após quedas repetidas de conexão. */
              try { Promise.resolve(sb.removeChannel(ch)).catch(() => {}); } catch {}
              if (active && !document.hidden && retryTimer === null) {
                retryTimer = setTimeout(() => { retryTimer = null; connectRealtime(); }, 3000);
              }
            }
          });
        } catch {
          channel = null;
          if (active && !document.hidden && retryTimer === null) {
            retryTimer = setTimeout(() => { retryTimer = null; connectRealtime(); }, 3000);
          }
        } finally { connecting = false; }
      }
      const onVisible = () => {
        if (!document.hidden) { l.run(); connectRealtime(); }
      };
      document.addEventListener("visibilitychange", onVisible);
      connectRealtime();
      return () => {
        active = false; listeners.delete(l);
        document.removeEventListener("visibilitychange", onVisible);
        if (retryTimer !== null) clearTimeout(retryTimer);
        if (channel) { sb.removeChannel(channel); channel = null; }
      };
    }
    return { doc, onSnapshot };
  }

  /* ---------- IA (Gemini, via função "chat" no Supabase; a chave fica lá, nunca aqui) ---------- */
  async function callFn(name, body) {
    await userId;
    const { data, error } = await sb.functions.invoke(name, { body });
    if (error) {
      let detail = "";
      try { const st = error.context && error.context.status; const t = await error.context.text(); try { const j = JSON.parse(t); detail = j.detail || j.error || t; } catch { detail = t; } if (st) detail = "HTTP " + st + (detail ? ": " + detail : ""); } catch {}
      if (!detail) detail = String(error.message || "sem resposta do servidor");
      throw { code: "fn_error", detail };
    }
    return data;
  }
  const blobToB64 = b => new Promise(res => { const r = new FileReader(); r.onload = () => res({ mime: b.type || "image/jpeg", data: String(r.result).split(",")[1] }); r.readAsDataURL(b); });
  /* converte as ferramentas da ÍRIS para o formato do Gemini */
  const TYPES = { object: "OBJECT", string: "STRING", number: "NUMBER", integer: "INTEGER", boolean: "BOOLEAN", array: "ARRAY" };
  const cleanSchema = s => { if (!s || typeof s !== "object") return s; const o = {};
    if (s.type) o.type = TYPES[s.type] || String(s.type).toUpperCase(); if (s.description) o.description = s.description; if (s.enum) o.enum = s.enum; if (s.required) o.required = s.required;
    if (s.properties) { o.properties = {}; for (const [k, v] of Object.entries(s.properties)) o.properties[k] = cleanSchema(v); }
    if (s.items) o.items = cleanSchema(s.items); return o; };
  const declsOf = tools => tools.map(t => { const d = { name: t.name, description: t.description }; if (t.inputSchema && t.inputSchema.properties && Object.keys(t.inputSchema.properties).length) d.parameters = cleanSchema(t.inputSchema); return d; });
  const toContents = messages => { if (typeof messages === "string") messages = [{ role: "user", content: messages }]; const out = []; for (const m of messages) { if (!m || typeof m.content !== "string" || !m.content.trim()) continue;
    const role = m.role === "assistant" ? "model" : "user"; const last = out[out.length - 1];
    if (last && last.role === role && !last.parts.some(p => !p.text)) last.parts.push({ text: m.content }); else out.push({ role, parts: [{ text: m.content }] }); } return out; };

  /* Toda chamada à IA passa pela privacidade: CPF, cartões e valores saem como marcadores e voltam reais só na tela. */
  const priv = () => (window.irisPrivacy ? window.irisPrivacy.session() : { maskContents: c => c, maskDeep: v => v, unmask: t => t, unmaskDeep: v => v, mask: t => t });
  const sample = async (messages, opts = {}) => {
    /* A proteção de dados é obrigatória mesmo em conversas sem ferramentas:
       se o módulo de privacidade falhar, não enviar conteúdo sem mascaramento. */
    if (!window.irisPrivacy) {
      throw { code: "privacy_unavailable", message: "A proteção de privacidade não está disponível. Nenhum conteúdo foi enviado." };
    }
    const P = priv();
    const tools = Array.isArray(opts.tools) && opts.tools.length ? opts.tools : null;
    /* Segurança fail-closed: nunca executar ferramentas se o módulo de permissões
       não estiver disponível. O script é carregado antes do adaptador no index.html;
       esta verificação protege contra falha parcial de carregamento. */
    if (tools && !window.irisPermissions) {
      throw { code: "permissions_unavailable", message: "O sistema de permissões não está disponível. Nenhuma ação foi executada." };
    }
    const G = tools ? window.irisPermissions.session(opts.origin) : null;
    const contents = P.maskContents(toContents(messages));
    for (let step = 0; step < 7; step++) {
      if (opts.signal && opts.signal.aborted) throw { code: "cancelled" };
      const d = await callFn("chat", { contents, tools: tools ? [{ functionDeclarations: declsOf(tools) }] : undefined });
      if (tools && d.functionCalls && d.functionCalls.length) {
        contents.push(d.modelContent);
        const parts = [];
        for (const fc of d.functionCalls) {
          const t = tools.find(x => x.name === fc.name); let resp;
          try {
            const args = P.unmaskDeep(fc.args || {});
            if (!t) throw new Error("ferramenta desconhecida; ação bloqueada");
            if (!G || !window.irisPermissions) throw new Error("sistema de permissões indisponível; ação bloqueada");
            const r = await window.irisPermissions.run(t, args, G, { signal: opts.signal });
            resp = { result: r === undefined ? "ok" : r };
          }
          catch (e) { resp = { erro: String((e && e.message) || e || "falhou") }; }
          parts.push({ functionResponse: { name: fc.name, response: P.maskDeep(resp) } });
        }
        contents.push({ role: "user", parts });
        continue;
      }
      const text = P.unmask(d.text);
      if (opts.onText) opts.onText({ text, delta: text });
      return { text, truncated: !!d.truncated };
    }
    return { text: "Fiz o que consegui por aqui. Me diga se quer que eu continue.", truncated: false };
  };
  sample.limits = async () => ({ tools: true, images: { maxCount: 4, maxTotalBytes: 2097152, mediaTypes: ["image/png", "image/jpeg", "image/webp", "application/pdf"] } });
  sample.json = async (prompt, opts = {}) => {
    /* A geração estruturada também envia conteúdo à IA: não pode contornar a proteção. */
    if (!window.irisPrivacy) {
      throw { code: "privacy_unavailable", message: "A proteção de privacidade não está disponível. Nenhum conteúdo foi enviado." };
    }
    const files = Array.isArray(opts.images) ? opts.images : [];
    if (files.length > 4) throw { code: "too_many_images", message: "Envie no máximo 4 imagens por vez." };
    const allowed = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);
    let totalBytes = 0;
    for (const file of files) {
      if (!allowed.has(String(file.type || "").toLowerCase())) throw { code: "invalid_image_type", message: "Formato não permitido. Use PNG, JPEG, WebP ou PDF." };
      if (file.size > 2 * 1024 * 1024) throw { code: "image_too_large", message: "Cada arquivo deve ter no máximo 2 MB." };
      totalBytes += file.size;
    }
    /* Base64 aumenta o tamanho em ~33%; manter o total baixo evita 413 no servidor. */
    if (totalBytes > 2 * 1024 * 1024) throw { code: "images_too_large", message: "O conjunto de arquivos deve ter no máximo 2 MB." };
    const images = await Promise.all(files.map(blobToB64));
    const P = priv();
    const d = await callFn("chat", { messages: [{ role: "user", content: P.mask(prompt) }], json: true, images });
    let out; try { out = JSON.parse(d.text); } catch { const m = d.text.match(/[\[{][\s\S]*[\]}]/); if (m) out = JSON.parse(m[0]); else throw { code: "bad_json" }; }
    return P.unmaskDeep(out);
  };


  /* ---------- CASA: lê (só leitura) o enxoval do app House to Home ----------
     O House to Home mora no mesmo endereço (natanjos00-lgtm.github.io), então a ÍRIS reaproveita a entrada
     que você já fez lá (guardada neste aparelho). Ela nunca grava nada e não guarda senha nem chave secreta. */
  if (cfg.HOUSE_URL && cfg.HOUSE_KEY) {
    let hsb = null;
    window.irisCasaRead = async function () {
      if (!hsb) hsb = window.supabase.createClient(cfg.HOUSE_URL, cfg.HOUSE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
      let ses; try { ses = (await hsb.auth.getSession()).data.session; } catch { throw { code: "casa_rede" }; }
      if (!ses) throw { code: "casa_login" };
      let info; { const r = await hsb.rpc("household_info"); if (r.error) throw { code: /JWT|401|expired/i.test(String(r.error.message || r.error.code)) ? "casa_sessao" : "casa_rede" }; info = r.data; }
      if (!info || !info.household_id) throw { code: "casa_sem_casa" };
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const r = await hsb.from("records").select("coll,id,data").eq("household_id", info.household_id).eq("del", false).in("coll", ["items", "rooms", "pays", "_meta"]).order("coll").order("id").range(from, from + 999);
        if (r.error) throw { code: "casa_rede" };
        rows.push(...r.data); if (r.data.length < 1000) break;
      }
      /* só os campos que a ÍRIS usa; fotos viram apenas uma contagem */
      return rows.map(r => { const x = r.data || {}; let d;
        if (r.coll === "items") d = { name: x.name, area: x.area, kind: x.kind, cat: x.cat, roomId: x.roomId, planned: x.planned, contracted: x.contracted, status: x.status, qtyNeed: x.qtyNeed, qtyBought: x.qtyBought, store: x.store, buyDate: x.buyDate, returned: x.returned, researching: x.researching, payMethod: x.payMethod, payN: x.payN, end: x.end, deleted: x.deleted, fotos: Array.isArray(x.img) ? x.img.length : 0 };
        else if (r.coll === "rooms") d = { name: x.name, w: x.w, l: x.l, h: x.h };
        else if (r.coll === "pays") d = { itemId: x.itemId, amount: x.amount, paid: x.paid, date: x.date, kind: x.kind };
        else d = { budget: x.budget, casa: x.house && x.house.name };
        return { coll: r.coll, id: r.id, d }; });
    };
  }

  const caps = {
    db: { collection },
    user: { id: () => userId },
    sample,
    mcp: null // Gmail e Google Agenda por login do Google: o app lê a agenda por endereço secreto (função "agenda")
  };
  window.claude = { use: async name => caps[name] || null };
})();
