"use strict";
/* ÍRIS · Inicialização. */

/* ---------- inicialização ---------- */
route();
renderTimers();
setInterval(() => { if (current === "inicio") renderHome(); }, 60000);
(async () => {
  sizeCore();
  if (!window.claude || !window.claude.use) { local.load(); finLocal.load(); loaded = true; calState = "error"; calMsg = "A agenda aparece quando a página é aberta no claude.ai."; mailState = "error"; mailMsg = "Os e-mails aparecem quando a página é aberta no claude.ai."; renderInbox(); renderView(); return; }
  const fallback = setTimeout(() => { if (!loaded) { local.load(); finLocal.load(); loaded = true; renderView(); } }, 10000);
  const [db, u, s, m] = await Promise.all([claude.use("db"), claude.use("user"), claude.use("sample"), claude.use("mcp")]);
  sample = s; mcp = m;

  let uid = null; if (u) { try { uid = await u.id(); } catch {} }
  if (db && uid) {
    const base = "data/users/" + uid + "/iris";
    col = db.collection(base + "/items"); finCol = db.collection(base + "/fintx"); finMeta = db.collection(base + "/fin");
    let migrated = false, itemMigrationRunning = false;
    col.onSnapshot(async snap => { clearTimeout(fallback); items = snap.docs.map(d => ({ id:d.id, ...d.data() })); loaded = true;
      if (!migrated && !itemMigrationRunning && !store.get("iris.migrated", false)) {
        const old = store.get("iris.items", []);
        if (Array.isArray(old) && old.length) {
          itemMigrationRunning = true;
          const imported = new Set(snap.docs.map(d => String(d.data().legacyId || "")));
          let failed = false, count = 0;
          for (const it of old) {
            if (!it || !it.id || imported.has(String(it.id))) continue;
            const { id, ...body } = it;
            try { await col.doc().set(Object.assign({}, body, { legacyId:String(id) })); imported.add(String(id)); count++; }
            catch { failed = true; break; }
          }
          if (!failed) { migrated = true; store.set("iris.migrated", true); if (count) toast("Suas listas antigas foram sincronizadas."); }
          else toast("Parte das listas antigas não foi sincronizada. A cópia original continua neste navegador.");
          itemMigrationRunning = false;
        } else migrated = true;
      }
      renderAll(); },
      () => { clearTimeout(fallback); col = null; local.load(); loaded = true; toast("Suas listas estão sendo guardadas só neste navegador por enquanto."); renderAll(); });
    finCol.onSnapshot(snap => { fintx = snap.docs.map(d => ({ id:d.id, ...d.data() })); migrateFinLocalTransactions(); renderFinIfOpen(); }, () => { finCol = null; finMeta = null; finLocal.load(); renderFinIfOpen(); });
    const finMetaMigrationInFlight = new Set(), finMetaMigrationAttempts = new Map();
    async function migrateLegacyFinMeta(key, value, successMessage, errorMessage) {
      if (finMetaMigrationInFlight.has(key)) return;
      finMetaMigrationInFlight.add(key);
      try {
        const ref = finMeta.doc(key);
        let created = false;
        if (db && typeof db.runTransaction === "function") {
          created = await db.runTransaction(async tx => {
            const current = await tx.get(ref);
            if (current.exists) return false;
            tx.set(ref, value);
            return true;
          });
        } else {
          const current = await ref.get();
          if (current.exists) return;
          await ref.set(value);
          created = true;
        }
        if (created && successMessage) toast(successMessage);
      } catch {
        toast(errorMessage);
        const attempts = (finMetaMigrationAttempts.get(key) || 0) + 1;
        finMetaMigrationAttempts.set(key, attempts);
        if (attempts < 3) setTimeout(() => {
          if (finMeta && !document.hidden) migrateLegacyFinMeta(key, value, successMessage, errorMessage);
        }, 5000);
      } finally { finMetaMigrationInFlight.delete(key); }
    }
    const migrateLegacyMeta = async remoteKeys => {
      const localCfg = store.get("iris.fincfg", null);
      if (!remoteKeys.has("cfg") && localCfg && typeof localCfg === "object" && Object.keys(localCfg).length) {
        await migrateLegacyFinMeta("cfg", localCfg, "Seu planejamento financeiro deste navegador foi sincronizado.", "Não consegui sincronizar o planejamento antigo. A cópia local foi preservada.");
      }
      const localAnalyses = store.get("iris.finan", {});
      if (localAnalyses && typeof localAnalyses === "object") {
        for (const [month, analysis] of Object.entries(localAnalyses)) {
          const key = "an-" + month;
          if (!remoteKeys.has(key) && analysis && typeof analysis === "object") {
            await migrateLegacyFinMeta(key, analysis, "", "Uma análise financeira antiga não foi sincronizada; ela continua neste navegador.");
          }
        }
      }
    };
    finMeta.onSnapshot(snap => {
      const remoteKeys = new Set(snap.docs.map(d => d.id));
      const hasRemoteMoto = remoteKeys.has("moto");
      for (const d of snap.docs) { if (d.id === "cfg") fincfg = Object.assign({ income:0, savingsPct:10, reserve:0, reserveGoalMonths:6, budgets:{}, cards:[], fixed:[] }, d.data()); else if (d.id === "prefs") { prefs = Object.assign({}, prefs, d.data()); store.set("iris.prefs", prefs); applyName(); } else if (d.id === "chat") { try { chatRemote(d.data()); } catch {} } else if (d.id === "moto") { try { motoRemote(d.data()); } catch {} } else if (d.id.startsWith("an-")) finAn = Object.assign({}, finAn, { [d.id.slice(3)]: d.data() }); }
      migrateLegacyMeta(remoteKeys);
      if (!hasRemoteMoto && !finMetaMigrationInFlight.has("moto")) {
        try {
          const rawMoto = localStorage.getItem("iris.moto");
          const oldMoto = rawMoto ? JSON.parse(rawMoto) : null;
          const hasLocalMoto = oldMoto && typeof oldMoto === "object" && ((+oldMoto.km || 0) > 0 || (+oldMoto.oilKm || 0) > 0 || !!oldMoto.licenca || (Array.isArray(oldMoto.fuel) && oldMoto.fuel.length > 0));
          if (hasLocalMoto) migrateLegacyFinMeta("moto", oldMoto, "Dados da sua moto recuperados deste navegador e sincronizados.", "Não consegui sincronizar os dados da moto. Eles continuam preservados neste navegador.");
        } catch { toast("Não consegui ler os dados locais da moto. Eles não foram apagados."); }
      }
      renderFinIfOpen();
    }, () => {});
  } else { clearTimeout(fallback); local.load(); finLocal.load(); loaded = true; }

  if (mcp) { watchCal(); watchMail(); } else if (window.irisSb) { loadIcs(); setInterval(() => { if (!document.hidden) loadIcs(); }, 10*60*1000); mailState = "error"; mailNeedsLink = true; mailMsg = "Ligue o Gmail para ver aqui os e-mails importantes."; renderInbox(); if (store.get("iris.g_gmail", false)) setTimeout(() => loadGmail(false), 1500); setInterval(() => { if (!document.hidden && store.get("iris.g_gmail", false)) loadGmail(false); }, 10*60*1000); } else { calState = "error"; calMsg = "A agenda aparece quando a página é aberta no claude.ai."; mailState = "error"; mailMsg = "Os e-mails aparecem quando a página é aberta no claude.ai."; renderInbox(); }
  if (window.irisCasaRead) setTimeout(() => loadCasa(), 2500); else { casaState = "error"; casaMsg = casaErr("casa_indisponivel"); }
  if (!mcp && window.irisSb) { if (gLoad()) loadGmail(false); setTimeout(resumeGoogle, 600); }
  refreshApprovalsBadge(); refreshEntradaBadge(); setInterval(() => { if (!document.hidden) { refreshApprovalsBadge(); refreshEntradaBadge(); } }, 5*60*1000);
  hello(); renderView();
})();
