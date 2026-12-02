/* HealthyGo – Main Dashboard bergaya layar monitoring: indikator, peta branch, grafik, status PO.
 * Dimuat SETELAH app.js, access.js, batch.js, wh.js. Menggantikan vHome dari app.js. */
"use strict";

/* ---- peta Indonesia sederhana (garis pantai kasar, proyeksi lon/lat lurus) ---- */
const MAP = { lon0: 95, lon1: 126, lat0: 6.2, lat1: -10.6, W: 960, H: 520 };
const mx = lon => (lon - MAP.lon0) / (MAP.lon1 - MAP.lon0) * MAP.W;
const my = lat => (MAP.lat0 - lat) / (MAP.lat0 - MAP.lat1) * MAP.H;
const ISLANDS = [
  [[95.2,5.6],[97.6,5.1],[98.7,3.8],[100.4,2.2],[101.5,1.7],[103.7,1.0],[104.5,-0.5],[105.9,-2.6],[106.0,-3.3],[105.8,-5.8],[104.6,-5.9],[103.3,-4.9],[102.2,-3.9],[101.0,-2.5],[100.3,-1.0],[99.3,0.2],[98.6,1.7],[97.3,3.0],[96.0,4.4]],
  [[105.2,-6.8],[106.0,-5.9],[107.0,-5.9],[108.3,-6.3],[110.4,-6.9],[111.5,-6.6],[112.6,-6.9],[114.4,-7.7],[114.5,-8.7],[113.0,-8.3],[111.0,-8.2],[109.0,-7.8],[107.5,-7.6],[106.4,-7.4],[105.4,-6.9]],
  [[112.7,-6.9],[114.0,-6.9],[114.0,-7.2],[112.8,-7.2]],
  [[114.4,-8.1],[115.2,-8.05],[115.7,-8.4],[115.2,-8.85],[114.5,-8.4]],
  [[115.85,-8.3],[116.4,-8.2],[116.7,-8.6],[116.3,-8.9],[115.9,-8.75]],
  [[116.8,-8.4],[117.5,-8.1],[118.8,-8.3],[119.1,-8.7],[117.8,-9.0],[116.8,-8.8]],
  [[119.8,-8.4],[121.0,-8.4],[122.9,-8.1],[122.8,-8.6],[120.5,-8.9],[119.8,-8.8]],
  [[119.0,-9.4],[120.2,-9.4],[120.8,-10.1],[119.4,-9.9]],
  [[123.5,-10.2],[124.5,-9.3],[127.3,-8.4],[126.9,-8.9],[124.4,-10.2],[123.6,-10.4]],
  [[108.9,1.5],[109.6,2.1],[111.2,2.6],[113.0,3.3],[114.6,4.6],[115.5,5.4],[116.7,6.9],[117.7,6.0],[119.2,5.3],[118.2,4.5],[117.8,3.0],[117.9,1.0],[118.9,0.9],[117.5,-0.5],[116.6,-1.5],[116.3,-3.0],[115.9,-3.9],[114.6,-4.1],[113.5,-3.2],[111.8,-3.5],[110.2,-2.9],[110.1,-1.6],[109.0,-0.4],[108.9,0.8]],
  [[119.5,-5.6],[119.4,-3.5],[118.8,-2.6],[119.3,-1.2],[119.8,0.2],[120.2,0.8],[121.8,1.0],[123.0,0.9],[124.3,1.0],[125.2,1.6],[124.8,0.4],[123.3,0.4],[121.5,0.5],[120.6,0.4],[120.6,-0.9],[121.6,-1.0],[123.4,-0.8],[122.0,-1.6],[121.3,-1.9],[122.4,-3.4],[123.2,-4.6],[122.6,-5.6],[121.6,-4.8],[120.9,-3.6],[120.4,-5.6]],
  [[131.0,-1.4],[132.3,-0.4],[134.0,-0.8],[135.5,-3.3],[137.5,-1.6],[140.0,-2.3],[141.0,-2.6],[141.0,-9.1],[140.1,-8.1],[139.0,-8.1],[138.0,-8.4],[137.6,-7.5],[138.6,-6.9],[138.0,-5.5],[135.2,-4.4],[133.4,-3.9],[132.8,-4.1],[132.0,-2.9],[133.3,-2.4],[132.0,-2.1]],
  [[127.5,2.1],[128.0,1.3],[128.6,1.5],[128.2,0.8],[128.9,0.3],[128.0,0.1],[127.6,-0.7],[127.4,0.6]],
  [[128.0,-3.1],[129.5,-2.8],[130.9,-3.5],[129.6,-3.5],[128.2,-3.6]],
  [[126.0,-3.1],[127.2,-3.2],[126.9,-3.8],[126.1,-3.6]],
  [[105.1,-1.6],[106.0,-1.7],[106.8,-3.0],[105.8,-3.1]],
  [[107.6,-2.6],[108.3,-2.6],[108.2,-3.2],[107.6,-3.1]]
];
const NEIGHBOR = [[[100.1,6.4],[101.3,5.8],[102.5,6.1],[103.4,4.5],[103.4,2.6],[104.3,1.4],[103.5,1.3],[101.3,2.8],[100.4,4.2]]];
// lokasi branch (lon, lat); dx/dy = geser label supaya tidak bertumpuk
const BRANCH_LOC = {
  "CK Kapuk": [106.75, -6.12, 14, -8], "CK Pamulang": [106.73, -6.34, 4, 22], "DC": [106.60, -6.18, -14, 6, 1],
  "Bandung": [107.61, -6.91, -6, 30, 1], "Banjar": [108.54, -7.37, -4, 24], "Semarang": [110.42, -6.97, 4, -12], "Yogyakarta": [110.37, -7.80, 4, 24],
  "Surabaya": [112.75, -7.25, 10, -10], "Bali": [115.22, -8.65, 4, 24], "Lombok": [116.12, -8.58, 10, -10], "Palembang": [104.75, -2.99, 10, -4],
  "Lampung": [105.26, -5.43, -12, 2, 1], "Pekanbaru": [101.45, 0.51, 10, -2], "Medan": [98.67, 3.59, 10, -2], "Batam": [104.03, 1.13, 10, -4],
  "Balikpapan": [116.83, -1.27, 10, 6], "Banjarmasin": [114.59, -3.32, 10, 6], "Samarinda": [117.15, -0.50, 10, -4], "Makassar": [119.43, -5.15, 10, 6]
};
const pathOf = pts => "M" + pts.map(([lo, la]) => mx(lo).toFixed(1) + "," + my(la).toFixed(1)).join("L") + "Z";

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
function homeLoadStatus(from, to) {
  if (!S.db || !S.db.whStatusCounts) return;
  const key = [from, to || "", S.branch].join("|");
  if (S.hst.loading || (S.hst.key === key && S.hst.data)) return;
  S.hst.loading = true;
  S.db.whStatusCounts(from, to, S.branch || "").then(d => { S.hst.data = d; S.hst.key = key; }).catch(() => { S.hst.data = {}; S.hst.key = key; })
    .finally(() => { S.hst.loading = false; if (S.view === "home") render(); });
}

vHome = function () {
  const scope = S.hScope || "period"; const [f, t] = monthRange(period());
  const inScope = x => scope === "all" || (x.date >= f && x.date <= t);
  const allBills = S.txns.filter(x => x.type === "bill" && (!S.branch || x.branch === S.branch));
  const bills = allBills.filter(inScope);
  const sum = (l, fn) => l.reduce((s, x) => s + fn(x), 0);
  const paid = x => round(num(x.total) - outstanding(x));
  const tot = sum(bills, x => num(x.total)), dibayar = sum(bills, paid), belum = sum(allBills, outstanding);
  const grs = bills.filter(x => x.whGr), grN = new Set(grs.map(x => x.whGr)).size, grArr = new Set(grs.filter(x => x.arrival).map(x => x.whGr)).size;
  const scopeLbl = scope === "all" ? "semua periode" : monthLabel(period());
  homeLoadStatus(scope === "all" ? "2026-11-01" : (f < "2026-11-01" ? "2026-11-01" : f), scope === "all" ? null : t);
  const st = S.hst.data || {}, stTotal = WH_STATUSES.reduce((s, k) => s + (st[k] || 0), 0);

  // per branch
  const br = new Map(); bills.forEach(x => { const k = x.branch || "Tanpa branch"; const a = br.get(k) || { label: k, a: 0, b: 0, n: 0, sisa: 0 }; a[kindOf(x) === "bulk" ? "b" : "a"] += num(x.total); a.n++; a.sisa += outstanding(x); br.set(k, a); });
  const brRows = [...br.values()].sort((p, q) => (q.a + q.b) - (p.a + p.b));
  // per batch: 12 batch terakhir yang punya data
  const bt = new Map(); allBills.forEach(x => { if (!x.batch) return; const a = bt.get(x.batch) || { reg: 0, bulk: 0, beli: 0, bayar: 0 }; const v = num(x.total); a[kindOf(x) === "bulk" ? "bulk" : "reg"] += v; a.beli += v; a.bayar += paid(x); bt.set(x.batch, a); });
  const bKeys = [...bt.keys()].sort().slice(-12), bLbl = bKeys.map(k => bLabel(k));
  const cur = currentBatch(), today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  // peta
  const maxB = Math.max(...brRows.map(r => r.a + r.b), 1);
  const known = Object.keys(BRANCH_LOC), shown = new Set([...known.filter(k => !S.branch || k === S.branch)]);
  const labels = [...shown].map(k => { const [lo, la, dx, dy, end] = BRANCH_LOC[k], x = mx(lo), y = my(la);
    return `<text x="${(x + (dx || 10)).toFixed(1)}" y="${(y + (dy || 5)).toFixed(1)}" font-size="15" font-weight="600" fill="#29402f" paint-order="stroke" stroke="#e7f0f4" stroke-width="3" pointer-events="none" ${end ? 'text-anchor="end"' : ""}>${esc(k)}</text>`; }).join("");
  const dots = [...shown].map(k => { const [lo, la, dx, dy, end] = BRANCH_LOC[k], d = br.get(k) || { a: 0, b: 0, n: 0, sisa: 0 }, v = d.a + d.b;
    const r = v ? 7 + 13 * Math.sqrt(v / maxB) : 5, x = mx(lo), y = my(la);
    return `<g class="hd-pin" data-hbranch="${esc(k)}" tabindex="0"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${v ? (d.sisa ? "#e8a33d" : "#1d7448") : "#b9c6bd"}" fill-opacity=".85" stroke="#fff" stroke-width="2"/>
      <title>${esc(k)} · Pembelian ${rp(v)} (Regular ${rp(d.a)} · Bulk ${rp(d.b)}) · ${d.n} GR · Belum dibayar ${rp(d.sisa)}</title></g>`; }).join("");
  const unknown = brRows.filter(r => !BRANCH_LOC[r.label] && r.label !== "Tanpa branch");
  const map = `<svg viewBox="0 0 ${MAP.W} ${MAP.H}" class="hd-map" role="img" aria-label="Peta pembelian per branch">
    <rect width="${MAP.W}" height="${MAP.H}" fill="#e7f0f4" rx="10"/>
    ${NEIGHBOR.map(p => `<path d="${pathOf(p)}" fill="#eef2ee" stroke="#c9d3cc"/>`).join("")}
    ${ISLANDS.map(p => `<path d="${pathOf(p)}" fill="#d7e6d9" stroke="#a9c2ae" stroke-width="1"/>`).join("")}${dots}${labels}</svg>`;

  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  const ki = (label, val, sub) => `<div class="hd-ki"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  return `<section class="hd-top"><div><b>${esc(today)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bFull(cur) : "—")}</b></div>
      <span style="flex:1"></span>
      <span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${branchOptsHtml(S.branch, "Semua branch")}</select></span>
      <span class="row" style="gap:6px"><label for="hScope" class="muted">Cakupan</label><select id="hScope">${opt("period", "Periode " + monthLabel(period()), scope)}${opt("all", "Semua periode", scope)}</select></span>
      <button class="btn" id="hTv" title="Layar penuh untuk TV">${document.body.classList.contains("tv") ? "Keluar layar penuh" : "Layar penuh"}</button></section>
  <div class="hd-grid">
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Indikator utama</h2><span class="hint">${esc(scopeLbl)}</span></header>
        ${ki("Total pembelian", rp(tot), bills.length.toLocaleString("id-ID") + " purchase")}${ki("Sudah dibayar", rp(dibayar), tot ? Math.round(dibayar / tot * 100) + "% dari pembelian" : "—")}
        ${ki("Belum dibayar", rp(belum), "semua periode")}${ki("GR (Inbound)", grN.toLocaleString("id-ID") + " GR", grArr.toLocaleString("id-ID") + " sudah diisi tgl kedatangan")}</section>
      <section class="panel hd-card"><header><h2>Pembelian per branch</h2></header>
        <div class="hd-legend" style="padding:0 16px"><span><i style="background:${C.reg}"></i>Regular</span><span><i style="background:${C.bulk}"></i>Bulk</span></div>${hbars(brRows)}</section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Peta branch</h2><span class="hint">Ukuran titik = nilai pembelian · <span style="color:#c27a12">●</span> ada yang belum dibayar · arahkan kursor ke titik</span></header>
        <div class="hd-mapwrap">${map}<div class="hd-tip" id="hdTip" hidden></div></div>
        ${unknown.length ? `<p class="hint" style="padding:0 16px">Belum ada lokasi di peta: ${unknown.map(r => esc(r.label)).join(", ")}</p>` : ""}</section>
      <section class="panel hd-card"><header><h2>Status PO Warehouse</h2><span class="hint">${S.hst.loading && !S.hst.data ? "Memuat…" : stTotal.toLocaleString("id-ID") + " PO sejak 1 Nov" + (scope === "all" ? "" : " · " + esc(monthLabel(period())))}</span></header>
        <div class="hd-rings">${ring(st["Open"] || 0, stTotal, "Open", "#8a9a90")}${ring(st["In Progress"] || 0, stTotal, "In Progress", "#e8a33d")}${ring(st["Pending Payment"] || 0, stTotal, "Pending Payment", "#2f6fb0")}${ring(st["Closed"] || 0, stTotal, "Closed", "#1d7448")}</div></section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Kesehatan proses</h2></header>
        <div class="hd-gauges">${gauge(grN ? grArr / grN * 100 : 0, "Tgl kedatangan terisi", grArr + " dari " + grN + " GR")}${gauge(tot ? dibayar / tot * 100 : 0, "Sudah dibayar", rp(dibayar))}</div></section>
      <section class="panel hd-card"><header><h2>Pembelian vs pembayaran</h2><span class="hint">per batch</span></header>${bKeys.length ? barLine(bLbl, bKeys.map(k => bt.get(k).beli), bKeys.map(k => bt.get(k).bayar), "Pembelian", "Dibayar") : '<div class="empty">Belum ada data.</div>'}</section>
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
  if (pin && S.view === "home" && seesAll()) { S.branch = S.branch === pin.dataset.hbranch ? "" : pin.dataset.hbranch; lsSet("hg_branch", S.branch); const b = $("#branch"); if (b) b.value = S.branch; return render(); }
  if (e.target.id !== "hTv") return;
  const on = !document.body.classList.contains("tv");
  document.body.classList.toggle("tv", on);
  try { if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); else if (!on && document.fullscreenElement) document.exitFullscreen(); } catch { /* abaikan */ }
  render();
});
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.body.classList.contains("tv")) { document.body.classList.remove("tv"); if (S.view === "home") render(); } });
