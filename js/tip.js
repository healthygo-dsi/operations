/* Dashboard: (1) tooltip gelap pengganti kotak putih bawaan browser (atribut title / <title> SVG), hilang saat kursor pergi;
 * (2) tabel: judul kolom tetap terlihat saat digulir, dan tabel panjang dibagi per halaman. */
(function () {
  if (window.__hgTipInit) return; window.__hgTipInit = true;   // cegah pemasangan ganda (tooltip dobel)
  const VIEWS = ["home", "dashboard", "b_dashboard"], PG = 25;
  let tip = null;
  const strip = root => {
    root.querySelectorAll("svg title").forEach(t => { const p = t.parentNode; if (p && !p.dataset.tip) p.dataset.tip = t.textContent; t.remove(); });
    root.querySelectorAll("[title]").forEach(el => { if (el.closest("button,a,input,select,textarea,label,.hd-mapctl")) return; el.dataset.tip = el.getAttribute("title"); el.removeAttribute("title"); });
  };
  // halaman tabel (bukan tabel yang sudah punya halaman sendiri)
  window.dashPager = (key, page, pages, total) => pages <= 1 ? "" : `<div class="dpg" data-dpg="${key}"><button type="button" class="btn" data-dpgo="-1"${page <= 0 ? " disabled" : ""}>‹ Sebelumnya</button>
    <span>Halaman ${page + 1} dari ${pages} · ${(+total).toLocaleString("id-ID")} baris</span><button type="button" class="btn" data-dpgo="1"${page >= pages - 1 ? " disabled" : ""}>Berikutnya ›</button></div>`;
  function pageTables(v) {
    S.tpg = S.tpg || {};
    v.querySelectorAll(".tw > table").forEach((tb, i) => {
      if (tb.classList.contains("pp-det") || tb.closest(".modal")) return;
      const body = tb.tBodies[0]; if (!body) return;
      const rows = [...body.rows].filter(r => !r.classList.contains("tot"));
      if (rows.length <= PG) return;
      const sec = tb.closest("section"), h = sec && sec.querySelector("h2"), key = "t:" + S.view + ":" + (h ? h.textContent.trim() : i);
      const pages = Math.ceil(rows.length / PG), pg = Math.min(Math.max(S.tpg[key] || 0, 0), pages - 1); S.tpg[key] = pg;
      rows.forEach((r, k) => { r.hidden = k < pg * PG || k >= pg * PG + PG; });
      const w = tb.parentNode; w.insertAdjacentHTML("afterend", dashPager(key, pg, pages, rows.length));
    });
  }
  function post() {
    if (!VIEWS.includes(S.view)) return;
    const v = document.getElementById("view"); if (!v) return;
    strip(v); pageTables(v);
  }
  const _r = render;
  render = function () { _r.apply(this, arguments); try { post(); } catch { /* abaikan */ } };
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-dpgo]"); if (!b) return;
    const key = b.closest(".dpg").dataset.dpg; S.tpg = S.tpg || {}; S.tpg[key] = (S.tpg[key] || 0) + (+b.dataset.dpgo);
    const sec = b.closest("section"); render();
    if (sec && sec.id) { const n = document.getElementById(sec.id); if (n) n.scrollIntoView({ block: "nearest" }); }
  });
  function hide() { document.querySelectorAll(".hd-tipg").forEach(x => { x.hidden = true; }); }
  // jaga-jaga: elemen yang baru muncul tanpa render penuh dibersihkan saat pertama kali disentuh kursor
  document.addEventListener("mouseover", e => {
    if (!VIEWS.includes(S.view) || !e.target.closest || !e.target.closest("#view")) return;
    const t = e.target; if (t.querySelector && (t.querySelector("title") || t.hasAttribute("title"))) strip(t.closest("svg") || t.parentNode || t);
    const a = t.closest("[title]"); if (a && !a.closest("button,a,input,select,textarea,label,.hd-mapctl")) { a.dataset.tip = a.getAttribute("title"); a.removeAttribute("title"); }
  }, true);
  document.addEventListener("mousemove", e => {
    const el = e.target.closest && e.target.closest("#view [data-tip]");
    if (!el || el.closest(".hd-pin")) return hide();
    if (!tip || !tip.isConnected) { tip = document.getElementById("hdTipG"); if (!tip) { tip = document.createElement("div"); tip.id = "hdTipG"; tip.className = "hd-tip hd-tipg"; document.body.appendChild(tip); } }
    document.querySelectorAll(".hd-tipg").forEach(x => { if (x !== tip) x.remove(); });
    const mt = document.getElementById("hdTip"); if (mt) mt.hidden = true;
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(e.clientX + 14, window.innerWidth - w - 8) + "px";
    tip.style.top = (e.clientY + 16 + h > window.innerHeight ? e.clientY - h - 10 : e.clientY + 16) + "px";
  });
  document.addEventListener("mouseleave", hide);
  document.addEventListener("scroll", hide, true);
  window.addEventListener("blur", hide);
})();
