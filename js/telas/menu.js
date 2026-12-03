"use strict";
/* ÍRIS · menu enxuto: "Minha vida" e "ÍRIS" são grupos que abrem ao tocar.
   O grupo da tela atual abre sozinho; o número de pendências aparece no grupo fechado. */
(function(){
  const grupos = [...document.querySelectorAll("#nav .ngrp")];
  function sync(){
    const r = (location.hash || "#inicio").slice(1);
    for (const g of grupos) { if (g.querySelector(`a[data-r="${r}"]`)) g.open = true; }
    const n = [$("apN"), $("inN")].reduce((s, el) => s + (el && !el.hidden ? (parseInt(el.textContent, 10) || 0) : 0), 0);
    const gn = $("grpN"); if (gn) { gn.hidden = !n; gn.textContent = n ? String(n) : ""; }
  }
  addEventListener("hashchange", sync);
  for (const id of ["apN", "inN"]) { const el = $(id); if (el) new MutationObserver(sync).observe(el, { attributes:true, childList:true, characterData:true, subtree:true }); }
  sync();
})();
