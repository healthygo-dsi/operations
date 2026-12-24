/* Main Dashboard – tab "PR vs PO": PR vs PO vs GR per branch & item untuk satu batch (setara sheet Summary / Dashboard By PO).
 * Data dari server (hg_prpo), satu batch sekali muat. PR tambahan tidak dipisah (di sistem sudah tergabung di PR). */
const PP_COLS = ["Branch", "Kategori", "Item", "UOM", "Qty PR", "Harga PR", "Nilai PR", "Qty PO", "Harga PO", "Nilai PO", "Sisa qty", "Sisa budget", "Selisih harga", "Qty GR", "Harga GR", "Nilai GR"];
const ppQ = n => (+n || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const ppSt = () => S.hpp || (S.hpp = { key: "", data: null, loading: false, err: "", errKey: "", errAt: 0, wantKey: "" });
function ppBatch() { if (!S.hpBatch) S.hpBatch = currentBatch() || BATCHES.slice(-1)[0] || ""; return S.hpBatch; }
function ppLoad(batch, branch) {
  const st = ppSt(), key = [batch, branch, S.hBis || ""].join("|");
  if (!batch || st.key === key || (st.loading && st.wantKey === key)) return;
  if (st.errKey === key && Date.now() - st.errAt < 60000) return;
  st.loading = true; st.wantKey = key; st.err = "";
  S.db.prpo(batch, branch).then(d => { if (st.wantKey !== key) return; st.data = d || []; st.key = key; })
    .catch(e => { st.err = (e && e.message) || String(e); st.errKey = key; st.errAt = Date.now(); })
    .finally(() => { if (st.wantKey === key) st.loading = false; if (S.view === "home" && S.hTab === "prpo") render(); });
}
// baris: [branch, item, kategori, uom, qtyPR, nilaiPR, qtyPO, nilaiPO, qtyGR, nilaiGR, grup]
function ppRows() {
  const st = ppSt(), grp = S.hpGrp === undefined ? "Bahan Baku" : S.hpGrp;
  return (st.data || []).filter(r => !grp || r[10] === grp).map(r => {
    const [branch, item, cat, uom, prq, prv, poq, pov, grq, grv] = r;
    const prp = prq ? prv / prq : 0, pop = poq ? pov / poq : 0, grp_ = grq ? grv / grq : 0;
    return { branch, item, cat, uom, prq: +prq, prv: +prv, prp, poq: +poq, pov: +pov, pop, grq: +grq, grv: +grv, grp: grp_,
      sq: prq - poq, sb: prv - pov, dp: prq && poq ? prp - pop : null };
  });
}
function ppKi(label, val, sub, tone) { return `<div class="hd-ki"><span>${label}</span><b${tone ? ` style="color:${tone}"` : ""}>${val}</b><small>${sub || ""}</small></div>`; }
function vHomePrpo() {
  const batch = ppBatch(), branch = homeBranch(), st = ppSt();
  ppLoad(batch, branch);
  const loaded = st.key === [batch, branch, S.hBis || ""].join("|");
  const rows = loaded ? ppRows() : [];
  const sum = (l, f) => l.reduce((s, x) => s + f(x), 0);
  const tPR = sum(rows, r => r.prv), tPO = sum(rows, r => r.pov), tGR = sum(rows, r => r.grv), sisa = tPR - tPO;
  // per item (gabungan branch)
  const it = new Map();
  rows.forEach(r => { const k = r.item.trim().toLowerCase(); const o = it.get(k) || { item: r.item, uom: r.uom, prq: 0, poq: 0, grq: 0, prv: 0, pov: 0, grv: 0, diff: false }; o.grq += r.grq; o.grv += r.grv; o.prq += r.prq; o.poq += r.poq; o.prv += r.prv; o.pov += r.pov; if (r.dp !== null && Math.abs(r.dp) >= 1) o.diff = true; it.set(k, o); });
  const items = [...it.values()];
  const nSku = items.length, nBelumPo = items.filter(o => o.prq > 0 && o.poq <= 0).length, nTanpaPr = items.filter(o => o.poq > 0 && o.prq <= 0).length, nDiff = items.filter(o => o.diff).length;
  const top = items.filter(o => o.pov > 0).sort((a, b) => b.pov - a.pov).slice(0, 10);
  // per branch
  const bm = new Map(); rows.forEach(r => { const o = bm.get(r.branch) || { b: r.branch, pr: 0, po: 0, gr: 0 }; o.pr += r.prv; o.po += r.pov; o.gr += r.grv; bm.set(r.branch, o); });
  const brs = [...bm.values()].sort((a, b) => b.po - a.po);
  // tabel rincian
  const qq = (S.hpQ || "").trim().toLowerCase();
  const det = rows.filter(r => !qq || (r.item + " " + r.cat + " " + r.branch).toLowerCase().includes(qq));
  S.hpDet = det;
  const PG = 50, pages = Math.max(1, Math.ceil(det.length / PG)); S.tpg = S.tpg || {};
  const pg = Math.min(Math.max(S.tpg.ppdet || 0, 0), pages - 1); S.tpg.ppdet = pg;
  const red = "#c0392b", neg = v => v < 0 ? ` style="color:${red}"` : "";
  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  const grp = S.hpGrp === undefined ? "Bahan Baku" : S.hpGrp;
  const today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), cur = currentBatch();
  const COL = { pr: C.pay, po: hgLeaf(), gr: C.bulk };
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  // komposisi PO per kategori
  const cm = new Map(); rows.forEach(r => { const k = r.cat || "Tanpa kategori"; cm.set(k, (cm.get(k) || 0) + r.pov); });
  const PAL = [hgLeaf(), C.pay, C.bulk, "#8e5bb5", "#c8553d", "#3aa6a0", "#b7950b", "#8a9a90"];
  const cats = [...cm.entries()].filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]);
  const catParts = (cats.length > 7 ? cats.slice(0, 6).concat([["Lainnya", cats.slice(6).reduce((x, e) => x + e[1], 0)]]) : cats).map((e, k) => ({ label: e[0], v: e[1], color: PAL[k % PAL.length] }));
  // status SKU (per item gabungan branch)
  const nSesuai = items.filter(o => o.prq > 0 && o.poq > 0 && !o.diff).length;
  const body = !loaded
    ? `<section class="panel"><div class="empty">${st.err ? "Data PR vs PO gagal dimuat: " + esc(st.err) : "Memuat data PR vs PO…"}</div></section>`
    : !rows.length ? `<section class="panel"><div class="empty">Belum ada PR / PO untuk batch ini.</div></section>`
    : `<div class="pp-kpis">
      ${ppTile("Total nilai PR", rp(tPR), "", COL.pr)}
      ${ppTile("Total nilai PO", rp(tPO), pct(tPO, tPR) + "% dari PR", COL.po)}
      ${ppTile("Sisa budget", rp(sisa), (tPR ? Math.round(sisa / tPR * 100) : 0) + "% dari PR", sisa < 0 ? red : "#5b6b62", sisa < 0)}
      ${ppTile("Total nilai GR", rp(tGR), pct(tGR, tPO) + "% dari PO", COL.gr)}
      <section class="panel pp-gauges">${gauge(pct(tPO, tPR), "PO / PR", hdRp(tPO) + " / " + hdRp(tPR), tPO > tPR ? red : COL.po)}${gauge(pct(tGR, tPO), "GR / PO", hdRp(tGR) + " / " + hdRp(tPO), COL.gr)}</section>
    </div>
    <div class="pp-row3">
      <section class="panel hd-card"><header><h2>Komposisi PO per kategori</h2></header>${ppDonut(catParts, tPO)}</section>
      <section class="panel hd-card"><header><h2>Peta per branch</h2></header>${ppMap(brs, COL)}</section>
      <section class="panel hd-card"><header><h2>Status SKU</h2></header>
        <div class="hd-rings" style="grid-template-columns:repeat(2,1fr)">${ring(nSesuai, nSku, "Harga sama", COL.po, "SKU")}${ring(nDiff, nSku, "Beda harga", C.bulk, "SKU")}${ring(nTanpaPr, nSku, "Tanpa PR", red, "SKU")}${ring(nBelumPo, nSku, "Belum PO", COL.pr, "SKU")}</div>
        <div class="pp-sku"><span>Jumlah SKU</span><b>${nSku.toLocaleString("id-ID")}</b></div></section>
    </div>
    <div class="pp-row2">
      <section class="panel hd-card"><header><h2>PR vs PO vs GR per branch</h2></header>
        <div class="hd-legend" style="padding:10px 16px 0"><span><i style="background:${COL.pr}"></i>PR</span><span><i style="background:${COL.po}"></i>PO</span><span><i style="background:${COL.gr}"></i>GR</span></div>
        ${ppBranchBars(brs, COL)}</section>
      <section class="panel hd-card"><header><h2>Top 10 item pengeluaran tertinggi</h2></header>${ppTop(top, tPO, COL)}</section>
    </div>
  <section class="panel"><header><h2>Rincian per item</h2><span class="hint keep">${det.length.toLocaleString("id-ID")} baris</span>
      <span style="flex:1"></span><input type="search" id="hpQ" placeholder="Cari item / kategori / branch" value="${esc(S.hpQ || "")}" style="max-width:260px"><button class="btn" id="hpCopy">Copy table</button></header>
    <div class="tw"><table class="pp-det"><thead><tr>${PP_COLS.map((c, i) => `<th${i >= 4 ? ' class="n"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>
    ${det.slice(pg * PG, pg * PG + PG).map(r => `<tr><td>${esc(r.branch)}</td><td>${esc(r.cat)}</td><td>${esc(r.item)}</td><td>${esc(r.uom)}</td>
      <td class="n">${ppQ(r.prq)}</td><td class="n">${r.prq ? rp(r.prp) : "—"}</td><td class="n">${rp(r.prv)}</td>
      <td class="n">${ppQ(r.poq)}</td><td class="n">${r.poq ? rp(r.pop) : "—"}</td><td class="n">${rp(r.pov)}</td>
      <td class="n"${neg(r.sq)}>${ppQ(r.sq)}</td><td class="n"${neg(r.sb)}>${rp(r.sb)}</td><td class="n"${r.dp !== null ? neg(r.dp) : ""}>${r.dp === null ? "" : rp(r.dp)}</td>
      <td class="n">${ppQ(r.grq)}</td><td class="n">${r.grq ? rp(r.grp) : "—"}</td><td class="n">${rp(r.grv)}</td></tr>`).join("")}
    </tbody></table></div>${dashPager("ppdet", pg, pages, det.length)}</section>`;
  return `<section class="hd-top">${homeTabs()}<span style="flex:1"></span><div class="hd-date"><b>${esc(today)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bFull(cur) : "—")}</b></div>
      <div class="hd-filters">${homeBisSel()}<span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${homeBranchOpts(branch)}</select></span>
      ${batchPicker("hpBatch", batch)}
      <span class="row" style="gap:6px"><label for="hpGrp" class="muted">Kategori</label><select id="hpGrp">${opt("Bahan Baku", "Bahan baku (food)", grp)}${opt("Packaging", "Packaging & non food", grp)}${opt("", "Semua", grp)}</select></span>
      ${st.loading && loaded ? '<span class="muted">Memuat…</span>' : ""}</div></section>${body}`;
}
function ppTile(label, val, sub, color, warn) {
  return `<section class="panel pp-tile${warn ? " warn" : ""}" style="--pp:${color}"><span>${label}</span><b>${val}</b><small>${sub || "&nbsp;"}</small></section>`;
}
function ppMap(brs, COL) {
  const by = new Map(brs.map(o => [o.b, o]));
  const pins = mapPinsHtml(Object.keys(BRANCH_LOC).filter(k => !homeBranch() || k === homeBranch()).map(k => { const o = by.get(k) || { pr: 0, po: 0, gr: 0 };
    const g = o.po ? Math.min(o.gr / o.po, 1.2) : 0;
    return { k, r: o.po ? 6 + 14 * Math.sqrt(g) : 5, color: !o.po && !o.pr ? "#b9c6bd" : o.po > o.pr ? "#c0392b" : COL.po, sub: o.po ? Math.round(o.gr / o.po * 100) + "% GR" : "",
      tip: `${k} · PR ${rp(o.pr)} · PO ${rp(o.po)} (${o.pr ? Math.round(o.po / o.pr * 100) + "% dari PR" : "tanpa PR"})\nGR ${rp(o.gr)} (${o.po ? Math.round(o.gr / o.po * 100) : 0}% dari PO) · Sisa budget ${rp(o.pr - o.po)}` }; }));
  return mapFrame(pins, [[COL.po, "PO ≤ PR"], ["#c0392b", "PO > PR"], ["#b9c6bd", "Belum ada data"]], "Peta PR vs PO per branch");
}
function ppBranchBars(brs, COL) {
  if (!brs.length) return '<div class="empty">Belum ada data.</div>';
  const max = Math.max(...brs.map(o => Math.max(o.pr, o.po, o.gr)), 1), w = v => (v / max * 100).toFixed(1) + "%";
  return `<div class="pp-bb">${brs.map(o => `<div class="pp-bbr" data-tip="${esc(o.b)} · PR ${rp(o.pr)} · PO ${rp(o.po)} · GR ${rp(o.gr)}">
    <span class="lb">${esc(o.b || "Tanpa branch")}<small${o.po > o.pr ? ' class="over"' : ""}>${o.pr ? Math.round(o.po / o.pr * 100) + "% PO/PR" : "tanpa PR"}</small></span>
    <span class="bars"><i style="width:${w(o.pr)};background:${COL.pr}"></i><i style="width:${w(o.po)};background:${COL.po}"></i><i style="width:${w(o.gr)};background:${COL.gr}"></i></span>
    <span class="v"><em style="color:${COL.pr}">${hdRp(o.pr)}</em><em style="color:${COL.po}">${hdRp(o.po)}</em><em style="color:${COL.gr}">${hdRp(o.gr)}</em></span></div>`).join("")}</div>`;
}
function ppDonut(parts, total) {
  if (!parts.length || !total) return '<div class="empty">Belum ada data.</div>';
  const r = 54, c = 2 * Math.PI * r; let off = 0;
  const segs = parts.map(p => { const len = p.v / total * c, el = `<circle cx="80" cy="80" r="${r}" fill="none" stroke="${p.color}" stroke-width="22" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 80 80)" data-tip="${esc(p.label)}: ${rp(p.v)}"></circle>`; off += len; return el; }).join("");
  return `<div class="pp-donut"><svg viewBox="0 0 160 160" role="img" aria-label="Komposisi PO per kategori">${segs}
    <text x="80" y="76" text-anchor="middle" font-size="11" fill="${C.muted}">Total PO</text><text x="80" y="94" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${hdRp(total)}</text></svg>
    <ul>${parts.map(p => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><b>${Math.round(p.v / total * 100)}%</b><small>${hdRp(p.v)}</small></li>`).join("")}</ul></div>`;
}
function ppTop(top, tPO, COL) {
  if (!top.length) return '<div class="empty">Belum ada data.</div>';
  const max = Math.max(...top.map(o => Math.max(o.pov, o.prv)), 1), u = o => o.uom ? " " + esc(o.uom) : "";
  return `<div class="pp-top">${top.map((o, k) => `<div class="pp-tr">
    <span class="no">${k + 1}</span>
    <div class="mid"><div class="nm"><b>${esc(o.item)}</b><span>${tPO ? (o.pov / tPO * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "% dari total PO" : ""}</span></div>
      <div class="bar"><i style="width:${(o.pov / max * 100).toFixed(1)}%;background:${COL.po}"></i>${o.prv ? `<s style="left:${(o.prv / max * 100).toFixed(1)}%;background:${COL.pr}" data-tip="PR ${rp(o.prv)}"></s>` : ""}</div>
      <div class="qt"><span>Qty PO <b>${ppQ(o.poq)}${u(o)}</b></span><span>Qty PR <b>${ppQ(o.prq)}${u(o)}</b></span><span>Qty GR <b>${ppQ(o.grq)}${u(o)}</b></span></div></div>
    <div class="vals"><b>${rp(o.pov)}</b><small style="color:${COL.pr}">PR ${rp(o.prv)}</small><small${o.prv - o.pov < 0 ? ` style="color:#c0392b"` : ""}>Sisa ${rp(o.prv - o.pov)}</small></div></div>`).join("")}
    <div class="hd-legend" style="padding:8px 0 0"><span><i style="background:${COL.po}"></i>Nilai PO</span><span><i style="background:${COL.pr};width:3px"></i>Nilai PR</span></div></div>`;
}
BATCH_HOOKS.hpBatch = y => { const l = BATCHES.filter(k => bYearOf(k) === +y && (batchPeriod(k) || {}).start <= todayStr()); S.hpBatch = l.slice(-1)[0] || BATCHES.filter(k => bYearOf(k) === +y)[0] || S.hpBatch; };
document.addEventListener("change", e => {
  if (e.target.id === "hpBatch") { S.hpBatch = e.target.value; if (S.tpg) S.tpg.ppdet = 0; return render(); }
  if (e.target.id === "hpGrp") { S.hpGrp = e.target.value; if (S.tpg) S.tpg.ppdet = 0; return render(); }
});
document.addEventListener("input", e => {
  if (e.target.id !== "hpQ") return;
  S.hpQ = e.target.value; if (S.tpg) S.tpg.ppdet = 0; clearTimeout(S.hpQt); S.hpQt = setTimeout(render, 250);
});
document.addEventListener("click", e => {
  if (!e.target.closest || !e.target.closest("#hpCopy")) return;
  const rows = S.hpDet || [];
  const n = v => String(Math.round((+v || 0) * 100) / 100).replace(".", ",");
  const tsv = [PP_COLS.join("\t")].concat(rows.map(r => [r.branch, r.cat, r.item, r.uom, n(r.prq), n(r.prp), n(r.prv), n(r.poq), n(r.pop), n(r.pov), n(r.sq), n(r.sb), r.dp === null ? "" : n(r.dp), n(r.grq), n(r.grp), n(r.grv)].join("\t"))).join("\n");
  navigator.clipboard.writeText(tsv).then(() => toast(rows.length + " baris disalin. Tempel di Excel atau Google Sheets."), () => toast("Browser menolak menyalin. Blok tabelnya lalu tekan Ctrl+C."));
});
