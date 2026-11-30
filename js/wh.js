/* HealthyGo – PO Warehouse (data API Warehouse di Supabase).
 * Purchase: pilih PO WH -> pilih No GR -> isi tanggal kedatangan -> item GR otomatis jadi Purchase (direct cost).
 * Payment : PO WH -> GR -> bayar per GR; hanya bila PO sudah Closed (semua item PO sudah punya GR).
 * Dimuat SETELAH app.js, access.js, batch.js, report.js. */
"use strict";

S.wh = { list: null, at: 0, loading: false, err: "", st: "Open", q: "", detail: {}, sync: null, draft: {} };
const WH_FROM = "2026-11-01";
const whStatusOf = noPo => { if (!S.wh.list) return ""; const r = S.wh.list.find(x => x.no_po === noPo); return r ? r.status : "Closed"; };   // PO lama (< 1 Nov) = Closed
const whRecords = (noPo, gr) => S.txns.filter(t => t.type === "bill" && t.whPo === noPo && (!gr || t.whGr === gr));
const whCanConfirm = () => !!S.db && (canEditType("bill", "single") || canEditType("bill", "bulk"));

function whLoad(force) {
  if (!S.db || !S.db.whList || S.wh.loading) return;
  if (!force && S.wh.list && Date.now() - S.wh.at < 60000) return;
  S.wh.loading = true;
  S.db.whList(WH_FROM).then(l => { S.wh.list = l; S.wh.at = Date.now(); S.wh.err = ""; })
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
  whLoad(false);
  const w = S.wh, opt = (v, l, cur) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const head = `<section class="panel"><header><h2>PO Warehouse</h2><span class="hint">${mode === "payment" ? "Klik PO untuk melihat GR dan membayar per GR. Bayar hanya bisa bila PO sudah Closed." : "Klik PO, pilih No GR, isi tanggal kedatangan. Item GR otomatis tercatat sebagai Purchase."}</span>
      <button class="btn sm" id="whReload">${w.loading ? "Memuat…" : "Muat ulang"}</button></header>
    <div class="body row" style="gap:12px;flex-wrap:wrap">
      <span class="row" style="gap:6px"><label for="whSt" class="muted">Status</label><select id="whSt">${opt("All", "All", w.st)}${opt("Open", "Open", w.st)}${opt("Closed", "Closed", w.st)}</select></span>
      <input id="whQ" placeholder="Cari No PO / supplier…" value="${esc(w.q)}" style="max-width:260px" aria-label="Cari PO Warehouse">
      ${isAdmin() ? `<span class="hint">${whSyncLine()}</span>` : ""}
    </div>`;
  if (w.err) return head + `<div class="banner" style="margin:0 18px 18px">Data PO Warehouse tidak bisa dimuat: ${esc(w.err)}</div></section>`;
  if (!w.list) return head + '<div class="empty">Memuat PO Warehouse…</div></section>';
  const q = w.q.trim().toLowerCase();
  const rows = w.list.filter(r => (isBulk() ? r.has_bulk : r.has_regular) && (!S.branch || r.branch === S.branch) && (w.st === "All" || r.status === w.st)
    && (!q || (r.no_po + " " + (r.supplier || "")).toLowerCase().includes(q)));
  if (!rows.length) return head + `<div class="empty">${w.list.length ? "Tidak ada PO untuk filter ini." : "Belum ada data PO Warehouse (mulai 1 Nov 2026). Data masuk otomatis tiap jam setelah API key Warehouse diisi."}</div></section>`;
  const pr = pgRows("wh_" + mode + "_" + S.kind, JSON.stringify([w.st, q, S.branch, w.list.length]), rows);
  const payCell = r => { const recs = whRecords(r.no_po).filter(t => kindOf(t) === S.kind), un = recs.filter(t => !isPaid(t));
    return `<td class="n">${recs.length ? (un.length ? `<b>${fmt(un.reduce((s, t) => s + outstanding(t), 0))}</b>` : '<span class="pill ok">Lunas</span>') : "—"}</td>`; };
  return head + `<div class="tw"><table><thead><tr><th>Tanggal PO</th><th>No PO</th><th>Branch</th><th>Batch</th><th>Supplier</th><th class="n">Item ber-GR</th><th class="n">GR dikonfirmasi</th><th class="n">Nilai PO (Rp)</th>${mode === "payment" ? '<th class="n">Belum dibayar (Rp)</th>' : ""}<th>Status</th></tr></thead><tbody>
    ${pr.rows.map(r => `<tr class="click" data-whpo="${esc(r.no_po)}"><td>${fmtDate(r.po_date)}</td><td style="white-space:nowrap"><b>${esc(r.no_po)}</b></td><td>${esc(r.branch || "—")}</td><td>${esc(bFull(r.batch) || r.batch_api || "—")}</td><td>${esc(r.supplier || "—")}</td>
      <td class="n">${r.items_gr} / ${r.items}</td><td class="n">${r.confirmed} / ${r.gr_count}</td><td class="n">${fmt(r.po_amount)}</td>${mode === "payment" ? payCell(r) : ""}
      <td><span class="pill ${r.status === "Closed" ? "ok" : "due"}">${r.status}</span></td></tr>`).join("")}
    </tbody></table></div>${pr.pager}</section>`;
}

/* ---- isi satu PO: item + GR ---- */
async function whOpen(noPo, mode) {
  S.wh.openPo = noPo; S.wh.openMode = mode;
  openModal("PO Warehouse " + noPo, '<div class="empty">Memuat…</div>');
  try { S.wh.detail[noPo] = await S.db.whDetail(noPo); } catch (e) { $("#mBody").innerHTML = `<div class="banner">${esc(e.message || e)}</div>`; return; }
  whRenderModal();
}
function whRenderModal() {
  const noPo = S.wh.openPo, d = S.wh.detail[noPo]; if (!d || !$("#mBody")) return;
  const r = (S.wh.list || []).find(x => x.no_po === noPo) || {}, status = whStatusOf(noPo) || r.status || "Open", mode = S.wh.openMode;
  const key = s => String(s || "").trim().toLowerCase();
  const grQty = new Map(); d.gr.forEach(g => grQty.set(key(g.item_name), (grQty.get(key(g.item_name)) || 0) + num(g.qty)));
  const groups = new Map(); d.gr.forEach(g => { if (!groups.has(g.nobuk)) groups.set(g.nobuk, []); groups.get(g.nobuk).push(g); });
  const first = d.po[0] || {};
  let h = `<div class="dl"><div><span>Branch</span>${esc(r.branch || first.branch_api || "—")}</div><div><span>Batch tujuan</span>${esc(bFull(r.batch) || first.batch_api || "—")}</div>
    <div><span>Tanggal PO</span>${r.po_date ? fmtDate(r.po_date) : "—"}</div><div><span>Supplier</span>${esc(r.supplier || first.supplier || "—")}</div>
    <div><span>Status</span><span class="pill ${status === "Closed" ? "ok" : "due"}">${status}</span> <span class="muted">${status === "Closed" ? "semua item sudah punya GR" : "masih ada item tanpa GR"}</span></div></div>
  <h3 style="font-size:14px">Item PO</h3><div class="tw"><table><thead><tr><th>Item</th><th>Kategori</th><th class="n">Qty PO</th><th>UOM</th><th class="n">Harga (Rp)</th><th class="n">Qty GR</th><th>GR</th></tr></thead><tbody>
    ${d.po.map(p => { const gq = grQty.get(key(p.item_name)); return `<tr><td>${esc(p.item_name)}</td><td>${esc(p.category || "—")}</td><td class="n">${fmtQty(p.qty)}</td><td>${esc(p.uom || "—")}</td><td class="n">${fmt(p.price)}</td><td class="n">${gq !== undefined ? fmtQty(gq) : "—"}</td><td>${gq !== undefined ? '<span class="pill ok">Ada GR</span>' : '<span class="pill due">Belum GR</span>'}</td></tr>`; }).join("")}
  </tbody></table></div>
  <h3 style="font-size:14px">Goods Receipt (GR)</h3>`;
  if (!groups.size) h += '<div class="empty">Belum ada GR untuk PO ini.</div>';
  const canConf = whCanConfirm() && mode !== "payment";
  for (const [nobuk, lines] of groups) {
    const recs = whRecords(noPo, nobuk), amt = lines.reduce((s, g) => s + num(g.amount ?? num(g.qty) * num(g.price)), 0);
    const grDate = String(lines[0].created_at || "").slice(0, 10);
    const paidAny = recs.some(t => paidFor(t.id) > 0);
    let act = "";
    if (recs.length) {
      act = `<span class="pill ok">Dikonfirmasi</span> <span class="muted">datang ${fmtDate(recs[0].arrival || recs[0].date)}</span>
        ${recs.map(t => `<span class="row" style="gap:6px;margin-left:10px"><button class="btn sm" data-txn="${t.id}" title="Lihat detail purchase">${kindOf(t) === "bulk" ? "Bulk · " + esc(t.orderType || "Bahan Baku") : "Regular"} ${rp(t.total)}</button> ${statusPill(t)}
          ${mode === "payment" && !isPaid(t) ? (canPayPO(t) ? `<button class="btn sm pri" data-pay="${t.id}">Bayar</button>` : `<span class="hint">${status !== "Closed" ? "PO masih Open" : "tidak ada akses bayar"}</span>`) : ""}</span>`).join("")}
        ${isAdmin() && !paidAny && mode !== "payment" ? `<button class="btn sm" data-whun="${esc(nobuk)}" style="margin-left:10px">Batalkan konfirmasi</button>` : ""}`;
    } else if (canConf) {
      act = `<span class="row" style="gap:6px"><label class="muted" for="whd_${esc(nobuk)}">Tanggal kedatangan</label><input type="date" id="whd_${esc(nobuk)}" data-whdate="${esc(nobuk)}" value="${esc((S.wh.draft[nobuk] || {}).date || grDate || todayStr())}">
        <select data-whpt="${esc(nobuk)}" aria-label="Jenis pembayaran">${PAY_TYPES.map(p => `<option ${(S.wh.draft[nobuk] || {}).pt === p.key ? "selected" : ""}>${p.key}</option>`).join("")}</select>
        <button class="btn sm pri" data-whconf="${esc(nobuk)}">Konfirmasi</button></span>`;
    } else act = '<span class="pill due">Belum dikonfirmasi purchasing</span>';
    h += `<div class="panel" style="margin:8px 0;box-shadow:none"><header style="flex-wrap:wrap;gap:8px"><h2 style="font-size:14px">${esc(nobuk)}</h2><span class="hint">GR ${grDate ? fmtDate(grDate) : "—"} · ${lines.length} item · ${rp(amt)}</span><span style="flex:1"></span>${act}</header>
      <div class="tw"><table><thead><tr><th>Item</th><th class="n">Qty</th><th>UOM</th><th class="n">Harga (Rp)</th><th class="n">Amount (Rp)</th>${lines.some(g => g.serial_no) ? "<th>Serial</th>" : ""}</tr></thead><tbody>
      ${lines.map(g => `<tr><td>${esc(g.item_name)}</td><td class="n">${fmtQty(g.qty)}</td><td>${esc(g.uom || "—")}</td><td class="n">${fmt(g.price)}</td><td class="n">${fmt(g.amount ?? num(g.qty) * num(g.price))}</td>${lines.some(x => x.serial_no) ? `<td>${esc(g.serial_no || "")}</td>` : ""}</tr>`).join("")}
      </tbody></table></div></div>`;
  }
  h += `<p class="hint">${mode === "payment" ? "Pembayaran per GR. Tombol Bayar aktif setelah semua item PO punya GR (status Closed)." : "Setelah dikonfirmasi, item GR tercatat sebagai Purchase pada batch tujuan PO. Item Packaging/Asset dan PO branch DC (CK Bumbu) masuk Bulk Order."}</p><span class="err" id="fErr" role="alert"></span>`;
  $("#mBody").innerHTML = h;
}

async function whConfirm(btn) {
  const nobuk = btn.dataset.whconf, date = (document.querySelector(`[data-whdate="${CSS.escape(nobuk)}"]`) || {}).value, pt = (document.querySelector(`[data-whpt="${CSS.escape(nobuk)}"]`) || {}).value;
  if (!date) { $("#fErr").textContent = "Isi tanggal kedatangan."; return; }
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    const n = await S.db.confirmGr(nobuk, date, pt);
    toast("GR " + nobuk + " dikonfirmasi" + (n > 1 ? " (" + n + " catatan: Regular & Bulk)" : "") + ".");
    await new Promise(r => setTimeout(r, 600)); whLoad(true); whRenderModal();
  } catch (e) { $("#fErr").textContent = e.message || String(e); btn.disabled = false; btn.textContent = "Konfirmasi"; }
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
render = function () { _whRender0.apply(this, arguments); if (whModalOpen() && !document.activeElement?.matches?.("[data-whdate],[data-whpt]")) whRenderModal(); };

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
  const el = e.target.closest && e.target.closest("[data-whpo],[data-whconf],[data-whun],#whReload,[data-bmsave],[data-bmdel],#bmAdd");
  if (!el) return;
  if (el.dataset.whpo) return whOpen(el.dataset.whpo, ["pembayaran", "b_pembayaran"].includes(S.view) ? "payment" : "purchase");
  if (el.dataset.whconf) return whConfirm(el);
  if (el.dataset.whun) return whUnconfirm(el);
  if (el.id === "whReload") { whLoad(true); return; }
  if (el.dataset.bmsave !== undefined) { const m = S.bmap[+el.dataset.bmsave]; return bmapSave(m.api_name, $("#bm_" + el.dataset.bmsave).value); }
  if (el.dataset.bmdel !== undefined) { const m = S.bmap[+el.dataset.bmdel];
    if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Yakin?"; return; }
    return S.db.bmapDelete(m.api_name).then(() => { S.bmap = null; toast("Padanan " + m.api_name + " dihapus."); render(); }).catch(er => toast(er.message || String(er))); }
  if (el.id === "bmAdd") { const api = $("#bmNewApi").value.trim(); if (!api) return toast("Isi nama branch di API."); return bmapSave(api, $("#bmNewBranch").value); }
});
document.addEventListener("change", e => {
  if (e.target.id === "whSt") { S.wh.st = e.target.value; render(); }
  const k = e.target.dataset && (e.target.dataset.whdate || e.target.dataset.whpt);
  if (k) { const d = S.wh.draft[k] || (S.wh.draft[k] = {}); if (e.target.dataset.whdate) d.date = e.target.value; else d.pt = e.target.value; }
});
document.addEventListener("input", e => {
  if (e.target.id === "whQ") { S.wh.q = e.target.value; const pos = e.target.selectionStart; render(); const n = $("#whQ"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
});
