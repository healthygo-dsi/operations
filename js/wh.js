/* HealthyGo – PO Warehouse (data API Warehouse di Supabase).
 * Purchase: pilih PO WH -> pilih No GR -> isi tanggal kedatangan -> item GR otomatis jadi Purchase (direct cost).
 * Payment : PO WH -> GR -> bayar per GR; hanya bila PO sudah Closed (semua item PO sudah punya GR).
 * Dimuat SETELAH app.js, access.js, batch.js, report.js. */
"use strict";

S.wh = { page: null, key: "", at: 0, loading: false, err: "", st: "Open", stBy: { purchase: "Open", payment: "In Progress" }, q: "", pg: 1, detail: {}, sync: null, draft: {}, status: {}, stAt: 0, conv: {}, convDraft: {}, payDraft: {}, items: {}, pay: {} };
const WH_FROM = "2026-01-01";   // PO sejak 1 Jan 2026 tampil; sebelum 1 Nov otomatis Closed
// status PO untuk tombol Bayar: diambil per No PO yang ada di Purchase (cache)
/* Status PO: Open = belum ada GR · In Progress = sudah ada GR, belum selesai (item belum ber-GR semua, tanggal kedatangan
   belum lengkap, atau masih ada GR yang belum di-Approve/Reject Finance) · Closed = semua GR lunas atau di-reject.
   S.wh.status[noPo] = { s: status, g: semua item sudah ber-GR } */
const whInfo = noPo => { const r = (S.wh.page && S.wh.page.rows || []).find(x => x.no_po === noPo); return r ? { s: r.status, g: !!r.all_gr, c: !!r.po_closed, cn: r.close_note || "" } : (S.wh.status[noPo] || null); };
const whStatusOf = noPo => (whInfo(noPo) || {}).s || "";
const whAllGr = noPo => !!(whInfo(noPo) || {}).g;
const whPill = st => `<span class="pill ${st === "Closed" ? "ok" : st === "Open" ? "type" : "due"}">${esc(st)}</span>`;
const WH_STATUSES = ["Open", "In Progress", "Closed"];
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
  const pay = ["pembayaran", "b_pembayaran"].includes(S.view);   // filter batch hanya di menu Payment
  const o = { from: WH_FROM, status: S.wh.st, q: S.wh.q.trim(), kind: S.kind, branch: S.branch || "", limit: WH_PAGE, offset: (S.wh.pg - 1) * WH_PAGE,
    batch: pay ? S.pyBatch || "" : "", byear: pay && !S.pyBatch ? S.byear.pyBatch || "" : "" };
  const key = JSON.stringify(o);
  if (S.wh.loading ? S.wh.loadingKey === key : (!force && S.wh.key === key && Date.now() - S.wh.at < 60000)) return;
  if (!force && S.wh.errKey === key && Date.now() - S.wh.errAt < 60000) return;   // gagal: jangan ulang tiap render, tunggu 1 menit
  S.wh.loading = true; S.wh.loadingKey = key;
  S.db.whPage(o).then(p => { if (S.wh.loadingKey !== key) return; S.wh.page = p; if (typeof txEnsurePos === "function") txEnsurePos(p.rows); S.wh.key = key; S.wh.at = Date.now(); S.wh.err = ""; (p.rows || []).forEach(r => { S.wh.status[r.no_po] = { s: r.status, g: !!r.all_gr, c: !!r.po_closed, cn: r.close_note || "" }; }); })
    .catch(e => { S.wh.err = (e && e.message) || String(e); S.wh.errKey = key; S.wh.errAt = Date.now(); if (e && e.code === "permission-denied" && typeof hgSessionCheck === "function") hgSessionCheck(); })
    .finally(() => { S.wh.loading = false; if (["pembelian", "b_pembelian", "pembayaran", "b_pembayaran"].includes(S.view) || whModalOpen()) render(); });
  if (isAdmin() && S.db.whSyncStatus) S.db.whSyncStatus().then(x => { S.wh.sync = x; }).catch(() => {});
}
setInterval(() => { if (["pembelian", "b_pembelian", "pembayaran", "b_pembayaran"].includes(S.view)) whLoad(true); }, 5 * 60000);

function whSyncLine() {
  const x = S.wh.sync; if (!x || !x.last) return "";
  const px = curBis() === "BK" ? "BK:" : "", strip = e => px ? (e.startsWith(px) ? e.slice(px.length) : null) : (e.includes(":") ? null : e);
  const pick = arr => Object.fromEntries((arr || []).map(r => [strip(r.endpoint), r]).filter(([k]) => k));
  const ok = pick(x.last_ok), last = pick(x.last);
  const t = r => r ? new Date(r.at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" }) : "belum pernah";
  const warn = ["PO", "IN"].map(k => last[k] && !/^OK/.test(last[k].status) ? `${k === "IN" ? "Inbound" : k}: ${last[k].status}` : "").filter(Boolean).join(" · ");
  return `Sinkron terakhir${px ? " Bekelin" : ""}: PO ${t(ok.PO)} · Inbound ${t(ok.IN)}${x.queue_left ? ` · impor awal tersisa ${x.queue_left} bulan` : ""}${warn ? ` · <span class="neg">${esc(warn)}</span>` : ""}`;
}

/* ---- panel daftar PO WH (dipakai di Purchase & Payment) ---- */
function whPanel(mode) {
  const m = mode === "payment" ? "payment" : "purchase";
  if (S.wh.st !== S.wh.stBy[m]) { S.wh.st = S.wh.stBy[m]; S.wh.pg = 1; }   // purchasing default Open, finance default In Progress
  whLoad(false); whLoadStatus(false);
  const w = S.wh, opt = (v, l, cur) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const head = `<section class="panel"><header><h2>PO Warehouse</h2><span class="hint" hidden>${mode === "payment" ? "Klik PO, lalu klik Lunas pada GR. Bisa dibayar bila semua item PO sudah ber-GR dan tanggal kedatangan sudah diisi." : "Klik PO, isi tanggal kedatangan tiap GR (Inbound), lalu Simpan. Item GR otomatis tercatat sebagai Purchase."}</span>
      <button class="btn sm" id="whReload">${w.loading ? "Memuat…" : "Muat ulang"}</button></header>
    <div class="body row" style="gap:12px;flex-wrap:wrap">
      <span class="row" style="gap:6px"><label for="whSt" class="muted">Status</label><select id="whSt">${opt("All", "All", w.st)}${WH_STATUSES.map(k => opt(k, k, w.st)).join("")}</select></span>
      ${mode === "payment" ? `<span class="row" style="gap:6px">${batchPicker("pyBatch", S.pyBatch || "", { all: true })}</span>` : ""}
      <input id="whQ" placeholder="Cari No PO / supplier…" value="${esc(w.q)}" style="max-width:260px" aria-label="Cari PO Warehouse">
      ${isAdmin() ? `<span class="hint">${whSyncLine()}</span>` : ""}
    </div>`;
  if (w.err) return head + `<div class="banner" style="margin:0 18px 18px">Data PO Warehouse tidak bisa dimuat: ${esc(w.err)}</div></section>`;
  if (!w.page) return head + '<div class="empty">Memuat PO Warehouse…</div></section>';
  const total = w.page.total || 0, pages = Math.max(1, Math.ceil(total / WH_PAGE));
  if (!total) return head + `<div class="empty">${w.st !== "All" || w.q || S.branch || (mode === "payment" && (S.pyBatch || S.byear.pyBatch)) ? "Tidak ada PO untuk filter ini." : "Belum ada data PO Warehouse. Data masuk otomatis tiap jam."}</div></section>`;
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
  try { [S.wh.detail[noPo]] = await Promise.all([S.db.whDetail(noPo), typeof txEnsurePos === "function" ? txEnsurePos([S.wh.openRow || { no_po: noPo }]) : null]); } catch (e) { $("#mBody").innerHTML = `<div class="banner">${esc(e.message || e)}</div>`; return; }
  if (S.wh.openPo !== noPo) return;
  whRenderModal();
  whLoadItems(noPo);
  whLoadPay(noPo);
}
// jenis pembayaran PO (Advance / Petty Cash Advance / Marketplace = bypass GR)
const BYPASS_PT = ["Advance", "Petty Cash Advance", "Marketplace"];
async function whLoadPay(noPo) {
  if (!S.db.poPayInfo) return;
  try { S.wh.pay[noPo] = await S.db.poPayInfo(noPo); } catch { S.wh.pay[noPo] = null; }
  if (whModalOpen() && S.wh.openPo === noPo) whRenderModal();
}
function whPayHtml(noPo, mode) {
  const pi = S.wh.pay[noPo]; if (!pi) return "";
  const eff = pi.manual || pi.supplier_rule || "Full Payment", adv = BYPASS_PT.includes(eff);
  const src = pi.manual ? "diatur manual di PO ini" : pi.supplier_rule ? "otomatis dari aturan supplier " + (pi.supplier || "") : "default";
  const canSet = whCanConfirm() && mode !== "payment" && !pi.paid_gr;
  let h = `<div class="formfoot" style="margin:10px 0;flex-wrap:wrap"><span class="row" style="gap:6px"><span class="muted">Jenis pembayaran PO</span> <b>${esc(eff)}</b>
    ${pi.bypass ? '<span class="pill type" title="PO dianggap sudah datang di tanggal PO">Bypass GR</span>' : ""}</span>`;
  if (canSet) h += `<span class="row" style="gap:6px;margin-left:auto"><label class="muted" for="whPayType">Ubah</label><select id="whPayType">
      <option value="" ${!pi.manual ? "selected" : ""}>Ikut aturan supplier (${esc(pi.supplier_rule || "Full Payment")})</option>
      ${PAY_TYPES.map(p => `<option value="${esc(p.key)}" ${pi.manual === p.key ? "selected" : ""}>${esc(p.key)}${BYPASS_PT.includes(p.key) ? " · bypass GR" : ""}</option>`).join("")}</select>
      <button class="btn sm pri" id="whPaySave">Simpan</button></span>`;
  h += "</div>";
  if (pi.bypass) h += '<p class="hint" style="margin-top:-4px">Bypass GR: PO ini dianggap sudah datang di tanggal PO dengan qty dan harga PO, jadi tidak perlu No GR. GR dari Warehouse untuk PO ini diabaikan.</p>';
  else if (adv && pi.paid_gr) h += '<p class="hint keep" style="margin-top:-4px">Tidak di-bypass karena GR PO ini sudah ada pembayaran.</p>';
  else if (adv) h += '<p class="hint keep" style="margin-top:-4px">Sedang diproses: GR bypass dibuat otomatis dalam ±1 menit.</p>';
  return h;
}
async function whPaySave(btn) {
  const noPo = S.wh.openPo, v = ($("#whPayType") || {}).value || "";
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try { await S.db.poPaySet(noPo, v); toast("Jenis pembayaran PO tersimpan. Data PO diperbarui dalam ±1 menit."); }
  catch (e) { btn.disabled = false; btn.textContent = "Simpan"; if ($("#fErr")) $("#fErr").textContent = e.message || String(e); else toast(e.message || String(e)); return; }
  await whLoadPay(noPo);
  setTimeout(async () => { if (!whModalOpen() || S.wh.openPo !== noPo) return; try { S.wh.detail[noPo] = await S.db.whDetail(noPo); } catch { } whLoad(true); whLoadStatus(true); whLoadItems(noPo); whLoadPay(noPo); }, 70000);
}
// status per item PO (qty PO vs GR, dibayar, reject)
async function whLoadItems(noPo) {
  if (!S.db.poItems) return;
  try { S.wh.items[noPo] = await S.db.poItems(noPo); } catch { S.wh.items[noPo] = null; }
  if (whModalOpen() && S.wh.openPo === noPo) whRenderModal();
}
function whItemStatus(it) {
  const rk = it.rej_kind, n = esc(it.rej_note || "");
  if (rk === "reject") return `<span class="pill late">Ditolak</span> <span class="muted">${n}</span>`;
  if (rk === "auto") return '<span class="pill late">Ditolak otomatis</span> <span class="muted">lewat 7 hari</span>';
  if (rk === "po_close") return `<span class="pill late">PO ditutup</span> <span class="muted">${n}</span>`;
  const cq = rk === "closeqty" ? ` <span class="pill type">Close qty ${fmtQty(it.gr_bq)}/${fmtQty(it.po_qty)}</span>` : "";
  if (it.settled) return '<span class="pill ok">Lunas</span>' + cq;
  if (!num(it.gr_qty)) return '<span class="pill due">Menunggu GR</span>';
  return (num(it.gr_bq) < num(it.po_qty) && rk !== "closeqty" ? '<span class="pill due">Sebagian datang</span>' : '<span class="pill due">Belum dibayar</span>') + cq;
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
function whItemsHtml(noPo, d, grQty, key, mode) {
  const st = S.wh.items[noPo], byK = new Map((st || []).map(x => [x.k, x]));
  const canAct = mode === "payment" && S.db && (isAdmin() || canEditType("billpay", "single") || canEditType("billpay", "bulk"));
  let h = `<div class="tw"><table><thead><tr><th>Item</th><th>Kategori</th><th class="n">Qty PO</th><th>UOM</th><th class="n">Harga PO (Rp)</th><th class="n">Qty GR</th><th>Foto item</th><th class="n">Dibayar (Rp)</th><th class="n">Reject (Rp)</th><th>Status</th>${canAct ? "<th>Alasan</th><th></th>" : ""}</tr></thead><tbody>`;
  const seen = new Set(), imgOf = new Map();
  (d.gr || []).forEach(g => { const k = key(g.item_name); imgOf.set(k, [...(imgOf.get(k) || []), ...(g.imgs || [])]); });
  for (const p of d.po) {
    const k = key(p.item_name); if (seen.has(k)) continue; seen.add(k);
    const it = byK.get(k), gq = grQty.get(k), over = it && num(it.over_qty) > 0;
    const acts = !canAct || !it ? "" : it.rej_kind ? `<button class="btn sm" data-itundo="${esc(it.item)}">Batalkan</button>`
      : it.settled ? "" : `${num(it.gr_bq) > 0 && num(it.gr_bq) < num(it.po_qty) ? `<button class="btn sm" data-itclose="${esc(it.item)}" title="Terima qty yang sudah datang, sisa jadi reject">Close qty</button> ` : ""}<button class="btn sm danger" data-itrej="${esc(it.item)}">Reject</button>`;
    h += `<tr><td>${esc(p.item_name)}</td><td>${esc(p.category || "—")}</td><td class="n">${fmtQty(it ? it.po_qty : p.qty)}</td><td>${esc(p.uom || "—")}</td><td class="n">${fmt(it ? it.po_price : p.price)}</td>
      <td class="n">${gq !== undefined ? fmtQty(gq) : "—"}${over ? `<div class="hint" style="color:var(--tomato)">melebihi PO ${fmtQty(it.over_qty)}, tidak ditagih</div>` : ""}</td>
      <td>${(imgOf.get(k) || []).length ? grPhotoLinks("", imgOf.get(k)) : '<span class="muted">—</span>'}</td>
      <td class="n">${it && num(it.paid) ? fmt(it.paid) : "—"}</td><td class="n">${it && num(it.reject) ? fmt(it.reject) : "—"}</td>
      <td>${it ? whItemStatus(it) : st === undefined ? '<span class="muted">memuat…</span>' : gq !== undefined ? '<span class="pill ok">Ada GR</span>' : '<span class="pill due">Belum GR</span>'}</td>
      ${canAct ? `<td>${it && !it.settled && !it.rej_kind ? `<input data-itnote="${esc(it.item)}" placeholder="Wajib bila reject" style="width:150px" aria-label="Alasan reject ${esc(it.item)}">` : ""}</td><td style="white-space:nowrap">${acts}</td>` : ""}</tr>`;
  }
  h += "</tbody></table></div>";
  if (st && st.length) {
    const T = f => st.reduce((s, x) => s + num(x[f]), 0);
    h += `<div class="hint" style="margin:4px 0 10px">Nilai PO ${rp(T("po_val"))} · Dibayar ${rp(T("paid"))} · Belum dibayar ${rp(T("unpaid"))} · Reject ${rp(T("reject"))} · Selisih invoice ${rp(T("selisih"))}</div>`;
  }
  return h;
}
async function whItemAct(btn, item, action) {
  let note = "";
  if (action === "reject") {
    note = ((document.querySelector(`#mBody [data-itnote="${CSS.escape(item)}"]`) || {}).value || "").trim();
    if (!note) { $("#fErr").textContent = "Isi alasan reject untuk " + item + "."; return; }
  }
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = action === "reject" ? "Yakin reject?" : action === "closeqty" ? "Yakin close qty?" : "Yakin batalkan?"; return; }
  btn.disabled = true;
  try { await S.db.poItemAct(S.wh.openPo, item, action, note); toast(item + (action === "undo" ? ": dibatalkan." : action === "closeqty" ? ": qty ditutup." : ": di-reject.")); }
  catch (e) { $("#fErr").textContent = e.message || writeMsg(e); btn.disabled = false; return; }
  await new Promise(r => setTimeout(r, 600)); delete S.wh.status[S.wh.openPo]; whLoad(true); whLoadStatus(true); whLoadItems(S.wh.openPo);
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
  let h = `<div class="dl"><div><span>No PO</span><b>${esc(noPo)}</b></div><div><span>Branch</span>${esc(r.branch || first.branch_api || "—")}</div><div><span>Batch tujuan</span>${esc(bFull(r.batch) || first.batch_api || "—")}</div>
    <div><span>Tanggal PO</span>${r.po_date ? fmtDate(r.po_date) : "—"}</div><div><span>Supplier</span>${esc(r.supplier || first.supplier || "—")}</div>
    <div><span>Status PO</span>${whPill(status)}</div>
    <div><span>Item ber-GR</span><b>${itemsGr} dari ${poItems.length} item</b></div>
    <div><span>Tanggal kedatangan</span><b>${managed.length ? confirmed + " dari " + managed.length + " GR terisi" : "—"}</b></div></div>`;
  h += whPayHtml(noPo, mode);
  const itemsSec = `<h3 style="font-size:14px">Item PO <span class="muted" style="font-weight:400">· ${poItems.length} item</span></h3>${whItemsHtml(noPo, d, grQty, key, mode)}`;
  if (mode === "payment" && groups.size) h += whDecideHtml(noPo, [...groups.keys()]);
  if (mode !== "payment") h += itemsSec;
  h += `<h3 style="font-size:14px">GR (Inbound)</h3>`;
  if (!groups.size) h += '<div class="empty">Belum ada GR (Inbound) untuk PO ini. Barang belum diterima gudang.</div>';
  else {
    const pd = mode === "payment";
    h += `<div class="tw"><table><thead><tr><th>No GR</th><th>Tanggal GR</th><th>Tanggal kedatangan</th><th>Item</th><th class="n">Amount (Rp)</th><th>Foto</th>${pd ? "<th>Purchase</th><th>Status bayar</th>" : "<th>Status</th>"}</tr></thead><tbody>`;
    for (const [nobuk, lines] of groups) {
      const recs = whRecords(noPo, nobuk), amt = lines.reduce((s, g) => s + num(g.amount ?? num(g.qty) * num(g.price)), 0);
      const grDate = String(lines[0].created_at || "").slice(0, 10), dr = S.wh.draft[nobuk] || {};
      const nImg = lines.reduce((s, g) => s + (g.imgs || []).length, 0), inv = (lines.find(g => g.invoice) || {}).invoice;
      const itemsCell = `<details class="gr-items" data-grdet="${esc(nobuk)}" ${S.wh.grOpen && S.wh.grOpen.has(nobuk) ? "open" : ""}><summary>${lines.length} item</summary><table class="mini"><tbody>${lines.map(g => `<tr><td>${esc(g.item_name)}</td><td class="n">${fmtQty(g.qty)} ${esc(g.uom || "")}</td><td class="n">${fmt(g.amount ?? num(g.qty) * num(g.price))}</td><td>${(g.imgs || []).length ? grPhotoLinks("", g.imgs) : ""}</td></tr>`).join("")}</tbody></table></details>`;
      const fotoCell = inv ? grPhotoLinks(inv, []) : '<span class="muted">—</span>';
      const arr = recs.length ? recs[0].arrival || "" : null, paidAny = recs.some(t => paidFor(t.id) > 0);
      const apiRec = (lines.find(g => g.received_at) || {}).received_at;
      const arrival = isBypass(nobuk) ? `${fmtDate(arr || String(apiRec || "").slice(0, 10))} <span class="pill type" title="PO Advance / Petty Cash / Marketplace: dianggap datang di tanggal PO">Bypass</span>`
        : arr === null ? '<span class="muted">sebelum 1 Nov</span>'
        : apiRec ? `${fmtDate(arr || String(apiRec).slice(0, 10))} <span class="pill ok" title="Tanggal terima dari sistem Warehouse">API</span>`
        : canConf && (!paidAny || isAdmin()) ? `<input type="date" data-whdate="${esc(nobuk)}" value="${esc(dr.date !== undefined ? dr.date : arr || grDate)}" aria-label="Tanggal kedatangan ${esc(nobuk)}">`
        : arr ? fmtDate(arr) : '<span class="muted">belum diisi</span>';
      h += `<tr><td style="white-space:nowrap"><b>${esc(isBypass(nobuk) ? "Bypass GR" : nobuk)}</b></td><td style="white-space:nowrap">${grDate ? fmtDate(grDate) : "—"}</td><td style="white-space:nowrap">${arrival}</td><td>${itemsCell}</td><td class="n">${fmt(amt)}</td><td>${fotoCell}</td>`;
      if (!pd) h += `<td>${arr === null ? '<span class="muted">—</span>' : arr ? '<span class="pill ok">Terisi</span>' : '<span class="pill due">Belum diisi</span>'}</td></tr>`;
      else {
        const unpaid = recs.filter(t => !isPaid(t)), payable = unpaid.filter(t => canPayPO(t));
        h += `<td>${recs.map(t => `<button class="btn sm" data-txn="${t.id}">${kindOf(t) === "bulk" ? "Bulk · " + esc(t.orderType || "Bahan Baku") : "Regular"} ${fmt(t.total)}</button>`).join(" ") || "—"}</td>
          <td>${arr === null ? '<span class="muted">sebelum 1 Nov</span>' : recs.length && recs.every(t => t.rejected) ? '<span class="pill late">Ditolak</span>' : unpaid.filter(t => !t.rejected).length ? '<span class="pill due">Belum lunas</span>' : '<span class="pill ok">Selesai</span>'}${unpaid.length && !arr ? '<div class="hint">tgl kedatangan belum ada</div>' : ""}</td></tr>`;
      }
    }
    h += "</tbody></table></div>";
    const todo = managed.filter(nb => !arrOf(nb));
    const manual = managed.filter(nb => !(groups.get(nb) || []).some(g => g.received_at));
    if (!pd && canConf && manual.length) h += `<div class="formfoot"><span class="row" style="gap:6px"><label class="muted" for="whPt">Jenis pembayaran</label>
        <select id="whPt">${PAY_TYPES.map(p => `<option ${S.wh.draftPt === p.key ? "selected" : ""}>${p.key}</option>`).join("")}</select></span>
        <span class="sum">${manual.length} GR lama tanpa tanggal terima dari API</span><button class="btn pri" id="whSaveAll">Simpan tanggal kedatangan</button></div>`;
  }
  if (mode === "payment") h += itemsSec;
  if (mode === "payment" && d.po.length) {
    const inf = whInfo(noPo) || {}, missing = poItems.length - itemsGr, canClose = isAdmin() || canEditType("billpay", "single") || canEditType("billpay", "bulk");
    if (inf.c) h += `<div class="banner" style="margin-top:10px">PO ditutup Finance: ${esc(inf.cn || "")}. Item yang belum ber-GR dianggap batal.${canClose ? ' <button class="btn sm" id="whReopen">Buka lagi</button>' : ""}</div>`;
    else if (missing > 0 && canClose && (S.wh.items[noPo] || []).some(x => !x.settled)) h += `<div class="formfoot" style="margin-top:10px"><span class="sum">${missing} item belum ber-GR. Bila semua sisa item batal dikirim, Tutup PO: item yang belum lunas jadi Reject.</span>
      <input id="whCloseNote" placeholder="Alasan (mis. supplier batal kirim)" style="width:240px"><button class="btn" id="whClosePo">Tutup PO</button></div>`;
  }
  h += `<p class="hint">${mode === "payment" ? "Tiap GR bisa dibayar begitu punya tanggal kedatangan (dari API), walau item PO lain belum datang. Isi Tgl bayar, Tgl invoice, No invoice, dan Rekening (wajib), lalu Regular: cek nominal final (otomatis nilai GR; ubah bila ada diskon supplier, keterangan wajib bila beda) dan Approve, atau Reject dengan alasan. Bulk: ubah nominal final lalu Simpan harga final, kemudian Bayar cicilan (nominal bebas) atau Lunasi sisa. Kode bayar otomatis OUT + kode brand + tahun bulan + urut (mis. OUTHG2612001). PO Closed setelah semua GR lunas atau di-reject dan semua item ber-GR; bila sisa item batal dikirim, klik Tutup PO." : "GR dari API Warehouse otomatis menjadi Purchase. Tanggal kedatangan otomatis dari tanggal terima di sistem Warehouse (API); GR yang sudah punya tanggal kedatangan masuk direct cost (Cost Recap). Item Packaging & Non Food, Asset & Equipment, serta PO branch DC masuk Bulk Order."}</p><span class="err" id="fErr" role="alert"></span>`;
  $("#mBody").innerHTML = h;
}

// simpan tanggal kedatangan semua GR yang diisi
async function whSaveAll(btn) {
  const noPo = S.wh.openPo, inputs = [...document.querySelectorAll("#mBody [data-whdate]")].filter(i => i.value), pt = ($("#whPt") || {}).value || "Full Payment";
  if (!inputs.length) { $("#fErr").textContent = "Isi minimal satu tanggal kedatangan."; return; }
  btn.disabled = true; btn.textContent = "Menyimpan…"; const errs = [];
  try {
    await S.db.setArrival(inputs.map(i => ({ nobuk: i.dataset.whdate, date: i.value })), pt);
    inputs.forEach(i => delete S.wh.draft[i.dataset.whdate]);
    if (S.db.stockRefresh) S.db.stockRefresh().catch(() => {});
    toast(inputs.length + " GR tersimpan.");
  }
  catch (e) { errs.push(e.message || String(e)); }
  await new Promise(r => setTimeout(r, 700)); whLoad(true); whLoadStatus(true); whLoadItems(S.wh.openPo);
  if (S.wh.openPo === noPo) { whRenderModal(); if (errs.length && $("#fErr")) $("#fErr").textContent = errs.join(" · "); }
}

// Finance: catat lunas (bayar penuh sisa tagihan) tanpa form
async function whQuickPay(t, amount, payDate) {
  const kas = kasAccounts(), petty = /petty/i.test(t.payType || "");
  const acct = ((petty ? kas.find(a => /kas/i.test(a.name)) : kas.find(a => /bank/i.test(a.name))) || kas[0] || {}).code || "";
  const amt = round(amount != null ? amount : outstanding(t)), date = payDate;
  if (!date) throw new Error("Isi tanggal bayar.");
  const doc = { type: "billpay", date, branch: t.branch, batch: t.batch || "", refId: t.id, refNo: t.no, contactId: t.contactId || "", contactName: t.contactName || "",
    payType: t.payType || "Full Payment", kind: kindOf(t), total: amt, memo: "Approve GR " + (t.whGr || t.no) + (round(amt) !== round(num(t.total)) && kindOf(t) === "single" ? " · harga final " + fmt(amt) + " (GR " + fmt(t.total) + ")" : ""),
    lines: [{ acct: AP, debit: amt, credit: 0, memo: "Pelunasan " + t.no }, { acct, debit: 0, credit: amt, memo: "" }] };
  doc.no = await assignNo("billpay", date);
  await S.db.collection("txns").add(doc);
  return doc.no;
}
// Rekening supplier (Settings › Rekening Supplier): dimuat sekali, dipilih saat approve
const bankLabel = b => (b.account_name + " · " + b.account_no + (b.bank ? " (" + b.bank + ")" : "")).trim();
const supNorm = s => String(s || "").toLowerCase().replace(/\b(pt|cv|ud|toko|tk|pd)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
function banksLoad(force) {
  if ((S.banks && !force) || S.banksLoading || !S.db || !S.db.bankList) return;
  S.banksLoading = true;
  S.db.bankList().then(r => { S.banks = r; }).catch(() => { S.banks = S.banks || []; }).finally(() => { S.banksLoading = false; if (typeof whModalOpen === "function" && whModalOpen()) whRenderModal(); else render(); });
}
// rekening milik supplier: nama dinormalisasi (tanpa PT/CV/UD/Toko, spasi, tanda baca) lalu saling memuat
const bankMatch = (sup, b) => { const a = supNorm(sup), n = supNorm(b.supplier); return !!a && !!n && (n.includes(a) || a.includes(n)); };
function bankOpts(t, cur) {
  const list = (S.banks || []).filter(b => b.active || String(b.id) === String(cur));
  // nomor rekening yang sama cukup tampil sekali (yang sedang dipilih diutamakan)
  const seen = new Set(), mine = list.filter(b => bankMatch(who_(t), b) || String(b.id) === String(cur))
    .sort((a, z) => (String(z.id) === String(cur)) - (String(a.id) === String(cur))).filter(b => !seen.has(b.account_no) && seen.add(b.account_no));
  const o = b => `<option value="${b.id}" ${String(b.id) === String(cur) ? "selected" : ""}>${esc(bankLabel(b))}</option>`;
  return `<option value="">${!S.banks ? "memuat…" : mine.length ? "— pilih rekening —" : "— belum ada rekening supplier ini —"}</option>${mine.map(o).join("")}
    <option value="cash" ${cur === "cash" ? "selected" : ""}>Tanpa transfer (tunai / marketplace)</option>`;
}
// nilai draft invoice per GR (default: yang sudah tersimpan)
function invDraft(t) {
  const dr = S.wh.payDraft[t.id] || {};
  let bank = dr.bank;
  if (bank === undefined && t.payBank) bank = /^Tanpa transfer/.test(t.payBank) ? "cash" : String(((S.banks || []).find(b => bankLabel(b) === t.payBank) || {}).id || "");
  return { ino: dr.ino !== undefined ? dr.ino : t.invoiceNo || "", idt: dr.idt !== undefined ? dr.idt : t.invoiceDate || "", bank: bank || "" };
}
const invSaved = t => !!(t.invoiceNo && t.invoiceDate && t.payBank);
// simpan data invoice bila belum tersimpan / berubah; error bila belum lengkap
async function invEnsure(t) {
  const v = invDraft(t);
  if (!v.ino.trim()) throw new Error("isi No invoice");
  if (!v.idt) throw new Error("isi Tgl invoice");
  if (!v.bank) throw new Error("pilih rekening");
  const lbl = v.bank === "cash" ? "Tanpa transfer (tunai / marketplace)" : bankLabel((S.banks || []).find(b => String(b.id) === v.bank) || { account_name: "", account_no: "" });
  if (invSaved(t) && t.invoiceNo === v.ino.trim() && t.invoiceDate === v.idt && t.payBank === lbl) return;
  await S.db.payInvoiceSet([{ purchase_id: t.id, invoice_no: v.ino.trim(), invoice_date: v.idt, ...(v.bank === "cash" ? { cash: true } : { bank_id: Number(v.bank) }) }]);
  t.invoiceNo = v.ino.trim(); t.invoiceDate = v.idt; t.payBank = lbl;
}
// Finance: nominal final + Approve / Reject per purchase
function whDecideHtml(noPo, nobuks) {
  const recs = nobuks.flatMap(nb => whRecords(noPo, nb)).filter(t => t.arrival !== undefined);
  if (!recs.length) return "";
  const canEd = t => canEditType("billpay", kindOf(t));
  banksLoad();
  let h = `<h3 style="font-size:14px">Approve / Reject pembayaran</h3><p class="hint" style="margin:0 0 6px">Isi Tgl bayar (hari ini atau setelahnya), Tgl invoice, No invoice, dan Rekening, lalu klik Approve. Keterangan wajib diisi bila nominal final beda dengan tagihan. Bulk: data invoice diisi sekali per GR untuk semua cicilan.</p><div class="tw"><table class="paytbl"><thead><tr><th>No GR</th><th>Purchase</th><th class="n">Tagihan (Rp)</th><th class="n">Nominal final (Rp)</th><th>Tgl bayar *</th><th>Tgl invoice *</th><th>No invoice *</th><th>Rekening *</th><th>Keterangan</th><th></th><th class="n">Dibayar / Sisa</th><th>Status</th></tr></thead><tbody>`;
  for (const t of recs) {
    const paid = paidFor(t.id), done = isPaid(t), ok = canPayPO(t) && canEd(t), dr = S.wh.payDraft[t.id] || {};
    const fin = dr.fin !== undefined ? dr.fin : moneyFmt(payTarget(t));
    const st = t.rejected ? `<span class="pill late">Ditolak</span>` : done ? '<span class="pill ok">Lunas</span>' : paid ? '<span class="pill type">Dibayar sebagian</span>' : '<span class="pill due">Belum</span>';
    const why = !t.arrival ? "tgl kedatangan belum diisi" : "";
    h += `<tr><td style="white-space:nowrap">${esc(t.whGr)}</td><td><button class="btn sm" data-txn="${t.id}">${kindOf(t) === "bulk" ? "Bulk · " + esc(t.orderType || "Bahan Baku") : "Regular"}</button></td>
      <td class="n">${t.bill != null && round(t.bill) !== round(num(t.total)) ? `<b>${fmt(t.bill)}</b><div class="hint">nilai GR ${fmt(t.total)}; tanpa item reject / qty lebih</div>` : fmt(t.total)}</td>
      <td class="n">${ok || (t.rejected && canEd(t)) ? `<input class="money" inputmode="numeric" data-whfin="${esc(t.id)}" value="${esc(fin)}" style="width:120px;text-align:right" aria-label="Nominal final ${esc(t.no)}">` : t.final != null ? fmt(t.final) : done ? fmt(kindOf(t) === "bulk" ? payTarget(t) : paid) : "—"}</td>
      <td>${ok ? `<input type="date" data-whpaydate="${esc(t.id)}" value="${esc(dr.date || "")}" min="${todayStr()}" aria-label="Tanggal bayar ${esc(t.whGr)}">` : (() => { const lp = S.txns.filter(x => x.refId === t.id).sort((a, b) => b.date.localeCompare(a.date))[0]; return lp ? fmtDate(lp.date) + `<div class="hint">${esc(lp.no)}</div>` : "—"; })()}</td>
      ${(() => { const v = invDraft(t); return ok ? `<td><input type="date" data-whidt="${esc(t.id)}" value="${esc(v.idt)}" aria-label="Tgl invoice ${esc(t.whGr)}"></td>
      <td><input data-whino="${esc(t.id)}" value="${esc(v.ino)}" placeholder="No invoice" style="width:130px" aria-label="No invoice ${esc(t.whGr)}"></td>
      <td><select data-whbank="${esc(t.id)}" style="width:210px" aria-label="Rekening ${esc(t.whGr)}">${bankOpts(t, v.bank)}</select>${S.banks && !(S.banks || []).some(b => b.active && bankMatch(who_(t), b)) ? `<div class="hint">Isi rekening ${esc(who_(t) || "supplier")} di Settings › Rekening Supplier</div>` : ""}</td>`
        : `<td style="white-space:nowrap">${t.invoiceDate ? fmtDate(t.invoiceDate) : "—"}</td><td>${esc(t.invoiceNo || "—")}</td><td class="wrap">${esc(t.payBank || "—")}</td>`; })()}
      <td>${ok || (t.rejected && canEd(t)) ? `<input data-whnote="${esc(t.id)}" value="${esc(dr.note !== undefined ? dr.note : t.payNote || "")}" placeholder="Wajib bila ada selisih" style="width:160px" aria-label="Keterangan ${esc(t.no)}">` : esc(t.payNote || "")}</td>
      <td style="white-space:nowrap">${ok && kindOf(t) === "bulk" ? `<button class="btn sm" data-whfinsave="${esc(t.id)}">Simpan harga final</button> <button class="btn sm pri" data-whcicil="${esc(t.id)}">Bayar cicilan</button> <button class="btn sm" data-whappr="${esc(t.id)}" ${dr.date ? "" : 'disabled title="Isi tanggal bayar dulu"'}>Lunasi sisa</button>`
        : ok ? `<button class="btn sm pri" data-whappr="${esc(t.id)}" ${dr.date ? "" : 'disabled title="Isi tanggal bayar dulu"'}>Approve</button>`
        : t.rejected && canEd(t) ? `<button class="btn sm" data-whunrej="${esc(t.id)}">Batalkan reject</button>` : why ? `<span class="hint">${why}</span>` : ""}</td>
      <td class="n" style="white-space:nowrap">${paid ? fmt(paid) : "—"}<div class="hint">sisa ${outstanding(t) ? fmt(outstanding(t)) : "—"}</div></td><td>${st}</td></tr>`;
  }
  h += "</tbody></table></div>";
  const open = recs.filter(t => canPayPO(t) && canEd(t) && kindOf(t) === "single");
  const anyOk = recs.some(t => canPayPO(t) && canEd(t));
  return h;
}
async function whApprove(btn, recs) {
  const errs = []; let n = 0;
  btn.disabled = true; btn.textContent = "Menyimpan…";
  for (const t of recs) {
    const inp = document.querySelector(`#mBody [data-whfin="${CSS.escape(t.id)}"]`), note = (document.querySelector(`#mBody [data-whnote="${CSS.escape(t.id)}"]`) || {}).value || "";
    const fin = inp ? moneyVal(inp.value) : outstanding(t), pdt = ((document.querySelector(`#mBody [data-whpaydate="${CSS.escape(t.id)}"]`) || {}).value || "").trim();
    if (!pdt) { errs.push(t.whGr + ": isi tanggal bayar"); continue; }
    if (pdt < todayStr()) { errs.push(t.whGr + ": tanggal bayar tidak boleh mundur (minimal hari ini)"); continue; }
    if (!(fin > 0)) { errs.push(t.whGr + ": isi nominal final"); continue; }
    if (round(fin) !== round(num(t.bill ?? t.total)) && !note.trim()) { errs.push(t.whGr + ": isi keterangan selisih (nominal final " + fmt(fin) + " ≠ tagihan " + fmt(t.bill ?? t.total) + ")"); continue; }
    try {
      await invEnsure(t);
      const bulk = kindOf(t) === "bulk", changed = round(fin) !== round(num(t.bill ?? t.total));
      if (bulk || changed || note) await S.db.payDecide([{ purchase_id: t.id, final: bulk || changed ? fin : null, reject: false, note }]);
      const amt = bulk ? Math.max(0, round(fin - paidFor(t.id))) : round(fin);
      if (amt > 0) await whQuickPay(t, amt, pdt);
      delete S.wh.payDraft[t.id]; n++;
    } catch (e) { errs.push(t.no + ": " + (e.message || writeMsg(e))); }
  }
  toast(errs.length ? "Sebagian gagal: " + errs.join(" · ") : n + " purchase di-approve.");
  await new Promise(r => setTimeout(r, 700)); whLoad(true); whLoadStatus(true); whLoadItems(S.wh.openPo);
  if (whModalOpen()) { whRenderModal(); if (errs.length && $("#fErr")) $("#fErr").textContent = errs.join(" · "); }
}
async function whSaveFinal(btn, t) {
  if (!t) return;
  const inp = document.querySelector(`#mBody [data-whfin="${CSS.escape(t.id)}"]`), fin = inp ? moneyVal(inp.value) : 0, note = (document.querySelector(`#mBody [data-whnote="${CSS.escape(t.id)}"]`) || {}).value || "";
  if (!(fin > 0)) { $("#fErr").textContent = "Isi nominal final " + t.whGr + "."; return; }
  if (round(fin) !== round(num(t.bill ?? t.total)) && !note.trim()) { $("#fErr").textContent = "Isi keterangan selisih " + t.whGr + " (nominal final beda dengan tagihan)."; return; }
  if (round(fin) < round(paidFor(t.id))) { $("#fErr").textContent = "Harga final tidak boleh lebih kecil dari yang sudah dibayar (" + rp(paidFor(t.id)) + ")."; return; }
  btn.disabled = true;
  try { const v = invDraft(t); if (v.ino.trim() || v.idt || v.bank) await invEnsure(t);
    await S.db.payDecide([{ purchase_id: t.id, final: round(fin) === round(num(t.bill ?? t.total)) && !note ? null : fin, reject: false, note }]); delete S.wh.payDraft[t.id]; toast("Harga final " + t.whGr + " disimpan: " + rp(fin) + "."); }
  catch (e) { $("#fErr").textContent = e.message || writeMsg(e); btn.disabled = false; return; }
  await new Promise(r => setTimeout(r, 700)); whLoad(true); whLoadStatus(true); whLoadItems(S.wh.openPo);
  if (whModalOpen()) whRenderModal();
}
async function whClosePo(btn, close) {
  const note = close ? (($("#whCloseNote") || {}).value || "").trim() : "";
  if (close && !note) { $("#fErr").textContent = "Isi alasan menutup PO."; return; }
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = close ? "Yakin tutup PO?" : "Yakin buka lagi?"; return; }
  btn.disabled = true;
  try { await S.db.poClose(S.wh.openPo, close, note); toast(close ? "PO ditutup." : "PO dibuka lagi."); }
  catch (e) { $("#fErr").textContent = e.message || writeMsg(e); btn.disabled = false; return; }
  await new Promise(r => setTimeout(r, 500)); delete S.wh.status[S.wh.openPo]; whLoad(true); whLoadStatus(true);
  if (whModalOpen()) whRenderModal();
}
async function whReject(btn, t, undo) {
  const note = ((document.querySelector(`#mBody [data-whnote="${CSS.escape(t.id)}"]`) || {}).value || "").trim();
  if (!undo && !note) { $("#fErr").textContent = "Isi alasan reject di kolom Catatan " + t.whGr + "."; return; }
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = undo ? "Yakin batalkan?" : "Yakin reject?"; return; }
  btn.disabled = true;
  try { await S.db.payDecide([{ purchase_id: t.id, final: null, reject: !undo, note: undo ? "" : note }]); delete S.wh.payDraft[t.id]; toast(undo ? "Reject dibatalkan." : t.whGr + " di-reject."); }
  catch (e) { $("#fErr").textContent = e.message || writeMsg(e); btn.disabled = false; return; }
  await new Promise(r => setTimeout(r, 700)); whLoad(true); whLoadStatus(true); whLoadItems(S.wh.openPo);
  if (whModalOpen()) whRenderModal();
}
async function whLunas(btn, recs) {
  recs = recs.filter(t => !isPaid(t) && canPayPO(t));
  if (!recs.length) return;
  btn.disabled = true; btn.textContent = "Menyimpan…"; const errs = [];
  for (const t of recs) { try { await whQuickPay(t, null, todayStr()); } catch (e) { errs.push(t.no + ": " + (e.message || writeMsg(e))); } }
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
render = function () { _whRender0.apply(this, arguments); if (S.db && S.txns.length) whLoadStatus(false); if (whModalOpen() && !document.activeElement?.matches?.("[data-whdate],#whPt,[data-whconv],[data-whfin],[data-whnote],[data-itnote],[data-whpaydate],#whPayAll,[data-whidt],[data-whino],[data-whbank]")) whRenderModal(); };

/* ---- padanan Branch API (Settings › Master Branch) ---- */
function whBranchMapPanel() {
  if (!isAdmin()) return "";
  if (!S.bmap && !S.bmapLoading && S.db && S.db.bmapList) { S.bmapLoading = true; S.db.bmapList().then(l => { S.bmap = l; }).catch(() => { S.bmap = []; }).finally(() => { S.bmapLoading = false; if (S.view === "setting") render(); }); }
  const names = (S.branchDocs || []).map(b => b.name).sort();
  const sel = (id, cur) => `<select id="${id}">${names.map(n => `<option ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  return `<section class="panel"><header><h2>Padanan Branch API Warehouse</h2><span class="hint" hidden>Nama branch di API Warehouse diterjemahkan ke Master Branch. CK Bumbu → DC otomatis masuk Bulk Order.</span></header>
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
  const el = e.target.closest && e.target.closest("[data-whpo],[data-whun],#whReload,[data-bmsave],[data-bmdel],#bmAdd,[data-whpg],#whSaveAll,[data-whlunas],#whLunasAll,[data-whappr],[data-whrej],[data-whunrej],#whApprAll,[data-whfinsave],[data-whcicil],#whClosePo,#whReopen,[data-itrej],[data-itclose],[data-itundo],#whPayAllSet,#whPaySave");
  if (!el) return;
  if (el.id === "whPayAllSet") { const v = ($("#whPayAll") || {}).value; if (!v) { $("#fErr").textContent = "Pilih tanggal bayar dulu."; return; } if (v < todayStr()) { $("#fErr").textContent = "Tanggal bayar tidak boleh mundur."; return; }
    document.querySelectorAll("#mBody [data-whpaydate]").forEach(i => { i.value = v; (S.wh.payDraft[i.dataset.whpaydate] = S.wh.payDraft[i.dataset.whpaydate] || {}).date = v; const b = document.querySelector(`#mBody [data-whappr="${CSS.escape(i.dataset.whpaydate)}"]`); if (b) b.disabled = false; }); $("#fErr").textContent = ""; return; }
  if (el.dataset.whpg) { S.wh.pg = Math.max(1, +el.dataset.whpg); whLoad(true); return render(); }
  if (el.dataset.whpo) return whOpen(el.dataset.whpo, ["pembayaran", "b_pembayaran"].includes(S.view) ? "payment" : "purchase");
  if (el.id === "whSaveAll") return whSaveAll(el);
  if (el.id === "whPaySave") return whPaySave(el);
  if (el.dataset.whlunas) return whLunas(el, whRecords(S.wh.openPo, el.dataset.whlunas));
  const recOf = id => S.txns.find(t => t.id === id);
  if (el.dataset.whappr) return whApprove(el, [recOf(el.dataset.whappr)].filter(Boolean));
  if (el.dataset.whrej) return whReject(el, recOf(el.dataset.whrej), false);
  if (el.dataset.whunrej) return whReject(el, recOf(el.dataset.whunrej), true);
  if (el.dataset.itrej) return whItemAct(el, el.dataset.itrej, "reject");
  if (el.dataset.itclose) return whItemAct(el, el.dataset.itclose, "closeqty");
  if (el.dataset.itundo) return whItemAct(el, el.dataset.itundo, "undo");
  if (el.dataset.whfinsave) return whSaveFinal(el, recOf(el.dataset.whfinsave));
  if (el.dataset.whcicil) { const t = recOf(el.dataset.whcicil); if (!t) return; const inp = document.querySelector(`#mBody [data-whfin="${CSS.escape(t.id)}"]`);
    if (inp && round(moneyVal(inp.value)) !== round(payTarget(t))) { $("#fErr").textContent = "Klik Simpan harga final dulu sebelum bayar cicilan."; return; }
    el.disabled = true;
    return invEnsure(t).then(() => { closeModal(); openForm("billpay", { refId: t.id }); }).catch(er => { $("#fErr").textContent = (er.message || writeMsg(er)) + " (data invoice diisi sekali per GR sebelum cicilan pertama)"; el.disabled = false; }); }
  if (el.id === "whClosePo" || el.id === "whReopen") return whClosePo(el, el.id === "whClosePo");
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
  if (e.target.dataset && e.target.dataset.whpaydate) { (S.wh.payDraft[e.target.dataset.whpaydate] = S.wh.payDraft[e.target.dataset.whpaydate] || {}).date = e.target.value;
    const b = document.querySelector(`#mBody [data-whappr="${CSS.escape(e.target.dataset.whpaydate)}"]`); if (b) b.disabled = !e.target.value; }
  if (e.target.dataset && e.target.dataset.whconv) S.wh.convDraft[e.target.dataset.whconv] = e.target.value;
  if (e.target.dataset && e.target.dataset.whfin) (S.wh.payDraft[e.target.dataset.whfin] = S.wh.payDraft[e.target.dataset.whfin] || {}).fin = e.target.value;
  if (e.target.dataset && e.target.dataset.whnote) (S.wh.payDraft[e.target.dataset.whnote] = S.wh.payDraft[e.target.dataset.whnote] || {}).note = e.target.value;
  for (const [k, f] of [["whidt", "idt"], ["whino", "ino"], ["whbank", "bank"]]) if (e.target.dataset && e.target.dataset[k]) (S.wh.payDraft[e.target.dataset[k]] = S.wh.payDraft[e.target.dataset[k]] || {})[f] = e.target.value;
});
document.addEventListener("input", e => {
  if (e.target.id === "whQ") { S.wh.q = e.target.value; S.wh.pg = 1; clearTimeout(S.wh.qT);
    S.wh.qT = setTimeout(() => { const pos = ($("#whQ") || {}).selectionStart; render(); const n = $("#whQ"); if (n) { n.focus(); if (pos != null) n.setSelectionRange(pos, pos); } }, 400); }
});

// rincian item GR yang sedang dibuka tetap terbuka walau modal digambar ulang (data sinkron masuk)
document.addEventListener("toggle", e => { const d = e.target; if (!d.dataset || d.dataset.grdet === undefined) return;
  S.wh.grOpen = S.wh.grOpen || new Set(); if (d.open) S.wh.grOpen.add(d.dataset.grdet); else S.wh.grOpen.delete(d.dataset.grdet); }, true);
