// Laporan punya filter bisnis sendiri ('' = semua bisnis)
function rpBranchOpts() {
  const o = (v, l) => `<option value="${esc(v)}" ${v === S.branch ? "selected" : ""}>${esc(l)}</option>`;
  if (!seesAll()) return branchOptsHtml(S.branch, "Semua branch");
  return o("", "Semua branch") + (S.branchDocs || []).filter(b => b.active !== false && (!S.rpBis || (b.bisnis || ["HG"]).includes(S.rpBis))).map(b => o(b.name, b.name)).join("");
}
// lokasi stok untuk laporan: awalan mengikuti filter bisnis laporan (semua bisnis + semua branch = semua dapur)
const rpLoc = () => { const base = locSplit(stkLoc()).branch; return !base || base === "@mw" ? base : locOf(base, S.rpBis || curBis()); };
document.addEventListener("change", e => { if (e.target.id !== "rpBis") return; S.rpBis = e.target.value; S.rpSo = null; S.rpPo = null; render(); });
/* HealthyGo – Administrator › Laporan: tarik laporan ke Excel (.xlsx).
 * Menu: Regular Order / Bulk Order (Purchase, Payment, Purchase Details) dan Administrator (User).
 * Filter tanggal kosong = semua periode. Laporan User tidak memakai tanggal.
 * Dimuat SETELAH app.js, access.js, batch.js. */
"use strict";

const RP_MENUS = { single: "Regular Order", bulk: "Bulk Order", stok: "Stok", admin: "Administrator" };
const RP_ALL = { single: { po: "PO per item (By PO)", payment: "Payment", details: "Purchase Details (By GR)" }, bulk: { po: "PO per item (By PO)", payment: "Payment", details: "Purchase Details (By GR)" }, stok: { movement: "Movement Stok" }, admin: { users: "Users" } };
// status bayar purchase (GR): Paid / Dicicil / Unpaid / Reject, dan selisih invoice = nilai GR − dibayar (untuk yang lunas)
const rpStatus = t => t.rejected ? "Reject" : isPaid(t) ? "Paid" : paidFor(t.id) > 0 ? "Dicicil" : "Unpaid";
const rpPaid = t => round(t.paidDirect ? num(t.total) : paidFor(t.id));
const rpSelisih = t => isPaid(t) ? round(num(t.total) - rpPaid(t)) : 0;
const rpState = () => S.rp || (S.rp = { menu: "single", sub: "purchase", from: "", to: "" });
// hanya menu & sub menu yang dicentang di Settings › Akses per Role › Akses laporan
const rpSubs = m => Object.fromEntries(Object.entries(RP_ALL[m] || {}).filter(([k]) => myReports().includes(m + "." + k)));
const rpMenus = () => Object.keys(RP_MENUS).filter(m => Object.keys(rpSubs(m)).length);
const RP_SUBS = new Proxy({}, { get: (_, m) => rpSubs(m) });

function vReport() {
  const r = rpState();
  if (!rpMenus().length) return '<div class="banner">Role Anda belum diberi akses laporan. Hubungi administrator.</div>';
  if (!rpMenus().includes(r.menu)) r.menu = rpMenus()[0];
  if (!RP_SUBS[r.menu][r.sub]) r.sub = Object.keys(RP_SUBS[r.menu])[0];
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  const isUser = r.menu === "admin";
  return `<section class="panel"><header><h2>Tarik laporan</h2><span class="hint">Pilih menu dan sub menu, isi tanggal bila perlu, lalu klik Download Excel.</span></header>
    <div class="body row" style="gap:14px;flex-wrap:wrap">
      <span class="row" style="gap:6px"><label for="rpMenu" class="muted">Menu</label><select id="rpMenu">${rpMenus().map(k => opt(k, RP_MENUS[k], r.menu)).join("")}</select></span>
      <span class="row" style="gap:6px"><label for="rpSub" class="muted">Sub menu</label><select id="rpSub">${Object.entries(RP_SUBS[r.menu]).map(([k, l]) => opt(k, l, r.sub)).join("")}</select></span>
      ${isUser ? "" : `<span class="row" style="gap:6px"><label for="rpBis" class="muted">Brand</label><select id="rpBis"><option value="">Semua brand</option>${Object.entries(BISNIS).map(([k, l]) => opt(k, l, S.rpBis || "")).join("")}</select></span>
      <span class="row" style="gap:6px"><label for="rpBranch" class="muted">Branch</label><select id="rpBranch">${rpBranchOpts()}</select></span>`}
      ${r.menu === "stok" && S.branch !== "DC" ? `<span class="row" style="gap:6px"><label for="stkSite" class="muted">Lokasi</label>${stkSiteSel()}</span>` : ""}
      <span class="row" style="gap:6px"><label for="rpFrom" class="muted">Dari tanggal</label><input type="date" id="rpFrom" value="${esc(r.from)}"></span>
      <span class="row" style="gap:6px"><label for="rpTo" class="muted">Sampai</label><input type="date" id="rpTo" value="${esc(r.to)}"></span>
      ${r.from || r.to ? '<button class="btn sm" id="rpClear">Kosongkan tanggal</button>' : ""}
      ${isUser ? "" : `<span class="row" style="gap:6px">${batchPicker("rpBatch", r.batch || "", { all: true })}</span>`}
      <span style="flex:1"></span>
      <button class="btn pri" id="rpDownload">Download Excel</button>
    </div>
    <div class="body hint" style="padding-top:0" id="rpInfo"></div></section>
  <section class="panel"><header><h2 id="rpTitle">Pratinjau</h2></header><div id="rpTbl"></div></section>`;
}

/* ---- data laporan ---- */
const inRange = (d, r) => (!r.from || (d || "") >= r.from) && (!r.to || (d || "") <= r.to);
function reportData() {
  const r = rpState(), kind = r.menu, bulk = kind === "bulk";
  const title = RP_MENUS[r.menu] + " · " + RP_SUBS[r.menu][r.sub];
  if (r.menu === "admin") {
    const cols = [["Username", "text", 16], ["Nama", "text", 24], ["Role", "text", 16], ["Branch", "text", 16], ["Status", "text", 10], ["Dibuat", "date", 12], ["Diubah", "date", 12]];
    const list = isAdmin() ? (S.users || []).map(u => ({ username: u.id, name: u.name, role: u.role, branch: u.branch, active: u.active, created_at: u.createdAt, updated_at: u.updatedAt })) : (S.repUsers || []);
    if (!isAdmin() && !S.repUsers && !S.repUsersLoading && S.db.reportUsers) { S.repUsersLoading = true; S.db.reportUsers().then(x => { S.repUsers = x; }).catch(() => { S.repUsers = []; toast("Data user tidak bisa diambil."); }).finally(() => { S.repUsersLoading = false; render(); }); }
    const rows = list.slice().sort((a, b) => (a.username || "").localeCompare(b.username || "")).map(u => [u.username, u.name || "", roleName(u.role), branchName(u.branch), u.active === false ? "Nonaktif" : "Aktif", String(u.created_at || "").slice(0, 10), String(u.updated_at || "").slice(0, 10)]);
    return { title, cols, rows, note: "Laporan User berisi semua akun; filter tanggal tidak dipakai" };
  }
  if (r.menu === "stok") return stokMoveData(r, title);
  const bOk = k => bMatch(k, r.batch || "", S.byear.rpBatch);   // filter batch PO (Tahun / Batch)
  const mine = t => kindOf(t) === kind && bisMatch(t.bisnis, S.rpBis) && (!S.branch || t.branch === S.branch);
  const bills = (S.txnsAll || S.txns).filter(t => t.type === "bill" && mine(t) && bOk(t.batch));
  const ot = t => t.orderType || "Bahan Baku";
  let cols, rows;
  if (r.sub === "po") {
    cols = [["Tanggal PO", "date", 12], ["No PO", "text", 24], ["Branch", "text", 14], ["Batch", "text", 10], ["Supplier", "text", 24], ["Item", "text", 28], ["Kategori", "text", 14],
      ["Qty PO", "num", 10], ["Harga PO", "money", 12], ["Nilai PO", "money", 14], ["Qty GR", "num", 10], ["Paid", "money", 14], ["Unpaid", "money", 14], ["Reject", "money", 14], ["Selisih invoice", "money", 14],
      ["Status", "text", 10], ["Jenis reject", "text", 14], ["Alasan reject", "text", 30]];
    const key = JSON.stringify([kind, r.from, r.to, S.branch, S.rpBis || ""]);
    if (S.rpPo && S.rpPo.key === key) rows = S.rpPo.rows.filter(x => bOk(x[3])).map(x => [x[0], x[1], x[2], bFull(x[3]) || x[3], ...x.slice(4)]);
    else { rows = []; if (!S.rpPoLoading && S.db.poItemReport) { S.rpPoLoading = key; S.db.poItemReport(r.from || "2026-11-01", r.to, S.branch, kind).then(x => { S.rpPo = { key, rows: x }; }).catch(e => { S.rpPo = { key, rows: [] }; toast(e.message || String(e)); }).finally(() => { S.rpPoLoading = ""; render(); }); } }
    return { title, cols, rows, note: `${S.branch || "Semua branch"} · tanggal PO ${r.from ? fmtDate(r.from) : "1 Nov 2026"} – ${r.to ? fmtDate(r.to) : "sekarang"} · sama dengan kartu By PO di dashboard`, loading: !!S.rpPoLoading };
  }
  if (r.sub === "payment") {
    const byId = new Map(bills.map(b => [b.id, b]));
    cols = [...(!S.rpBis ? [["Brand", "text", 10]] : []), ["Tanggal payment", "date", 14], ["No Payment", "text", 15], ["Branch", "text", 14], ["Batch", "text", 10], ["No PO", "text", 22], ["No GR", "text", 26], ["Supplier", "text", 24], ["Jenis pembayaran", "text", 18], ...(bulk ? [["Tipe order", "text", 12]] : []),
      ["Tgl PO", "date", 12], ["Tgl invoice", "date", 12], ["No invoice", "text", 18], ["Rekening", "text", 34],
      ["Nilai GR", "money", 14], ["Nominal final", "money", 14], ["Jumlah dibayar", "money", 14], ["Selisih invoice", "money", 14], ["Keterangan selisih", "text", 30], ["Status", "text", 10], ["Keterangan", "text", 30], ["Diinput oleh", "text", 20]];
    rows = (S.txnsAll || S.txns).filter(t => t.type === "billpay" && mine(t) && inRange(t.date, r) && bOk(t.batch || (byId.get(t.refId) || {}).batch)).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.no || "").localeCompare(b.no || "")).map(p => { const b = byId.get(p.refId) || S.txns.find(x => x.id === p.refId) || {};
      return [...(!S.rpBis ? [p.bisnis || "HG"] : []), p.date, p.no, p.branch || "", bFull(p.batch) || p.batch || "", b.id ? poNo(b) : p.refNo || "", b.whGr ? grNo(b) : "", who_(p) || who_(b), p.payType || "Full Payment", ...(bulk ? [ot(b)] : []),
        b.date || "", b.invoiceDate || "", b.invoiceNo || "", b.payBank || "",
        num(b.total), b.final != null ? num(b.final) : "", num(p.total), b.id ? rpSelisih(b) : 0, b.payNote || "", b.id ? rpStatus(b) : "", p.memo || "", p.createdBy || ""]; });
  } else {
    cols = [...(!S.rpBis ? [["Brand", "text", 10]] : []), ["Tanggal PO", "date", 12], ["No PO", "text", 22], ["No GR", "text", 26], ["Branch", "text", 14], ["Batch", "text", 10], ["Status", "text", 10], ["Jenis pembayaran", "text", 18], ...(bulk ? [["Tipe order", "text", 12]] : []), ["Supplier", "text", 24],
      ["Kategori", "text", 16], ["SKU", "text", 14], ["Item name", "text", 28], ["Qty beli", "num", 10], ["UOM beli", "text", 9], ["Konversi", "num", 9], ["Qty", "num", 10], ["UOM", "text", 8],
      ["Harga / UOM beli", "money", 14], ["Harga / UOM", "money", 14], ["Jumlah", "money", 14], ["Nominal GR", "money", 14], ["Nominal final GR", "money", 14], ["Dibayar", "money", 14], ["Selisih invoice", "money", 14],
      ["Tgl invoice", "date", 12], ["No invoice", "text", 18], ["Rekening", "text", 34], ["Keterangan selisih", "text", 30], ["Cost center", "text", 12]];
    rows = [];
    bills.filter(t => inRange(t.date, r)).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.no || "").localeCompare(b.no || "")).forEach(t => (t.items || []).forEach(i => rows.push([
      ...(!S.rpBis ? [t.bisnis || "HG"] : []), t.date, poNo(t), t.whGr ? grNo(t) : "", t.branch || "", bFull(t.batch) || t.batch || "", rpStatus(t), t.payType || "Full Payment", ...(bulk ? [ot(t)] : []), who_(t),
      i.kategori || "", i.sku || "", i.desc || "", num(i.qtyBuy ?? i.qty), i.uomBuy || i.uom || "", num(i.conv) || 1, num(i.qty), i.uom || "", num(i.priceBuy ?? i.price), num(i.price), num(i.amount), num(t.total), t.final != null ? num(t.final) : "",
      num(t.total) ? round(rpPaid(t) * num(i.amount) / num(t.total)) : 0, num(t.total) ? round(rpSelisih(t) * num(i.amount) / num(t.total)) : 0,
      t.invoiceDate || "", t.invoiceNo || "", t.payBank || "", t.payNote || "", i.cat || ""])));
  }
  const per = r.from || r.to ? (r.from ? fmtDate(r.from) : "awal") + " – " + (r.to ? fmtDate(r.to) : "sekarang") : "semua periode";
  const bl = r.batch ? " · batch " + (bFull(r.batch) || r.batch) : S.byear.rpBatch ? " · tahun " + S.byear.rpBatch : "";
  return { title, cols, rows, note: `${S.branch || "Semua branch"} · ${per}${bl}` };
}

/* ---- Stok › Movement Stok: Excel 5 sheet (SO, In, Out, Return, Waste); pratinjau = sheet SO ---- */
const SO_COLS = [["Branch", "text", 14], ["Item", "text", 30], ["Kategori", "text", 14], ["Jenis", "text", 12], ["Satuan", "text", 9], ["Saldo awal qty", "num", 12], ["Saldo awal Rp", "money", 14],
  ["Qty in", "num", 10], ["Rp in", "money", 14], ["Qty out", "num", 10], ["Rp out", "money", 14], ["Qty return", "num", 10], ["Rp return", "money", 14], ["Qty kirim", "num", 10], ["Rp kirim", "money", 12], ["Qty waste", "num", 10], ["Rp waste", "money", 12],
  ["Sisa qty", "num", 12], ["Sisa Rp", "money", 14], ["Harga rata-rata", "money", 14], ["Status", "text", 10]];
function stokRange(r) {
  if (r.from && r.to) return [r.from, r.to];
  // filter batch: tanggal kosong -> rentang batch / tahun yang dipilih
  if (!r.from && !r.to && r.batch && batchPeriod(r.batch)) { const p = batchPeriod(r.batch); return [p.start, p.end]; }
  if (!r.from && !r.to && S.byear.rpBatch) return [S.byear.rpBatch + "-01-01", S.byear.rpBatch + "-12-31"];
  const [f, t] = monthRange(period()); return [r.from || f, r.to || (r.from && r.from > t ? r.from : t)];
}
const soRow = x => { const [br, item, cat, grp, uom, awq, awa, iq, ia, oq, oa, rq, ra, wq, wa, tq, ta] = x, sq = num(awq) + num(iq) - num(oq) + num(rq) - num(tq), sa = num(awa) + num(ia) - num(oa) + num(ra) - num(ta), R = Math.round;
  return [br, item, cat, grp, uom, num(awq), R(awa), num(iq), R(ia), num(oq), R(oa), num(rq), R(ra), num(tq), R(num(ta)), num(wq), R(wa), Math.round(sq * 1000) / 1000, R(sa), sq > 1e-6 ? R(sa / sq) : "", sq > 1e-6 ? "Ada" : sq < -1e-6 ? "Minus" : "Habis"]; };
function stokMoveData(r, title) {
  const [from, to] = stokRange(r), loc = rpLoc(), key = JSON.stringify([from, to, loc, S.rpBis || ""]);
  let rows = [];
  if (S.rpSo && S.rpSo.key === key) rows = S.rpSo.rows.map(soRow);
  else if (S.rpSoLoading !== key && S.db.stockSo) { S.rpSoLoading = key; S.db.stockSo(loc, from, to).then(x => { S.rpSo = { key, rows: x }; }).catch(e => { S.rpSo = { key, rows: [] }; toast(e.message || String(e)); }).finally(() => { S.rpSoLoading = ""; render(); }); }
  return { title: title + " · sheet SO", cols: SO_COLS, rows, loading: !!S.rpSoLoading, note: `${stkLocLabel(loc)} · tanggal kejadian ${fmtDate(from)} – ${fmtDate(to)}${r.from && r.to ? "" : " (tanggal kosong = bulan berjalan)"} · Excel berisi sheet SO, In, Out, Return, Waste, Mutasi` };
}
async function downloadStokMove(btn) {
  const r = rpState(), [from, to] = stokRange(r), br = rpLoc();
  btn.disabled = true; const lbl = btn.textContent; btn.textContent = "Menyiapkan…";
  try {
    const so = await S.db.stockSo(br, from, to); let mv = [], off = 0;
    for (;;) { const part = await S.db.stockMovement(br, from, to, 5000, off); mv = mv.concat(part); if (part.length < 5000) break; off += 5000; btn.textContent = "Menyiapkan… " + fmt(mv.length); }
    const R = Math.round, by = k => mv.filter(x => x[2] === k);
    const inCols = [["Tanggal kedatangan", "date", 14], ["Branch", "text", 14], ["Batch", "text", 10], ["No GR", "text", 26], ["No PO", "text", 26], ["Item", "text", 30], ["Kategori", "text", 14], ["Jenis", "text", 12], ["Satuan", "text", 9], ["Qty", "num", 10], ["Harga", "money", 12], ["Total Rp", "money", 14], ["Status harga", "text", 14]];
    const inRows = by("in").map(x => { const [gr, po] = String(x[3] || "").split(" · "); return [x[1], x[0], bFull(x[4]) || x[4], gr || "", po || "", x[6], x[7], x[8], x[9], num(x[10]), R(num(x[11])), R(num(x[12])), x[13] ? "OK" : "Tanpa harga"]; });
    const txCols = menu => [["Tanggal", "date", 12], ...(menu ? [["Tanggal menu", "date", 12]] : []), ["Branch", "text", 14], ["Batch", "text", 10], ["Item", "text", 30], ["Kategori", "text", 14], ["Jenis", "text", 12], ["Satuan", "text", 9], ["Qty", "num", 10], ["Harga", "money", 12], ["Total Rp", "money", 14], ["Keterangan", "text", 24], ["Oleh", "text", 14]];
    const txRows = (k, menu) => by(k).map(x => [x[1], ...(menu ? [x[5] || ""] : []), x[0], bFull(x[4]) || x[4], x[6], x[7], x[8], x[9], num(x[10]), R(num(x[11])), R(num(x[12])), x[14] || "", x[15] || ""]);
    const tfCols = [["Tanggal", "date", 12], ["Lokasi", "text", 16], ["Jenis", "text", 14], ["No mutasi", "text", 16], ["Dari / ke", "text", 16], ["Batch", "text", 10], ["Item", "text", 30], ["Kategori", "text", 14], ["Satuan", "text", 9], ["Qty", "num", 10], ["Harga", "money", 12], ["Total Rp", "money", 14], ["Keterangan", "text", 24], ["Oleh", "text", 14]];
    const tfRows = mv.filter(x => x[2] === "tin" || x[2] === "tout").map(x => [x[1], x[0], x[2] === "tin" ? "Mutasi masuk" : "Mutasi keluar", x[16] || "", x[17] || "", bFull(x[4]) || x[4], x[6], x[7], x[9], num(x[10]), R(num(x[11])), R(num(x[12])), x[14] || "", x[15] || ""]);
    const fname = ("HealthyGo_MovementStok" + (br === "@mw" ? "_MiniWarehouse" : br ? "_" + br : "") + "_" + from + "_sd_" + to).replace(/\s+/g, "") + ".xlsx";
    saveXlsx(fname, buildXlsxBook([{ name: "SO", cols: SO_COLS, rows: so.map(soRow) }, { name: "In", cols: inCols, rows: inRows },
      { name: "Out", cols: txCols(true), rows: txRows("out", true) }, { name: "Return", cols: txCols(true), rows: txRows("return", true) }, { name: "Waste", cols: txCols(false), rows: txRows("waste", false) }, { name: "Mutasi", cols: tfCols, rows: tfRows }]));
    toast(`Movement Stok diunduh: SO ${fmt(so.length)} · In ${fmt(inRows.length)} · Out ${fmt(by("out").length)} · Return ${fmt(by("return").length)} · Waste ${fmt(by("waste").length)} · Mutasi ${fmt(tfRows.length)} baris.`);
  } catch (e) { toast(e.message || String(e)); }
  btn.disabled = false; btn.textContent = lbl;
}

function renderReportPreview() {
  const el = $("#rpTbl"); if (!el) return;
  const d = reportData(), r = rpState();
  $("#rpTitle").textContent = d.title + " · " + d.rows.length.toLocaleString("id-ID") + " baris";
  $("#rpInfo").textContent = d.note + ".";
  const tin = $("#rpFrom"), tout = $("#rpTo"); if (tin) tin.disabled = tout.disabled = r.menu === "admin";
  if (!d.rows.length) { el.innerHTML = `<div class="empty">${S.repUsersLoading ? "Memuat data user…" : d.loading ? "Memuat data…" : "Tidak ada data untuk pilihan ini."}</div>`; return; }
  const pr = pgRows("report", JSON.stringify([r, S.branch]), d.rows);
  const cell = (v, t) => t === "money" ? fmt(v) : t === "num" ? fmtQty(v) : t === "date" ? (v ? fmtDate(v) : "") : esc(v);
  el.innerHTML = `<div class="tw"><table><thead><tr>${d.cols.map(c => `<th${c[1] === "money" || c[1] === "num" ? ' class="n"' : ""}>${esc(c[0])}</th>`).join("")}</tr></thead><tbody>${pr.rows.map(row => `<tr>${row.map((v, i) => `<td${d.cols[i][1] === "money" || d.cols[i][1] === "num" ? ' class="n"' : ""}>${cell(v, d.cols[i][1])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${pr.pager}`;
}

/* ---- penulis .xlsx kecil (tanpa library luar) ---- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {   // files: [{name, data: Uint8Array}] -> Uint8Array (zip tanpa kompresi)
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const head = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0)];
    parts.push(new Uint8Array(head), nm, f.data);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off += head.length + nm.length + sz;
  }
  const cSize = central.reduce((s, a) => s + a.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cSize), ...u32(off), ...u16(0)]);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
const xesc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
function colName(i) { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
// sheets: [{name, cols:[[judul, tipe, lebar]], rows, plain}] ; plain = tanpa baris judul otomatis/filter (rekap bebas).
// sel boleh objek {v, t, s:"b"|"h"} ; baris boleh {head:true, cells:[...]} (gaya judul hijau)
function buildXlsxBook(sheets) {
  const serial = d => { const [y, m, dd] = String(d).split("-").map(Number); return (Date.UTC(y, m - 1, dd) - Date.UTC(1899, 11, 30)) / 864e5; };
  const ST = { head: 1, date: 2, money: 3, num: 4, b: 5, bmoney: 6, bnum: 7 };
  const cellXml = (v, t, ref) => {
    let s = "";
    if (v && typeof v === "object") { s = v.s || ""; t = v.t !== undefined ? v.t : t; v = v.v; }
    if (v === "" || v === null || v === undefined) return "";
    if (s === "h") return `<c r="${ref}" s="${ST.head}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
    if (t === "date" && /^\d{4}-\d{2}-\d{2}/.test(v)) return `<c r="${ref}" s="${ST.date}"><v>${serial(String(v).slice(0, 10))}</v></c>`;
    if ((t === "money" || t === "num") && v !== "" && isFinite(+v)) return `<c r="${ref}" s="${ST[(s === "b" ? "b" : "") + t]}"><v>${+v}</v></c>`;
    return `<c r="${ref}"${s === "b" ? ` s="${ST.b}"` : ""} t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  };
  const used = new Set(), safe = n => { let x = String(n).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet", i = 2; while (used.has(x.toLowerCase())) x = x.slice(0, 28) + " " + i++; used.add(x.toLowerCase()); return x; };
  const enc = new TextEncoder(), F = (n, s) => ({ name: n, data: enc.encode(s) }), files = [], defs = [];
  sheets.forEach((sh, si) => {
    const cols = sh.cols, off = sh.plain ? 1 : 2, name = safe(sh.name);
    const head = sh.plain ? "" : `<row r="1">${cols.map((c, i) => `<c r="${colName(i)}1" s="${ST.head}" t="inlineStr"><is><t>${xesc(c[0])}</t></is></c>`).join("")}</row>`;
    const body = sh.rows.map((row, ri) => { const r = ri + off, isH = row && row.head, cells = isH ? row.cells : row;
      return `<row r="${r}">${cells.map((v, ci) => cellXml(isH ? { v, s: "h" } : v, (cols[ci] || [])[1], colName(ci) + r)).join("")}</row>`; }).join("");
    const last = colName(Math.max(0, cols.length - 1)) + (sh.rows.length + 1);
    const view = sh.plain ? `<sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ""}/></sheetViews>` : `<sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
    files.push(F(`xl/worksheets/sheet${si + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${view}<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c[2] || 14}" customWidth="1"/>`).join("")}</cols><sheetData>${head}${body}</sheetData>${sh.plain || !sh.rows.length ? "" : `<autoFilter ref="A1:${last}"/>`}</worksheet>`));
    if (!sh.plain && sh.rows.length) defs.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${si}" hidden="1">'${xesc(name)}'!$A$1:$${last.replace(/(\d+)$/, "$$$1")}</definedName>`);
    sh._n = name;
  });
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F7A4F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zipStore([
    F("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    F("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    F("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sh, i) => `<sheet name="${xesc(sh._n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${defs.length ? `<definedNames>${defs.join("")}</definedNames>` : ""}</workbook>`),
    F("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    ...files,
    F("xl/styles.xml", styles)
  ]);
}
const buildXlsx = (sheetName, cols, rows) => buildXlsxBook([{ name: sheetName, cols, rows }]);
function saveXlsx(fname, bytes) {
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function downloadReport(btn) {
  const d = reportData(), r = rpState();
  if (!d.rows.length) return toast("Tidak ada data untuk diunduh.");
  const per = r.menu === "admin" ? "" : "_" + (r.from || "awal") + "_sd_" + (r.to || "sekarang");
  const fname = ("HealthyGo_" + RP_MENUS[r.menu] + "_" + RP_SUBS[r.menu][r.sub] + (r.menu === "admin" || !S.branch ? "" : "_" + S.branch) + per).replace(/\s+/g, "") + ".xlsx";
  const blob = new Blob([buildXlsx(RP_SUBS[r.menu][r.sub], d.cols, d.rows)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast("Laporan " + d.title + " diunduh (" + d.rows.length + " baris).");
}

document.addEventListener("change", e => {
  const el = e.target, r = rpState();
  if (el.id === "rpMenu") { r.menu = el.value; r.sub = Object.keys(RP_SUBS[r.menu])[0]; return render(); }
  if (el.id === "rpSub") { r.sub = el.value; return renderReportPreview(); }
  if (el.id === "rpFrom" || el.id === "rpTo") { r[el.id === "rpFrom" ? "from" : "to"] = el.value; return render(); }
  if (el.id === "rpBatch") { r.batch = el.value; S.rpSo = null; return render(); }
  if (el.id === "rpBranch") { S.branch = el.value; lsSet("hg_branch", S.branch); $("#branch").value = S.branch; return render(); }
});
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("#rpDownload,#rpClear"); if (!el) return;
  if (el.id === "rpDownload") return rpState().menu === "stok" ? downloadStokMove(el) : downloadReport(el);
  const r = rpState(); r.from = r.to = ""; render();
});
// data PO per item diambil ulang setiap membuka menu Laporan
window.addEventListener("hashchange", () => { if (location.hash === "#report") S.rpPo = S.rpSo = null; });
