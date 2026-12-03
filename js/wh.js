/* HealthyGo – PO Warehouse (data API Warehouse di Supabase).
 * Purchase: pilih PO WH -> pilih No GR -> isi tanggal kedatangan -> item GR otomatis jadi Purchase (direct cost).
 * Payment : PO WH -> GR -> bayar per GR; hanya bila PO sudah Closed (semua item PO sudah punya GR).
 * Dimuat SETELAH app.js, access.js, batch.js, report.js. */
"use strict";

S.wh = { page: null, key: "", at: 0, loading: false, err: "", st: "Open", stBy: { purchase: "Open", payment: "Pending Payment" }, q: "", pg: 1, detail: {}, sync: null, draft: {}, status: {}, stAt: 0, conv: {}, convDraft: {} };
const WH_FROM = "2026-01-01";   // PO sejak 1 Jan 2026 tampil; sebelum 1 Nov otomatis Closed
// status PO untuk tombol Bayar: diambil per No PO yang ada di Purchase (cache)
/* Status PO: Open = belum ada GR · In Progress = sudah ada GR, belum semua item ber-GR / tanggal kedatangan belum lengkap
   · Pending Payment = lengkap & tanggal terisi, menunggu Finance · Closed = semua GR lunas.
   S.wh.status[noPo] = { s: status, g: semua item sudah ber-GR } */
const whInfo = noPo => { const r = (S.wh.page && S.wh.page.rows || []).find(x => x.no_po === noPo); return r ? { s: r.status, g: !!r.all_gr } : (S.wh.status[noPo] || null); };
const whStatusOf = noPo => (whInfo(noPo) || {}).s || "";
const whAllGr = noPo => !!(whInfo(noPo) || {}).g;
const whPill = st => `<span class="pill ${st === "Closed" ? "ok" : st === "Open" ? "type" : "due"}">${esc(st)}</span>`;
const WH_STATUSES = ["Open", "In Progress", "Pending Payment", "Closed"];
function whLoadStatus(force) {
  if (!S.db || !S.db.whStatus || S.wh.stLoading) return;
  const nos = [...new Set(S.txns.filter(t => t.type === "bill" && t.whPo).map(t => t.whPo))];
  const missing = nos.filter(n => !(n in S.wh.status));
  if (!nos.length || (!force && !missing.length && Date.now() - S.wh.stAt < 120000)) return;
  S.wh.stLoading = true;
  const ask = force ? nos : missing;
  // PO yang tidak ada di data Warehouse (lebih lama dari 1 Jan 2026) dianggap Closed; tandai supaya tidak ditanya berulang
  ask.forEach(n => { if (!(n in S.wh.status)) S.wh.status[n] = { s: "Closed", g: true }; });
  S.wh.stAt = Date.now();
  S.db.whStatus(ask).then(m => {
    const changed = Object.keys(m).some(k => JSON.stringify(S.wh.status[k]) !== JSON.stringify(m[k]));
    Object.assign(S.wh.status, m);
    if (changed) render();
  }).catch(() => {}).finally(() => { S.wh.stLoading = false; });
}
const whRecords = (noPo, gr) => S.txns.filter(t => t.type === "bill" && t.whPo === noPo && (!gr || t.whGr === gr));
const whCanConfirm = () => !!S.db && (canEditType("bill", "single") || canEditType("bill", "bulk"));

const WH_PAGE = 50;
function whLoad(force) {
  if (!S.db || !S.db.whPage) return;
  const o = { from: WH_FROM, status: S.wh.st, q: S.wh.q.trim(), kind: S.kind, branch: S.branch || "", limit: WH_PAGE, offset: (S.wh.pg - 1) * WH_PAGE };
  const key = JSON.stringify(o);
  if (S.wh.loading ? S.wh.loadingKey === key : (!force && S.wh.key === key && Date.now() - S.wh.at < 60000)) return;
  S.wh.loading = true; S.wh.loadingKey = key;
  S.db.whPage(o).then(p => { if (S.wh.loadingKey !== key) return; S.wh.page = p; S.wh.key = key; S.wh.at = Date.now(); S.wh.err = ""; (p.rows || []).forEach(r => { S.wh.status[r.no_po] = { s: r.status, g: !!r.all_gr }; }); })
    .catch(e => { S.wh.err = (e && e.message) || String(e); })
    .finally(() => { S.wh.loading = false; if (["pembelian", "b_pembelian", "pembayaran", "b_pembayaran"].includes(S.view) || whModalOpen()) render(); });
  if (isAdmin() && S.db.whSyncStatus) S.db.whSyncStatus().then(x => { S.wh.sync = x; }).catch(() => {});
}
setInterval(() => { if (["pembelian", "b_pembelian", "pembayaran", "b_pembayaran"].includes(S.view)) whLoad(true); }, 5 * 60000);

function whSyncLine() {
  const x = S.wh.sync; if (!x || !x.last) return "";
  const ok = Object.fromEntries((x.last_ok || []).map(r => [r.endpoint, r])), last = Object.fromEntries((x.last || []).map(r => [r.endpoint, r]));
  const t = r => r ? new Date(r.at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" }) : "belum pernah";
  const warn = ["PO", "IN"].map(k => last[k] && !/^OK/.test(last[k].status) ? `${k === "IN" ? "Inbound" : k}: ${last[k].status}` : "").filter(Boolean).join(" · ");
  return `Sinkron terakhir: PO ${t(ok.PO)} · Inbound ${t(ok.IN)}${x.queue_left ? ` · impor awal tersisa ${x.queue_left} bulan` : ""}${warn ? ` · <span class="neg">${esc(warn)}</span>` : ""}`;
}

/* ---- panel daftar PO WH (dipakai di Purchase & Payment) ---- */
function whPanel(mode) {
  const m = mode === "payment" ? "payment" : "purchase";
  if (S.wh.st !== S.wh.stBy[m]) { S.wh.st = S.wh.stBy[m]; S.wh.pg = 1; }   // purchasing default Open, finance default Pending Payment
  whLoad(false); whLoadStatus(false);
  const w = S.wh, opt = (v, l, cur) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const head = `<section class="panel"><header><h2>PO Warehouse</h2><span class="hint">${mode === "payment" ? "Klik PO, lalu klik Lunas pada GR. Bisa dibayar bila semua item PO sudah ber-GR dan tanggal kedatangan sudah diisi." : "Klik PO, isi tanggal kedatangan tiap GR (Inbound), lalu Simpan. Item GR otomatis tercatat sebagai Purchase."}</span>
      <button class="btn sm" id="whReload">${w.loading ? "Memuat…" : "Muat ulang"}</button></header>
    <div class="body row" style="gap:12px;flex-wrap:wrap">
      <span class="row" style="gap:6px"><label for="whSt" class="muted">Status</label><select id="whSt">${opt("All", "All", w.st)}${WH_STATUSES.map(k => opt(k, k, w.st)).join("")}</select></span>
      <input id="whQ" placeholder="Cari No PO / supplier…" value="${esc(w.q)}" style="max-width:260px" aria-label="Cari PO Warehouse">
      ${isAdmin() ? `<span class="hint">${whSyncLine()}</span>` : ""}
    </div>`;
  if (w.err) return head + `<div class="banner" style="margin:0 18px 18px">Data PO Warehouse tidak bisa dimuat: ${esc(w.err)}</div></section>`;
  if (!w.page) return head + '<div class="empty">Memuat PO Warehouse…</div></section>';
  const total = w.page.total || 0, pages = Math.max(1, Math.ceil(total / WH_PAGE));
  if (!total) return head + `<div class="empty">${w.st !== "All" || w.q || S.branch ? "Tidak ada PO untuk filter ini." : "Belum ada data PO Warehouse. Data masuk otomatis tiap jam."}</div></section>`;
  const pager = pages > 1 ? `<div class="pager row" style="gap:8px;padding:10px 18px;justify-content:flex-end"><span class="hint">${((w.pg - 1) * WH_PAGE + 1).toLocaleString("id-ID")}–${Math.min(w.pg * WH_PAGE, total).toLocaleString("id-ID")} dari ${total.toLocaleString("id-ID")} PO</span>
      <button class="btn sm" data-whpg="${w.pg - 1}" ${w.pg <= 1 ? "disabled" : ""}>‹ Sebelumnya</button><span class="hint">Halaman ${w.pg} / ${pages}</span><button class="btn sm" data-whpg="${w.pg + 1}" ${w.pg >= pages ? "disabled" : ""}>Berikutnya ›</button></div>`
    : `<div class="pager" style="padding:10px 18px"><span class="hint">${total} PO</span></div>`;
  const pr = { rows: w.page.rows || [], pager };
  const payCell = r => { const recs = whRecords(r.no_po).filter(t => kindOf(t) === S.kind), un = recs.filter(t => !isPaid(t));
    return `<td class="n">${recs.length ? (un.length ? `<b>${fmt(un.reduce((s, t) => s + outstanding(t), 0))}</b>` : '<span class="pill ok">Lunas</span>') : "—"}</td>`; };
  return head + `<div class="tw"><table><thead><tr><th>Tanggal PO</th><th>No PO</th><th>Branch</th><th>Batch</th><th>Supplier</th><th class="n">Item ber-GR</th><th class="n">Tgl kedatangan terisi</th><th class="n">Nilai PO (Rp)</th>${mode === "payment" ? '<th class="n">Belum dibayar (Rp)</th>' : ""}<th>Status</th></tr></thead><tbody>
    ${pr.rows.map(r => `<tr class="click" data-whpo="${esc(r.no_po)}"><td>${fmtDate(r.po_date)}</td><td style="white-space:nowrap"><b>${esc(r.no_po)}</b></td><td>${esc(r.branch || "—")}</td><td>${esc(bFull(r.batch) || r.batch_api || "—")}</td><td>${esc(r.supplier || "—")}</td>
      <td class="n">${r.items_gr} / ${r.items}</td><td class="n">${r.confirmed} / ${r.gr_count}</td><td class="n">${fmt(r.po_amount)}</td>${mode === "payment" ? payCell(r) : ""}
      <td>${whPill(r.status)}</td></tr>`).join("")}
    </tbody></table></div>${pr.pager}</section>`;
}

/* ---- isi satu PO: item + GR ---- */
async function whOpen(noPo, mode) {
  S.wh.openPo = noPo; S.wh.openMode = mode; S.wh.openRow = ((S.wh.page && S.wh.page.rows) || []).find(x => x.no_po === noPo) || null;
  if (!S.wh.openRow && S.db.whStatus) S.db.whStatus([noPo]).then(m => { Object.assign(S.wh.status, m); if (whModalOpen()) whRenderModal(); }).catch(() => {});
  openModal("PO Warehouse " + noPo, '<div class="empty">Memuat…</div>');
  try { S.wh.detail[noPo] = await S.db.whDetail(noPo); } catch (e) { $("#mBody").innerHTML = `<div class="banner">${esc(e.message || e)}</div>`; return; }
  whRenderModal();
  whLoadConv(noPo);
}
// konversi satuan GR -> satuan master item (untuk stok)
async function whLoadConv(noPo) {
  const d = S.wh.detail[noPo]; if (!d || !S.db.grConvInfo || !d.gr.length) return;
  try { S.wh.conv[noPo] = await S.db.grConvInfo([...new Set(d.gr.map(g => g.nobuk))]); } catch { S.wh.conv[noPo] = []; }
  if (whModalOpen() && S.wh.openPo === noPo) whRenderModal();
}
const convKey = c => [c.nobuk, String(c.api_item || "").trim().toLowerCase(), String(c.uom || "").trim().toUpperCase()].join("|");
function whConvHtml(noPo, groups, editable) {
  const cv = (S.wh.conv[noPo] || []).filter(c => !c.asset), need = cv.filter(c => c.need), unmapped = cv.filter(c => !c.item);
  if (!need.length && !unmapped.length) return "";
  const qtyOf = c => (groups.get(c.nobuk) || []).filter(g => String(g.item_name).trim().toLowerCase() === String(c.api_item).trim().toLowerCase()).reduce((s, g) => s + num(g.qty), 0);
  let h = "";
  if (need.length) h += `<h3 style="font-size:14px">Konversi satuan untuk stok</h3>
    <p class="hint">Satuan GR berbeda dengan satuan master item. Isi berapa isi 1 satuan GR dalam satuan master item; total harga tetap. Wajib diisi sebelum tanggal kedatangan disimpan.</p>
    <div class="tw"><table><thead><tr><th>No GR</th><th>Item GR</th><th class="n">Qty GR</th><th>Master item</th><th>Isi 1 satuan GR</th><th class="n">Qty stok</th></tr></thead><tbody>
    ${need.map(c => { const k = convKey(c), dv = S.wh.convDraft[k], v = dv !== undefined ? dv : (c.factor ?? c.suggest ?? ""), q = qtyOf(c);
      return `<tr><td style="white-space:nowrap">${esc(c.nobuk)}</td><td>${esc(c.api_item)}</td><td class="n">${fmtQty(q)} ${esc(c.uom)}</td><td>${esc(c.item)} <span class="muted">(${esc(c.item_uom)})</span></td>
        <td style="white-space:nowrap">1 ${esc(c.uom)} = ${editable ? `<input type="number" step="any" min="0" style="width:90px" data-whconv="${esc(k)}" value="${esc(v)}" aria-label="Isi 1 ${esc(c.uom)} ${esc(c.api_item)} dalam ${esc(c.item_uom)}">` : `<b>${v === "" ? "—" : fmtQty(v)}</b>`} ${esc(c.item_uom)}${c.factor == null && c.suggest != null && dv === undefined ? ' <span class="hint">(saran dari GR sebelumnya)</span>' : ""}</td>
        <td class="n">${v === "" || !(num(v) > 0) ? '<span class="pill due">Belum diisi</span>' : fmtQty(q * num(v)) + " " + esc(c.item_uom)}</td></tr>`; }).join("")}
    </tbody></table></div>`;
  if (unmapped.length) h += `<div class="banner" style="margin-top:8px">${unmapped.length} item GR belum dipasangkan ke master item, jadi belum masuk stok: ${unmapped.map(c => esc(c.api_item)).join(", ")}. Pasangkan di menu Stok › Perlu Dilengkapi.</div>`;
  return h;
}
function whRenderModal() {
  const noPo = S.wh.openPo, d = S.wh.detail[noPo]; if (!d || !$("#mBody")) return;
  const r = ((S.wh.page && S.wh.page.rows) || []).find(x => x.no_po === noPo) || S.wh.openRow || {}, status = whStatusOf(noPo) || r.status || "Open", allGr = whAllGr(noPo) || !!r.all_gr, mode = S.wh.openMode;
  const key = s => String(s || "").trim().toLowerCase();
  const grQty = new Map(); d.gr.forEach(g => grQty.set(key(g.item_name), (grQty.get(key(g.item_name)) || 0) + num(g.qty)));
  const groups = new Map(); d.gr.forEach(g => { if (!groups.has(g.nobuk)) groups.set(g.nobuk, []); groups.get(g.nobuk).push(g); });
  const poItems = [...new Set(d.po.map(p => key(p.item_name)))], itemsGr = poItems.filter(k => grQty.has(k)).length;
  const arrOf = nb => { const rr = whRecords(noPo, nb); return rr.length ? rr[0].arrival || "" : null; };   // null = GR sebelum 1 Nov (tidak dikelola)
  const managed = [...groups.keys()].filter(nb => arrOf(nb) !== null), confirmed = managed.filter(nb => arrOf(nb)).length;
  const first = d.po[0] || {}, canConf = whCanConfirm() && mode !== "payment";
  let h = `<div class="dl"><div><span>Branch</span>${esc(r.branch || first.branch_api || "—")}</div><div><span>Batch tujuan</span>${esc(bFull(r.batch) || first.batch_api || "—")}</div>
    <div><span>Tanggal PO</span>${r.po_date ? fmtDate(r.po_date) : "—"}</div><div><span>Supplier</span>${esc(r.supplier || first.supplier || "—")}</div>
    <div><span>Status PO</span>${whPill(status)}</div>
    <div><span>Item ber-GR</span><b>${itemsGr} dari ${poItems.length} item</b></div>
    <div><span>Tanggal kedatangan</span><b>${managed.length ? confirmed + " dari " + managed.length + " GR terisi" : "—"}</b></div></div>
  <h3 style="font-size:14px">Item PO</h3><div class="tw"><table><thead><tr><th>Item</th><th>Kategori</th><th class="n">Qty PO</th><th>UOM</th><th class="n">Harga (Rp)</th><th class="n">Qty GR</th><th>GR</th></tr></thead><tbody>
    ${d.po.map(p => { const gq = grQty.get(key(p.item_name)); return `<tr><td>${esc(p.item_name)}</td><td>${esc(p.category || "—")}</td><td class="n">${fmtQty(p.qty)}</td><td>${esc(p.uom || "—")}</td><td class="n">${fmt(p.price)}</td><td class="n">${gq !== undefined ? fmtQty(gq) : "—"}</td><td>${gq !== undefined ? '<span class="pill ok">Ada GR</span>' : '<span class="pill due">Belum GR</span>'}</td></tr>`; }).join("")}
  </tbody></table></div>
  <h3 style="font-size:14px">GR (Inbound)</h3>`;
  if (!groups.size) h += '<div class="empty">Belum ada GR (Inbound) untuk PO ini. Barang belum diterima gudang.</div>';
  else {
    const pd = mode === "payment";
    h += `<div class="tw"><table><thead><tr><th>No GR</th><th>Tanggal GR</th><th>Item</th><th class="n">Amount (Rp)</th><th>Tanggal kedatangan</th>${pd ? "<th>Purchase</th><th>Status bayar</th><th></th>" : "<th>Status</th>"}</tr></thead><tbody>`;
    for (const [nobuk, lines] of groups) {
      const recs = whRecords(noPo, nobuk), amt = lines.reduce((s, g) => s + num(g.amount ?? num(g.qty) * num(g.price)), 0);
      const grDate = String(lines[0].created_at || "").slice(0, 10), dr = S.wh.draft[nobuk] || {};
      const itemsCell = `<details><summary>${lines.length} item</summary><div class="hint">${lines.map(g => esc(g.item_name) + " · " + fmtQty(g.qty) + (g.uom ? " " + esc(g.uom) : "") + " · " + fmt(g.amount ?? num(g.qty) * num(g.price))).join("<br>")}</div></details>`;
      const arr = recs.length ? recs[0].arrival || "" : null, paidAny = recs.some(t => paidFor(t.id) > 0);
      const arrival = arr === null ? '<span class="muted">sebelum 1 Nov</span>'
        : canConf && (!paidAny || isAdmin()) ? `<input type="date" data-whdate="${esc(nobuk)}" value="${esc(dr.date !== undefined ? dr.date : arr || grDate)}" aria-label="Tanggal kedatangan ${esc(nobuk)}">`
        : arr ? fmtDate(arr) : '<span class="muted">belum diisi</span>';
      h += `<tr><td style="white-space:nowrap"><b>${esc(nobuk)}</b></td><td>${grDate ? fmtDate(grDate) : "—"}</td><td>${itemsCell}</td><td class="n">${fmt(amt)}</td><td>${arrival}</td>`;
      if (!pd) h += `<td>${arr === null ? '<span class="muted">—</span>' : arr ? '<span class="pill ok">Terisi</span>' : '<span class="pill due">Belum diisi</span>'}</td></tr>`;
      else {
        const unpaid = recs.filter(t => !isPaid(t)), payable = unpaid.filter(t => canPayPO(t));
        h += `<td>${recs.map(t => `<button class="btn sm" data-txn="${t.id}">${kindOf(t) === "bulk" ? "Bulk · " + esc(t.orderType || "Bahan Baku") : "Regular"} ${fmt(t.total)}</button>`).join(" ") || "—"}</td>
          <td>${arr === null ? '<span class="muted">sebelum 1 Nov</span>' : unpaid.length ? '<span class="pill due">Belum lunas</span>' : '<span class="pill ok">Lunas</span>'}</td>
          <td>${payable.length ? `<button class="btn sm pri" data-whlunas="${esc(nobuk)}">Lunas</button>` : unpaid.length && !allGr ? '<span class="hint">belum semua item ber-GR</span>' : unpaid.length && !arr ? '<span class="hint">tgl kedatangan belum diisi</span>' : ""}</td></tr>`;
      }
    }
    h += "</tbody></table></div>";
    if (!pd) h += whConvHtml(noPo, groups, canConf);
    const todo = managed.filter(nb => !arrOf(nb));
    if (!pd && canConf && managed.length) h += `<div class="formfoot"><span class="row" style="gap:6px"><label class="muted" for="whPt">Jenis pembayaran</label>
        <select id="whPt">${PAY_TYPES.map(p => `<option ${S.wh.draftPt === p.key ? "selected" : ""}>${p.key}</option>`).join("")}</select></span>
        <span class="sum">${todo.length ? todo.length + " GR belum diisi" : "Semua GR sudah diisi (bisa diubah)"}</span><button class="btn pri" id="whSaveAll">Simpan tanggal kedatangan</button></div>`;
    const payAll = pd ? [...groups.keys()].flatMap(nb => whRecords(noPo, nb)).filter(t => !isPaid(t) && canPayPO(t)) : [];
    if (payAll.length > 1) h += `<div class="formfoot"><span class="sum">${payAll.length} purchase belum lunas · ${rp(payAll.reduce((s, t) => s + outstanding(t), 0))}</span><button class="btn pri" id="whLunasAll">Lunas semua</button></div>`;
  }
  h += `<p class="hint">${mode === "payment" ? "Klik Lunas untuk mencatat pembayaran penuh GR itu (tanggal hari ini). Bisa dibayar setelah semua item PO punya GR dan tanggal kedatangan diisi purchasing. PO Closed setelah semua GR lunas." : "GR dari API Warehouse otomatis menjadi Purchase. Isi tanggal kedatangan tiap GR (otomatis tanggal GR, bisa diubah), lalu Simpan; GR yang sudah diisi masuk direct cost (Cost Recap). Item Packaging & Non Food, Asset & Equipment, serta PO branch DC masuk Bulk Order."}</p><span class="err" id="fErr" role="alert"></span>`;
  $("#mBody").innerHTML = h;
}

// simpan tanggal kedatangan semua GR yang diisi
async function whSaveAll(btn) {
  const noPo = S.wh.openPo, inputs = [...document.querySelectorAll("#mBody [data-whdate]")].filter(i => i.value), pt = ($("#whPt") || {}).value || "Full Payment";
  if (!inputs.length) { $("#fErr").textContent = "Isi minimal satu tanggal kedatangan."; return; }
  const saving = new Set(inputs.map(i => i.dataset.whdate)), need = (S.wh.conv[noPo] || []).filter(c => c.need && !c.asset && saving.has(c.nobuk));
  const convRows = need.map(c => { const k = convKey(c), el = document.querySelector(`#mBody [data-whconv="${CSS.escape(k)}"]`); return { c, k, f: num(el ? el.value : (c.factor ?? "")) }; });
  const miss = convRows.filter(x => !(x.f > 0));
  if (miss.length) { $("#fErr").textContent = "Isi konversi satuan dulu: " + miss.map(x => x.c.api_item + " (" + x.c.nobuk + ")").join(", "); return; }
  btn.disabled = true; btn.textContent = "Menyimpan…"; const errs = [];
  try {
    const changed = convRows.filter(x => num(x.c.factor) !== x.f);
    if (changed.length) await S.db.setConv(changed.map(x => ({ nobuk: x.c.nobuk, item: x.c.api_item, uom: x.c.uom, factor: x.f })));
    await S.db.setArrival(inputs.map(i => ({ nobuk: i.dataset.whdate, date: i.value })), pt);
    inputs.forEach(i => delete S.wh.draft[i.dataset.whdate]); convRows.forEach(x => delete S.wh.convDraft[x.k]);
    if (S.db.stockRefresh) S.db.stockRefresh().catch(() => {});
    toast(inputs.length + " GR tersimpan.");
  }
  catch (e) { errs.push(e.message || String(e)); }
  whLoadConv(noPo);
  await new Promise(r => setTimeout(r, 700)); whLoad(true); whLoadStatus(true);
  if (S.wh.openPo === noPo) { whRenderModal(); if (errs.length && $("#fErr")) $("#fErr").textContent = errs.join(" · "); }
}

// Finance: catat lunas (bayar penuh sisa tagihan) tanpa form
async function whQuickPay(t) {
  const kas = kasAccounts(), petty = /petty/i.test(t.payType || "");
  const acct = ((petty ? kas.find(a => /kas/i.test(a.name)) : kas.find(a => /bank/i.test(a.name))) || kas[0] || {}).code || "";
  const amt = round(outstanding(t)), date = todayStr();
  const doc = { type: "billpay", date, branch: t.branch, batch: t.batch || "", refId: t.id, refNo: t.no, contactId: t.contactId || "", contactName: t.contactName || "",
    payType: t.payType || "Full Payment", kind: kindOf(t), total: amt, memo: "Lunas GR " + (t.whGr || t.no),
    lines: [{ acct: AP, debit: amt, credit: 0, memo: "Pelunasan " + t.no }, { acct, debit: 0, credit: amt, memo: "" }] };
  doc.no = await assignNo("billpay", date);
  await S.db.collection("txns").add(doc);
  return doc.no;
}
async function whLunas(btn, recs) {
  recs = recs.filter(t => !isPaid(t) && canPayPO(t));
  if (!recs.length) return;
  btn.disabled = true; btn.textContent = "Menyimpan…"; const errs = [];
  for (const t of recs) { try { await whQuickPay(t); } catch (e) { errs.push(t.no + ": " + (e.message || writeMsg(e))); } }
  toast(errs.length ? "Sebagian gagal dibayar." : recs.length + " pembayaran tercatat lunas.");
  await new Promise(r => setTimeout(r, 700)); whLoad(true);
  if (whModalOpen()) { whRenderModal(); if (errs.length && $("#fErr")) $("#fErr").textContent = errs.join(" · "); }
  else if (!$("#modal").hidden && !errs.length) closeModal();
  else if (errs.length && $("#fErr")) { $("#fErr").textContent = errs.join(" · "); btn.disabled = false; btn.textContent = "Lunas"; }
}

async function whUnconfirm(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk membatalkan"; return; }
  btn.disabled = true;
  try { await S.db.unconfirmGr(btn.dataset.whun); toast("Konfirmasi GR " + btn.dataset.whun + " dibatalkan."); await new Promise(r => setTimeout(r, 600)); whLoad(true); if (S.wh.openPo && $("#mBody")) whRenderModal(); else closeModal(); }
  catch (e) { const fe = $("#fErr"); if (fe) fe.textContent = e.message || String(e); btn.disabled = false; }
}

// modal PO tetap segar saat data berubah (realtime konfirmasi / pembayaran)
const whModalOpen = () => !$("#modal").hidden && S.wh.openPo && $("#mTitle").textContent === "PO Warehouse " + S.wh.openPo;
const _whRender0 = render;
render = function () { _whRender0.apply(this, arguments); if (S.db && S.txns.length) whLoadStatus(false); if (whModalOpen() && !document.activeElement?.matches?.("[data-whdate],#whPt,[data-whconv]")) whRenderModal(); };

/* ---- padanan Branch API (Settings › Master Branch) ---- */
function whBranchMapPanel() {
  if (!isAdmin()) return "";
  if (!S.bmap && !S.bmapLoading && S.db && S.db.bmapList) { S.bmapLoading = true; S.db.bmapList().then(l => { S.bmap = l; }).catch(() => { S.bmap = []; }).finally(() => { S.bmapLoading = false; if (S.view === "setting") render(); }); }
  const names = (S.branchDocs || []).map(b => b.name).sort();
  const sel = (id, cur) => `<select id="${id}">${names.map(n => `<option ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  return `<section class="panel"><header><h2>Padanan Branch API Warehouse</h2><span class="hint">Nama branch di API Warehouse diterjemahkan ke Master Branch. CK Bumbu → DC otomatis masuk Bulk Order.</span></header>
    ${!S.bmap ? '<div class="empty">Memuat…</div>' : `<div class="tw"><table><thead><tr><th>Branch API</th><th>Master Branch</th><th></th></tr></thead><tbody>
      ${S.bmap.map((m, i) => `<tr><td><b>${esc(m.api_name)}</b></td><td>${sel("bm_" + i, m.branch)}</td><td><button class="btn sm" data-bmsave="${i}">Simpan</button> <button class="btn sm danger" data-bmdel="${i}">Hapus</button></td></tr>`).join("")}
      <tr><td><input id="bmNewApi" placeholder="Nama branch di API"></td><td>${sel("bmNewBranch", "")}</td><td><button class="btn sm pri" id="bmAdd">Tambah</button></td></tr>
    </tbody></table></div>`}</section>`;
}
async function bmapSave(api, branch) {
  try { await S.db.bmapSet(api, branch); S.bmap = null; toast("Padanan " + api + " → " + branch + " tersimpan."); whLoad(true); render(); }
  catch (e) { toast(e.message || String(e)); }
}

document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-whpo],[data-whun],#whReload,[data-bmsave],[data-bmdel],#bmAdd,[data-whpg],#whSaveAll,[data-whlunas],#whLunasAll");
  if (!el) return;
  if (el.dataset.whpg) { S.wh.pg = Math.max(1, +el.dataset.whpg); whLoad(true); return render(); }
  if (el.dataset.whpo) return whOpen(el.dataset.whpo, ["pembayaran", "b_pembayaran"].includes(S.view) ? "payment" : "purchase");
  if (el.id === "whSaveAll") return whSaveAll(el);
  if (el.dataset.whlunas) return whLunas(el, whRecords(S.wh.openPo, el.dataset.whlunas));
  if (el.id === "whLunasAll") return whLunas(el, whRecords(S.wh.openPo));
  if (el.dataset.whun) return whUnconfirm(el);
  if (el.id === "whReload") { whLoad(true); return; }
  if (el.dataset.bmsave !== undefined) { const m = S.bmap[+el.dataset.bmsave]; return bmapSave(m.api_name, $("#bm_" + el.dataset.bmsave).value); }
  if (el.dataset.bmdel !== undefined) { const m = S.bmap[+el.dataset.bmdel];
    if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Yakin?"; return; }
    return S.db.bmapDelete(m.api_name).then(() => { S.bmap = null; toast("Padanan " + m.api_name + " dihapus."); render(); }).catch(er => toast(er.message || String(er))); }
  if (el.id === "bmAdd") { const api = $("#bmNewApi").value.trim(); if (!api) return toast("Isi nama branch di API."); return bmapSave(api, $("#bmNewBranch").value); }
});
document.addEventListener("change", e => {
  if (e.target.id === "whSt") { S.wh.st = e.target.value; S.wh.stBy[["pembayaran", "b_pembayaran"].includes(S.view) ? "payment" : "purchase"] = e.target.value; S.wh.pg = 1; render(); }
  if (e.target.dataset && e.target.dataset.whdate) { (S.wh.draft[e.target.dataset.whdate] = S.wh.draft[e.target.dataset.whdate] || {}).date = e.target.value; }
  if (e.target.id === "whPt") S.wh.draftPt = e.target.value;
  if (e.target.dataset && e.target.dataset.whconv) S.wh.convDraft[e.target.dataset.whconv] = e.target.value;
});
document.addEventListener("input", e => {
  if (e.target.id === "whQ") { S.wh.q = e.target.value; S.wh.pg = 1; clearTimeout(S.wh.qT);
    S.wh.qT = setTimeout(() => { const pos = ($("#whQ") || {}).selectionStart; render(); const n = $("#whQ"); if (n) { n.focus(); if (pos != null) n.setSelectionRange(pos, pos); } }, 400); }
});
