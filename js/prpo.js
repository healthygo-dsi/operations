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
  rows.forEach(r => { const k = r.item.trim().toLowerCase(); const o = it.get(k) || { item: r.item, prq: 0, poq: 0, prv: 0, pov: 0, diff: false }; o.prq += r.prq; o.poq += r.poq; o.prv += r.prv; o.pov += r.pov; if (r.dp !== null && Math.abs(r.dp) >= 1) o.diff = true; it.set(k, o); });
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
  const MAXR = 400;
  const red = "#c0392b", neg = v => v < 0 ? ` style="color:${red}"` : "";
  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  const grp = S.hpGrp === undefined ? "Bahan Baku" : S.hpGrp;
  const today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), cur = currentBatch();
  const body = !loaded
    ? `<section class="panel"><div class="empty">${st.err ? "Data PR vs PO gagal dimuat: " + esc(st.err) : "Memuat data PR vs PO…"}</div></section>`
    : !rows.length ? `<section class="panel"><div class="empty">Belum ada PR / PO untuk batch ini.</div></section>`
    : `<div class="hd-grid">
    <div class="hd-col">
      <section class="panel hd-card"><header><h2>Indikator utama · PR vs PO</h2><span class="hint">${esc(bFull(batch))}</span></header>
        ${ppKi("Total nilai PR", rp(tPR))}${ppKi("Total nilai PO", rp(tPO), tPR ? Math.round(tPO / tPR * 100) + "% dari PR" : "")}
        ${ppKi("Sisa budget", rp(sisa), tPR ? Math.round(sisa / tPR * 100) + "% dari PR" : "", sisa < 0 ? red : "")}${ppKi("Total nilai GR", rp(tGR), tPO ? Math.round(tGR / tPO * 100) + "% dari PO" : "")}</section>
      <section class="panel hd-card"><header><h2>SKU</h2></header>
        ${ppKi("Jumlah SKU", nSku.toLocaleString("id-ID"))}${ppKi("SKU belum PO", nBelumPo.toLocaleString("id-ID"), nSku ? Math.round(nBelumPo / nSku * 100) + "% dari SKU" : "")}
        ${ppKi("SKU tanpa PR", nTanpaPr.toLocaleString("id-ID"), nSku ? Math.round(nTanpaPr / nSku * 100) + "% dari SKU" : "")}${ppKi("SKU beda harga", nDiff.toLocaleString("id-ID"), nSku ? Math.round(nDiff / nSku * 100) + "% dari SKU" : "")}</section>
    </div>
    <div class="hd-col" style="grid-column:span 2">
      <section class="panel hd-card"><header><h2>Top 10 item pengeluaran tertinggi</h2></header>
        <div class="tw"><table><thead><tr><th>Item</th><th class="n">Nilai PO</th><th class="n">% dari total PO</th><th class="n">Nilai PR</th><th class="n">Sisa budget</th></tr></thead><tbody>
        ${top.map(o => `<tr><td>${esc(o.item)}</td><td class="n">${rp(o.pov)}</td><td class="n">${tPO ? (o.pov / tPO * 100).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + "%" : "—"}</td><td class="n">${rp(o.prv)}</td><td class="n"${neg(o.prv - o.pov)}>${rp(o.prv - o.pov)}</td></tr>`).join("")}
        </tbody></table></div></section>
      <section class="panel hd-card"><header><h2>PR vs PO per branch</h2></header>
        <div class="tw"><table><thead><tr><th>Branch</th><th class="n">Nilai PR</th><th class="n">Nilai PO</th><th class="n">Sisa budget</th><th class="n">PO / PR</th><th class="n">Nilai GR</th></tr></thead><tbody>
        ${brs.map(o => `<tr><td>${esc(o.b || "Tanpa branch")}</td><td class="n">${rp(o.pr)}</td><td class="n">${rp(o.po)}</td><td class="n"${neg(o.pr - o.po)}>${rp(o.pr - o.po)}</td><td class="n">${o.pr ? Math.round(o.po / o.pr * 100) + "%" : "—"}</td><td class="n">${rp(o.gr)}</td></tr>`).join("")}
        <tr class="tot"><td><b>Total</b></td><td class="n"><b>${rp(tPR)}</b></td><td class="n"><b>${rp(tPO)}</b></td><td class="n"${neg(sisa)}><b>${rp(sisa)}</b></td><td class="n"><b>${tPR ? Math.round(tPO / tPR * 100) + "%" : "—"}</b></td><td class="n"><b>${rp(tGR)}</b></td></tr>
        </tbody></table></div></section>
    </div>
  </div>
  <section class="panel"><header><h2>Rincian per item</h2><span class="hint keep">${det.length.toLocaleString("id-ID")} baris${det.length > MAXR ? " · tampil " + MAXR : ""}</span>
      <span style="flex:1"></span><input type="search" id="hpQ" placeholder="Cari item / kategori / branch" value="${esc(S.hpQ || "")}" style="max-width:260px"><button class="btn" id="hpCopy">Copy table</button></header>
    <div class="tw"><table class="pp-det"><thead><tr>${PP_COLS.map((c, i) => `<th${i >= 4 ? ' class="n"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>
    ${det.slice(0, MAXR).map(r => `<tr><td>${esc(r.branch)}</td><td>${esc(r.cat)}</td><td>${esc(r.item)}</td><td>${esc(r.uom)}</td>
      <td class="n">${ppQ(r.prq)}</td><td class="n">${r.prq ? rp(r.prp) : "—"}</td><td class="n">${rp(r.prv)}</td>
      <td class="n">${ppQ(r.poq)}</td><td class="n">${r.poq ? rp(r.pop) : "—"}</td><td class="n">${rp(r.pov)}</td>
      <td class="n"${neg(r.sq)}>${ppQ(r.sq)}</td><td class="n"${neg(r.sb)}>${rp(r.sb)}</td><td class="n"${r.dp !== null ? neg(r.dp) : ""}>${r.dp === null ? "" : rp(r.dp)}</td>
      <td class="n">${ppQ(r.grq)}</td><td class="n">${r.grq ? rp(r.grp) : "—"}</td><td class="n">${rp(r.grv)}</td></tr>`).join("")}
    </tbody></table></div></section>`;
  return `<section class="hd-top">${homeTabs()}<span style="flex:1"></span><div class="hd-date"><b>${esc(today)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bFull(cur) : "—")}</b></div>
      <div class="hd-filters">${homeBisSel()}<span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${homeBranchOpts(branch)}</select></span>
      ${batchPicker("hpBatch", batch)}
      <span class="row" style="gap:6px"><label for="hpGrp" class="muted">Kategori</label><select id="hpGrp">${opt("Bahan Baku", "Bahan baku (food)", grp)}${opt("Packaging", "Packaging & non food", grp)}${opt("", "Semua", grp)}</select></span>
      ${st.loading && loaded ? '<span class="muted">Memuat…</span>' : ""}</div></section>${body}`;
}
BATCH_HOOKS.hpBatch = y => { const l = BATCHES.filter(k => bYearOf(k) === +y && (batchPeriod(k) || {}).start <= todayStr()); S.hpBatch = l.slice(-1)[0] || BATCHES.filter(k => bYearOf(k) === +y)[0] || S.hpBatch; };
document.addEventListener("change", e => {
  if (e.target.id === "hpBatch") { S.hpBatch = e.target.value; return render(); }
  if (e.target.id === "hpGrp") { S.hpGrp = e.target.value; return render(); }
});
document.addEventListener("input", e => {
  if (e.target.id !== "hpQ") return;
  S.hpQ = e.target.value; clearTimeout(S.hpQt); S.hpQt = setTimeout(render, 250);
});
document.addEventListener("click", e => {
  if (!e.target.closest || !e.target.closest("#hpCopy")) return;
  const rows = S.hpDet || [];
  const n = v => String(Math.round((+v || 0) * 100) / 100).replace(".", ",");
  const tsv = [PP_COLS.join("\t")].concat(rows.map(r => [r.branch, r.cat, r.item, r.uom, n(r.prq), n(r.prp), n(r.prv), n(r.poq), n(r.pop), n(r.pov), n(r.sq), n(r.sb), r.dp === null ? "" : n(r.dp), n(r.grq), n(r.grp), n(r.grv)].join("\t"))).join("\n");
  navigator.clipboard.writeText(tsv).then(() => toast(rows.length + " baris disalin. Tempel di Excel atau Google Sheets."), () => toast("Browser menolak menyalin. Blok tabelnya lalu tekan Ctrl+C."));
});
