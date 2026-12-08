/* HealthyGo – Main Dashboard bergaya layar monitoring: indikator, peta branch, grafik, status PO.
 * Dimuat SETELAH app.js, access.js, batch.js, wh.js. Menggantikan vHome dari app.js. */
"use strict";

/* ---- peta Indonesia sederhana (garis pantai kasar, proyeksi lon/lat lurus) ---- */
const MAP = { lon0: HG_MAP.L0, lon1: HG_MAP.L1, lat0: HG_MAP.A0, lat1: HG_MAP.A1, W: HG_MAP.W, H: HG_MAP.H };
const mx = lon => (lon - MAP.lon0) / (MAP.lon1 - MAP.lon0) * MAP.W;
const my = lat => (MAP.lat0 - lat) / (MAP.lat0 - MAP.lat1) * MAP.H;
// lokasi branch (lon, lat); dx/dy = geser label supaya tidak bertumpuk
const BRANCH_LOC = {
  "CK Kapuk": [106.75, -6.12, 14, -8], "CK Pamulang": [106.73, -6.34, 4, 22], "DC": [106.60, -6.18, -14, 6, 1],
  "Bandung": [107.61, -6.91, -6, 30, 1], "Banjar": [108.54, -7.37, -4, 24], "Semarang": [110.42, -6.97, 4, -12], "Yogyakarta": [110.37, -7.80, 4, 24],
  "Surabaya": [112.75, -7.25, 10, -10], "Bali": [115.22, -8.65, 4, 24], "Lombok": [116.12, -8.58, 10, -10], "Palembang": [104.75, -2.99, 10, -4],
  "Lampung": [105.26, -5.43, -12, 2, 1], "Pekanbaru": [101.45, 0.51, 10, -2], "Medan": [98.67, 3.59, 10, -2], "Batam": [104.03, 1.13, 10, -4],
  "Balikpapan": [116.83, -1.27, 10, 6], "Banjarmasin": [114.59, -3.32, 10, 6], "Samarinda": [117.15, -0.50, 10, -4], "Makassar": [119.43, -5.15, 10, 6]
};

/* ---- grafik SVG kecil ---- */
const C = { reg: "#1d7448", bulk: "#e8a33d", pay: "#2f6fb0", grid: "#dce5de", muted: "#6b7d72" };
const hdRp = v => { v = +v || 0; const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " M" : a >= 1e6 ? (v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt" : a >= 1e3 ? Math.round(v / 1e3).toLocaleString("id-ID") + " rb" : fmt(v); };
function gauge(pct, label, sub) {
  pct = Math.max(0, Math.min(100, pct || 0)); const a = Math.PI * (1 - pct / 100), r = 52, cx = 70, cy = 66;
  const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
  return `<div class="hd-gauge"><svg viewBox="0 0 140 84" role="img" aria-label="${esc(label)} ${pct}%">
    <path d="M18,66 A52,52 0 0 1 122,66" fill="none" stroke="${C.grid}" stroke-width="12" stroke-linecap="round"/>
    ${pct > 0 ? `<path d="M18,66 A52,52 0 0 1 ${x.toFixed(1)},${y.toFixed(1)}" fill="none" stroke="${pct >= 80 ? C.reg : pct >= 40 ? C.bulk : "#c8553d"}" stroke-width="12" stroke-linecap="round"/>` : ""}
    <text x="70" y="62" text-anchor="middle" font-size="20" font-weight="700" fill="currentColor">${Math.round(pct)}%</text></svg>
    <b>${esc(label)}</b><small>${esc(sub)}</small></div>`;
}
function ring(n, total, label, color) {
  const pct = total ? n / total : 0, r = 34, c = 2 * Math.PI * r;
  return `<div class="hd-ring"><svg viewBox="0 0 90 90" role="img" aria-label="${esc(label)} ${n} PO">
    <circle cx="45" cy="45" r="${r}" fill="none" stroke="${C.grid}" stroke-width="9"/>
    ${n ? `<circle cx="45" cy="45" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 45 45)"/>` : ""}
    <text x="45" y="44" text-anchor="middle" font-size="16" font-weight="700" fill="currentColor">${Math.round(pct * 100)}%</text>
    <text x="45" y="60" text-anchor="middle" font-size="10" fill="${C.muted}">${n.toLocaleString("id-ID")} PO</text></svg><b>${esc(label)}</b></div>`;
}
function hbars(rows) {   // rows: [{label, a (regular), b (bulk)}]
  if (!rows.length) return '<div class="empty">Belum ada data.</div>';
  const max = Math.max(...rows.map(r => r.a + r.b), 1);
  return `<div class="hd-hbars">${rows.map(r => `<div class="hd-hrow" title="${esc(r.label)}: Regular ${rp(r.a)} · Bulk ${rp(r.b)}"><span class="lb">${esc(r.label)}</span>
    <span class="bar"><i style="width:${(r.a / max * 100).toFixed(1)}%;background:${C.reg}"></i><i style="width:${(r.b / max * 100).toFixed(1)}%;background:${C.bulk}"></i></span><span class="v">${hdRp(r.a + r.b)}</span></div>`).join("")}</div>`;
}
function barLine(labels, bars, line, nameBar, nameLine) {
  const W = 340, H = 170, pl = 36, pb = 22, pt = 10, n = labels.length || 1, max = Math.max(...bars, ...line, 1);
  const bw = (W - pl - 6) / n, y = v => pt + (H - pt - pb) * (1 - v / max);
  const ticks = [0, .5, 1].map(f => `<line x1="${pl}" x2="${W - 4}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="${C.grid}"/><text x="${pl - 4}" y="${y(max * f) + 3}" text-anchor="end" font-size="9" fill="${C.muted}">${hdRp(max * f)}</text>`).join("");
  const bs = bars.map((v, i) => `<rect x="${(pl + i * bw + bw * .18).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw * .64).toFixed(1)}" height="${(H - pb - y(v)).toFixed(1)}" fill="${C.reg}" rx="2"><title>${esc(labels[i])}: ${nameBar} ${rp(v)}</title></rect>`).join("");
  const pts = line.map((v, i) => `${(pl + i * bw + bw / 2).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const dots = line.map((v, i) => `<circle cx="${(pl + i * bw + bw / 2).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="${C.pay}"><title>${esc(labels[i])}: ${nameLine} ${rp(v)}</title></circle>`).join("");
  const xl = labels.map((l, i) => `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${C.muted}">${esc(l)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="hd-chart" role="img" aria-label="${nameBar} dan ${nameLine} per batch">${ticks}${bs}<polyline points="${pts}" fill="none" stroke="${C.pay}" stroke-width="2"/>${dots}${xl}</svg>
    <div class="hd-legend"><span><i style="background:${C.reg}"></i>${nameBar}</span><span><i style="background:${C.pay}"></i>${nameLine}</span></div>`;
}
function area2(labels, a, b, nameA, nameB) {
  const W = 340, H = 170, pl = 36, pb = 22, pt = 10, n = labels.length, max = Math.max(...a, ...b, 1);
  const x = i => pl + (n <= 1 ? (W - pl) / 2 : i * (W - pl - 8) / (n - 1)), y = v => pt + (H - pt - pb) * (1 - v / max);
  const poly = (arr, col) => { const top = arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    return `<polygon points="${x(0).toFixed(1)},${H - pb} ${top} ${x(n - 1).toFixed(1)},${H - pb}" fill="${col}" opacity=".22"/><polyline points="${top}" fill="none" stroke="${col}" stroke-width="2"/>` +
      arr.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.5" fill="${col}"><title>${esc(labels[i])}: ${col === C.reg ? nameA : nameB} ${rp(v)}</title></circle>`).join(""); };
  const ticks = [0, .5, 1].map(f => `<line x1="${pl}" x2="${W - 4}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="${C.grid}"/><text x="${pl - 4}" y="${y(max * f) + 3}" text-anchor="end" font-size="9" fill="${C.muted}">${hdRp(max * f)}</text>`).join("");
  const xl = labels.map((l, i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${C.muted}">${esc(l)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="hd-chart" role="img" aria-label="${nameA} dan ${nameB} per batch">${ticks}${n ? poly(a, C.reg) + poly(b, C.bulk) : ""}${xl}</svg>
    <div class="hd-legend"><span><i style="background:${C.reg}"></i>${nameA}</span><span><i style="background:${C.bulk}"></i>${nameB}</span></div>`;
}

/* ---- jumlah PO per status (server) ---- */
S.hst = { key: "", data: null, loading: false };
S.hmon = { key: "", data: null, loading: false };
function homeMoney(from, to) {
  if (!S.db || !S.db.poMoney) return null;
  const key = [from, to || "", homeBranch()].join("|");
  if (S.hmon.key === key && S.hmon.data) return S.hmon.data;
  if (!S.hmon.loading || S.hmon.want !== key) {
    S.hmon.loading = true; S.hmon.want = key;
    S.db.poMoney(from, to, homeBranch(), "").then(d => { if (S.hmon.want !== key) return; S.hmon.data = d; S.hmon.key = key; }).catch(() => {})
      .finally(() => { S.hmon.loading = false; if (S.view === "home") render(); });
  }
  return S.hmon.key === key ? S.hmon.data : null;
}
// Main Dashboard punya filter branch sendiri; default semua branch
const homeBranch = () => seesAll() ? (S.hBranch || "") : ((S.me && S.me.branch) || "");
const _homeRender0 = render;
render = function () { _homeRender0.apply(this, arguments); const b = document.getElementById("branch"); if (b && b.closest(".period")) b.closest(".period").style.display = S.view === "home" ? "none" : ""; };
function homeLoadStatus(from, to) {
  if (!S.db || !S.db.whStatusCounts) return;
  const key = [from, to || "", homeBranch()].join("|");
  if (S.hst.loading || (S.hst.key === key && S.hst.data)) return;
  S.hst.loading = true;
  S.db.whStatusCounts(from, to, homeBranch()).then(d => { S.hst.data = d; S.hst.key = key; }).catch(() => { S.hst.data = {}; S.hst.key = key; })
    .finally(() => { S.hst.loading = false; if (S.view === "home") render(); });
}

vHome = function () {
  const scope = S.hScope || "period"; const [f, t] = monthRange(period());
  const inScope = x => scope === "all" || (x.date >= f && x.date <= t);
  const allBills = S.txns.filter(x => x.type === "bill" && (!homeBranch() || x.branch === homeBranch()));
  const bills = allBills.filter(inScope);
  const sum = (l, fn) => l.reduce((s, x) => s + fn(x), 0);
  const paid = x => round(num(x.total) - outstanding(x));
  // nilai PO (semua PO approved sejak 1 Nov): Total = Paid + Unpaid + Reject + Selisih Invoice
  const mFrom = scope === "all" ? "2026-11-01" : (f < "2026-11-01" ? "2026-11-01" : f), mTo = scope === "all" ? null : t;
  const mon = homeMoney(mFrom, mTo), M = (mon && mon.tot) || {};
  const tot = num(M.total), dibayar = num(M.paid), belum = num(M.unpaid);
  const grs = bills.filter(x => x.whGr), grN = new Set(grs.map(x => x.whGr)).size, grArr = new Set(grs.filter(x => x.arrival).map(x => x.whGr)).size;
  const scopeLbl = scope === "all" ? "semua periode" : monthLabel(period());
  homeLoadStatus(scope === "all" ? "2026-11-01" : (f < "2026-11-01" ? "2026-11-01" : f), scope === "all" ? null : t);
  const st = S.hst.data || {}, stTotal = WH_STATUSES.reduce((s, k) => s + (st[k] || 0), 0);

  // per branch
  const br = new Map(); ((mon && mon.branch) || []).forEach(x => { const k = x.label || "Tanpa branch"; br.set(k, { label: k, a: num(x.single), b: num(x.bulk), n: 0, sisa: num(x.unpaid), paid: num(x.paid), rej: num(x.reject) }); });
  const brRows = [...br.values()].sort((p, q) => (q.a + q.b) - (p.a + p.b));
  // per batch: 12 batch terakhir yang punya data
  const bt = new Map(); ((mon && mon.batch) || []).forEach(x => bt.set(x.batch, { reg: num(x.single), bulk: num(x.bulk), beli: num(x.total), bayar: num(x.paid) }));
  const bKeys = [...bt.keys()].sort().slice(-12), bLbl = bKeys.map(k => bLabel(k));
  const cur = currentBatch(), today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  // peta
  const maxB = Math.max(...brRows.map(r => r.a + r.b), 1);
  const known = Object.keys(BRANCH_LOC), shown = new Set([...known.filter(k => !homeBranch() || k === homeBranch())]);
  const labels = [...shown].map(k => { const [lo, la, dx, dy, end] = BRANCH_LOC[k], x = mx(lo), y = my(la);
    return `<text x="${(x + (dx || 10)).toFixed(1)}" y="${(y + (dy || 5)).toFixed(1)}" font-size="15" font-weight="600" fill="#29402f" paint-order="stroke" stroke="#e7f0f4" stroke-width="3" pointer-events="none" ${end ? 'text-anchor="end"' : ""}>${esc(k)}</text>`; }).join("");
  const dots = [...shown].map(k => { const [lo, la, dx, dy, end] = BRANCH_LOC[k], d = br.get(k) || { a: 0, b: 0, n: 0, sisa: 0 }, v = d.a + d.b;
    const r = v ? 7 + 13 * Math.sqrt(v / maxB) : 5, x = mx(lo), y = my(la);
    return `<g class="hd-pin" data-hbranch="${esc(k)}" tabindex="0"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${v ? (d.sisa ? "#e8a33d" : "#1d7448") : "#b9c6bd"}" fill-opacity=".85" stroke="#fff" stroke-width="2"/>
      <title>${esc(k)} · Nilai PO ${rp(v)} (Regular ${rp(d.a)} · Bulk ${rp(d.b)}) · Dibayar ${rp(d.paid || 0)} · Belum dibayar ${rp(d.sisa)} · Reject ${rp(d.rej || 0)}</title></g>`; }).join("");
  const unknown = brRows.filter(r => !BRANCH_LOC[r.label] && r.label !== "Tanpa branch");
  const map = `<svg viewBox="0 0 ${MAP.W} ${MAP.H}" class="hd-map" role="img" aria-label="Peta nilai PO per branch">
    <rect width="${MAP.W}" height="${MAP.H}" fill="#e7f0f4" rx="10"/>
    <path d="${HG_MAP.NB}" fill="#eef1ec" stroke="#c9d3cc" stroke-width=".8" stroke-linejoin="round"/>
    <path d="${HG_MAP.ID}" fill="#d5e6d7" stroke="#97b59d" stroke-width=".8" stroke-linejoin="round"/>${dots}${labels}</svg>`;

  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  S.hmCtx = { from: mFrom, to: mTo, branch: homeBranch(), kind: "" };
  const ki = (label, val, sub, b) => `<div class="hd-ki${b ? " click" : ""}"${b ? ` role="button" tabindex="0" title="Klik untuk rincian per PO" data-pmb="${b}" data-pmctx="home"` : ""}><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  return `<section class="hd-top"><div><b>${esc(today)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bFull(cur) : "—")}</b></div>
      <span style="flex:1"></span>
      <span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${branchOptsHtml(homeBranch(), "Semua branch")}</select></span>
      <span class="row" style="gap:6px"><label for="hScope" class="muted">Cakupan</label><select id="hScope">${opt("period", "Periode " + monthLabel(period()), scope)}${opt("all", "Semua periode", scope)}</select></span>
      <button class="btn" id="hTv" title="Layar penuh untuk TV">${document.body.classList.contains("tv") ? "Keluar layar penuh" : "Layar penuh"}</button></section>
  <div class="hd-grid">
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Indikator utama · By PO</h2><span class="hint">${esc(scopeLbl)} · tanggal PO</span></header>
        ${!mon ? '<div class="empty">Memuat nilai PO…</div>' : ki("Total nilai PO", rp(tot), fmt(M.po || 0) + " PO · " + fmt(M.items || 0) + " item", "total") + ki("Paid", rp(dibayar), tot ? Math.round(dibayar / tot * 100) + "% dari total" : "—", "paid")
          + ki("Unpaid", rp(belum), "belum dibayar & belum di-reject", "unpaid") + ki("Reject", rp(M.reject || 0), "item ditolak / batal / qty kurang", "reject") + ki("Selisih invoice", rp(M.selisih || 0), "nilai PO item lunas − nominal dibayar", "selisih")}</section>
      <section class="panel hd-card"><header><h2>Nilai PO per branch</h2></header>
        <div class="hd-legend" style="padding:0 16px"><span><i style="background:${C.reg}"></i>Regular</span><span><i style="background:${C.bulk}"></i>Bulk</span></div>${hbars(brRows)}</section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Peta branch</h2><span class="hint">Ukuran titik = nilai PO · <span style="color:#c27a12">●</span> ada yang belum dibayar · arahkan kursor ke titik</span></header>
        <div class="hd-mapwrap">${map}<div class="hd-tip" id="hdTip" hidden></div></div>
        ${unknown.length ? `<p class="hint" style="padding:0 16px">Belum ada lokasi di peta: ${unknown.map(r => esc(r.label)).join(", ")}</p>` : ""}</section>
      <section class="panel hd-card"><header><h2>Status PO Warehouse</h2><span class="hint">${S.hst.loading && !S.hst.data ? "Memuat…" : stTotal.toLocaleString("id-ID") + " PO sejak 1 Nov" + (scope === "all" ? "" : " · " + esc(monthLabel(period())))}</span></header>
        <div class="hd-rings" style="grid-template-columns:repeat(3,1fr)">${ring(st["Open"] || 0, stTotal, "Open", "#8a9a90")}${ring(st["In Progress"] || 0, stTotal, "In Progress", "#e8a33d")}${ring(st["Closed"] || 0, stTotal, "Closed", "#1d7448")}</div></section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Kesehatan proses</h2></header>
        <div class="hd-gauges">${gauge(grN ? grArr / grN * 100 : 0, "Tgl kedatangan terisi", grArr + " dari " + grN + " GR")}${gauge(tot - num(M.reject) > 0 ? (dibayar + num(M.selisih)) / (tot - num(M.reject)) * 100 : 0, "PO terselesaikan", "lunas dari nilai PO (tanpa reject)")}</div></section>
      <section class="panel hd-card"><header><h2>Nilai PO vs dibayar</h2><span class="hint">per batch</span></header>${bKeys.length ? barLine(bLbl, bKeys.map(k => bt.get(k).beli), bKeys.map(k => bt.get(k).bayar), "Nilai PO", "Dibayar") : '<div class="empty">Belum ada data.</div>'}</section>
      <section class="panel hd-card"><header><h2>Regular vs Bulk</h2><span class="hint">per batch</span></header>${bKeys.length ? area2(bLbl, bKeys.map(k => bt.get(k).reg), bKeys.map(k => bt.get(k).bulk), "Regular", "Bulk") : '<div class="empty">Belum ada data.</div>'}</section>
    </div>
  </div>`;
};

// tooltip peta + tombol layar penuh
document.addEventListener("mousemove", e => {
  const tip = document.getElementById("hdTip"); if (!tip) return;
  const g = e.target.closest && e.target.closest(".hd-pin");
  if (!g) { tip.hidden = true; return; }
  const wrap = tip.parentElement.getBoundingClientRect();
  tip.textContent = g.querySelector("title").textContent; tip.hidden = false;
  tip.style.left = Math.min(e.clientX - wrap.left + 12, wrap.width - 260) + "px"; tip.style.top = (e.clientY - wrap.top + 12) + "px";
});
document.addEventListener("click", e => {
  const pin = e.target.closest && e.target.closest(".hd-pin");
  if (pin && S.view === "home" && seesAll()) { S.hBranch = S.hBranch === pin.dataset.hbranch ? "" : pin.dataset.hbranch; return render(); }
  if (e.target.id !== "hTv") return;
  const on = !document.body.classList.contains("tv");
  document.body.classList.toggle("tv", on);
  try { if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); else if (!on && document.fullscreenElement) document.exitFullscreen(); } catch { /* abaikan */ }
  render();
});
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.body.classList.contains("tv")) { document.body.classList.remove("tv"); if (S.view === "home") render(); } });
