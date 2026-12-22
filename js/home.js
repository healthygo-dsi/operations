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
  "Surabaya": [112.75, -7.25, 10, -10], "Solo": [110.82, -7.57, 8, -8], "Malang": [112.63, -7.98, 8, 18], "Bali": [115.22, -8.65, 4, 24], "Lombok": [116.12, -8.58, 10, -10], "Palembang": [104.75, -2.99, 10, -4],
  "Lampung": [105.26, -5.43, -12, 2, 1], "Pekanbaru": [101.45, 0.51, 10, -2], "Medan": [98.67, 3.59, 10, -2], "Batam": [104.03, 1.13, 10, -4],
  "Balikpapan": [116.83, -1.27, 10, 6], "Banjarmasin": [114.59, -3.32, 10, 6], "Samarinda": [117.15, -0.50, 10, -4], "Makassar": [119.43, -5.15, 10, 6]
};

/* ---- grafik SVG kecil ---- */
const hgLeaf = () => (document.body.dataset.bisnis === "BK" ? "#f2b705" : "#1d7448");   // warna "baik/lunas" per brand (Bekelin tanpa hijau)
const C = { get reg() { return hgLeaf(); }, bulk: "#e8a33d", pay: "#2f6fb0", grid: "#dce5de", muted: "#6b7d72" };
const hdRp = v => { v = +v || 0; const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " M" : a >= 1e6 ? (v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt" : a >= 1e3 ? Math.round(v / 1e3).toLocaleString("id-ID") + " rb" : fmt(v); };
function gauge(pct, label, sub, color) {
  pct = Math.max(0, Math.min(100, pct || 0)); const a = Math.PI * (1 - pct / 100), r = 52, cx = 70, cy = 66;
  const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
  return `<div class="hd-gauge"><svg viewBox="0 0 140 84" role="img" aria-label="${esc(label)} ${pct}%">
    <path d="M18,66 A52,52 0 0 1 122,66" fill="none" stroke="${C.grid}" stroke-width="12" stroke-linecap="round"/>
    ${pct > 0 ? `<path d="M18,66 A52,52 0 0 1 ${x.toFixed(1)},${y.toFixed(1)}" fill="none" stroke="${color || (pct >= 80 ? C.reg : pct >= 40 ? C.bulk : "#c8553d")}" stroke-width="12" stroke-linecap="round"/>` : ""}
    <text x="70" y="62" text-anchor="middle" font-size="20" font-weight="700" fill="currentColor">${color && pct < 10 ? (Math.round(pct * 10) / 10).toLocaleString("id-ID") : Math.round(pct)}%</text></svg>
    <b>${esc(label)}</b><small>${esc(sub)}</small></div>`;
}
function ring(n, total, label, color, unit = "PO") {
  const pct = total ? n / total : 0, r = 34, c = 2 * Math.PI * r;
  return `<div class="hd-ring"><svg viewBox="0 0 90 90" role="img" aria-label="${esc(label)} ${n} ${unit}">
    <circle cx="45" cy="45" r="${r}" fill="none" stroke="${C.grid}" stroke-width="9"/>
    ${n ? `<circle cx="45" cy="45" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 45 45)"/>` : ""}
    <text x="45" y="44" text-anchor="middle" font-size="16" font-weight="700" fill="currentColor">${Math.round(pct * 100)}%</text>
    <text x="45" y="60" text-anchor="middle" font-size="10" fill="${C.muted}">${n.toLocaleString("id-ID")} ${unit}</text></svg><b>${esc(label)}</b></div>`;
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

// garis banyak seri: series [name, color, values, dashed]
function lines3(labels, series) {
  const W = 340, H = 170, pl = 40, pb = 22, pt = 10, n = labels.length, max = Math.max(...series.flatMap(x => x[2]), 1);
  const x = i => pl + (n <= 1 ? (W - pl) / 2 : i * (W - pl - 8) / (n - 1)), y = v => pt + (H - pt - pb) * (1 - v / max);
  const ticks = [0, .5, 1].map(f => `<line x1="${pl}" x2="${W - 4}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="${C.grid}"/><text x="${pl - 4}" y="${y(max * f) + 3}" text-anchor="end" font-size="9" fill="${C.muted}">${hdRp(max * f)}</text>`).join("");
  const ls = series.map(([nm, col, vals, dash]) => `<polyline points="${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="2"${dash ? ' stroke-dasharray="5 4"' : ""}/>`
    + vals.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.8" fill="${col}"><title>${esc(labels[i])}: ${esc(nm)} ${rp(Math.round(v))}</title></circle>`).join("")).join("");
  const xl = labels.map((l, i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${C.muted}">${esc(l)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="hd-chart" role="img" aria-label="${series.map(s => s[0]).join(", ")}">${ticks}${ls}${xl}</svg>
    <div class="hd-legend">${series.map(([nm, col]) => `<span><i style="background:${col}"></i>${esc(nm)}</span>`).join("")}</div>`;
}
function colBars(labels, vals, name, col) {
  const W = 340, H = 170, pl = 40, pb = 22, pt = 14, n = labels.length || 1, max = Math.max(...vals, 1), bw = (W - pl - 6) / n, y = v => pt + (H - pt - pb) * (1 - v / max);
  const ticks = [0, .5, 1].map(f => `<line x1="${pl}" x2="${W - 4}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="${C.grid}"/><text x="${pl - 4}" y="${y(max * f) + 3}" text-anchor="end" font-size="9" fill="${C.muted}">${hdRp(max * f)}</text>`).join("");
  const bs = vals.map((v, i) => `<rect x="${(pl + i * bw + bw * .18).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw * .64).toFixed(1)}" height="${(H - pb - y(v)).toFixed(1)}" fill="${col}" rx="2"><title>${esc(labels[i])}: ${fmt(v)} box</title></rect>`
    + (v ? `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${(y(v) - 3).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="${C.muted}">${hdRp(v)}</text>` : "")).join("");
  const xl = labels.map((l, i) => `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${C.muted}">${esc(l)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="hd-chart" role="img" aria-label="${esc(name)}">${ticks}${bs}${xl}</svg><div class="hd-legend"><span><i style="background:${col}"></i>${esc(name)}</span></div>`;
}

/* ---- jumlah PO per status (server) ---- */
S.hst = { key: "", data: null, loading: false };
S.hmon = { key: "", data: null, loading: false };
function homeMoney(from, to) {
  if (!S.db || !S.db.poMoney) return null;
  const key = [from, to || "", homeBranch(), S.hBis || ""].join("|");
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
// filter bisnis Main Dashboard ('' = semua bisnis), terlepas dari bisnis yang sedang diproses di header
const homeTx = () => (S.txnsAll || S.txns || []).filter(t => bisMatch(t.bisnis, S.hBis));
function homeBranchOpts(cur) {
  const o = (v, l) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  if (!seesAll()) return o(cur, cur || "—");
  const list = (S.branchDocs || []).filter(b => b.active !== false && (!S.hBis || (b.bisnis || ["HG"]).includes(S.hBis))).map(b => b.name);
  return o("", "Semua branch") + list.map(b => o(b, b)).join("");
}
const homeBisSel = () => `<span class="row" style="gap:6px"><label for="hBis" class="muted">Brand</label><select id="hBis"><option value="">Semua brand</option>${Object.entries(BISNIS).map(([k, l]) => `<option value="${k}" ${S.hBis === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></span>`;
document.addEventListener("change", e => { if (e.target.id !== "hBis") return; S.hBis = e.target.value; S.hBranch = ""; render(); });
const _homeRender0 = render;
render = function () { _homeRender0.apply(this, arguments); const b = document.getElementById("branch"); if (b && b.closest(".period")) b.closest(".period").style.display = S.view === "home" ? "none" : ""; const tv = document.getElementById("hTv"); if (tv) tv.hidden = S.view !== "home"; };
function homeLoadStatus(from, to) {
  if (!S.db || !S.db.whStatusCounts) return;
  const key = [from, to || "", homeBranch(), S.hBis || ""].join("|");
  if (S.hst.loading || (S.hst.key === key && S.hst.data)) return;
  S.hst.loading = true;
  S.db.whStatusCounts(from, to, homeBranch()).then(d => { S.hst.data = d; S.hst.key = key; }).catch(() => { S.hst.data = {}; S.hst.key = key; })
    .finally(() => { S.hst.loading = false; if (S.view === "home") render(); });
}

/* ---- biaya per branch: box, direct cost, pemakaian (Out − Return), waste, target & avg price ---- */
S.hcost = { key: "", data: null, loading: false, want: "" };
S.hMap = S.hMap || null;   // viewBox peta {x, y, w, h}
function homeCostData(batches) {
  if (!S.db || !S.db.homeCost || !batches.length) return null;
  const key = batches.join(",") + "|" + (S.hBis || "");
  if (S.hcost.key === key && S.hcost.data) return S.hcost.data;
  if (!S.hcost.loading || S.hcost.want !== key) {
    S.hcost.loading = true; S.hcost.want = key;
    S.db.homeCost(batches).then(d => { if (S.hcost.want !== key) return; S.hcost.data = d; S.hcost.key = key; }).catch(e => { if (S.hcost.want === key) { S.hcost.data = { stk: [], box: [], err: e.message || String(e) }; S.hcost.key = key; } })
      .finally(() => { S.hcost.loading = false; if (S.view === "home") render(); });
  }
  return null;
}
// periode: batch atau bulan (bulan = semua batch yang mulai di bulan itu)
function homePeriod() {
  const per = S.hPer || "batch";
  if (per === "month") {
    const m = S.hMonth || todayStr().slice(0, 7), bs = ms => BATCHES.filter(b => ((batchPeriod(b) || {}).start || "").slice(0, 7) === ms);
    const [y, mo] = m.split("-").map(Number), pm = mo === 1 ? (y - 1) + "-12" : y + "-" + pad(mo - 1);
    return { per, label: monthLabel(m), batches: bs(m), prevLabel: monthLabel(pm), prev: bs(pm) };
  }
  const b = S.hBatch && BATCHES.includes(S.hBatch) ? S.hBatch : (currentBatch() || BATCHES[BATCHES.length - 1] || ""), i = BATCHES.indexOf(b), pb = i > 0 ? BATCHES[i - 1] : "";
  return { per, b, label: bFull(b), batches: b ? [b] : [], prevLabel: pb ? bLabel(pb) : "", prev: pb ? [pb] : [] };
}
function homeCostCalc(batches, data) {
  const set = new Set(batches), lc = s => String(s || "").trim().toLowerCase(), m = new Map();
  // kunci = lokasi (HG: "CK Kapuk", BK: "BK CK Kapuk") supaya bisnis tidak tercampur
  const get = br => { const k = lc(br); if (!m.has(k)) { const sp = locSplit(br); m.set(k, { loc: br, base: sp.branch, bis: sp.bisnis, branch: !S.hBis ? sp.branch + " · " + sp.bisnis : sp.branch, box: 0, direct: 0, indirect: 0, mw: 0, out: 0, ret: 0, waste: 0, tgW: 0, tgBox: 0, avW: 0, avBox: 0, pakai: 0, nAudit: 0, nSys: 0, nRev: 0, revWait: 0, bb: new Map() }); } return m.get(k); };
  const bbOf = (br, b) => { const x = get(br); if (!x.bb.has(b)) x.bb.set(b, { direct: 0, ind: 0, mw: 0, out: 0, ret: 0 }); return x.bb.get(b); };
  const boxBB = new Map();
  (data.box || []).forEach(([br, b, q]) => { if (!set.has(b)) return; get(br).box += num(q); boxBB.set(lc(br) + "|" + b, num(q)); });
  // mw = mutasi bersih ke kitchen: masuk (dari Mini Warehouse / kitchen lain) − keluar ke kitchen lain
  (data.stk || []).forEach(([br, b, o, r, w, ti, tt]) => { if (!set.has(b)) return; const x = get(br), net = num(ti) - num(tt); x.out += num(o); x.ret += num(r); x.waste += num(w); x.mw += net; const y = bbOf(br, b); y.out += num(o); y.ret += num(r); y.mw += net; });
  // direct cost DC: GR Bulk branch DC (sudah datang)
  let dcDirect = 0;
  const TXS = homeTx();
  TXS.forEach(t => { if (t.type === "bill" && t.branch === "DC" && set.has(t.batch) && (!t.whGr || t.arrival)) (t.items || []).forEach(i => { if (rcCol(catOf(i)) !== null) dcDirect += num(i.amount); }); });
  // direct & indirect cost: PO Regular batch ini, GR dihitung setelah tanggal kedatangan diisi (sama dengan Cost Recap)
  TXS.forEach(t => { if (t.type !== "bill" || kindOf(t) !== "single" || !set.has(t.batch) || (t.whGr && !t.arrival) || !t.branch || t.branch === "DC") return;
    const L = locOf(t.branch, t.bisnis || "HG"), x = get(L); (t.items || []).forEach(i => { const a = num(i.amount); if (rcCol(catOf(i)) === null) { x.indirect += a; bbOf(L, t.batch).ind += a; } else { x.direct += a; bbOf(L, t.batch).direct += a; } }); });
  Object.values(S.stock || {}).forEach(v => { if (v && v.kind !== "bulk" && bisMatch(v.bisnis, S.hBis) && set.has(v.batch) && v.branch && v.branch !== "DC" && stkHasAkhir(v)) bbOf(locOf(v.branch, v.bisnis || "HG"), v.batch); });
  // pemakaian: hasil stok opname Audit (Stock Awal + direct cost + kiriman MW − Stock Akhir); bila Stock Akhir audit belum diisi, sementara pakai Out − Return sistem
  for (const x of m.values()) for (const [b, y] of x.bb) {
    // Cost Recap terkunci: pakai angka snapshot (direct tanpa gas manual karena gas ditambahkan di bawah; food cost tanpa gas)
    const lkr = typeof rcLockedOf === "function" ? rcLockedOf(stkId(x.base, b, "single", x.bis)) : null;
    if (lkr) { const sd = lkr.snapshot.d || {}; x.direct += num(sd.direct) - num(sd.gasManual) - y.direct; x.indirect += num(sd.indirect) - y.ind;
      x.pakai += num(sd.food) - num((sd.foodFinal || {})["Gas LPG/Alam"]); x.nLock = (x.nLock || 0) + 1; continue; }
    const ak = (S.stock || {})[stkId(x.base, b, "single", x.bis)] || Object.values(S.stock || {}).find(v => v && lc(v.branch) === lc(x.base) && (v.bisnis || "HG") === x.bis && v.batch === b && v.kind !== "bulk");
    if (stkHasAkhir(ak)) {
      const val = list => list.reduce((s, i) => rcCol(catOf(i)) === null ? s : s + num(i.qty) * num(i.price), 0);
      const awal = val(stkAwalItems(ak.branch, b, x.bis).items), akhir = val(ak.items.filter(i => i.curQty !== "" && i.curQty != null).map(i => ({ kategori: i.kategori, qty: i.curQty, price: i.price })));
      x.pakai += awal + y.direct + y.mw - akhir; x.nAudit++;
    } else {
      x.pakai += y.out - y.ret; if (y.out || y.ret || y.direct) x.nSys++;
      // Revisi Food Cost (Manual) dari Cost Recap: kategori yang direvisi Tim WH memakai angka revisi (= Food Cost Final), gas tetap di luar food cost
      const rv = Object.entries(rcInputs(x.base, b, x.bis).foodRev || {}).filter(([c, v]) => c !== "Gas LPG/Alam" && rcRevSet(v));
      if (rv.length) { const fc = rcFoodAuto(x.base, b, x.bis);
        if (fc.data) { const a = rcFoodCols(fc).auto; rv.forEach(([c, v]) => { x.pakai += num(v.v) - (a[c] || 0); }); x.nRev++; } else if (fc.loading) x.revWait++; }
    }
  }
  // target cost/box & avg price dari Cost Recap (batch tanpa isian memakai isian terakhir branch itu), ditimbang jumlah box
  for (const x of m.values()) for (const b of batches) {
    const bx = boxBB.get(lc(x.loc) + "|" + b) || 0, inp = rcInputs(x.base, b, x.bis), tg = RC_COLS.reduce((s, c) => s + num((inp.targets || {})[c]), 0), av = num(inp.avgPrice);
    const w = bx || (batches.length === 1 ? 1 : 0);
    if (inp.gas !== "" && inp.gas != null) x.direct += num(inp.gas);   // Gas LPG/Alam isian manual Cost Recap
    if (tg && w) { x.tgW += tg * w; x.tgBox += w; } if (av && w) { x.avW += av * w; x.avBox += w; }
  }
  const fin = x => { x.src = x.nAudit && !x.nSys ? "audit" : x.nAudit ? "campuran" : "sistem"; x.dTot = x.direct + x.mw; x.target = x.tgBox ? x.tgW / x.tgBox : 0; x.avg = x.avBox ? x.avW / x.avBox : 0;
    x.fcBox = x.box ? x.pakai / x.box : null; x.wsBox = x.box ? x.waste / x.box : null; x.actBox = x.box ? (x.direct + x.mw + x.indirect) / x.box : null;
    x.pFc = x.fcBox != null && x.avg ? x.fcBox / x.avg : null; x.pCost = x.actBox != null && x.avg ? x.actBox / x.avg : null;
    x.status = x.fcBox == null || !x.target ? "" : x.fcBox > x.target ? "over" : "ok"; return x; };
  for (const [k, x] of m) if (x.base === "DC") m.delete(k);
  const rows = [...m.values()].map(fin);
  const T = fin(rows.reduce((t, x) => { ["box", "direct", "indirect", "mw", "out", "ret", "waste", "tgW", "tgBox", "avW", "avBox", "pakai", "nAudit", "nSys", "nRev", "revWait"].forEach(k => t[k] += x[k]); return t; },
    { branch: "Semua branch", box: 0, direct: 0, indirect: 0, mw: 0, out: 0, ret: 0, waste: 0, tgW: 0, tgBox: 0, avW: 0, avBox: 0, pakai: 0, nAudit: 0, nSys: 0, nRev: 0, revWait: 0 }));
  // by(branch): per nama branch (gabungan bisnis bila mode Semua brand)
  const by = br => { const rs = rows.filter(r => lc(r.base) === lc(br) || lc(r.branch) === lc(br)); if (rs.length <= 1) return rs[0];
    return fin(rs.reduce((t, x) => { ["box", "direct", "indirect", "mw", "out", "ret", "waste", "tgW", "tgBox", "avW", "avBox", "pakai", "nAudit", "nSys", "nRev", "revWait"].forEach(k => t[k] += x[k]); return t; },
      { branch: br, base: br, box: 0, direct: 0, indirect: 0, mw: 0, out: 0, ret: 0, waste: 0, tgW: 0, tgBox: 0, avW: 0, avBox: 0, pakai: 0, nAudit: 0, nSys: 0, nRev: 0, revWait: 0 })); };
  return { rows, T, dcDirect, by };
}
const pctS = v => v == null ? "—" : (v * 100).toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
const rpBox = v => v == null ? "—" : rp(Math.round(v));
const ST_LBL = { over: "Over Budget", ok: "On Budget", "": "Belum lengkap" };
const ST_COL = { over: "#d64545", get ok() { return hgLeaf(); }, "": "#b9c6bd" };

/* ---- peta: seluruh Indonesia, bisa zoom & geser, tombol layar penuh ---- */
const mapView = () => S.hMap || { x: 0, y: 0, w: MAP.W, h: MAP.H };
function mapApply(svg) {
  svg = svg || document.getElementById("hdMap"); if (!svg) return;
  const v = mapView(), rc = svg.getBoundingClientRect(), u = rc.width ? Math.max(v.w / rc.width, v.h / rc.height) : v.w / MAP.W;   // satuan peta per piksel layar
  const zoomed = v.w < MAP.W * 0.6, big = document.fullscreenElement && document.fullscreenElement.id === "hdMapFs" ? 1.5 : 1;
  svg.setAttribute("viewBox", `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`);
  svg.querySelectorAll(".hd-pin circle").forEach(c => { c.setAttribute("r", (+c.dataset.r * u * (zoomed ? 1.1 : .8) * big).toFixed(2)); c.setAttribute("stroke-width", (1.6 * u).toFixed(2)); });
  const txt = (t, size, extraDy) => { size *= big; extraDy *= big; t.setAttribute("font-size", (size * u).toFixed(2)); t.setAttribute("stroke-width", (3 * u).toFixed(2));
    const sc = (zoomed ? 1 : .75) * big; t.setAttribute("x", (+t.dataset.x + +t.dataset.dx * sc * u).toFixed(1)); t.setAttribute("y", (+t.dataset.y + (+t.dataset.dy * sc + extraDy) * u).toFixed(1)); };
  svg.querySelectorAll(".hd-lbl").forEach(t => txt(t, zoomed ? 13 : 10.5, 0));
  svg.querySelectorAll(".hd-sub").forEach(t => { t.style.display = zoomed ? "" : "none"; txt(t, 11.5, 14); });
  svg.querySelectorAll(".hd-land").forEach(p => p.setAttribute("stroke-width", (.8 * u).toFixed(2)));
}
window.addEventListener("resize", () => { if (S.view === "home") mapApply(); });
function mapZoom(f, cx, cy) {   // f < 1 = perbesar; cx, cy = titik tetap (koordinat peta)
  const v = mapView(), w = Math.min(MAP.W, Math.max(MAP.W / 14, v.w * f)), h = w * MAP.H / MAP.W;
  if (cx == null) { cx = v.x + v.w / 2; cy = v.y + v.h / 2; }
  const x = cx - (cx - v.x) * (w / v.w), y = cy - (cy - v.y) * (h / v.h);
  S.hMap = mapClamp({ x, y, w, h }); mapApply();
}
function mapClamp(v) { v.x = Math.min(Math.max(v.x, 0), MAP.W - v.w); v.y = Math.min(Math.max(v.y, 0), MAP.H - v.h); return v; }
function mapPt(svg, e) { const r = svg.getBoundingClientRect(), v = mapView(), s = Math.max(v.w / r.width, v.h / r.height), ox = (r.width * s - v.w) / 2, oy = (r.height * s - v.h) / 2;
  return [v.x + (e.clientX - r.left) * s - ox, v.y + (e.clientY - r.top) * s - oy, s]; }
// titik branch: list [{k, r, color, tip, sub, subRed}]
function mapPinsHtml(list) {
  return list.map(({ k, r, color, tip, sub, subRed }) => { const [lo, la, dx, dy, end] = BRANCH_LOC[k], x = mx(lo).toFixed(1), y = my(la).toFixed(1);
    return `<g class="hd-pin" data-hbranch="${esc(k)}" tabindex="0" aria-label="${esc(tip)}"><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" data-r="${r.toFixed(1)}" fill="${color}" fill-opacity=".9" stroke="#fff" stroke-width="2"/><title>${esc(tip)}</title></g>`
      + `<text class="hd-lbl" data-x="${x}" data-y="${y}" data-dx="${dx || 10}" data-dy="${dy || 5}" font-weight="600" fill="#29402f" paint-order="stroke" stroke="#e7f0f4" pointer-events="none" ${end ? 'text-anchor="end"' : ""}>${esc(k)}</text>`
      + (sub ? `<text class="hd-sub" data-x="${x}" data-y="${y}" data-dx="${dx || 10}" data-dy="${dy || 5}" fill="${subRed ? "#b3261e" : "#4a5c50"}" paint-order="stroke" stroke="#e7f0f4" pointer-events="none" ${end ? 'text-anchor="end"' : ""}>${esc(sub)}</text>` : ""); }).join("");
}
function mapFrame(pins, legend, aria) {
  const v = mapView(), fs = document.fullscreenElement && document.fullscreenElement.id === "hdMapFs";
  return `<div class="hd-mapwrap" id="hdMapFs"><svg id="hdMap" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" class="hd-map" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(aria)}">
      <rect x="-2000" y="-2000" width="${MAP.W + 4000}" height="${MAP.H + 4000}" fill="#e7f0f4"/>
      <path class="hd-land" d="${HG_MAP.NB}" fill="#eef1ec" stroke="#c9d3cc" stroke-linejoin="round"/>
      <path class="hd-land" d="${HG_MAP.ID}" fill="#d5e6d7" stroke="#97b59d" stroke-linejoin="round"/>${pins}</svg>
    <div class="hd-mapctl"><button type="button" class="hd-mbtn" data-hmap="in" title="Perbesar" aria-label="Perbesar peta">+</button><button type="button" class="hd-mbtn" data-hmap="out" title="Perkecil" aria-label="Perkecil peta">−</button><button type="button" class="hd-mbtn" data-hmap="reset" title="Lihat seluruh Indonesia" aria-label="Lihat seluruh Indonesia">⤢</button></div>
    <div class="hd-maplg">${legend.map(([c, l]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}</div>
    <button type="button" class="hd-mbtn hd-fsbtn" data-hmap="fs" title="${fs ? "Keluar layar penuh" : "Layar penuh"}" aria-label="${fs ? "Keluar layar penuh" : "Peta layar penuh"}">${fs ? FS_OUT : FS_IN}</button>
    <div class="hd-tip" id="hdTip" hidden></div></div>`;
}
const FS_IN = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
const FS_OUT = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
function homeMap(C0, branchSel) {
  const shown = Object.keys(BRANCH_LOC).filter(k => !branchSel || k === branchSel), maxBox = Math.max(...shown.map(k => (C0.by(k) || {}).box || 0), 1);
  const pins = mapPinsHtml(shown.map(k => { const d = C0.by(k), st = d ? d.status : "";
    return { k, r: d && d.box ? 7 + 11 * Math.sqrt(d.box / maxBox) : 6, color: ST_COL[st],
      tip: d ? `${k} · ${ST_LBL[st]}\nTotal box ${fmt(d.box)} · Food cost/box ${rpBox(d.fcBox)} · Target ${d.target ? rp(Math.round(d.target)) : "belum diisi"}\n%Food cost ${pctS(d.pFc)} · Actual cost/box ${rpBox(d.actBox)} · %Cost ${pctS(d.pCost)} · Waste/box ${rpBox(d.wsBox)}` : k + " · belum ada data",
      sub: d && d.fcBox != null ? rp(Math.round(d.fcBox)) + "/box" : "", subRed: st === "over" }; }));
  return mapFrame(pins, [[ST_COL.over, "Over Budget"], [ST_COL.ok, "On Budget"], [ST_COL[""], "Belum lengkap"]], "Peta status budget per branch");
}

// deret periode untuk grafik tren: 8 batch terakhir, atau 6 bulan terakhir
function homeTrend(P) {
  if (P.per === "month") {
    const m = S.hMonth || todayStr().slice(0, 7), out = []; let [y, mo] = m.split("-").map(Number);
    for (let i = 0; i < 6; i++) { const ms = y + "-" + pad(mo); out.unshift({ label: monthLabel(ms).replace(/ \d{4}$/, ""), batches: BATCHES.filter(b => ((batchPeriod(b) || {}).start || "").slice(0, 7) === ms) }); mo--; if (!mo) { mo = 12; y--; } }
    return out.filter(x => x.batches.length);
  }
  const i = BATCHES.indexOf(P.b); return BATCHES.slice(Math.max(0, i - 7), i + 1).map(b => ({ label: bLabel(b), batches: [b] }));
}
function hbarsTarget(rows) {   // rows: [{label, v, t, st}] food cost/box vs target
  if (!rows.length) return '<div class="empty">Belum ada data.</div>';
  const max = Math.max(...rows.map(r => Math.max(r.v || 0, r.t || 0)), 1);
  return `<div class="hd-hbars">${rows.map(r => `<div class="hd-hrow" title="${esc(r.label)}: Food cost/box ${rpBox(r.v)} · Target ${r.t ? rp(Math.round(r.t)) : "belum diisi"}"><span class="lb">${esc(r.label)}</span>
    <span class="bar" style="position:relative"><i style="width:${((r.v || 0) / max * 100).toFixed(1)}%;background:${ST_COL[r.st] === ST_COL[""] ? "#8fb39a" : ST_COL[r.st]}"></i>${r.t ? `<b class="hc-tick" style="left:${(r.t / max * 100).toFixed(1)}%"></b>` : ""}</span><span class="v">${r.v == null ? "—" : hdRp(r.v)}</span></div>`).join("")}</div>
    <div class="hd-legend"><span><i style="background:${ST_COL.over}"></i>Over Budget</span><span><i style="background:${ST_COL.ok}"></i>On Budget</span><span><i style="background:#17261e;width:3px"></i>Target</span></div>`;
}
function vHomeCost() {
  const P = homePeriod(), today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), cur = currentBatch();
  const TR = P.batches.length ? homeTrend(P) : [];
  const allB = [...new Set([...P.batches, ...P.prev, ...TR.flatMap(x => x.batches)])].sort(), data = homeCostData(allB), hb = homeBranch();
  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  const months = [...new Set(BATCHES.map(b => ((batchPeriod(b) || {}).start || "").slice(0, 7)).filter(m => m && m <= todayStr().slice(0, 7)))].sort().reverse();
  const today2 = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  let h = `<section class="hd-top">${homeTabs()}<span style="flex:1"></span><div class="hd-date"><b>${esc(today2)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bLabel(cur) : "—")}</b></div>
      <div class="hd-filters"><span class="row" style="gap:6px"><label for="hPer" class="muted">Periode</label><select id="hPer">${opt("batch", "Per batch", P.per)}${opt("month", "Per bulan", P.per)}</select>
        ${P.per === "month" ? `<select id="hMonth" aria-label="Bulan">${months.map(m => opt(m, monthLabel(m), S.hMonth || todayStr().slice(0, 7))).join("")}</select>` : batchPicker("hBatch", P.b, { list: BATCHES.filter(k => ((batchPeriod(k) || {}).start || "") <= todayStr()) })}</span>
      ${homeBisSel()}<span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${homeBranchOpts(hb)}</select></span></div></section>`;
  if (!P.batches.length) return h + `<section class="panel"><div class="empty">Belum ada batch di periode ini (cek Master Batch).</div></section>`;
  if (!data) return h + `<section class="panel"><div class="empty">Memuat data biaya…</div></section>`;
  const C0 = homeCostCalc(P.batches, data), Cp = homeCostCalc(P.prev, data), pick = C => hb ? (C.by(hb) || null) : C.T;
  const X = pick(C0) || homeCostCalc([], {}).T, Xp = pick(Cp);
  const cmp = (a, b, fm, upBad = true) => { if (!P.prev.length || b == null || a == null) return esc(P.prevLabel ? P.prevLabel + ": —" : ""); const d = a - b;
    return `${esc(P.prevLabel)}: ${fm(b)}${Math.abs(d) > 1e-9 ? ` · <span style="color:${(d > 0) === upBad ? "var(--tomato)" : "var(--leaf)"}">${d > 0 ? "▲" : "▼"} ${fm(Math.abs(d))}</span>` : ""}`; };
  const ki = (label, val, sub, cls = "") => `<div class="hd-ki ${cls}"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  const rpR = v => rp(Math.round(v));
  const rowsAll = C0.rows.filter(r => r.box || r.pakai || r.direct || r.mw);
  const overN = rowsAll.filter(r => r.status === "over").length, okN = rowsAll.filter(r => r.status === "ok").length, naN = rowsAll.length - overN - okN;
  const stCls = X.status === "over" ? "over" : X.status === "ok" ? "ok" : "na";
  const rows = rowsAll.filter(r => !hb || r.base.toLowerCase() === hb.toLowerCase())
    .sort((a, b) => ({ over: 0, ok: 1, "": 2 }[a.status] - { over: 0, ok: 1, "": 2 }[b.status]) || (b.fcBox || 0) - (a.fcBox || 0));
  const unknown = rowsAll.filter(r => !BRANCH_LOC[r.base]);
  // tren
  const T = TR.map(x => { const c = homeCostCalc(x.batches, data), y = pick(c) || {}; return { label: x.label, fc: y.fcBox || 0, tg: y.target || 0, act: y.actBox || 0, box: y.box || 0 }; });
  const pctGauge = (v, label, sub, bad) => gauge(v == null ? 0 : v * 100, label, sub, v == null ? C.grid : bad ? "#d64545" : hgLeaf());
  h += `<div class="hd-grid">
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Indikator utama · Cost</h2><span class="hint">${esc(P.label)} · ${esc(hb || "semua branch")}</span></header>
        <div class="hc-st ${stCls}"><span>Status</span><b>${X.status === "over" ? "⚠ " : ""}${ST_LBL[X.status]}</b><small>${X.status ? (X.status === "over" ? "Food cost/box di atas target " + rpR(X.fcBox - X.target) : "Sisa " + rpR(X.target - X.fcBox) + "/box dari target") : "butuh box, Out/Return, dan target"}</small></div>
        ${ki("Total box", fmt(X.box), cmp(X.box, Xp && Xp.box, fmt, false))}
        ${ki("Direct cost", rpR(X.dTot), (X.mw ? "Regular " + hdRp(X.direct) + " · dari Mini Warehouse " + hdRp(X.mw) + " · " : "") + cmp(X.dTot, Xp && Xp.dTot, v => hdRp(v)))}
        ${!hb ? ki("Direct cost DC", rpR(C0.dcDirect), "pembelian Bulk DC (CK Bumbu) · " + cmp(C0.dcDirect, P.prev.length ? Cp.dcDirect : null, v => hdRp(v))) : ""}
        ${ki("Food Cost", rpR(X.pakai), (X.src === "audit" ? "Stok opname audit" : X.src === "campuran" ? "Audit + sementara Out − Return (" + X.nSys + " belum diaudit)" : "Sementara Out − Return (stok audit belum diisi)") + (X.nRev ? " · pakai revisi Tim WH di " + X.nRev + " batch" : "") + (X.revWait ? " · memuat revisi…" : "") + " · " + cmp(X.pakai, Xp && Xp.pakai, v => hdRp(v)))}
        ${ki("Target cost/box", X.target ? rpR(X.target) : "—", X.target ? "dari Cost Recap" : "isi di Cost Recap")}
        ${ki("Food cost/box", rpBox(X.fcBox), cmp(X.fcBox, Xp && Xp.fcBox, rpR), X.status === "over" ? "bad" : "")}
        ${ki("% Food cost", pctS(X.pFc), X.avg ? "food cost/box ÷ avg price " + rpR(X.avg) : "isi avg price di Cost Recap")}
        ${ki("Actual cost/box", rpBox(X.actBox), cmp(X.actBox, Xp && Xp.actBox, rpR))}
        ${ki("% Cost", pctS(X.pCost), "actual cost/box ÷ avg price")}
        ${ki("Waste/box", rpBox(X.wsBox), rpR(X.waste) + " waste")}</section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Peta status budget</h2><span class="hint">Ukuran titik = jumlah box · scroll/tombol +− untuk zoom · klik titik untuk filter branch</span></header>
        ${homeMap(C0, hb)}${unknown.length ? `<p class="hint" style="padding:0 16px">Belum ada lokasi di peta: ${unknown.map(r => esc(r.branch)).join(", ")}</p>` : ""}</section>
      <section class="panel hd-card"><header><h2>Status budget branch</h2><span class="hint">${fmt(rowsAll.length)} branch · ${esc(P.label)}</span></header>
        <div class="hd-rings" style="grid-template-columns:repeat(3,1fr)">${ring(overN, rowsAll.length, "Over Budget", ST_COL.over, "branch")}${ring(okN, rowsAll.length, "On Budget", ST_COL.ok, "branch")}${ring(naN, rowsAll.length, "Belum lengkap", "#8a9a90", "branch")}</div></section>
      <section class="panel hd-card"><header><h2>Food cost/box per branch</h2><span class="hint">${esc(P.label)}</span></header>${hbarsTarget(rows.filter(r => r.fcBox != null).map(r => ({ label: r.branch, v: r.fcBox, t: r.target, st: r.status })))}</section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Persentase biaya</h2><span class="hint">÷ avg price</span></header>
        <div class="hd-gauges">${pctGauge(X.pFc, "% Food cost", X.fcBox != null ? rpBox(X.fcBox) + "/box" : "—", X.status === "over")}${gauge(X.pCost == null ? 0 : X.pCost * 100, "% Cost", X.actBox != null ? rpBox(X.actBox) + "/box" : "—", X.pCost == null ? C.grid : C.pay)}</div></section>
      <section class="panel hd-card"><header><h2>Food cost vs actual cost vs target</h2><span class="hint">per box · ${P.per === "month" ? "per bulan" : "per batch"}</span></header>${T.length ? lines3(T.map(x => x.label), [["Food cost/box", hgLeaf(), T.map(x => x.fc)], ["Actual cost/box", "#e8a33d", T.map(x => x.act)], ["Target cost/box", "#d64545", T.map(x => x.tg), 1]]) : '<div class="empty">Belum ada data.</div>'}</section>
      <section class="panel hd-card"><header><h2>Trend box</h2><span class="hint">box HG · ${P.per === "month" ? "per bulan" : "per batch"}</span></header>${T.length ? colBars(T.map(x => x.label), T.map(x => x.box), "Total box", "#2f6fb0") : '<div class="empty">Belum ada data.</div>'}</section>
    </div>
  </div>
  <section class="panel hd-card" style="margin-top:14px"><header><h2>Per branch · ${esc(P.label)}</h2><span class="hint">urut: Over Budget dulu · klik baris untuk filter branch</span></header>
    ${rows.length ? `<div class="tw"><table class="hc-tbl"><thead><tr><th>Branch</th><th class="n">Total box</th><th class="n">Direct cost</th><th class="n">Food Cost</th><th class="n">Target cost/box</th><th class="n">Food cost/box</th><th class="n">% Food cost</th><th class="n">Actual cost/box</th><th class="n">% Cost</th><th class="n">Waste/box</th><th>Status</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.status === "over" ? "hc-over" : ""}" data-hbranch="${esc(r.base)}" style="cursor:pointer"><td>${esc(r.branch)}</td><td class="n">${fmt(r.box)}</td><td class="n" title="${r.mw ? "Regular " + fmt(Math.round(r.direct)) + " + dari Mini Warehouse " + fmt(Math.round(r.mw)) : ""}">${fmt(Math.round(r.dTot))}</td><td class="n">${fmt(Math.round(r.pakai))}</td><td class="n">${r.target ? fmt(Math.round(r.target)) : "—"}</td><td class="n"><b>${r.fcBox == null ? "—" : fmt(Math.round(r.fcBox))}</b></td><td class="n">${pctS(r.pFc)}</td><td class="n">${r.actBox == null ? "—" : fmt(Math.round(r.actBox))}</td><td class="n">${pctS(r.pCost)}</td><td class="n">${r.wsBox == null ? "—" : fmt(Math.round(r.wsBox))}</td>
        <td>${r.status ? `<span class="hc-pill ${r.status}">${ST_LBL[r.status]}</span>` : '<span class="muted" title="Butuh box, Out/Return, dan target">Belum lengkap</span>'}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Belum ada data biaya di periode ini.</div>'}
    <p class="hint" style="padding:0 16px 12px">Food cost/box = Food Cost ÷ box HG (Food Cost = stok opname audit: Stock Awal + direct cost + mutasi − Stock Akhir; sementara Out − Return bila audit belum diisi; kategori yang direvisi Tim WH di Cost Recap memakai angka revisi, sama dengan Food Cost Final). Direct cost branch = GR Regular + mutasi bersih (masuk dari Mini Warehouse / kitchen lain − keluar ke kitchen lain). Actual cost/box = (direct + indirect cost) ÷ box. % Food cost dan % Cost dibagi avg price; target dan avg price dari Cost Recap (batch yang belum diisi memakai isian terakhir branch itu). Over Budget = food cost/box di atas target cost/box.${P.per === "month" ? " Per bulan = gabungan batch yang mulai di bulan itu (" + P.batches.map(bLabel).join(", ") + "); target dan avg price ditimbang jumlah box." : ""}${data.err ? " ⚠ " + esc(data.err) : ""}</p></section>`;
  return h;
}

function vHomePo() {
  const scope = S.hScope || "period"; const [f, t] = monthRange(period());
  const inScope = x => scope === "all" || (x.date >= f && x.date <= t);
  const allBills = homeTx().filter(x => x.type === "bill" && (!homeBranch() || x.branch === homeBranch()));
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
  const pins = mapPinsHtml(Object.keys(BRANCH_LOC).filter(k => !homeBranch() || k === homeBranch()).map(k => { const d = br.get(k) || { a: 0, b: 0, sisa: 0 }, v = d.a + d.b;
    return { k, r: v ? 7 + 13 * Math.sqrt(v / maxB) : 5, color: v ? (d.sisa ? "#e8a33d" : hgLeaf()) : "#b9c6bd", sub: v ? hdRp(v) : "",
      tip: `${k} · Nilai PO ${rp(v)} (Regular ${rp(d.a)} · Bulk ${rp(d.b)})\nDibayar ${rp(d.paid || 0)} · Belum dibayar ${rp(d.sisa)} · Reject ${rp(d.rej || 0)}` }; }));
  const map = mapFrame(pins, [[hgLeaf(), "Lunas"], ["#e8a33d", "Ada belum dibayar"], ["#b9c6bd", "Belum ada PO"]], "Peta nilai PO per branch");
  const unknown = brRows.filter(r => !BRANCH_LOC[r.label] && r.label !== "Tanpa branch");
  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  S.hmCtx = { from: mFrom, to: mTo, branch: homeBranch(), kind: "" };
  const ki = (label, val, sub, b) => `<div class="hd-ki${b ? " click" : ""}"${b ? ` role="button" tabindex="0" title="Klik untuk rincian per PO" data-pmb="${b}" data-pmctx="home"` : ""}><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  return `<section class="hd-top">${homeTabs()}<span style="flex:1"></span><div class="hd-date"><b>${esc(today)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bFull(cur) : "—")}</b></div>
      <div class="hd-filters">${homeBisSel()}<span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${homeBranchOpts(homeBranch())}</select></span>
      <span class="row" style="gap:6px"><label for="hScope" class="muted">Cakupan</label><select id="hScope">${opt("period", "Periode " + monthLabel(period()), scope)}${opt("all", "Semua periode", scope)}</select></span>
      </div></section>
  <div class="hd-grid">
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Indikator utama · By PO</h2><span class="hint">${esc(scopeLbl)} · tanggal PO</span></header>
        ${!mon ? '<div class="empty">Memuat nilai PO…</div>' : ki("Total nilai PO", rp(tot), fmt(M.po || 0) + " PO · " + fmt(M.items || 0) + " item", "total") + ki("Paid", rp(dibayar), tot ? Math.round(dibayar / tot * 100) + "% dari total" : "—", "paid")
          + ki("Unpaid", rp(belum), "belum dibayar & belum di-reject", "unpaid") + ki("Reject", rp(M.reject || 0), "item ditolak / batal / qty kurang", "reject") + ki("Selisih invoice", rp(M.selisih || 0), "nilai PO item lunas − nominal dibayar", "selisih")}</section>
      <section class="panel hd-card"><header><h2>Nilai PO per branch</h2></header>
        <div class="hd-legend" style="padding:0 16px"><span><i style="background:${C.reg}"></i>Regular</span><span><i style="background:${C.bulk}"></i>Bulk</span></div>${hbars(brRows)}</section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Peta branch</h2><span class="hint">Ukuran titik = nilai PO · scroll/tombol +− untuk zoom · arahkan kursor ke titik</span></header>
        ${map}
        ${unknown.length ? `<p class="hint" style="padding:0 16px">Belum ada lokasi di peta: ${unknown.map(r => esc(r.label)).join(", ")}</p>` : ""}</section>
      <section class="panel hd-card"><header><h2>Status PO Warehouse</h2><span class="hint">${S.hst.loading && !S.hst.data ? "Memuat…" : stTotal.toLocaleString("id-ID") + " PO sejak 1 Nov" + (scope === "all" ? "" : " · " + esc(monthLabel(period())))}</span></header>
        <div class="hd-rings" style="grid-template-columns:repeat(3,1fr)">${ring(st["Open"] || 0, stTotal, "Open", "#8a9a90")}${ring(st["In Progress"] || 0, stTotal, "In Progress", "#e8a33d")}${ring(st["Closed"] || 0, stTotal, "Closed", hgLeaf())}</div></section>
    </div>
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Kesehatan proses</h2></header>
        <div class="hd-gauges">${gauge(grN ? grArr / grN * 100 : 0, "Tgl kedatangan terisi", grArr + " dari " + grN + " GR")}${gauge(tot - num(M.reject) > 0 ? (dibayar + num(M.selisih)) / (tot - num(M.reject)) * 100 : 0, "PO terselesaikan", "lunas dari nilai PO (tanpa reject)")}</div></section>
      <section class="panel hd-card"><header><h2>Nilai PO vs dibayar</h2><span class="hint">per batch</span></header>${bKeys.length ? barLine(bLbl, bKeys.map(k => bt.get(k).beli), bKeys.map(k => bt.get(k).bayar), "Nilai PO", "Dibayar") : '<div class="empty">Belum ada data.</div>'}</section>
      <section class="panel hd-card"><header><h2>Regular vs Bulk</h2><span class="hint">per batch</span></header>${bKeys.length ? area2(bLbl, bKeys.map(k => bt.get(k).reg), bKeys.map(k => bt.get(k).bulk), "Regular", "Bulk") : '<div class="empty">Belum ada data.</div>'}</section>
    </div>
  </div>`;
}

const homeTabs = () => `<div class="hd-tabs" role="tablist"><button type="button" role="tab" class="${(S.hTab || "cost") === "cost" ? "on" : ""}" aria-selected="${(S.hTab || "cost") === "cost"}" data-htab="cost">Cost Recap</button><button type="button" role="tab" class="${S.hTab === "po" ? "on" : ""}" aria-selected="${S.hTab === "po"}" data-htab="po">Dashboard</button></div>${document.body.classList.contains("tv") ? '<button class="btn sm" id="hTvOff" title="Keluar Mode TV">✕ Keluar Mode TV</button>' : ""}`;
vHome = function () { return S.hTab === "po" ? vHomePo() : vHomeCost(); };

BATCH_HOOKS.hBatch = y => { const l = BATCHES.filter(k => bYearOf(k) === +y && (batchPeriod(k) || {}).start <= todayStr()); S.hBatch = l.slice(-1)[0] || S.hBatch; };
// render ulang dilewati selama peta layar penuh (agar layar penuh tidak tertutup); diulang saat keluar
const _homeRender1 = render;
render = function () {
  if (S.view === "home" && document.fullscreenElement && document.fullscreenElement.id === "hdMapFs") { S.hPending = true; return; }
  _homeRender1.apply(this, arguments);
  if (S.view === "home") mapApply();
};

// tooltip peta
document.addEventListener("mousemove", e => {
  const tip = document.getElementById("hdTip"); if (!tip) return;
  if (S.hDrag) { tip.hidden = true; return; }
  const g = e.target.closest && e.target.closest(".hd-pin");
  if (!g) { tip.hidden = true; return; }
  const wrap = tip.parentElement.getBoundingClientRect();
  tip.textContent = g.querySelector("title").textContent; tip.hidden = false;
  tip.style.left = Math.min(e.clientX - wrap.left + 12, wrap.width - 300) + "px"; tip.style.top = (e.clientY - wrap.top + 12) + "px";
});
// zoom roda mouse & geser
document.addEventListener("wheel", e => {
  const svg = e.target.closest && e.target.closest("#hdMap"); if (!svg) return;
  e.preventDefault(); const [x, y] = mapPt(svg, e); mapZoom(e.deltaY < 0 ? 0.8 : 1.25, x, y);
}, { passive: false });
document.addEventListener("pointerdown", e => {
  const svg = e.target.closest && e.target.closest("#hdMap"); if (!svg || e.button !== 0) return;
  const [, , s] = mapPt(svg, e), v = mapView(); S.hDrag = { sx: e.clientX, sy: e.clientY, v: { ...v }, s, moved: false };
});
document.addEventListener("pointermove", e => {
  const d = S.hDrag; if (!d) return;
  const dx = e.clientX - d.sx, dy = e.clientY - d.sy; if (!d.moved && Math.hypot(dx, dy) < 4) return;
  d.moved = true; S.hMap = mapClamp({ ...d.v, x: d.v.x - dx * d.s, y: d.v.y - dy * d.s }); mapApply();
  const svg = document.getElementById("hdMap"); if (svg) svg.style.cursor = "grabbing";
});
document.addEventListener("pointerup", () => { const d = S.hDrag; if (!d) return; setTimeout(() => { S.hDrag = null; }, 0); const svg = document.getElementById("hdMap"); if (svg) svg.style.cursor = ""; if (d.moved) S.hDragMoved = Date.now(); });
document.addEventListener("click", e => {
  const tb = e.target.closest && e.target.closest("[data-htab]");
  if (tb) { S.hTab = tb.dataset.htab; return render(); }
  const mb = e.target.closest && e.target.closest("[data-hmap]");
  if (mb) {
    const a = mb.dataset.hmap;
    if (a === "in") return mapZoom(0.67); if (a === "out") return mapZoom(1.5);
    if (a === "reset") { S.hMap = null; return mapApply(); }
    if (a === "fs") { const el = document.getElementById("hdMapFs");
      try { if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen(); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); } catch { /* abaikan */ }
      return; }
  }
  const pin = e.target.closest && e.target.closest("[data-hbranch]");
  if (pin && S.view === "home" && seesAll()) {
    if (S.hDragMoved && Date.now() - S.hDragMoved < 300) return;
    if (document.fullscreenElement) return;
    S.hBranch = S.hBranch === pin.dataset.hbranch ? "" : pin.dataset.hbranch; return render();
  }
  const tvb = e.target.closest && e.target.closest("#hTv,#hTvOff"); if (!tvb) return;
  const on = !document.body.classList.contains("tv");
  document.body.classList.toggle("tv", on);
  try { if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); else if (!on && document.fullscreenElement) document.exitFullscreen(); } catch { /* abaikan */ }
  render();
});
document.addEventListener("change", e => {
  const id = e.target.id;
  if (id === "hPer") { S.hPer = e.target.value; return render(); }
  if (id === "hBatch") { S.hBatch = e.target.value; return render(); }
  if (id === "hMonth") { S.hMonth = e.target.value; return render(); }
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && document.body.classList.contains("tv")) { document.body.classList.remove("tv"); if (S.view === "home") render(); return; }
  if (S.view !== "home") return;
  const fsMap = document.fullscreenElement && document.fullscreenElement.id === "hdMapFs";
  const b = document.querySelector('[data-hmap="fs"]');
  if (b) { b.title = fsMap ? "Keluar layar penuh" : "Layar penuh"; b.innerHTML = fsMap ? FS_OUT : FS_IN; }
  if (!fsMap && S.hPending) { S.hPending = false; render(); }
  requestAnimationFrame(() => mapApply()); setTimeout(() => mapApply(), 250);
});
