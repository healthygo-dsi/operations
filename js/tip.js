/* Tooltip grafik dashboard: ganti kotak putih bawaan browser (atribut title / <title> SVG) dengan tooltip gelap yang hilang saat kursor pergi. */
(function () {
  const VIEWS = ["home", "dashboard", "b_dashboard"];
  let tip = null;
  function conv() {
    if (!VIEWS.includes(S.view)) return;
    const v = document.getElementById("view"); if (!v) return;
    v.querySelectorAll("svg title").forEach(t => { const p = t.parentNode; if (p && !p.dataset.tip) { p.dataset.tip = t.textContent; if (!p.getAttribute("aria-label")) p.setAttribute("aria-label", t.textContent); } t.remove(); });
    v.querySelectorAll("[title]").forEach(el => { if (el.closest("button,a,input,select,textarea,label,.hd-mapctl")) return; el.dataset.tip = el.getAttribute("title"); el.removeAttribute("title"); });
  }
  const _r = render;
  render = function () { _r.apply(this, arguments); try { conv(); } catch { /* abaikan */ } };
  function hide() { if (tip) tip.hidden = true; }
  document.addEventListener("mousemove", e => {
    const el = e.target.closest && e.target.closest("#view [data-tip]");
    if (!el || el.closest(".hd-pin")) return hide();
    if (!tip) { tip = document.createElement("div"); tip.className = "hd-tip hd-tipg"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip); }
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(e.clientX + 14, window.innerWidth - w - 8) + "px";
    tip.style.top = (e.clientY + 16 + h > window.innerHeight ? e.clientY - h - 10 : e.clientY + 16) + "px";
  });
  document.addEventListener("mouseleave", hide);
  document.addEventListener("scroll", hide, true);
  window.addEventListener("blur", hide);
})();
