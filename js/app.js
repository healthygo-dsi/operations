/* HealthyGo Operation - logika aplikasi (diekstrak dari artifact claude.ai). */
"use strict";
// ---- multi-bisnis ----
const BISNIS = { HG: "HealthyGo", BK: "Bekelin" };
const curBis = () => (window.HG_BISNIS && window.HG_BISNIS.cur) || "HG";
const isAllBis = () => false;   // bisnis aktif di header selalu HG / BK; lintas bisnis hanya di filter Main Dashboard & Laporan
// filter bisnis tampilan lintas bisnis: '' = semua bisnis
const viewBis = () => S.view === "home" ? (S.hBis ?? "") : S.view === "report" ? (S.rpBis ?? "") : curBis();
window.HG_VIEW_BIS = () => ["home", "report"].includes(S.view) ? (viewBis() || "ALL") : null;
const bisMatch = (b, f) => !f || (b || "HG") === f;
const bisLabel = b => b === "ALL" ? "Semua brand" : BISNIS[b] || b;
// lokasi stok: HG tanpa awalan; bisnis lain diberi awalan ("BK CK Kapuk", "BK DC", "BK MW CK Kapuk")
const locOf = (name, bis = curBis()) => !name || name === "@mw" || bis === "HG" || bis === "ALL" ? name : bis + " " + name;
const locSplit = l => { const m = /^(BK|GT) (.*)$/.exec(l || ""); return m ? { bisnis: m[1], branch: m[2] } : { bisnis: "HG", branch: l || "" }; };
const BRANCHES = ["CK Kapuk", "CK Pamulang", "Bandung", "Batam", "Lampung", "Medan", "Palembang", "Pekanbaru", "Semarang", "Yogyakarta", "Bali", "Balikpapan", "Banjar", "Banjarmasin", "Lombok", "Makassar", "Samarinda", "Surabaya", "DC"];
const BATCHES = [];   // diisi dari Master Batch (batch.js): "2026-B46", urut tanggal
const PAY_TYPES = [
  { key: "Full Payment", hint: "Melunasi seluruh sisa PO" },
  { key: "Advance", hint: "Uang muka / pembayaran sebagian" },
  { key: "Petty Cash Advance", hint: "Dibayar dari kas kecil" },
  { key: "Marketplace", hint: "Dibayar lewat marketplace (Tokopedia, Shopee, dll.)" }
];
const AR = "1103", AP = "2101", COMM = "6105", APPSALES = "4102", PREPAID = "2102";
const PURCHASE_CATS = [
  { key: "COGS", label: "COGS", desc: "Bahan makanan untuk produksi", acct: "5101" },
  { key: "Supplies", label: "Supplies", desc: "Kemasan, perlengkapan dapur, kebersihan", acct: "6111" },
  { key: "Asset", label: "Asset", desc: "Peralatan & aset (Bulk Order)", acct: "1201" }
];
/* ---- Regular Order vs Bulk Order ----
 * Regular Order: bahan baku harian (master item selain kategori Packaging & Asset), 1x bayar.
 * Bulk Order: tipe order Bahan Baku / Packaging / Asset, boleh dibayar bertahap. */
const ORDER_TYPES = ["Bahan Baku", "Packaging", "Asset"];
// kategori Non Food dihitung Packaging; Equipment (mis. Equipment Office) dihitung Asset
const catGroup = c => { const k = String(c || "").trim(); return /packag|kemasan|non[ -]?food/i.test(k) ? "Packaging" : /^(as+ets?|equipment)/i.test(k) ? "Asset" : "Bahan Baku"; };
const kindOf = t => (t && t.kind) === "bulk" ? "bulk" : "single";
const isBulk = () => S.kind === "bulk";
// tipe order -> cost center yang boleh dipilih
const ccFor = (kind, ot) => kind !== "bulk" ? ["COGS", "Supplies"] : ot === "Asset" ? ["Asset"] : ot === "Packaging" ? ["Supplies"] : ["COGS", "Supplies"];
const ccDefault = (kind, ot, kategori) => { const l = ccFor(kind, ot); const d = defaultCC(kategori); return l.includes(d) ? d : l[0]; };
const ccList = () => PURCHASE_CATS.filter(c => isBulk() || c.key !== "Asset");
const pcat = k => PURCHASE_CATS.find(c => c.key === k);
const MASTER_SHEET = { id: "1yxKHf5CkCVgF2erP5K8t8KbPX6YbFvvUeW2zEvKVvv8", range: "'Final Draft Vendor'!A2:J3000", name: "Master Data › Final Draft Vendor" };
const SUPPLIES_KATEGORI = /^(packaging|non food|gas)$/i;
const defaultCC = k => SUPPLIES_KATEGORI.test(String(k || "").trim()) ? "Supplies" : "COGS";
const normKey = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const ITEM_KATEGORI = ["Protein", "Sayur & Buah", "Karbohidrat", "Bumbu & Minyak", "Susu & Telur", "Minuman", "Kemasan", "Gas & Bahan Bakar", "Kebersihan", "Peralatan Dapur"];
const kategoriList = () => S.master.cats.length ? S.master.cats : [...new Set([...ITEM_KATEGORI, ...S.txns.filter(t => t.type === "bill").flatMap(t => (t.items || []).map(i => i.kategori).filter(Boolean))])];
const CATS = ["Aset", "Liabilitas", "Ekuitas", "Pendapatan", "HPP", "Beban"];
const DEBIT_CATS = new Set(["Aset", "HPP", "Beban"]);
const TYPES = {
  invoice:  { label: "Invoice Penjualan",  prefix: "INV", module: "penjualan", hint: "Pesanan korporat/event, dibayar belakangan" },
  receipt:  { label: "Penjualan Tunai",    prefix: "PJT", module: "penjualan", hint: "Dibayar langsung: tunai, QRIS, transfer, paket langganan" },
  app:      { label: "Settlement Aplikasi",prefix: "APP", module: "penjualan", hint: "Pencairan GoFood/GrabFood dikurangi komisi" },
  custpay:  { label: "Terima Pembayaran",  prefix: "RCV", module: "penjualan", hint: "Pelunasan invoice dari pelanggan" },
  bill:     { label: "Pembelian",          prefix: "PO", module: "pembelian", hint: "Belanja COGS atau supplies, tunai atau tempo" },
  billpay:  { label: "Bayar Tagihan",      prefix: "OUT", module: "pembayaran", hint: "Pelunasan utang ke supplier" },
  spend:    { label: "Pengeluaran",        prefix: "KK",  module: "kas",       hint: "Belanja tunai, sewa, listrik, gaji, iklan" },
  receive:  { label: "Penerimaan Lain",    prefix: "KM",  module: "kas",       hint: "Setoran modal, pinjaman, pendapatan lain" },
  transfer: { label: "Transfer Dana",      prefix: "TRF", module: "kas",       hint: "Pindah uang antar kas dan bank" },
  journal:  { label: "Jurnal Umum",        prefix: "JU",  module: "akuntansi", hint: "Penyesuaian akhir bulan dan koreksi" }
};
const VIEWS = { home: "Main Dashboard", dashboard: "Dashboard", pembelian: "Purchase", detail: "Purchase Detail", pembayaran: "Payment", stokawal: "Stock Awal", stokberjalan: "Stock Akhir", recap: "Cost Recap",
  b_dashboard: "Dashboard", b_pembelian: "Purchase", b_detail: "Purchase Detail", b_pembayaran: "Payment", b_stok: "Update Stock", report: "Laporan", akun: "Users", setting: "Settings",
  s_in: "Stok In", s_out: "Out", s_return: "Return", s_waste: "Waste", s_fix: "Padanan Item", s_cost: "Food Cost", s_opname: "Stok Opname", s_card: "Kartu Stok", s_tf: "Mutasi Stok", s_resep: "Resep" };
const XVIEWS = {};   // view tambahan (diisi stock.js)
const viewKind = v => String(v || "").startsWith("b_") ? "bulk" : "single";
const viewTitle = () => (curBis() !== "HG" ? bisLabel(curBis()) + " · " : "") + (VIEWS[S.view] ? (["akun", "setting", "report"].includes(S.view) ? "Administrator · " : S.view === "home" ? "" : String(S.view).startsWith("s_") ? "Stok · " : (viewKind(S.view) === "bulk" ? "Bulk Order · " : "Regular Order · ")) + VIEWS[S.view] : "") + (S.branch && S.view !== "home" ? " · " + S.branch : "");

const S = {
  db: null, canWrite: true, accounts: [], acc: {}, contacts: [], txns: [],
  ready: { a: false, c: false, t: false }, view: "beranda", kind: "single", q: "",
  akTab: "akun", rep: { type: "lr", from: "", to: "", acct: "" },
  master: { rows: [], cats: [], vendors: [], byKey: {}, byCat: {}, meta: null }, syncing: false,
  stock: {}, stkDraft: {}, stkBatch: "", recap: {}, rcDraft: {}
};
let F = null; // current form state
const lsGet = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { } };
S.branch = BRANCHES.includes(lsGet("hg_branch")) ? lsGet("hg_branch") : "";
const TX = () => S.txns.filter(t => kindOf(t) === S.kind && (!S.branch || t.branch === S.branch));
const branchLabel = () => S.branch || "Semua branch";

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = v => { const n = parseFloat(String(v ?? "").replace(/,/g, ".")); return isFinite(n) ? n : 0; };
const round = n => Math.round(n);
const fmt = n => { const v = round(n || 0); const s = Math.abs(v).toLocaleString("id-ID"); return v < 0 ? "(" + s + ")" : s; };
const rp = n => "Rp" + fmt(n);
const fmtQty = n => (+n || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
const pad = n => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const addDays = (s, k) => { const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d + k); return t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()); };
const monthRange = m => { const [y, mo] = m.split("-").map(Number); return [m + "-01", m + "-" + pad(new Date(y, mo, 0).getDate())]; };
const MN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const fmtDate = s => { if (!s) return ""; const [y, m, d] = s.split("-"); return (+d) + " " + MN[+m - 1] + " " + y; };
const monthLabel = m => { const [y, mo] = m.split("-"); return MN[+mo - 1] + " " + y; };
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const period = () => $("#period").value || todayStr().slice(0, 7);
const accName = c => S.acc[c] ? S.acc[c].name : c;
const accLabel = c => S.acc[c] ? c + " · " + S.acc[c].name : c;
const contactName = id => (S.contacts.find(c => c.id === id) || {}).name || "";
const kasAccounts = () => S.accounts.filter(a => a.kas);
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2800); }
function setStatus(msg, warn) { const s = $("#status"); s.textContent = msg; s.classList.toggle("warn", !!warn); S.connMsg = warn ? null : msg; }
// status koneksi mengikuti jaringan browser
window.addEventListener("offline", () => setStatus("Disconnected", true));
window.addEventListener("online", () => { if (S.ready && S.ready.t) setStatus("Connected"); });

/* ---------- accounting core ---------- */
function balances(from, to) {
  const b = {};
  for (const t of TX()) {
    if (from && t.date < from) continue;
    if (to && t.date > to) continue;
    for (const l of t.lines || []) {
      const x = b[l.acct] || (b[l.acct] = { d: 0, c: 0 });
      x.d += num(l.debit); x.c += num(l.credit);
    }
  }
  return b;
}
const bal = (cat, x) => !x ? 0 : (DEBIT_CATS.has(cat) ? x.d - x.c : x.c - x.d);
function pl(from, to) {
  const b = balances(from, to); const r = { Pendapatan: 0, HPP: 0, Beban: 0 };
  for (const a of S.accounts) if (a.cat in r) r[a.cat] += bal(a.cat, b[a.code]);
  r.kotor = r.Pendapatan - r.HPP; r.bersih = r.kotor - r.Beban; r.b = b; return r;
}
// PO dianggap lunas begitu Finance mencatat pembayarannya (selalu full payment; nominal boleh direvisi sesuai tagihan supplier)
let _payArr = null, _payMap = null;
const payIndex = () => { if (_payArr !== S.txns) { _payArr = S.txns; _payMap = new Map(); for (const p of S.txns) if (p.refId) _payMap.set(p.refId, (_payMap.get(p.refId) || 0) + num(p.total)); } return _payMap; };
const paidFor = id => payIndex().get(id) || 0;
// Single: lunas begitu dibayar sekali (nominal boleh beda dari PO). Bulk: lunas bila total pembayaran >= nilai PO (bisa bertahap).
// harga final dari Finance (diskon supplier) menggantikan nilai GR; purchase yang di-reject Finance tidak ditagih
const payTarget = t => t.final != null ? num(t.final) : t.bill != null ? num(t.bill) : num(t.total);   // tagihan = nilai GR tanpa item reject & kelebihan qty
const isPaid = t => !t.rejected && (kindOf(t) === "bulk" ? round(paidFor(t.id)) >= round(payTarget(t)) : (!!t.paidDirect || payIndex().has(t.id)));
const outstanding = t => t.rejected || isPaid(t) ? 0 : kindOf(t) === "bulk" ? Math.max(0, round(payTarget(t) - paidFor(t.id))) : round(payTarget(t));
const canDeletePay = () => isAdmin() || (S.me && S.me.role === "head_finance");
// input nominal berformat ribuan (1.250.000)
const moneyVal = v => num(String(v ?? "").replace(/\./g, "").replace(/\s/g, "").replace(",", "."));
const moneyFmt = v => v === "" || v == null ? "" : Math.round(moneyVal(typeof v === "number" ? String(v).replace(".", ",") : v)).toLocaleString("id-ID");
document.addEventListener("input", e => {
  const el = e.target; if (!el.classList || !el.classList.contains("money")) return;
  const fromEnd = el.value.length - (el.selectionStart ?? el.value.length), digits = el.value.replace(/[^0-9]/g, "");
  el.value = digits ? (+digits).toLocaleString("id-ID") : "";
  try { const p = Math.max(0, el.value.length - fromEnd); el.setSelectionRange(p, p); } catch { /* abaikan */ }
}, true);
const PAY_KEYS = ["Full Payment", "Advance", "Petty Cash Advance", "Marketplace"];
const payTypeOpts = cur => ["", ...PAY_KEYS].map(k => `<option value="${esc(k)}" ${k === cur ? "selected" : ""}>${k || "All"}</option>`).join("");
const statusOpts = cur => [["", "All"], ["lunas", "Lunas"], ["belum", "Belum lunas"]].map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("");
const ptMatch = (t, pt) => !pt || (t.payType || "Full Payment") === pt;
const stMatch = (t, st) => !st || (st === "lunas" ? isPaid(t) : !isPaid(t));
function statusPill(t) {
  return t.rejected ? '<span class="pill late">Ditolak</span>' : isPaid(t) ? '<span class="pill ok">Lunas</span>' : '<span class="pill due">Belum lunas</span>';
}
// perkiraan nomor berikutnya (nomor final diambil dari database saat simpan): PO26110001 / PAY26110001
function nextNo(type, date) { const p = noPrefix(type, date); return p + String(localMaxNo(p) + 1).padStart(noDigits(p), "0"); }
const batchOf = t => { if (!t) return ""; if (t.batch) return t.batch; if (t.refId) { const r = S.txns.find(x => x.id === t.refId); return r ? (r.batch || "") : ""; } return ""; };
const batchList = () => [...new Set(S.txns.map(t => t.batch).filter(Boolean))].sort((a, b) => b.localeCompare(a, "id", { numeric: true }));
// halaman untuk tabel detail: kembali ke halaman 1 bila filter berubah
function pgRows(key, sig, rows) { S.pgSig = S.pgSig || {}; if (S.pgSig[key] !== sig) { S.pgSig[key] = sig; S.pg[key] = 1; } return paged(key, rows); }
const byDateDesc = (a, b) => (b.date || "").localeCompare(a.date || "") || (b.no || "").localeCompare(a.no || "");

/* ---------- master vendor (Google Sheet) ---------- */
function parsePrice(v) { const t = String(v || "").replace(/[^0-9,]/g, "").replace(",", "."); const n = parseFloat(t); return isFinite(n) ? Math.round(n) : 0; }
function buildMaster(rows, meta) {
  // row: [kategori, sku, itemName, vendor, price, uom]
  const byKey = {}, byCat = {}, cats = [], vendors = new Map();
  for (const r of rows) {
    const [cat, sku, name, vendor, price, uom] = r; if (!name) continue;
    const c = String(cat || "Lainnya").trim();
    if (!byCat[c]) { byCat[c] = []; cats.push(c); }
    const k = normKey(c) + "|" + normKey(name);
    let it = byKey[k];
    if (!it) { it = byKey[k] = { cat: c, name: String(name).trim(), sku: sku || "", uom: uom || "", offers: [] }; byCat[c].push(it); }
    if (!it.uom && uom) it.uom = uom;
    if (vendor) { const v = String(vendor).trim(); if (!vendors.has(normKey(v))) vendors.set(normKey(v), v); it.offers.push({ vendor: v, price: num(price) }); }
  }
  Object.values(byCat).forEach(list => list.sort((a, b) => a.name.localeCompare(b.name)));
  const catByName = {}; Object.values(byKey).forEach(it => { const n = normKey(it.name); if (!catByName[n]) catByName[n] = it.cat; });
  S.master = { rows, cats: cats.sort((a, b) => a.localeCompare(b)), vendors: [...vendors.values()].sort((a, b) => a.localeCompare(b)), byKey, byCat, catByName, meta };
}
const buyHint = i => i.uomBuy && !uomEq(i.uomBuy, i.uom) ? `<div class="hint">beli ${fmtQty(i.qtyBuy)} ${esc(i.uomBuy)} × ${fmtQty(i.conv)}</div>` : "";
function masterItem(cat, name) {
  const k = normKey(cat) + "|" + normKey(name);
  if (S.master.byKey[k]) return S.master.byKey[k];
  const n = normKey(name); return Object.values(S.master.byKey).find(i => normKey(i.name) === n) || null;
}
function masterPrice(it, supplier) {
  if (!it) return 0; const sv = normKey(supplier);
  const own = it.offers.find(o => normKey(o.vendor) === sv && o.price > 0); if (own) return own.price;
  const prices = it.offers.map(o => o.price).filter(p => p > 0); return prices.length ? Math.min(...prices) : 0;
}
async function syncMaster(btn) {
  if (!isAdmin()) return toast("Hanya administrator.");
  if (S.syncing) return; S.syncing = true;
  const say = (m, err) => { const el = $("#syncMsg"); if (el) { el.textContent = m; el.className = err ? "err" : "hint"; } };
  if (btn) btn.disabled = true; say("Mengambil data dari Google Sheet…");
  try {
    const mcp = await claude.use("mcp");
    if (!mcp) throw { code: "not_granted" };
    const res = await mcp.callTool("Google Sheets", "get_values", { spreadsheetId: MASTER_SHEET.id, range: MASTER_SHEET.range }, { cache: false });
    const p = res.payload || {}; const values = p.values || (p.content && p.content.values) || [];
    // columns A..J: NO, Unique Code, Unique, Category, SKU Code, Item Name, Merk, Vendor, Price, UOM
    const rows = values.filter(r => r && r[5]).map(r => [String(r[3] || "").trim(), String(r[4] || "").trim(), String(r[5] || "").trim(), String(r[7] || "").trim(), parsePrice(r[8]), String(r[9] || "").trim().toUpperCase()]);
    if (!rows.length) throw { code: "empty" };
    say("Menyimpan " + rows.length + " baris…");
    await S.db.replaceItems(rows, MASTER_SHEET.name);
    toast("Master item tersinkron: " + rows.length + " baris.");
  } catch (e) {
    const c = e && e.code;
    const msg = { server_not_connected: "Koneksi ke Google Sheets belum diatur. Isi sheetsProxyUrl di js/config.js.",
      needs_reauth: "Sesi login kedaluwarsa. Keluar lalu masuk lagi.",
      not_in_manifest: "Akses Google Sheets untuk halaman ini belum diizinkan. Klik Sinkron lagi dan pilih Izinkan.",
      approval_required: "Perlu persetujuan Anda untuk membaca Google Sheet. Klik Sinkron lagi dan pilih Izinkan.",
      tool_error: "Sheet tidak bisa dibaca. Pastikan akun Google Anda punya akses ke file Master Data.",
      not_granted: "Email Anda tidak diizinkan menulis ke Google Sheet.",
      capability_disabled: "Email Anda tidak diizinkan menulis ke Google Sheet.",
      server_unavailable: "Google Sheets sedang tidak merespons. Coba lagi sebentar.",
      empty: "Sheet Final Draft Vendor kosong atau kolomnya berubah.",
      quota_exceeded: "Penyimpanan penuh, master tidak bisa disimpan.",
      invalid_argument: "Penyimpanan ditolak. Akses Anda mungkin hanya lihat." }[c] || "Sinkron gagal. Coba lagi.";
    say(msg, true); toast(msg);
  } finally { S.syncing = false; if (btn) btn.disabled = false; }
}
const who_ = t => contactName(t.contactId) || t.contactName || "";
function wibParts(iso) {
  const d = new Date(iso || Date.now()); if (isNaN(d)) return ["", ""];
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = k => (p.find(x => x.type === k) || {}).value || "00";
  return [g("year") + "-" + g("month") + "-" + g("day"), g("hour") + ":" + g("minute") + ":" + g("second")];
}
function masterPanel() {
  const m = S.master.meta;
  return `<section class="panel"><header><h2>Master vendor &amp; item</h2>${isAdmin() ? '<button class="btn" id="syncBtn">Sinkron dari Google Sheet</button>' : ""}</header>
    <div class="body row" style="justify-content:space-between">${m ? `<span>${fmt(S.master.cats.length)} kategori · ${fmt(Object.keys(S.master.byKey).length)} item · ${fmt(S.master.vendors.length)} vendor <span class="muted">· sumber ${esc(m.source || MASTER_SHEET.name)} · sinkron ${esc(new Date(m.syncedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }))}</span></span>`
      : `<span class="banner" style="flex:1">Master vendor belum diambil. Klik <b>Sinkron dari Google Sheet</b> sekali agar supplier, kategori, dan item name bisa dipilih dari sheet Final Draft Vendor.</span>`}
    <span id="syncMsg" class="hint" role="status"></span></div></section>`;
}

/* ---------- router & render ---------- */
function route() { let h = location.hash.slice(1); if (h === "recap") { h = "dashboard"; S.dTab = "recap"; history.replaceState(null, "", "#dashboard"); }
  if (h === "pembelian" || h === "b_pembelian") { h = "s_in"; history.replaceState(null, "", "#s_in"); } S.view = VIEWS[h] ? h : "home"; render(); }
function render() {
  // input Cost Recap yang sedang diketik: simpan ke draft dulu, lalu fokuskan lagi setelah digambar ulang
  const fa = document.activeElement, fk = fa && fa.dataset && fa.dataset.rc !== undefined && $("#view").contains(fa) ? fa.dataset.rc : null;
  if (fk) rcCommit(fa);
  renderView();
  if (fk) { const n = document.querySelector(`[data-rc="${CSS.escape(fk)}"]`); if (n && document.activeElement !== n) n.focus(); }
}
function renderView() {
  S.kind = viewKind(S.view);
  $("#viewTitle").textContent = viewTitle(); document.body.dataset.view = S.view;
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.v === S.view));
  const v = $("#view");
  let html = "";
  if (!S.db && S.dbChecked) { v.innerHTML = '<div class="banner">Penyimpanan data tidak tersedia. Pastikan Anda sudah login dan js/config.js sudah benar.</div>'; return; }
  const gate = accessGate(); if (gate) { v.innerHTML = gate; return; }
  S.kind = viewKind(S.view);
  const dashPerm = isAdmin() ? "edit" : (S.roles[S.me.role]?.perms?.dashboard || "none");
  const recapTab = S.view === "dashboard" && canView("recap") && (S.dTab === "recap" || dashPerm === "none");
  S.canWrite = !!S.db && canEdit(recapTab ? "recap" : S.view);
  if (!S.canWrite && (MENUS.find(m => m.key === S.view) || {}).levels?.includes("edit")) html += '<div class="banner">Role Anda (' + esc(roleName(S.me.role)) + ') hanya bisa melihat menu ini.</div>';
  if (S.ready.a && !S.accounts.length && isAdmin()) html += '<div class="banner">Bagan akun (chart of accounts) masih kosong. Jalankan supabase/02-data-awal.sql di Supabase › SQL Editor.</div>';
  html += ({ akun: vAkun, setting: vSetting,  beranda: vBeranda, penjualan: () => vModule("penjualan"), pembelian: () => vModule("pembelian"), kas: () => vModule("kas"), akuntansi: vAkuntansi, kontak: vKontak, laporan: vLaporan, pembayaran: vPembayaran, dashboard: () => vDashTabs(recapTab), detail: vDetail, stokawal: () => vStok("awal"), stokberjalan: () => vStok("berjalan"), recap: vRecap,
    b_dashboard: vDashboard, b_pembelian: () => vModule("pembelian"), b_detail: vDetail, b_pembayaran: vPembayaran, b_stok: () => vStok("bulk"), report: vReport, home: vHome, ...XVIEWS })[S.view]();
  v.innerHTML = html;
  if (S.view === "laporan") renderReport();
  if (["penjualan", "pembelian", "kas", "b_pembelian"].includes(S.view)) renderModuleTable(S.view.replace(/^b_/, ""));
  if (S.view === "detail" || S.view === "b_detail") renderDetailTable();
  if (S.view === "stokawal" || S.view === "stokberjalan" || S.view === "b_stok") renderStokTable();
  if (S.view === "recap" || recapTab) renderRecap();
  if (S.view === "report") renderReportPreview();
  if (S.view === "setting" && S.setTab === "item") renderItemTable();
  lockInputs();
}

function newButtons(mod, big) {
  return Object.entries(TYPES).filter(([, t]) => t.module === mod).map(([k, t]) =>
    big ? `<button data-new="${k}" ${S.canWrite && canEditType(k) ? "" : "disabled"}><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></button>`
        : `<button class="btn ${k === "invoice" || k === "bill" || k === "spend" ? "pri" : ""}" data-new="${k}" ${S.canWrite && canEditType(k) ? "" : "disabled"}>+ ${esc(t.label)}</button>`).join("");
}

/* ---------- Beranda ---------- */
function vBeranda() {
  const m = period(); const [f, t] = monthRange(m);
  const p = pl(f, t); const all = balances("", t);
  const kas = kasAccounts().reduce((s, a) => s + bal("Aset", all[a.code]), 0);
  const inv = TX().filter(x => x.type === "invoice"), bills = TX().filter(x => x.type === "bill");
  const piut = inv.reduce((s, x) => s + outstanding(x), 0), utang = bills.reduce((s, x) => s + outstanding(x), 0);
  const lateInv = inv.filter(x => outstanding(x) > 0 && x.due && x.due < todayStr()).length;
  const margin = p.Pendapatan ? (p.bersih / p.Pendapatan * 100).toFixed(1).replace(".", ",") + "% dari pendapatan" : "Belum ada pendapatan";
  const hppPct = p.Pendapatan ? (p.HPP / p.Pendapatan * 100).toFixed(1).replace(".", ",") + "% food cost" : "—";
  const kpi = (cls, label, val, sub) => `<div class="kpi ${cls}"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  const due = [...inv, ...bills].filter(x => outstanding(x) > 0).sort((a, b) => (a.due || "9").localeCompare(b.due || "9")).slice(0, 6);
  const recent = [...TX()].sort(byDateDesc).slice(0, 8);
  return `
  <section class="kpis" aria-label="Ringkasan ${monthLabel(m)}">
    ${kpi("good", "Pendapatan " + monthLabel(m), rp(p.Pendapatan), hppPct)}
    ${kpi(p.bersih >= 0 ? "good" : "bad", "Laba bersih", rp(p.bersih), margin)}
    ${kpi("", "Saldo kas & bank", rp(kas), "Per " + fmtDate(t))}
    ${kpi(lateInv ? "warn" : "", "Piutang pelanggan", rp(piut), lateInv ? lateInv + " invoice lewat jatuh tempo" : "Tidak ada yang terlambat")}
    ${kpi(utang ? "warn" : "", "Utang supplier", rp(utang), bills.filter(x => outstanding(x) > 0).length + " tagihan belum dibayar")}
  </section>
  <section class="panel"><header><h2>Catat transaksi</h2><span class="hint" hidden>Pilih jenis transaksi; jurnalnya dibuat otomatis.</span></header>
    <div class="body cmd">${newButtons("penjualan", true)}${newButtons("pembelian", true)}${newButtons("kas", true)}${newButtons("akuntansi", true)}</div></section>
  <div class="grid2">
    <section class="panel"><header><h2>Pendapatan vs biaya, 6 bulan</h2><div class="legend"><span><i style="background:var(--leaf)"></i>Pendapatan</span><span><i style="background:var(--tomato)"></i>HPP + beban</span></div></header>
      <div class="body chart">${chart6(m)}</div></section>
    <section class="panel"><header><h2>Jatuh tempo</h2></header>
      ${due.length ? `<div class="tw"><table><tbody>${due.map(x => `<tr class="click" data-txn="${x.id}"><td>${esc(x.no)}<div class="muted">${esc(contactName(x.contactId) || x.contactName || "")}</div></td><td>${x.due ? fmtDate(x.due) : "—"}<div>${statusPill(x)}</div></td><td class="n">${fmt(outstanding(x))}<div class="muted">${x.type === "invoice" ? "piutang" : "utang"}</div></td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Tidak ada invoice atau tagihan yang belum lunas.</div>'}
    </section>
  </div>
  <section class="panel"><header><h2>Transaksi terbaru</h2><a class="btn sm" href="#laporan">Lihat laporan</a></header>
    ${recent.length ? txTable(recent) : '<div class="empty">Belum ada transaksi. Mulai dari tombol di atas, misalnya Penerimaan Lain untuk mencatat setoran modal awal.</div>'}
  </section>`;
}
function chart6(m) {
  const [y, mo] = m.split("-").map(Number); const months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(y, mo - 1 - i, 1); months.push(d.getFullYear() + "-" + pad(d.getMonth() + 1)); }
  const data = months.map(mm => { const [f, t] = monthRange(mm); const p = pl(f, t); return { m: mm, rev: p.Pendapatan, cost: p.HPP + p.Beban }; });
  const max = Math.max(1, ...data.map(d => Math.max(d.rev, d.cost)));
  const nice = (() => { const e = Math.pow(10, Math.floor(Math.log10(max))); const s = [1, 2, 2.5, 5, 10].find(k => k * e >= max); return s * e; })();
  const W = 560, H = 220, L = 56, B = 28, T = 10, cw = (W - L - 8) / 6, bw = Math.min(26, cw / 3);
  const yv = v => T + (H - T - B) * (1 - v / nice);
  let g = "";
  for (let i = 0; i <= 4; i++) { const v = nice * i / 4; const yy = yv(v); g += `<line x1="${L}" x2="${W - 4}" y1="${yy}" y2="${yy}" stroke="var(--line)"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${v === 0 ? "0" : v >= 1e6 ? (v / 1e6).toLocaleString("id-ID") + " jt" : (v / 1e3).toLocaleString("id-ID") + " rb"}</text>`; }
  data.forEach((d, i) => {
    const cx = L + cw * i + cw / 2;
    g += `<rect x="${cx - bw - 2}" y="${yv(d.rev)}" width="${bw}" height="${Math.max(0, H - B - yv(d.rev))}" rx="3" fill="var(--leaf)"><title>Pendapatan ${monthLabel(d.m)}: ${rp(d.rev)}</title></rect>`;
    g += `<rect x="${cx + 2}" y="${yv(d.cost)}" width="${bw}" height="${Math.max(0, H - B - yv(d.cost))}" rx="3" fill="var(--tomato)" opacity=".85"><title>HPP + beban ${monthLabel(d.m)}: ${rp(d.cost)}</title></rect>`;
    g += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="${d.m === m ? "var(--ink)" : "var(--muted)"}" font-weight="${d.m === m ? 700 : 400}">${monthLabel(d.m)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik pendapatan dan biaya enam bulan terakhir">${g}</svg>`;
}
function txTable(rows) {
  return `<div class="tw"><table><thead><tr><th>Tanggal</th><th>Branch</th><th>Batch</th><th>No. / No PO</th><th>No GR</th><th>Jenis</th><th>Supplier / Keterangan</th><th class="n">Jumlah (Rp)</th><th>Status</th></tr></thead><tbody>${rows.map(x => `
    <tr class="click" data-txn="${x.id}"><td>${fmtDate(x.date)}</td><td>${esc(x.branch || "—")}</td><td>${esc(bFull(batchOf(x)) || "—")}</td><td style="white-space:nowrap">${(() => { const r = x.type === "billpay" ? payRef(x) : null; return x.whGr ? esc(x.whPo) : r && r.gr !== "—" ? esc(x.no) + `<div class="hint">PO ${esc(r.po)}</div>` : esc(x.no); })()}</td><td style="white-space:nowrap">${esc(x.whGr || (x.type === "billpay" ? payRef(x).gr : "") || "—")}</td><td><span class="pill type">${esc(kindOf(x) === "bulk" && x.type === "bill" ? x.orderType || "Bulk" : TYPES[x.type]?.label || x.type)}</span></td>
    <td>${esc(contactName(x.contactId) || x.contactName || "")}<div class="muted">${esc(x.memo || "")}</div></td><td class="n">${fmt(x.total)}</td>
    <td>${x.type === "invoice" || x.type === "bill" ? statusPill(x) : ""}</td></tr>`).join("")}</tbody></table></div>`;
}

/* ---------- module lists ---------- */
function vModule(mod) {
  const [f, t] = monthRange(period());
  const inP = TX().filter(x => TYPES[x.type]?.module === mod && x.date >= f && x.date <= t);
  const sumT = ty => inP.filter(x => x.type === ty).reduce((s, x) => s + num(x.total), 0);
  let chips = "";
  if (mod === "penjualan") {
    const piut = TX().filter(x => x.type === "invoice").reduce((s, x) => s + outstanding(x), 0);
    chips = chip("Invoice bulan ini", sumT("invoice")) + chip("Penjualan tunai", sumT("receipt")) + chip("Settlement aplikasi (bersih)", sumT("app")) + chip("Piutang belum dibayar", piut);
  } else if (mod === "pembelian" && isBulk()) {
    const ut = TX().filter(x => x.type === "bill").reduce((s, x) => s + outstanding(x), 0);
    const byOT = k => inP.filter(x => x.type === "bill" && (x.orderType || "Bahan Baku") === k).reduce((s, x) => s + num(x.total), 0);
    chips = ORDER_TYPES.map(k => chip(k + " bulan ini", byOT(k))).join("") + chip("Sisa belum dibayar", ut);
  } else if (mod === "pembelian") {
    const ut = TX().filter(x => x.type === "bill").reduce((s, x) => s + outstanding(x), 0);
    const byCat = k => inP.filter(x => x.type === "bill").reduce((s, x) => s + (x.items || []).filter(i => i.cat === k).reduce((a, i) => a + num(i.amount), 0), 0);
    chips = chip("COGS bulan ini", byCat("COGS")) + chip("Supplies bulan ini", byCat("Supplies")) + chip("Belum dibayar Finance", ut);
  } else {
    const all = balances("", t);
    chips = kasAccounts().map(a => chip(a.name + " (per " + fmtDate(t) + ")", bal("Aset", all[a.code]))).join("") + chip("Pengeluaran bulan ini", sumT("spend"));
  }
  return `<section class="chips">${chips}</section>${mod === "pembelian" && !S.master.meta ? '<div class="banner">Master item belum diisi. Minta administrator mengisinya di Setting › Master Item.</div>' : ""}
  ${mod === "pembelian" ? whPanel("purchase") : `<section class="panel"><header><h2>Transaksi ${monthLabel(period())}</h2><div class="row">${newButtons(mod)}</div></header>
    <div class="body row"><label for="q" class="muted">Cari</label><input id="q" type="search" placeholder="No., kontak, atau keterangan" value="${esc(S.q)}" style="flex:1;max-width:340px"></div>
    <div id="tbl"></div></section>`}`;
}
/* ---------- Stok ---------- */
// stok Bulk Order disimpan terpisah: BULK_<branch>_<batch>
const stkId = (branch, batch, kind = S.kind, bis = curBis()) => (kind === "bulk" ? "BULK_" : "") + (branch + "_" + batch).replace(/[^A-Za-z0-9_-]/g, "-") + (bis && bis !== "HG" && bis !== "ALL" ? "__" + bis : "");
const stkKey = r => normKey(r.name) + "|" + normKey(r.uom);
const prevBatch = b => { const i = BATCHES.indexOf(b); return i > 0 ? BATCHES[i - 1] : ""; };
// Stok audit (Regular): Stock Awal hanya diinput sekali (batch pertama branch). Setelahnya Stock Awal = Stock Akhir batch sebelumnya.
const stkHasAkhir = x => !!x && (x.items || []).some(i => i.curQty !== "" && i.curQty !== undefined && i.curQty !== null);
function stkAwalLocked(branch, batch, bis = curBis()) {
  const n = batchNo(batch), b0 = bis === "ALL" ? "HG" : bis;
  return Object.entries(S.stock).some(([k, x]) => !k.startsWith("BULK_") && x.branch === branch && (x.bisnis || "HG") === b0 && batchNo(x.batch) > 0 && batchNo(x.batch) < n);
}
// item stock awal: dari Stock Akhir batch sebelumnya bila ada, selain itu isian Stock Awal (input pertama)
function stkAwalItems(branch, batch, bis = curBis()) {
  const prev = S.stock[stkId(branch, prevBatch(batch), "single", bis)];
  if (stkHasAkhir(prev)) return { src: "prev", items: prev.items.filter(i => num(i.curQty) > 0).map(i => ({ name: i.name, uom: i.uom, kategori: i.kategori, sku: i.sku, qty: num(i.curQty), price: num(i.price) })) };
  const own = S.stock[stkId(branch, batch, "single", bis)];
  if (stkAwalLocked(branch, batch, bis)) return { src: "missing", items: [] };
  return { src: "own", items: own ? own.items.filter(i => num(i.prevQty)).map(i => ({ name: i.name, uom: i.uom, kategori: i.kategori, sku: i.sku, qty: num(i.prevQty), price: num(i.price) })) : [] };
}
function stkPurchases(branch, batch) {
  const m = new Map();
  S.txns.filter(t => t.type === "bill" && kindOf(t) === S.kind && t.branch === branch && t.batch === batch).forEach(t => (t.items || []).forEach(i => {
    const r = { name: i.desc, uom: (i.uom || "").toUpperCase(), kategori: i.kategori || "", sku: i.sku || "" }; const k = stkKey(r);
    const a = m.get(k) || Object.assign(r, { qty: 0, amt: 0 }); a.qty += num(i.qty); a.amt += num(i.amount); m.set(k, a);
  }));
  return m;
}
function stkPrice(row, buy) {
  if (buy && buy.qty) return buy.amt / buy.qty;
  const last = S.txns.filter(t => t.type === "bill").sort((a, b) => b.date.localeCompare(a.date)).flatMap(t => t.items || []).find(i => normKey(i.desc) === normKey(row.name) && normKey(i.uom) === normKey(row.uom));
  if (last) return num(last.price);
  const it = masterItem(row.kategori, row.name); return it ? masterPrice(it, "") : num(row.price);
}
function stkWorking(branch, batch) {
  const id = stkId(branch, batch);
  if (S.stkDraft[id]) return S.stkDraft[id];
  const saved = S.stock[id];
  // Bulk: stok sebelumnya = update stok terakhir sebelum batch ini; Single: Stock Akhir batch sebelumnya
  const prev = isBulk() ? Object.entries(S.stock).filter(([k, x]) => k.startsWith("BULK_") && x.branch === branch && (x.bisnis || "HG") === curBis() && batchNo(x.batch) > 0 && batchNo(x.batch) < batchNo(batch)).sort((a, b) => batchNo(b[1].batch) - batchNo(a[1].batch)).map(e => e[1])[0]
    : S.stock[stkId(branch, prevBatch(batch))];
  let rows = saved ? saved.items.map(r => ({ ...r })) : [];
  if (!saved && prev) rows = prev.items.filter(r => num(r.curQty) > 0).map(r => ({ name: r.name, uom: r.uom, kategori: r.kategori, sku: r.sku, prevQty: num(r.curQty), curQty: "", price: r.price }));
  let awalSrc = "";
  if (!isBulk()) { const aw = stkAwalItems(branch, batch); awalSrc = aw.src;
    if (aw.src !== "own") { const m = new Map(aw.items.map(i => [stkKey(i), i]));
      rows.forEach(r => { const a = m.get(stkKey(r)); r.prevQty = a ? a.qty : ""; m.delete(stkKey(r)); });
      m.forEach(a => rows.push({ name: a.name, uom: a.uom, kategori: a.kategori, sku: a.sku, prevQty: a.qty, curQty: "", price: a.price })); } }
  const keys = new Set(rows.map(stkKey));
  stkPurchases(branch, batch).forEach((p, k) => { if (!keys.has(k)) rows.push({ name: p.name, uom: p.uom, kategori: p.kategori, sku: p.sku, prevQty: "", curQty: "" }); });
  rows.sort((a, b) => (a.kategori || "").localeCompare(b.kategori || "") || a.name.localeCompare(b.name));
  return { id, branch, batch, rows, dirty: false, fromPrev: !saved && !!prev, prevBatch: prev ? prev.batch : "", awalSrc };
}
function vStok(mode) {
  // Stock Awal & Update Stock: batch yang dibuka (2 sebelum s.d. 2 sesudah batch berjalan). Stock Akhir: hanya batch berjalan.
  const cur = currentBatch();
  const skList = mode === "berjalan" ? (cur ? [cur] : BATCHES.slice(-1)) : allowedBatches();
  if (!skList.includes(S.stkBatch)) S.stkBatch = defaultBatch(skList);
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  const head = `<section class="panel"><div class="body row" style="gap:14px">
      <span class="row" style="gap:6px"><label for="skBranch" class="muted">Branch</label><select id="skBranch">${branchOptsHtml(S.branch, "— pilih branch —")}</select></span>
      <span class="row" style="gap:6px">${batchPicker("skBatch", S.stkBatch, { list: skList })}</span>
      <span class="hint" hidden>${mode === "awal" ? "Isi stok yang tersisa dari batch sebelumnya, sebagai stok awal batch ini." : mode === "bulk" ? "Isi hasil hitung fisik stok Bulk Order (bahan baku, packaging, asset). Stok sebelumnya diambil dari update stok terakhir." : "Stock Akhir hanya untuk batch berjalan. Isi hasil hitung fisik stok sekarang. Pemakaian = stock awal + pembelian batch ini − stock akhir."}</span>
    </div></section>`;
  if (!S.branch) return head + '<section class="panel"><div class="empty">Pilih branch dulu untuk mengisi stok.</div></section>';
  const other = mode === "awal" ? ["stokberjalan", "Stock Akhir"] : mode === "bulk" ? null : ["stokawal", "Stock Awal"];
  const w = stkWorking(S.branch, S.stkBatch); S.stkDraft[w.id] = w;
  const saved = S.stock[w.id];
  const items = Object.values(S.master.byKey).filter(i => mode === "bulk" || catGroup(i.cat) === "Bahan Baku").sort((a, b) => a.name.localeCompare(b.name));
  const lockAwal = mode === "awal" && w.awalSrc !== "own";
  if (lockAwal) return head + `<section class="panel"><header><h2>Stock Awal · ${esc(S.branch)} · ${esc(bFull(S.stkBatch) || S.stkBatch)}</h2><span class="hint">Terkunci</span><a class="btn" href="#stokberjalan">Ke Stock Akhir</a></header>
    ${w.awalSrc === "prev" ? `<div class="banner">Stock Awal hanya diinput sekali. Batch ini otomatis = Stock Akhir ${esc(bFull(prevBatch(S.stkBatch)))} dari audit. Untuk mengubah, perbaiki Stock Akhir batch tersebut.</div>`
      : `<div class="banner warn">Stock Akhir ${esc(bFull(prevBatch(S.stkBatch)) || "batch sebelumnya")} belum diisi audit, jadi Stock Awal batch ini masih kosong. Isi dulu Stock Akhir batch sebelumnya.</div>`}
    <div id="skTbl"></div></section>`;
  return head + `<section class="panel"><header><h2>${mode === "awal" ? "Stock Awal" : mode === "bulk" ? "Update Stock" : "Stock Akhir"} · ${esc(S.branch)} · ${esc(bFull(S.stkBatch) || S.stkBatch)}</h2>
      <span class="hint" id="skState">${saved ? "Tersimpan " + esc(new Date(saved.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })) : w.fromPrev ? "Stok sebelumnya diambil dari " + esc(bFull(w.prevBatch)) + ". Belum disimpan." : "Belum ada data stok untuk batch ini."}</span>
      ${other ? `<a class="btn" href="#${other[0]}">Ke ${other[1]}</a>` : ""}
      <button class="btn pri" id="skSave" ${S.canWrite ? "" : "disabled"}>Simpan stok</button></header>
    <div id="skTbl"></div>
    <div class="body row" style="gap:8px;border-top:1px solid var(--line)"><datalist id="skItems">${items.map(i => `<option value="${esc(i.name)}" label="${esc(i.cat + (i.uom ? " · " + i.uom : ""))}"></option>`).join("")}</datalist>
      <label for="skAdd" class="muted">Tambah item</label><input id="skAdd" list="skItems" placeholder="Ketik atau pilih item dari master" style="flex:1;max-width:360px" autocomplete="off"><button class="btn" id="skAddBtn">+ Tambah</button></div>
  </section>`;
}
function stkCalc(w, r) {
  const buy = stkPurchases(w.branch, w.batch).get(stkKey(r)); const beli = buy ? buy.qty : 0;
  const price = stkPrice(r, buy); const prev = num(r.prevQty), cur = num(r.curQty);
  const filled = r.curQty !== "" && r.curQty !== null && r.curQty !== undefined;
  const pakai = filled ? prev + beli - cur : null;
  return { beli, price, prev, cur, filled, pakai, nilaiSisa: filled ? cur * price : null, nilaiPakai: pakai !== null ? pakai * price : null };
}
function renderStokTable() {
  const el = $("#skTbl"); if (!el || !S.branch) return; const w = S.stkDraft[stkId(S.branch, S.stkBatch)]; if (!w) return;
  const awal = S.view === "stokawal", bulk = S.view === "b_stok", ro = awal && w.awalSrc !== "own";
  if (ro) { const rr = w.rows.filter(r => num(r.prevQty)); let t = 0;
    el.innerHTML = rr.length ? `<div class="tw"><table><thead><tr><th>Kategori</th><th>Item Name</th><th>UOM</th><th class="n">Stock awal</th><th class="n">Harga/UOM (Rp)</th><th class="n">Nilai stock awal (Rp)</th></tr></thead><tbody>${rr.map(r => { const c = stkCalc(w, r), v = c.prev * c.price; t += v;
      return `<tr><td>${esc(r.kategori || "—")}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.uom || "")}</td><td class="n">${fmtQty(c.prev)}</td><td class="n">${fmt(c.price)}</td><td class="n">${fmt(v)}</td></tr>`; }).join("")}<tr class="tot"><td colspan="5">Total ${rr.length} item</td><td class="n">${fmt(t)}</td></tr></tbody></table></div>` : '<div class="empty">Tidak ada stock awal.</div>';
    return; }
  if (!w.rows.length) { el.innerHTML = '<div class="empty">Belum ada item. Item dari PO batch ini otomatis muncul di sini, atau tambahkan item di bawah.</div>'; return; }
  let tA = 0, tSisa = 0, tPakai = 0;
  const uomCell = (r, i) => `<td style="width:80px">${r.sku ? esc(r.uom || "") : `<input data-sk="${i}" data-skf="uom" value="${esc(r.uom || "")}" placeholder="KG" style="max-width:70px" aria-label="UOM ${esc(r.name)}">`}</td>`;
  const qtyIn = (i, f, v, name, label) => `<td style="width:110px"><input type="number" min="0" step="any" style="max-width:100px" data-sk="${i}" data-skf="${f}" value="${esc(v)}" placeholder="isi" aria-label="${label} ${esc(name)}"></td>`;
  const body = w.rows.map((r, i) => {
    const c = stkCalc(w, r); tA += c.prev * c.price; tSisa += c.nilaiSisa || 0; tPakai += c.nilaiPakai || 0;
    const first = `<td>${esc(r.kategori || "—")}</td><td><b>${esc(r.name)}</b>${r.sku ? `<div class="hint">${esc(r.sku)}</div>` : ""}</td>${uomCell(r, i)}`;
    if (awal) return `<tr data-skrow="${i}">${first}${qtyIn(i, "prevQty", r.prevQty, r.name, "Sisa stok sebelumnya")}<td class="n">${fmt(c.price)}</td><td class="n" data-skc="nawal">${fmt(c.prev * c.price)}</td><td class="del"><button class="btn sm" data-skdel="${i}" aria-label="Hapus ${esc(r.name)}">×</button></td></tr>`;
    return `<tr data-skrow="${i}">${first}<td class="n">${r.prevQty === "" ? '<span class="muted">0</span>' : fmtQty(c.prev)}</td><td class="n">${fmtQty(c.beli)}</td>${qtyIn(i, "curQty", r.curQty, r.name, "Sisa stok berjalan")}
      <td class="n" data-skc="pakai">${c.pakai === null ? '<span class="muted">—</span>' : c.pakai < 0 ? `<span class="err">${fmtQty(c.pakai)}</span>` : fmtQty(c.pakai)}</td>
      <td class="n">${fmt(c.price)}</td><td class="n" data-skc="nsisa">${c.nilaiSisa === null ? "—" : fmt(c.nilaiSisa)}</td><td class="n" data-skc="npakai">${c.nilaiPakai === null ? "—" : fmt(c.nilaiPakai)}</td>
      <td class="del"><button class="btn sm" data-skdel="${i}" aria-label="Hapus ${esc(r.name)}">×</button></td></tr>`;
  }).join("");
  el.innerHTML = awal
    ? `<div class="tw"><table class="lines"><thead><tr><th>Kategori</th><th>Item Name</th><th>UOM</th><th>Stock awal</th><th class="n">Harga/UOM (Rp)</th><th class="n">Nilai stock awal (Rp)</th><th></th></tr></thead><tbody>${body}
       <tr class="tot"><td colspan="5">Total ${w.rows.length} item</td><td class="n" id="skTAwal">${fmt(tA)}</td><td></td></tr></tbody></table></div>
       <p class="hint" style="padding:0 18px">Stock Awal hanya diinput sekali (batch pertama). Batch berikutnya otomatis = Stock Akhir batch sebelumnya.</p>`
    : `<div class="tw"><table class="lines"><thead><tr><th>Kategori</th><th>Item Name</th><th>UOM</th><th class="n">${bulk ? "Stok sebelumnya" : "Stock awal"}</th><th class="n">Beli batch ini</th><th>${bulk ? "Stok sekarang" : "Stock akhir"}</th><th class="n">Pemakaian</th><th class="n">Harga/UOM (Rp)</th><th class="n">Nilai stok (Rp)</th><th class="n">Nilai pemakaian (Rp)</th><th></th></tr></thead><tbody>${body}
       <tr class="tot"><td colspan="8">Total ${w.rows.length} item</td><td class="n" id="skTSisa">${fmt(tSisa)}</td><td class="n" id="skTPakai">${fmt(tPakai)}</td><td></td></tr></tbody></table></div>
       <p class="hint" style="padding:0 18px">Pemakaian merah berarti stok yang diisi lebih besar dari stok yang tersedia; cek kembali angkanya. ${bulk ? "Stok sebelumnya otomatis dari update stok terakhir; item dari PO Bulk Order batch ini otomatis muncul." : "Stock awal = Stock Akhir batch sebelumnya (input Stock Awal hanya sekali, di batch pertama)."}</p>`;
}
function stkUpdateRow(i) {
  const w = S.stkDraft[stkId(S.branch, S.stkBatch)]; const r = w.rows[i]; const c = stkCalc(w, r); const tr = document.querySelector(`[data-skrow="${i}"]`); if (!tr) return;
  if (S.view === "stokawal") { const na = tr.querySelector('[data-skc="nawal"]'); if (na) na.textContent = fmt(c.prev * c.price); let tA = 0; w.rows.forEach(x => { const y = stkCalc(w, x); tA += y.prev * y.price; }); const t = $("#skTAwal"); if (t) t.textContent = fmt(tA); w.dirty = true; const st0 = $("#skState"); if (st0) st0.textContent = "Ada perubahan yang belum disimpan."; return; }
  tr.querySelector('[data-skc="pakai"]').innerHTML = c.pakai === null ? '<span class="muted">—</span>' : c.pakai < 0 ? `<span class="err">${fmtQty(c.pakai)}</span>` : fmtQty(c.pakai);
  tr.querySelector('[data-skc="nsisa"]').textContent = c.nilaiSisa === null ? "—" : fmt(c.nilaiSisa);
  tr.querySelector('[data-skc="npakai"]').textContent = c.nilaiPakai === null ? "—" : fmt(c.nilaiPakai);
  let tS = 0, tP = 0; w.rows.forEach(x => { const y = stkCalc(w, x); tS += y.nilaiSisa || 0; tP += y.nilaiPakai || 0; });
  $("#skTSisa").textContent = fmt(tS); $("#skTPakai").textContent = fmt(tP);
  w.dirty = true; const st = $("#skState"); if (st) st.textContent = "Ada perubahan yang belum disimpan.";
}
async function saveStok(btn) {
  const w = S.stkDraft[stkId(S.branch, S.stkBatch)]; if (!w) return;
  const items = w.rows.map(r => { const c = stkCalc(w, r); return { name: r.name, uom: r.uom || "", kategori: r.kategori || "", sku: r.sku || "", prevQty: num(r.prevQty), buyQty: c.beli, curQty: c.filled ? num(r.curQty) : "", usedQty: c.pakai === null ? "" : c.pakai, price: Math.round(c.price) }; });
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    await S.db.doc("stock/" + w.id).set({ branch: w.branch, batch: w.batch, kind: S.kind, items, updatedAt: new Date().toISOString() });
    delete S.stkDraft[w.id]; toast("Stok " + w.branch + " " + bFull(w.batch) + " tersimpan."); render();
  } catch (e) { toast(writeMsg(e)); btn.disabled = false; btn.textContent = "Simpan stok"; }
}

/* ---------- Recap Cost ---------- */
const RC_COLS = ["Bahan Baku", "Bumbu", "Lainnya", "Karbohidrat", "Sayur", "Protein", "Buah/Pastry", "Gas LPG/Alam"];
const RC_PAY = [["Petty Cash Advance", "Petty Cash"], ["Marketplace", "Marketplace"], ["Advance", "Advance"], ["Full Payment", "Full Payment"]];
// null = indirect cost (Packaging, Non Food, dll.)
// kategori untuk Cost Recap: kategori master item (Bumbu, Sayur, Buah, ...) lebih rinci daripada kategori GR API (Vegetable, BAHAN BAKU)
const catOf = i => (S.master.catByName && S.master.catByName[normKey(i.desc || i.name || "")]) || i.kategori || "";
function rcCol(k) {
  const s = String(k || "").toLowerCase().trim(); if (!s) return "Lainnya";
  if (/packag|non ?food|kemasan|kebersihan|peralatan|atk/.test(s)) return null;
  if (/gas|lpg|bahan bakar/.test(s)) return "Gas LPG/Alam";
  if (/bahan baku/.test(s)) return "Bahan Baku";
  if (/bumbu/.test(s)) return "Bumbu";
  if (/karbo|beras/.test(s)) return "Karbohidrat";
  if (/sayur|vegetable/.test(s)) return "Sayur";
  if (/protein|daging|ayam|ikan|seafood|susu & telur/.test(s)) return "Protein";
  if (/buah|fruit|pastry|kue/.test(s)) return "Buah/Pastry";
  return "Lainnya";
}
// urutan batch dari Master Batch (batch.js); periode Senin–Minggu, bisa lebih dari 1 minggu bila ada libur
const batchNo = b => BATCHES.indexOf(b) + 1;
const batchStart = b => (batchPeriod(b) || {}).start || "";
const batchRangeLabel = b => { const p = batchPeriod(b); return p ? dayName(p.start) + " " + fmtDate(p.start) + " – " + dayName(p.end) + " " + fmtDate(p.end) : "Batch belum ada di Master Batch"; };
function rcInputs(branch, batch, bis = curBis()) {
  const id = stkId(branch, batch, S.kind, bis);
  if (S.rcDraft[id]) return S.rcDraft[id];
  const saved = S.recap[id];
  if (saved) return { id, branch, batch, start: saved.start || "", porsi: saved.porsi ?? "", avgPrice: saved.avgPrice ?? "", foodCost: saved.foodCost ?? "", gas: saved.gas ?? "", gasDaily: { ...(saved.gasDaily || {}) }, gasFromDaily: Object.keys(saved.gasDaily || {}).length > 0, foodRev: JSON.parse(JSON.stringify(saved.foodRev || {})), targets: { ...(saved.targets || {}) }, dirty: false };
  // belum ada: ambil target & avg price dari recap terakhir branch ini
  const last = Object.values(S.recap).filter(r => r.branch === branch && (r.bisnis || "HG") === (bis === "ALL" ? "HG" : bis) && batchNo(r.batch) < batchNo(batch)).sort((a, b) => batchNo(b.batch) - batchNo(a.batch))[0];
  const first = S.txns.filter(t => t.type === "bill" && kindOf(t) === "single" && t.branch === branch && t.batch === batch).map(t => t.date).sort()[0] || "";
  return { id, branch, batch, start: first, porsi: "", avgPrice: last ? last.avgPrice ?? "" : "", foodCost: "", gas: "", gasDaily: {}, foodRev: {}, targets: last ? { ...(last.targets || {}) } : {}, dirty: false, fromBatch: last ? last.batch : "" };
}
// jumlah box (bisnis HG) per branch & batch dari tabel box_qty (sinkron spreadsheet Box)
S.rcBox = {};
function rcBoxOf(branch, batch) {
  const k = branch || "";
  if (!S.rcBox[k]) { S.rcBox[k] = { loading: true }; if (S.db && S.db.boxBatch) S.db.boxBatch(k).then(m => { S.rcBox[k] = { data: m || {} }; render(); }).catch(() => { S.rcBox[k] = { data: {} }; }); }
  return S.rcBox[k].data ? num(S.rcBox[k].data[batch] || 0) : null;
}
// Food Cost (Auto): Out − Return batch ini dari kartu stok (stock_ledger, nilai = qty × harga rata-rata), per kategori.
// Waste tidak ditambahkan: di kartu stok waste tidak mengurangi saldo gudang (barangnya sudah tercatat di Out), jadi hanya ditampilkan sebagai info.
S.rcFc = {};
function rcFoodAuto(branch, batch, bis = curBis()) {
  const loc = locOf(branch, bis), k = loc + "|" + batch;
  if (!S.rcFc[k] && S.db && S.db.stockItems) { S.rcFc[k] = { loading: true }; S.db.stockItems(loc, batch).then(rows => { S.rcFc[k] = { data: rows || [] }; render(); }).catch(e => { S.rcFc[k] = { err: e.message || String(e) }; render(); }); }
  return S.rcFc[k] || { err: "Penyimpanan data tidak tersedia." };
}
// Food Cost Auto per kolom Cost Recap dari kartu stok: Out − Return per item (packaging & non food tidak dihitung, gas di luar stok)
function rcFoodCols(fc) {
  const auto = Object.fromEntries(RC_COLS.map(c => [c, 0])), waste = { ...auto }; let unp = 0;
  (fc && fc.data || []).forEach(r => { if (r.grp === "Packaging") return; const col = rcCol(catOf({ name: r.item, kategori: r.category })); if (col === null) return;
    auto[col] += num(r.out_a) - num(r.ret_a); waste[col] += num(r.ws_a); unp += num(r.unp); });
  return { auto, waste, unp };
}
const rcRevSet = v => !!v && v.v !== "" && v.v !== undefined && v.v !== null;
const rcWhen = t => new Date(t).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
function rcData(inp) {
  const { branch, batch } = inp; const z = () => Object.fromEntries(RC_COLS.map(c => [c, 0]));
  // direct cost: GR Warehouse dihitung setelah tanggal kedatangan diisi purchasing
  const bills = S.txns.filter(t => t.type === "bill" && kindOf(t) === "single" && t.branch === branch && t.batch === batch && (!t.whGr || t.arrival));
  const start = batchStart(batch), pp = batchPeriod(batch);
  const days = pp ? Array.from({ length: Math.round((new Date(pp.end) - new Date(pp.start)) / 864e5) + 1 }, (_, i) => addDays(pp.start, i)) : [];
  const rows = new Map(days.map(d => [d, { date: d, c: z(), total: 0, paid: 0, unpaid: 0 }]));
  const other = { date: "", c: z(), total: 0, paid: 0, unpaid: 0, n: 0 };
  const total = z(); let direct = 0, indirect = 0, dPaid = 0, dUnpaid = 0;
  const fin = { adj: 0, ids: new Set() };
  // Gas LPG/Alam diisi manual per tanggal (gasDaily); isian lama per batch (gas) tetap dihitung bila belum ada isian per tanggal
  const GAS = "Gas LPG/Alam", gd = Object.entries(inp.gasDaily || {}).filter(([, v]) => v !== "" && v != null);
  // gas tersimpan = jumlah isian per tanggal; bila semua tanggal dikosongkan, jumlah lama itu TIDAK boleh muncul lagi sebagai isian lama per batch
  const gasLegacy = !gd.length && !inp.gasFromDaily && inp.gas !== "" && inp.gas !== undefined && inp.gas !== null ? num(inp.gas) : null;
  const gasManual = gd.length ? gd.reduce((t, [, v]) => t + num(v), 0) : gasLegacy;
  const ind = Object.fromEntries(RC_PAY.map(p => [p[0], 0])); let indUnpaid = 0;
  for (const b of bills) {
    const T = num(b.total) || 1; const paidShare = Math.min(1, Math.max(0, (num(b.total) - outstanding(b)) / T));
    // tanggal di luar periode batch tetap tampil sebagai baris tanggalnya sendiri
    let row = rows.get(b.date);
    if (!row && b.date) { row = { date: b.date, c: z(), total: 0, paid: 0, unpaid: 0, outside: true }; rows.set(b.date, row); other.n++; }
    if (!row) row = (other.n++, other);
    let indAmt = 0;
    for (const i of b.items || []) {
      // harga final Finance (dihitung per jam): cost null = belum direview, pakai nilai GR
      const col = rcCol(catOf(i)), a = i.cost == null ? num(i.amount) : num(i.cost);
      if (i.cost != null) { fin.adj += num(i.amount) - num(i.cost); fin.ids.add(b.id); }
      if (col === null) { indAmt += a; continue; }
      if (col === GAS && gasManual !== null) continue;   // gas dari pembelian diganti isian manual
      row.c[col] += a; row.total += a; total[col] += a; direct += a;
      row.paid += a * paidShare; row.unpaid += a * (1 - paidShare); dPaid += a * paidShare; dUnpaid += a * (1 - paidShare);
    }
    if (indAmt) {
      indirect += indAmt; const r = indAmt / T;
      if (b.paidDirect) ind[b.payType && ind[b.payType] !== undefined ? b.payType : "Full Payment"] += indAmt;
      else { S.txns.filter(p => p.refId === b.id).forEach(p => { const k = ind[p.payType] !== undefined ? p.payType : "Full Payment"; ind[k] += num(p.total) * r; }); indUnpaid += outstanding(b) * r; }
    }
  }
  for (const [dt, v] of gd) {   // gas per tanggal: dihitung lunas
    let row = rows.get(dt); if (!row) { row = { date: dt, c: z(), total: 0, paid: 0, unpaid: 0, outside: true }; rows.set(dt, row); }
    const a = num(v); row.c[GAS] += a; row.total += a; row.paid += a;
  }
  if (gasManual !== null) { total[GAS] += gasManual; direct += gasManual; dPaid += gasManual; }
  // stok
  const stk = S.stock[stkId(branch, batch)]; const awal = z(), sisa = z(), pakaiStok = { v: 0 };
  let hasAwal = false, hasSisa = false;
  stkAwalItems(branch, batch).items.forEach(i => { const col = rcCol(catOf(i)); if (col === null) return; if (i.qty) { awal[col] += i.qty * i.price; hasAwal = true; } });
  (stk ? stk.items : []).forEach(i => { const col = rcCol(catOf(i)); if (col === null) return; const p = num(i.price); if (i.curQty !== "" && i.curQty !== undefined) { sisa[col] += num(i.curQty) * p; hasSisa = true; } if (i.usedQty !== "" && i.usedQty !== undefined) pakaiStok.v += num(i.usedQty) * p; });
  const sum = o => RC_COLS.reduce((s, c) => s + o[c], 0);
  // Food Cost: Auto (sistem) → Revisi manual per kategori (opsional) → Final = revisi bila diisi, selain itu auto
  const fc = rcFoodAuto(branch, batch), { auto: foodAuto, waste, unp: fcUnp } = rcFoodCols(fc);
  foodAuto[GAS] += total[GAS];   // Gas LPG/Alam tidak tercatat di stok: dianggap habis dipakai di batch yang sama
  const rev = inp.foodRev || {}, foodFinal = Object.fromEntries(RC_COLS.map(c => [c, rcRevSet(rev[c]) ? num(rev[c].v) : foodAuto[c]]));
  const seharusnyaC = Object.fromEntries(RC_COLS.map(c => [c, awal[c] + total[c] - foodFinal[c]])), varianceC = Object.fromEntries(RC_COLS.map(c => [c, seharusnyaC[c] - sisa[c]]));
  const porsi = rcBoxOf(inp.branch, inp.batch) ?? 0, avg = num(inp.avgPrice), food = sum(foodFinal);
  const tAwal = sum(awal), tSisa = sum(sisa);
  const seharusnya = tAwal + direct - food;
  return { finN: fin.ids.size, finAdj: fin.adj, fc, foodAuto, foodFinal, foodAutoT: sum(foodAuto), waste, wasteT: sum(waste), fcUnp, rev, seharusnyaC, varianceC, gasManual, gasLegacy, bills, start, days: [...rows.values()].sort((a, b) => a.date.localeCompare(b.date)), other, total, direct, indirect, dPaid, dUnpaid, ind, indUnpaid, awal, sisa, tAwal, tSisa, hasAwal, hasSisa, stk, pakaiStok: pakaiStok.v, porsi, avg, food, seharusnya, variance: seharusnya - tSisa, income: porsi * avg, costTotal: direct + indirect };
}
// ---- Lock Cost Recap: angka recap disimpan sebagai snapshot saat dikunci (Head Finance / Administrator) ----
const RC_SNAP_KEYS = ["finN", "finAdj", "foodAuto", "foodFinal", "foodAutoT", "waste", "wasteT", "fcUnp", "rev", "seharusnyaC", "varianceC", "gasManual", "gasLegacy", "start", "days", "other", "total", "direct", "indirect",
  "dPaid", "dUnpaid", "ind", "indUnpaid", "awal", "sisa", "tAwal", "tSisa", "hasAwal", "hasSisa", "pakaiStok", "porsi", "avg", "food", "seharusnya", "variance", "income", "costTotal"];
function rcSnapshot(d, inp) {
  const o = {}; RC_SNAP_KEYS.forEach(k => { o[k] = d[k]; }); o.billsN = d.bills.length;
  return JSON.parse(JSON.stringify({ v: 1, d: o, inp: { targets: inp.targets || {}, foodRev: inp.foodRev || {}, gasDaily: inp.gasDaily || {}, gas: inp.gas ?? "", avgPrice: inp.avgPrice ?? "" },
    totals: { direct: d.direct, indirect: d.indirect, food: d.food, costTotal: d.costTotal, variance: d.variance, porsi: d.porsi } }));
}
const rcSnapD = sn => ({ ...sn.d, fc: { data: [] }, bills: { length: sn.d.billsN || 0 }, stk: null });
const rcLockedOf = id => { const r = S.recap[id]; return r && r.locked && r.snapshot ? r : null; };
async function rcLock(btn) {
  const inp = S.rcDraft[stkId(S.branch, S.stkBatch)]; if (!inp) return;
  if (inp.dirty) return toast("Simpan recap dulu sebelum dikunci.");
  const d = rcData(inp);
  if (!d.fc.data) return toast("Tunggu Food Cost (Auto) selesai dimuat, lalu klik Lock lagi.");
  if (rcBoxOf(inp.branch, inp.batch) == null) return toast("Tunggu data box selesai dimuat, lalu klik Lock lagi.");
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Yakin kunci " + inp.branch + " " + inp.batch + "?"; return; }
  btn.disabled = true; btn.textContent = "Mengunci…";
  try {
    const snap = rcSnapshot(d, inp);
    await S.db.recapLock(inp.id, inp.branch, inp.batch, snap);
    const prev = S.recap[inp.id] || { branch: inp.branch, batch: inp.batch, bisnis: curBis() === "ALL" ? "HG" : curBis(), targets: inp.targets, gasDaily: inp.gasDaily, foodRev: inp.foodRev, avgPrice: inp.avgPrice };
    S.recap = { ...S.recap, [inp.id]: { ...prev, locked: true, snapshot: snap, lockedAt: new Date().toISOString(), lockedBy: (S.me && (S.me.username || S.me.name)) || "" } };
    delete S.rcDraft[inp.id]; toast("Cost Recap " + inp.branch + " " + inp.batch + " dikunci."); render();
  } catch (e) { toast(e.message || writeMsg(e)); btn.disabled = false; btn.classList.remove("arm"); btn.textContent = "🔒 Lock recap"; }
}
function rcUnlockForm() {
  const id = stkId(S.branch, S.stkBatch), r = rcLockedOf(id); if (!r) return;
  openModal("Buka kunci Cost Recap " + S.branch + " " + S.stkBatch, `<p>Dikunci oleh <b>${esc(r.lockedBy || "—")}</b>${r.lockedAt ? ", " + esc(rcWhen(r.lockedAt)) : ""}. Setelah dibuka, recap memakai hitungan live lagi dan bisa diubah; kunci lagi bila sudah benar.</p>
    ${fld("Alasan membuka kunci *", `<textarea id="rcUnlockWhy" rows="3" placeholder="mis. ada GR terlambat / revisi harga Finance"></textarea>`, true)}
    <div class="formfoot"><span class="sum"></span><span class="err" id="fErr" role="alert"></span><button class="btn" id="fCancel">Batal</button><button class="btn pri" id="rcUnlockGo">Buka kunci</button></div>`);
}
async function rcUnlock(btn) {
  const id = stkId(S.branch, S.stkBatch), why = (($("#rcUnlockWhy") || {}).value || "").trim();
  if (!why) { $("#fErr").textContent = "Isi alasan membuka kunci."; return; }
  btn.disabled = true;
  try { await S.db.recapUnlock(id, why); const prev = S.recap[id] || {}; S.recap = { ...S.recap, [id]: { ...prev, locked: false, snapshot: null, lockedAt: "", lockedBy: "" } };
    closeModal(); toast("Kunci Cost Recap dibuka."); render(); }
  catch (e) { $("#fErr").textContent = e.message || writeMsg(e); btn.disabled = false; }
}
// ---- Gembok: status kunci semua branch untuk batch terpilih; lock / unlock per branch atau semua ----
const rcLkBranches = () => myBranches().filter(b => b && b !== "DC");
function rcLkRow(br) {
  const batch = S.stkBatch, id = stkId(br, batch), lk = rcLockedOf(id), inp = rcInputs(br, batch);
  if (lk) { const t = lk.snapshot.totals || {}; return { br, id, lk, direct: num(t.direct), food: num(t.food), ready: true, has: true }; }
  // branch tanpa PO batch ini & tanpa recap tersimpan: tidak dihitung (hemat muat data stok)
  if (!S.recap[id] && !S.txns.some(t => t.type === "bill" && kindOf(t) === "single" && t.branch === br && t.batch === batch)) return { br, id, lk: null, has: false, direct: 0, food: null, ready: false };
  const d = rcData(inp), box = rcBoxOf(br, batch);
  return { br, id, lk: null, inp, d, direct: d.direct, food: d.fc.data ? d.food : null, ready: !!d.fc.data && box != null && !inp.dirty, dirty: !!inp.dirty,
    has: d.bills.length > 0 || !!S.recap[id] || d.direct > 0 || (d.fc.data && d.food > 0) };
}
const rcLkOpen = () => !$("#modal").hidden && $("#mTitle").textContent.startsWith("Kunci Cost Recap");
function rcLockAllDraw() {
  const hf = canDeletePay(), rows = rcLkBranches().map(rcLkRow).sort((a, b) => (b.has - a.has) || (!!b.lk - !!a.lk)), nL = rows.filter(r => r.lk).length;
  const toLock = rows.filter(r => !r.lk && r.has), toUnlock = rows.filter(r => r.lk), wait = toLock.some(r => !r.ready && !r.dirty);
  const st = r => r.lk ? `<span class="pill late">🔒 Terkunci</span><div class="hint">${esc(r.lk.lockedBy || "")}${r.lk.lockedAt ? " · " + esc(rcWhen(r.lk.lockedAt)) : ""}</div>`
    : !r.has ? '<span class="muted">Belum ada data</span>' : r.dirty ? '<span class="pill due">Ada isian belum disimpan</span>' : '<span class="pill ok">🔓 Terbuka</span>';
  const act = r => !hf ? "" : r.lk ? `<button class="btn sm" data-lkun="${esc(r.br)}">Buka</button>` : r.has ? `<button class="btn sm" data-lkone="${esc(r.br)}" ${r.ready ? "" : 'disabled title="Menunggu data / simpan dulu"'}>Lock</button>` : "";
  return `<p class="hint keep" style="margin-top:0">Batch <b>${esc(S.stkBatch)}</b> (${esc(batchRangeLabel(S.stkBatch))}) · ${nL} dari ${rows.length} branch terkunci. Angka branch terkunci = snapshot; yang terbuka = hitungan live.</p>
    <div class="tw"><table><thead><tr><th>Branch</th><th>Status</th><th class="n">Direct cost</th><th class="n">Food cost</th><th></th></tr></thead><tbody>${rows.map(r => `<tr>
      <td><b>${esc(r.br)}</b></td><td>${st(r)}</td><td class="n">${r.has ? fmt(r.direct) : "—"}</td><td class="n">${r.food == null ? (r.has ? "memuat…" : "—") : fmt(r.food)}</td><td class="n">${act(r)}</td></tr>`).join("")}</tbody></table></div>
    ${hf ? `${toUnlock.length ? fld("Alasan buka kunci (wajib untuk Buka / Unlock all)", `<input id="lkWhy" value="${esc(S.lkWhy || "")}" placeholder="mis. ada GR terlambat / revisi harga Finance">`, true) : ""}
    <div class="formfoot"><span class="sum">${wait ? "Menunggu food cost / data box semua branch selesai dimuat…" : ""}</span><span class="err" id="fErr" role="alert"></span>
      <button class="btn" id="lkUnlockAll" ${toUnlock.length ? "" : "disabled"}>🔓 Unlock all (${toUnlock.length})</button>
      <button class="btn pri" id="lkLockAll" ${toLock.length && !wait ? "" : "disabled"}>🔒 Lock all (${toLock.filter(r => r.ready).length})</button></div>`
      : '<p class="hint keep">Hanya Head Finance / Administrator yang bisa mengunci atau membuka kunci.</p>'}`;
}
function rcLockAllOpen() { openModal("Kunci Cost Recap · " + S.stkBatch, rcLockAllDraw()); }
const rcLkRedraw = () => { if (!rcLkOpen()) return; const a = document.activeElement && document.activeElement.id; $("#mBody").innerHTML = rcLockAllDraw(); if (a === "lkWhy" && $("#lkWhy")) { const i = $("#lkWhy"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
async function rcLkDo(btn, mode, list) {
  const why = (S.lkWhy || "").trim(), errs = []; let n = 0;
  if (mode === "unlock" && !why) { $("#fErr").textContent = "Isi alasan buka kunci."; return; }
  btn.disabled = true; const lbl = btn.textContent;
  for (const r of list) {
    btn.textContent = (mode === "lock" ? "Mengunci " : "Membuka ") + r.br + "…";
    try {
      if (mode === "lock") {
        if (!r.ready) { errs.push(r.br + ": data belum siap / ada isian belum disimpan"); continue; }
        const snap = rcSnapshot(r.d, r.inp); await S.db.recapLock(r.id, r.br, S.stkBatch, snap);
        const prev = S.recap[r.id] || { branch: r.br, batch: S.stkBatch, bisnis: curBis() === "ALL" ? "HG" : curBis(), targets: r.inp.targets, gasDaily: r.inp.gasDaily, foodRev: r.inp.foodRev, avgPrice: r.inp.avgPrice };
        S.recap = { ...S.recap, [r.id]: { ...prev, locked: true, snapshot: snap, lockedAt: new Date().toISOString(), lockedBy: (S.me && (S.me.username || S.me.name)) || "" } }; delete S.rcDraft[r.id];
      } else {
        await S.db.recapUnlock(r.id, why); const prev = S.recap[r.id] || {}; S.recap = { ...S.recap, [r.id]: { ...prev, locked: false, snapshot: null, lockedAt: "", lockedBy: "" } };
      }
      n++;
    } catch (e) { errs.push(r.br + ": " + (e.message || writeMsg(e))); }
  }
  toast((mode === "lock" ? n + " branch dikunci." : n + " branch dibuka.") + (errs.length ? " Gagal: " + errs.join(" · ") : ""));
  btn.textContent = lbl; render(); rcLkRedraw(); if (errs.length && $("#fErr")) $("#fErr").textContent = errs.join(" · ");
}
{ const _r0 = render; render = function () { _r0.apply(this, arguments); rcLkRedraw(); }; }
document.addEventListener("input", e => { if (e.target.id === "lkWhy") S.lkWhy = e.target.value; });
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("#rcLockAll,#lkLockAll,#lkUnlockAll,[data-lkone],[data-lkun]"); if (!el) return;
  if (el.id === "rcLockAll") return rcLockAllOpen();
  const rows = rcLkBranches().map(rcLkRow);
  if (el.id === "lkLockAll") return rcLkDo(el, "lock", rows.filter(r => !r.lk && r.has && r.ready));
  if (el.id === "lkUnlockAll") return rcLkDo(el, "unlock", rows.filter(r => r.lk));
  if (el.dataset.lkone) return rcLkDo(el, "lock", rows.filter(r => r.br === el.dataset.lkone));
  if (el.dataset.lkun) return rcLkDo(el, "unlock", rows.filter(r => r.br === el.dataset.lkun));
});
function vRecap() {
  if (!BATCHES.includes(S.stkBatch)) S.stkBatch = defaultBatch(BATCHES.slice().reverse());
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  const inp0 = S.branch && S.stkBatch ? rcInputs(S.branch, S.stkBatch) : null;
  const head = `<section class="panel"><div class="body row" style="gap:14px">
      <span class="row" style="gap:6px"><label for="rcBranch" class="muted">Branch</label><select id="rcBranch">${branchOptsHtml(S.branch, "— pilih branch —")}</select></span>
      <span class="row" style="gap:6px">${batchPicker("rcBatch", S.stkBatch)}</span>
      <span class="row" style="gap:6px"><span class="muted">Periode batch</span><b>${esc(batchRangeLabel(S.stkBatch))}</b></span>
      <span style="flex:1"></span>
      ${inp0 ? (() => { const lk = rcLockedOf(inp0.id), hf = canDeletePay();
        return `<button class="btn" id="rcCopy">Salin tabel</button>${lk ? `<span class="pill late" title="Dikunci ${esc(lk.lockedBy || "")}">🔒 Terkunci</span>` : ""}
        <button class="btn" id="rcLockAll" title="Status kunci Cost Recap semua branch batch ini${hf ? "; lock / unlock" : ""}">${lk ? "🔒" : "🔓"} Kunci recap</button>
        <button class="btn pri" id="rcSave" ${(S.canWrite || (S.db && canDeletePay())) && !lk ? "" : "disabled"}${lk ? ' title="Recap terkunci"' : ""}>Simpan recap</button>`; })() : ""}
    </div></section>`;
  if (!S.branch) return head + '<section class="panel"><div class="empty">Pilih branch dulu untuk melihat recap cost.</div></section>';
  S.rcDraft[inp0.id] = inp0;
  return head + '<div id="rcBody" style="display:flex;flex-direction:column;gap:18px"></div>';
}
function renderRecap() {
  const el = $("#rcBody"); if (!el || !S.branch) return;
  const inp0 = S.rcDraft[stkId(S.branch, S.stkBatch)], saved = S.recap[inp0.id], lk = rcLockedOf(inp0.id);
  // terkunci: tampilkan snapshot; hitungan live hanya dipakai untuk peringatan selisih
  const dLive = rcData(inp0), d = lk ? rcSnapD(lk.snapshot) : dLive, inp = lk ? { ...inp0, ...lk.snapshot.inp } : inp0;
  const per = v => d.porsi ? v / d.porsi : 0; const pct = (a, b) => b ? (a / b * 100).toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%" : "—";
  const tg = c => num(inp.targets[c]); const tgTotal = RC_COLS.reduce((s, c) => s + tg(c), 0);
  // target cost/box & revisi food cost: hanya Head Finance / Administrator (dikunci juga di database)
  // target & revisi food cost: Head Finance / Administrator (walau akses menu Cost Recap hanya lihat); isian lain: role yang bisa edit Cost Recap
  const numIn = (key, val, label, w = 110) => { const lock = !!lk || (/^(t|fr):/.test(key) ? !canDeletePay() : !S.canWrite);
    return `<input type="number" min="0" step="any" class="rcin" data-rc="${key}" value="${esc(val)}" placeholder="${lock ? "" : "isi"}" aria-label="${esc(label)}" style="width:${w}px;text-align:right"${lock ? ` disabled title="${lk ? "Recap terkunci" : "Hanya Head Finance / Administrator yang bisa mengubah"}"` : ""}>`; };
  const cells = (o, f = fmt) => RC_COLS.map(c => `<td class="n">${f(o[c])}</td>`).join("");
  const kpi = (cls, label, val, sub) => `<div class="kpi ${cls}"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  const cpb = per(d.costTotal);
  // waktu terakhir harga final Finance dihitung (cron per jam)
  if (S.costFinalAt === undefined) { S.costFinalAt = ""; S.db.settingGet("cost_final_at").then(v => { S.costFinalAt = v || ""; render(); }).catch(() => {}); }
  const finAt = S.costFinalAt ? new Date(S.costFinalAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "";
  const finNote = (d.finN ? d.finN + " GR pakai harga final Finance (" + (d.finAdj > 0 ? "−" : "+") + rp(Math.abs(d.finAdj)) + " dari harga sistem)" : "Harga sistem (belum ada revisi Finance)") + (finAt ? " · diperbarui " + finAt : "");
  const state = inp.dirty ? "Ada perubahan yang belum disimpan." : saved ? "Tersimpan " + new Date(saved.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : inp.fromBatch ? "Target cost/box & avg price diambil dari " + inp.fromBatch + ". Belum disimpan." : "Belum disimpan.";
  const H = `<tr><th>Keterangan</th>${RC_COLS.map(c => `<th class="n">${esc(c)}</th>`).join("")}<th class="n">Total</th>`;
  const GASC = "Gas LPG/Alam", gasIn = dt => numIn("g:" + dt, (inp.gasDaily || {})[dt] ?? "", "Gas LPG/Alam " + fmtDate(dt) + " (Rp)", 100);
  const dayRow = (r, label) => `<tr><td style="white-space:nowrap">${label}</td>${RC_COLS.map(c => `<td class="n">${c === GASC && r.date ? gasIn(r.date) : fmt(r.c[c])}</td>`).join("")}<td class="n"><b>${fmt(r.total)}</b></td><td class="n">${fmt(r.paid)}</td><td class="n">${r.unpaid > 0.5 ? `<span class="err">${fmt(r.unpaid)}</span>` : fmt(r.unpaid)}</td></tr>`;
  const sisaBox = Object.fromEntries(RC_COLS.map(c => [c, tg(c) - per(d.total[c])]));
  const sisaRp = Object.fromEntries(RC_COLS.map(c => [c, tg(c) * d.porsi - d.total[c]]));
  const neg = v => v < 0 ? `<span class="err">${fmt(v)}</span>` : fmt(v);
  const lkBanner = !lk ? "" : (() => {
    const df = [["Direct", dLive.direct - d.direct], ["Indirect", dLive.indirect - d.indirect], ...(dLive.fc.data ? [["Food cost", dLive.food - d.food]] : [])].filter(([, v]) => Math.abs(v) >= 1);
    const sg = v => (v > 0 ? "+" : "−") + rp(Math.abs(v));
    return `<div class="banner">🔒 <b>Cost Recap terkunci</b> oleh ${esc(lk.lockedBy || "—")}${lk.lockedAt ? ", " + esc(rcWhen(lk.lockedAt)) : ""}. Angka di bawah adalah snapshot saat dikunci dan tidak berubah walau ada GR terlambat, revisi harga, atau perubahan stok.
      ${df.length ? `<br><span class="err">Data live sekarang berbeda dari snapshot: ${df.map(([k, v]) => k + " " + sg(v)).join(" · ")}.</span>${canDeletePay() ? " Buka kunci lalu kunci lagi bila ingin memperbarui snapshot." : ""}` : "<br>Data live masih sama dengan snapshot."}</div>`; })();
  el.innerHTML = lkBanner + `
  <section class="kpis" aria-label="Ringkasan recap cost" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    ${kpiCard("", "Direct cost", rp(d.direct), d.bills.length + " PO · " + esc(S.branch) + " " + esc(S.stkBatch) + ` <button type="button" data-rcfin aria-expanded="${S.rcFinOpen ? "true" : "false"}" title="Info harga final Finance" style="padding:0 4px;font-size:12px;background:none;border:0;cursor:pointer;color:inherit">${S.rcFinOpen ? "▴" : "▾"}</button>` + (S.rcFinOpen ? "<br>" + finNote : ""), "buy")}
    ${kpiCard("", "Indirect cost", rp(d.indirect), "", "layers")}
    ${kpiCard("warn", "Total cost batch", rp(d.costTotal), d.porsi ? rp(cpb) + " per box" : "Data box batch ini belum ada", "coin")}
    ${kpiCard(!d.income ? "" : d.costTotal / d.income > 0.5 ? "bad" : "good", "% Cost", pct(d.costTotal, d.income), d.income ? "dari est. income " + rp(d.income) : "Isi avg price", "pct")}
  </section>
  <section class="cgrid">
    <section class="panel"><header><h2>Cost per box vs target</h2>${legend([["var(--c-paid)", "Di bawah target"], ["var(--tomato)", "Melebihi target"]])}</header>
      <div class="body chart">${targetBars(RC_COLS.map(c => ({ label: c, actual: per(d.total[c]), target: tg(c) })))}</div></section>
    <section class="panel"><header><h2>Cost harian</h2>${legend([["var(--c-paid)", "Paid"], ["var(--c-pend)", "Unpaid"]])}</header>
      <div class="body chart">${!d.days.some(r => r.total > 0) ? `<div class="empty">Belum ada PO bertanggal ${esc(batchRangeLabel(S.stkBatch))}.${d.other.n ? " Ada " + d.other.n + " PO batch ini bertanggal di luar periode; lihat baris bertanda \"di luar batch\" di tabel Direct Cost." : ""}</div>` : stackCols(d.days.map((r, i) => ({ label: ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"][new Date(r.date + "T00:00:00").getDay()] + " " + (+r.date.slice(8)), a: r.paid, b: r.unpaid })))}</div></section>
    <section class="panel"><header><h2>Alur stok</h2>${legend([["var(--c-paid)", "Masuk"], ["var(--c-pend)", "Keluar"], ["var(--ink)", "Saldo"]])}</header>
      <div class="body chart">${waterfall([{ label: "Stok sebelumnya", v: d.tAwal, kind: "up" }, { label: "Purchase", v: d.direct, kind: "up" }, { label: "Food cost", v: d.food, kind: "down" }, { label: "Sisa seharusnya", v: d.seharusnya, kind: "total" }, { label: "Sisa aktual", v: d.tSisa, kind: "total" }])}
      <div class="row" style="justify-content:center;margin-top:8px"><span class="pill ${Math.abs(d.variance) < 1 ? "ok" : d.variance > 0 ? "late" : "due"}">Variance ${rp(d.variance)}${d.food ? " · " + pct(d.variance, d.food) + " dari food cost" : ""}</span></div></div></section>
    <section class="panel"><header><h2>Rekap cost batch ${esc(S.stkBatch)}</h2></header>
      <div class="body chart" style="display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:center">${meter(d.income ? d.costTotal / d.income * 100 : 0, 50)}
        <div style="display:flex;flex-direction:column;gap:10px"><div><span class="hint">Est. income</span><div style="font:700 20px var(--font-display)">${rp(d.income)}</div></div><div><span class="hint">Cost total</span><div style="font:700 20px var(--font-display)">${rp(d.costTotal)}</div></div><div><span class="hint">Cost/box · Avg price</span><div style="font:700 16px var(--font-display)">${rp(cpb)} · ${rp(d.avg)}</div></div></div></div></section>
  </section>

  <section class="panel"><header><h2>Direct Cost · ${esc(S.branch)} · ${esc(S.stkBatch)}</h2><span class="hint" id="rcState">${esc(state)}</span></header>
    <div class="tw"><table class="rct"><thead>${H}<th class="n">Paid</th><th class="n">Unpaid</th></tr></thead><tbody>
      ${d.days.map(r => dayRow(r, r.outside ? fmtDate(r.date) + ' <span class="pill late" title="Tanggal di luar periode batch">di luar batch</span>' : fmtDate(r.date))).join("")}
      ${d.other.total ? dayRow(d.other, '<span class="err">Tanpa tanggal</span>') : ""}
      ${d.gasLegacy !== null ? `<tr><td>Gas LPG/Alam <span class="tag">isian lama per batch</span></td>${RC_COLS.map(c => `<td class="n">${c === GASC ? numIn("gas", inp.gas, "Gas LPG/Alam isian lama per batch (Rp)", 100) : ""}</td>`).join("")}<td class="n"><b>${fmt(d.gasLegacy)}</b></td><td colspan="2" class="hint">isi per tanggal untuk mengganti, atau kosongkan untuk menghapus</td></tr>` : ""}
      <tr class="tot"><td>Total Cost</td>${cells(d.total)}<td class="n">${fmt(d.direct)}</td><td class="n">${fmt(d.dPaid)}</td><td class="n">${fmt(d.dUnpaid)}</td></tr>
      <tr class="inrow"><td>Target Cost/box <span class="tag">isi</span></td>${RC_COLS.map(c => `<td class="n">${numIn("t:" + c, inp.targets[c] ?? "", "Target cost per box " + c, 90)}</td>`).join("")}<td class="n"><b>${fmt(tgTotal)}</b></td><td colspan="2"></td></tr>
      <tr><td>Purchase Cost/box</td>${RC_COLS.map(c => `<td class="n">${fmt(per(d.total[c]))}</td>`).join("")}<td class="n">${fmt(per(d.direct))}</td><td colspan="2"></td></tr>
      <tr><td>Sisa Budget/box</td>${RC_COLS.map(c => `<td class="n">${neg(sisaBox[c])}</td>`).join("")}<td class="n">${neg(tgTotal - per(d.direct))}</td><td colspan="2"></td></tr>
      <tr><td>Sisa Budget (Rp)</td>${RC_COLS.map(c => `<td class="n">${neg(sisaRp[c])}</td>`).join("")}<td class="n"><b>${neg(tgTotal * d.porsi - d.direct)}</b></td><td colspan="2"></td></tr>
    </tbody></table></div>
    <p class="hint" style="padding:0 18px">Baris harian diambil dari PO branch ini dengan batch ${esc(S.stkBatch)} (${esc(batchRangeLabel(S.stkBatch))}), dikelompokkan dari kategori item. Paid/Unpaid mengikuti status pembayaran PO. Gas LPG/Alam diisi manual per tanggal (kolom Gas, dihitung lunas). Sisa Budget (Rp) = target/box × total porsi − total cost.${d.porsi ? "" : " Isi <b>Total porsi</b> di bawah agar nilai per box terhitung."}</p>
  </section>

  <section class="panel"><header><h2>Stok &amp; Food Cost</h2><button class="btn sm" id="rcSrcTg" aria-expanded="${S.rcSrc ? "true" : "false"}">${S.rcSrc ? "Sembunyikan sumber" : "Tampilkan sumber"}</button></header>
    <div class="tw"><table class="rct rc-src${S.rcSrc ? "" : " nosrc"}"><thead>${H}<th>Sumber</th></tr></thead><tbody>
      <tr><td>Stock batch sebelumnya (Rp)</td>${cells(d.awal)}<td class="n"><b>${fmt(d.tAwal)}</b></td><td class="hint">Menu <a href="#stokawal">Stock Awal</a> (Tim Audit)</td></tr>
      <tr><td>Purchase Cost</td>${cells(d.total)}<td class="n"><b>${fmt(d.direct)}</b></td><td class="hint">PO batch ini</td></tr>
      <tr><td>Purchase cost/box</td>${RC_COLS.map(c => `<td class="n">${fmt(per(d.total[c]))}</td>`).join("")}<td class="n">${fmt(per(d.direct))}</td><td></td></tr>
      <tr><td>Food Cost (Auto)</td>${RC_COLS.map(c => `<td class="n">${d.fc.data ? fmt(d.foodAuto[c]) : "…"}</td>`).join("")}<td class="n"><b>${d.fc.data ? fmt(d.foodAutoT) : "…"}</b></td><td class="hint">${d.fc.err ? `<span class="err">Gagal memuat: ${esc(d.fc.err)}</span> ` : d.fc.loading ? "Memuat… " : ""}Out − Return batch ini (sheet WH) <button class="btn sm" id="rcFcReload" title="Muat ulang Food Cost Auto">Muat ulang</button></td></tr>
      <tr class="inrow"><td>Revisi Food Cost (Manual) <span class="tag">isi</span></td>${RC_COLS.map(c => { const r = d.rev[c]; return `<td class="n"${rcRevSet(r) && r.by ? ` title="${esc("Diisi " + r.by + (r.at ? ", " + rcWhen(r.at) : ""))}"` : ""}>${numIn("fr:" + c, rcRevSet(r) ? r.v : "", "Revisi food cost " + c, 100)}</td>`; }).join("")}<td class="n">${RC_COLS.some(c => rcRevSet(d.rev[c])) ? fmt(RC_COLS.reduce((s, c) => s + (rcRevSet(d.rev[c]) ? num(d.rev[c].v) : 0), 0)) : ""}</td><td class="hint">${(() => { const last = RC_COLS.map(c => d.rev[c]).filter(rcRevSet).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")))[0]; return last ? "Tim WH · terakhir " + esc(last.by || "?") + (last.at ? ", " + rcWhen(last.at) : "") : "Tim WH · kosongkan untuk pakai angka auto"; })()}</td></tr>
      <tr class="sec"><td>Food Cost Final</td>${RC_COLS.map(c => `<td class="n">${rcRevSet(d.rev[c]) ? `<b title="Pakai revisi manual">${fmt(d.foodFinal[c])}</b>` : fmt(d.foodFinal[c])}</td>`).join("")}<td class="n"><b>${fmt(d.food)}</b></td><td class="hint">Revisi bila diisi, selain itu auto</td></tr>
      <tr><td>Food Cost/box</td>${RC_COLS.map(c => `<td class="n">${fmt(per(d.foodFinal[c]))}</td>`).join("")}<td class="n">${fmt(per(d.food))}</td><td class="hint">Food cost final ÷ total porsi</td></tr>
      <tr class="sec"><td>Sisa stock seharusnya</td>${RC_COLS.map(c => `<td class="n">${neg(d.seharusnyaC[c])}</td>`).join("")}<td class="n"><b>${neg(d.seharusnya)}</b></td><td class="hint">Stock sebelumnya + purchase − food cost final · ${pct(d.seharusnya, d.tAwal + d.direct)} dari stok tersedia</td></tr>
      <tr><td>Sisa stock batch berjalan (Rp)</td>${cells(d.sisa)}<td class="n"><b>${fmt(d.tSisa)}</b></td><td class="hint">Menu <a href="#stokberjalan">Stock Akhir</a> (Tim Audit)</td></tr>
      <tr><td>Sisa stock batch berjalan (per box)</td>${RC_COLS.map(c => `<td class="n">${fmt(per(d.sisa[c]))}</td>`).join("")}<td class="n">${fmt(per(d.tSisa))}</td><td></td></tr>
      <tr class="tot"><td>Variance</td>${RC_COLS.map(c => `<td class="n">${neg(d.varianceC[c])}</td>`).join("")}<td class="n">${neg(d.variance)}</td><td>Sisa seharusnya − sisa berjalan · ${pct(d.variance, d.food)} dari food cost</td></tr>
      <tr><td>% Cost</td><td colspan="${RC_COLS.length}" class="hint">Food cost/box ÷ avg price</td><td class="n">${pct(per(d.food), d.avg)}</td><td></td></tr>
    </tbody></table></div>
    ${d.wasteT || d.fcUnp ? `<p class="hint" style="padding:0 18px">${d.wasteT ? "Waste batch ini " + rp(d.wasteT) + " sudah termasuk di Out, jadi tidak ditambahkan lagi. " : ""}${d.fcUnp ? fmt(d.fcUnp) + " baris stok belum punya harga, jadi Food Cost Auto bisa lebih rendah dari seharusnya." : ""}</p>` : ""}
    ${!d.hasAwal || !d.hasSisa ? `<p class="hint" style="padding:0 18px">${!d.hasAwal ? "Stok sebelumnya untuk " + esc(S.branch) + " " + esc(S.stkBatch) + " belum diisi. " : ""}${!d.hasSisa ? "Sisa stok berjalan belum diisi." : ""}</p>` : ""}
  </section>

  <section class="panel"><header><h2>Indirect Cost</h2></header>
    <div class="tw"><table class="rct"><thead><tr><th>Batch</th>${RC_PAY.map(p => `<th class="n">${p[1]}</th>`).join("")}<th class="n">Belum dibayar</th><th class="n">Total Cost</th></tr></thead><tbody>
      <tr><td>${esc(S.stkBatch)}</td>${RC_PAY.map(p => `<td class="n">${fmt(d.ind[p[0]])}</td>`).join("")}<td class="n">${d.indUnpaid > 0.5 ? `<span class="err">${fmt(d.indUnpaid)}</span>` : "0"}</td><td class="n"><b>${fmt(d.indirect)}</b></td></tr>
    </tbody></table></div>
    <p class="hint" style="padding:0 18px">Indirect cost = item kategori Packaging, Non Food, dan sejenisnya, dikelompokkan dari jenis pembayaran PO-nya.</p>
  </section>

  <section class="panel"><header><h2>Rekap Cost Batch ${esc(S.stkBatch)}</h2></header>
    <div class="tw"><table class="rct" style="max-width:720px"><tbody>
      <tr><td>Total box (HG) <span class="hint">dari data box Supabase</span></td><td class="n"><b>${rcBoxOf(inp.branch, inp.batch) == null ? "memuat…" : fmt(d.porsi)}</b></td><td>Cost total</td><td class="n"><b>${fmt(d.costTotal)}</b></td></tr>
      <tr class="inrow"><td>Avg price (Rp) <span class="tag">isi</span></td><td class="n">${numIn("avgPrice", inp.avgPrice, "Average price", 140)}</td><td>% Cost</td><td class="n"><b>${pct(d.costTotal, d.income)}</b></td></tr>
      <tr class="grand"><td>Est. income</td><td class="n">${fmt(d.income)}</td><td>Cost/box</td><td class="n">${fmt(cpb)}</td></tr>
    </tbody></table></div>
  </section>`;
}
async function saveRecap(btn) {
  const fa = document.activeElement; if (fa && fa.dataset && fa.dataset.rc !== undefined) rcCommit(fa);   // angka yang masih diketik ikut tersimpan
  const inp = S.rcDraft[stkId(S.branch, S.stkBatch)]; if (!inp) return;
  if (rcLockedOf(inp.id)) return toast("Recap terkunci. Minta Head Finance membuka kunci dulu.");
  const targets = {}; RC_COLS.forEach(c => { if (inp.targets[c] !== "" && inp.targets[c] !== undefined) targets[c] = num(inp.targets[c]); });
  const nz = v => v === "" || v === undefined || v === null ? "" : num(v);
  const gasDaily = Object.fromEntries(Object.entries(inp.gasDaily || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => [k, num(v)]));
  const nGas = Object.keys(gasDaily).length;
  // gas = jumlah isian per tanggal; bila semua tanggal dikosongkan dan gas sebelumnya dari per tanggal, gas ikut kosong (bukan jadi isian lama per batch)
  const gas = nGas ? Object.values(gasDaily).reduce((a, b) => a + b, 0) : inp.gasFromDaily ? "" : nz(inp.gas);
  const doc = { branch: inp.branch, batch: inp.batch, start: rcData(inp).start, porsi: rcBoxOf(inp.branch, inp.batch) || null, avgPrice: nz(inp.avgPrice), foodCost: nz(inp.foodCost), gasDaily, gas, foodRev: Object.fromEntries(Object.entries(inp.foodRev || {}).filter(([, r]) => rcRevSet(r)).map(([c, r]) => [c, { v: num(r.v), by: r.by || "", at: r.at || "" }])), targets, updatedAt: new Date().toISOString() };
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    await S.db.doc("recap/" + inp.id).set(doc);
    // tampilkan data yang baru disimpan langsung, tanpa menunggu kabar realtime (yang bisa telat atau putus)
    const prev = S.recap[inp.id] || {};
    S.recap = { ...S.recap, [inp.id]: { ...prev, ...doc, bisnis: prev.bisnis || "HG", porsi: doc.porsi ?? "" } };
    delete S.rcDraft[inp.id]; toast("Recap cost " + inp.branch + " " + inp.batch + " tersimpan."); render();
  } catch (e) { toast(writeMsg(e)); btn.disabled = false; btn.textContent = "Simpan recap"; }
}
// Masukkan nilai satu input Cost Recap ke draft. Mengembalikan true bila nilainya berubah.
function rcCommit(el) {
  const inp = S.rcDraft[stkId(S.branch, S.stkBatch)]; if (!inp || rcLockedOf(inp.id)) return false;
  const k = el.id === "rcStart" ? "start" : el.dataset.rc, v = el.value;
  let cur;
  if (k.startsWith("t:")) cur = inp.targets[k.slice(2)];
  else if (k.startsWith("fr:")) { const r = (inp.foodRev || {})[k.slice(3)]; cur = rcRevSet(r) ? r.v : ""; }
  else if (k.startsWith("g:")) cur = (inp.gasDaily || {})[k.slice(2)];
  else cur = inp[k];
  if (String(cur ?? "") === v) return false;
  if (k === "start") inp.start = v;
  else if (k.startsWith("t:")) inp.targets[k.slice(2)] = v;
  else if (k.startsWith("fr:")) { inp.foodRev = inp.foodRev || {}; const c = k.slice(3); if (v === "") delete inp.foodRev[c]; else inp.foodRev[c] = { v, by: S.me ? S.me.name || S.me.username || "" : "", at: new Date().toISOString() }; }
  else if (k.startsWith("g:")) { inp.gasDaily = inp.gasDaily || {}; if (v === "") delete inp.gasDaily[k.slice(2)]; else inp.gasDaily[k.slice(2)] = v; }
  else inp[k] = v;
  inp.dirty = true; return true;
}
// setiap ketikan langsung masuk draft, jadi tidak hilang bila layar digambar ulang (data realtime, box, food cost auto) sebelum input ditinggalkan
document.addEventListener("input", e => {
  const el = e.target; if (!el.dataset || el.dataset.rc === undefined) return;
  if (rcCommit(el)) { const st = $("#rcState"); if (st) st.textContent = "Ada perubahan yang belum disimpan."; }
});

/* ---------- Detail Pembelian ---------- */
function dtState() {
  if (!S.dt) S.dt = { batch: "", cc: "", q: "", view: "po", pt: "", st: "", ot: "" };
  return S.dt;
}
function vDetail() {
  const d = dtState();
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  return `<section class="panel"><div class="body row" style="gap:14px">
      <span class="row" style="gap:6px"><label for="dtBranch" class="muted">Branch</label><select id="dtBranch">${branchOptsHtml(S.branch, "Semua branch")}</select></span>
      <span class="row" style="gap:6px">${batchPicker("dtBatch", d.batch, { all: true })}</span>
      <span class="row" style="gap:6px"><label for="dtPt" class="muted">Jenis pembayaran</label><select id="dtPt">${payTypeOpts(d.pt)}</select></span>
      <span class="row" style="gap:6px"><label for="dtSt" class="muted">Status</label><select id="dtSt">${statusOpts(d.st)}</select></span>
      ${isBulk() ? `<span class="row" style="gap:6px"><label for="dtOt" class="muted">Tipe order</label><select id="dtOt">${opt("", "All", d.ot)}${ORDER_TYPES.map(k => opt(k, k, d.ot)).join("")}</select></span>` : ""}
      <span class="row" style="gap:6px"><label for="dtCC" class="muted">Cost center</label><select id="dtCC">${opt("", "Semua", d.cc)}${ccList().map(c => opt(c.key, c.label, d.cc)).join("")}</select></span>
      <span class="row" style="gap:6px;flex:1"><label for="dtQ" class="muted">Cari</label><input type="search" id="dtQ" value="${esc(d.q)}" placeholder="Item, kategori, supplier, No PO, No GR" style="flex:1;min-width:180px"></span>
    </div></section>
  <section class="panel"><header><h2 id="dtTitle">Detail item</h2>
      <div class="tabs" style="border:0"><button data-dtview="po" class="${d.view === "po" ? "on" : ""}">Per No PO</button><button data-dtview="item" class="${d.view === "item" ? "on" : ""}">Per baris item</button><button data-dtview="rekap" class="${d.view === "rekap" ? "on" : ""}">Rekap per item</button></div>
      <button class="btn" id="dtCopy">Salin ke Excel</button></header>
    <div id="dtTbl"></div></section>`;
}
function detailRows() {
  const d = dtState(); const q = (d.q || "").toLowerCase();
  const rows = [];
  TX().filter(x => x.type === "bill" && bMatch(x.batch, d.batch, S.byear.dtBatch) && ptMatch(x, d.pt) && stMatch(x, d.st) && (!isBulk() || !d.ot || (x.orderType || "Bahan Baku") === d.ot)).forEach(b => {
    (b.items || []).forEach(i => {
      if (d.cc && (i.cat || "") !== d.cc) return;
      const r = { b, i, who: who_(b) };
      if (q && ![b.no, b.whPo, b.whGr, b.batch, r.who, i.kategori, i.desc, i.sku, i.uom].join(" ").toLowerCase().includes(q)) return;
      rows.push(r);
    });
  });
  return rows.sort((a, z) => (z.b.date || "").localeCompare(a.b.date || "") || (z.b.no || "").localeCompare(a.b.no || ""));
}
function renderDetailTable() {
  const el = $("#dtTbl"); if (!el) return; const d = dtState(); const rows = detailRows();
  const total = rows.reduce((s, r) => s + num(r.i.amount), 0); const pos = new Set(rows.map(r => r.b.id)).size;
  $("#dtTitle").textContent = `${rows.length} item · ${pos} PO · ${rp(total)}` + (d.batch ? " · batch " + d.batch : "") + (S.branch ? " · " + S.branch : "");
  if (!rows.length) { el.innerHTML = '<div class="empty">Tidak ada item pembelian untuk filter ini.</div>'; return; }
  if (d.view === "po") {
    const m = new Map();
    rows.forEach(r => { const k = poKey(r.b); const a = m.get(k) || { key: k, po: r.b.whPo || r.b.no, date: r.b.date, branch: r.b.branch || "—", batch: r.b.batch, who: r.who, bills: new Map(), items: 0, amt: 0 };
      if ((r.b.date || "") < (a.date || "")) a.date = r.b.date; a.bills.set(r.b.id, r.b); a.items++; a.amt += num(r.i.amount); m.set(k, a); });
    const list0 = [...m.values()].sort((a, z) => (z.date || "").localeCompare(a.date || "") || z.po.localeCompare(a.po)), pr = pgRows("dtp_" + S.kind, JSON.stringify([d, S.branch, S.byear.dtBatch]), list0);
    const stOf = a => { const bs = [...a.bills.values()]; return bs.every(isPaid) ? '<span class="pill ok">Lunas</span>' : bs.some(b => b.rejected) && bs.every(b => b.rejected || isPaid(b)) ? '<span class="pill late">Ditolak</span>' : bs.some(b => isPaid(b) || paidFor(b.id) > 0) ? '<span class="pill type">Sebagian</span>' : '<span class="pill due">Belum dibayar</span>'; };
    el.innerHTML = `<div class="tw"><table><thead><tr><th>Tanggal</th><th>No PO</th><th>No GR</th><th>Branch</th><th>Batch</th><th>Supplier</th><th class="n">Item</th><th class="n">Jumlah (Rp)</th><th>Status bayar</th><th></th></tr></thead><tbody>${pr.rows.map(a => { const grs = [...a.bills.values()].map(b => b.whGr).filter(Boolean);
      return `<tr class="click" data-dtpo="${esc(a.key)}"><td style="white-space:nowrap">${fmtDate(a.date)}</td><td style="white-space:nowrap"><b>${esc(a.po)}</b></td><td>${grs.length ? grs.map(g => `<div style="white-space:nowrap">${esc(g)}</div>`).join("") : '<span class="muted">—</span>'}</td><td>${esc(a.branch)}</td><td>${esc(bFull(a.batch) || "—")}</td><td>${esc(a.who)}</td><td class="n">${a.items}</td><td class="n">${fmt(a.amt)}</td><td>${stOf(a)}</td><td><span class="btn sm">Lihat item</span></td></tr>`; }).join("")}<tr class="tot"><td colspan="6">Total ${list0.length} PO</td><td class="n">${rows.length}</td><td class="n">${fmt(total)}</td><td colspan="2"></td></tr></tbody></table></div>${pr.pager}`;
    return;
  }
  if (d.view === "rekap") {
    const m = new Map();
    rows.forEach(r => { const k = (r.i.desc || "") + "|" + (r.i.uom || ""); const a = m.get(k) || { name: r.i.desc, kat: r.i.kategori || "", uom: r.i.uom || "", cc: r.i.cat || "", qty: 0, amt: 0, pos: new Set(), sup: new Set(), br: new Set() }; a.qty += num(r.i.qty); a.amt += num(r.i.amount); a.pos.add(r.b.no); a.sup.add(r.who); a.br.add(r.b.branch || "—"); m.set(k, a); });
    const list0 = [...m.values()].sort((a, b) => b.amt - a.amt), pr = pgRows("dtr_" + S.kind, JSON.stringify([d, S.branch, S.byear.dtBatch]), list0), list = pr.rows;
    el.innerHTML = `<div class="tw"><table><thead><tr><th>Item Name</th><th>Kategori</th><th>Cost center</th><th class="n">Total qty</th><th>UOM</th><th class="n">Harga rata-rata (Rp)</th><th class="n">Jumlah (Rp)</th><th class="n">PO</th><th>Branch</th><th>Supplier</th></tr></thead><tbody>${list.map(a => `<tr><td><b>${esc(a.name)}</b></td><td>${esc(a.kat)}</td><td>${esc(a.cc)}</td><td class="n">${fmtQty(a.qty)}</td><td>${esc(a.uom)}</td><td class="n">${fmt(a.qty ? a.amt / a.qty : 0)}</td><td class="n">${fmt(a.amt)}</td><td class="n">${a.pos.size}</td><td>${esc([...a.br].join(", "))}</td><td>${esc([...a.sup].join(", "))}</td></tr>`).join("")}<tr class="tot"><td colspan="6">Total ${list0.length} item</td><td class="n">${fmt(total)}</td><td class="n">${pos}</td><td colspan="2"></td></tr></tbody></table></div>${pr.pager}`;
    return;
  }
  const pr = pgRows("dti_" + S.kind, JSON.stringify([d, S.branch, S.byear.dtBatch]), rows);
  el.innerHTML = `<div class="tw"><table><thead><tr><th>Tanggal</th><th>Branch</th><th>Batch</th><th>No PO</th><th>No GR</th><th>Status bayar</th><th>Jenis pembayaran</th>${isBulk() ? "<th>Tipe order</th>" : ""}<th>Supplier</th><th>Kategori</th><th>Item Name</th><th class="n">Qty</th><th>UOM</th><th class="n">Harga (Rp)</th><th class="n">Jumlah (Rp)</th><th>Cost center</th></tr></thead><tbody>${pr.rows.map(r => `<tr class="click" data-txn="${r.b.id}"><td style="white-space:nowrap">${fmtDate(r.b.date)}</td><td>${esc(r.b.branch || "—")}</td><td>${esc(bFull(r.b.batch) || "—")}</td><td style="white-space:nowrap">${esc(r.b.whPo || r.b.no)}</td><td style="white-space:nowrap">${esc(grNo(r.b))}</td><td>${statusPill(r.b)}</td><td>${esc(r.b.payType || "Full Payment")}</td>${isBulk() ? `<td>${esc(r.b.orderType || "Bahan Baku")}</td>` : ""}<td>${esc(r.who)}</td><td>${esc(r.i.kategori || "—")}</td><td><b>${esc(r.i.desc)}</b>${r.i.sku ? `<div class="hint">${esc(r.i.sku)}</div>` : ""}</td><td class="n">${fmtQty(r.i.qty)}${buyHint(r.i)}</td><td>${esc(r.i.uom || "")}</td><td class="n">${fmt(r.i.price)}</td><td class="n">${fmt(r.i.amount)}</td><td>${esc(r.i.cat || "")}</td></tr>`).join("")}<tr class="tot"><td colspan="${isBulk() ? 14 : 13}">Total ${rows.length} item dari ${pos} PO</td><td class="n">${fmt(total)}</td><td></td></tr></tbody></table></div>${pr.pager}`;
}
const poNo = t => (t && (t.whPo || (t.whGr ? "" : t.no))) || "—";   // kode PO (PO…), bukan kode GR (PB…)
const isBypass = gr => /^BYPASS-/.test(gr || "");   // GR bypass: PO Advance / Petty Cash / Marketplace dianggap datang di tanggal PO
const grNo = t => (t && t.whGr) ? (isBypass(t.whGr) ? "Bypass GR" : t.whGr) : "—";
const poKey = b => b.whPo ? "wh:" + b.whPo : "id:" + b.id;
// Purchase Detail › Per No PO: klik = semua item PO beserta No GR & fotonya
async function openPoDetail(key) {
  const bills = TX().filter(b => b.type === "bill" && poKey(b) === key).sort((a, z) => (a.whGr || a.no).localeCompare(z.whGr || z.no));
  if (!bills.length) return;
  const b0 = bills[0], po = b0.whPo || b0.no, grs = bills.map(b => b.whGr).filter(Boolean);
  const draw = PH => {
    const total = bills.reduce((s, b) => s + num(b.total), 0);
    let h = `<div class="dl"><div><span>No PO</span><b>${esc(po)}</b></div><div><span>No GR</span>${grs.length ? esc(grs.join(", ")) : "—"}</div><div><span>Branch</span>${esc(b0.branch || "—")}</div><div><span>Batch</span>${esc(bFull(b0.batch) || "—")}</div><div><span>Supplier</span>${esc(who_(b0))}</div><div><span>Order</span>${kindOf(b0) === "bulk" ? "Bulk · " + esc(b0.orderType || "Bahan Baku") : "Regular"}</div><div><span>Total</span><b>${rp(total)}</b></div></div>`;
    h += `<div class="tw"><table><thead><tr><th>No GR</th><th>Tgl kedatangan</th><th>Item Name</th><th class="n">Qty</th><th>UOM</th><th class="n">Harga (Rp)</th><th class="n">Jumlah (Rp)</th><th>Foto item</th><th>Status bayar</th></tr></thead><tbody>`;
    bills.forEach(b => { const p = (PH && PH[b.whGr]) || {}, its = b.items || [];
      its.forEach((i, ix) => { const imgs = (p.items || {})[String(i.desc || "").trim().toLowerCase()] || [];
        h += `<tr${ix === 0 ? ' class="grp-first"' : ""}>${ix === 0 ? `<td rowspan="${its.length}" style="white-space:nowrap;vertical-align:top"><b>${esc(b.whGr ? grNo(b) : b.no)}</b>${p.invoice ? `<div><a href="${esc(p.invoice)}" target="_blank" rel="noopener" class="ph-link">🧾 Invoice</a></div>` : ""}</td><td rowspan="${its.length}" style="white-space:nowrap;vertical-align:top">${b.arrival ? fmtDate(b.arrival) : "—"}</td>` : ""}
          <td><b>${esc(i.desc)}</b>${i.kategori ? `<div class="hint">${esc(i.kategori)}</div>` : ""}</td><td class="n">${fmtQty(i.qty)}</td><td>${esc(i.uom || "")}</td><td class="n">${fmt(i.price)}</td><td class="n">${fmt(i.amount)}</td>
          <td>${PH ? grItemPhotos(imgs) || '<span class="muted">—</span>' : '<span class="muted">memuat…</span>'}</td>${ix === 0 ? `<td rowspan="${its.length}" style="vertical-align:top">${statusPill(b)}<div><button class="btn sm" data-txn="${b.id}" style="margin-top:4px">Detail</button></div></td>` : ""}</tr>`; }); });
    h += `<tr class="tot"><td colspan="6">Total ${bills.reduce((s, b) => s + (b.items || []).length, 0)} item dari ${bills.length} GR</td><td class="n">${fmt(total)}</td><td colspan="2"></td></tr></tbody></table></div>`;
    if (b0.whPo) h += `<div class="formfoot"><span class="sum"></span><button class="btn" data-whpo="${esc(b0.whPo)}">Buka PO Warehouse</button></div>`;
    return h;
  };
  F = null; openModal("Purchase · PO " + po, draw(null));
  let PH = {};
  try { if (grs.length && S.db.grPhotos) PH = await S.db.grPhotos(grs); } catch { }
  if (!$("#modal").hidden && $("#mTitle").textContent === "Purchase · PO " + po) $("#mBody").innerHTML = draw(PH || {});
}
document.addEventListener("click", e => { const el = e.target.closest && e.target.closest("[data-dtpo]"); if (!el || e.target.closest("[data-txn]")) return; openPoDetail(el.dataset.dtpo); });
// Regular Order › Dashboard: tab Ringkasan + Cost Recap
function vDashTabs(recapTab) {
  const showD = isAdmin() || (S.roles[S.me.role]?.perms?.dashboard || "none") !== "none", showR = canView("recap");
  const tabs = showD && showR ? `<section class="panel"><div class="tabs"><button data-dtab="sum" class="${recapTab ? "" : "on"}">Ringkasan</button><button data-dtab="recap" class="${recapTab ? "on" : ""}">Cost Recap</button></div></section>` : "";
  return tabs + (recapTab ? vRecap() : vDashboard());
}
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-rcfin]"); if (!b) return; S.rcFinOpen = !S.rcFinOpen; render(); });
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-dtab]"); if (!b) return; S.dTab = b.dataset.dtab; render(); });
// Nilai PO (semua PO approved): Total = Paid + Unpaid + Reject + Selisih Invoice
S.pmon = {};
function poMoneyPanel(kind, from, to, batch) {
  if (batch) { from = "2026-11-01"; to = null; }   // filter batch: semua PO untuk batch tujuan itu, apa pun tanggal PO-nya
  const key = [kind, from, to || "", S.branch, batch || ""].join("|");
  if (!S.pmon[key] && S.db && S.db.poMoney) { S.pmon[key] = { loading: true }; S.db.poMoney(from, to, S.branch, kind, batch).then(d => { S.pmon[key] = { data: d }; render(); }).catch(e => { S.pmon[key] = { err: e.message || String(e) }; render(); }); }
  const c = S.pmon[key] || {}, M = (c.data && c.data.tot) || {};
  if (!c.data) return `<section class="panel"><div class="empty">${c.err ? esc(c.err) : "Memuat nilai PO…"}</div></section>`;
  S.pmCtx = { from, to, branch: S.branch, kind, batch };
  const ck = (html, b) => html.replace('<div class="kpi ', `<div role="button" tabindex="0" title="Klik untuk rincian per PO" data-pmb="${b}" class="kpi click `);
  const tot = num(M.total), p = v => tot ? " · " + (num(v) / tot * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "%" : "";
  return `<section class="panel"><header><h2>By PO · Nilai PO ${kind === "bulk" ? "Bulk" : "Regular"}</h2><span class="hint">${fmt(M.po || 0)} PO approved${batch ? " untuk batch " + esc(bFull(batch)) : " dengan tanggal PO " + fmtDate(from) + (to ? " s/d " + fmtDate(to) : " dst.")}${S.branch ? " · " + esc(S.branch) : ""}</span></header>
    <div class="body"><div class="kpis" style="grid-template-columns:repeat(5,minmax(0,1fr))">
      ${ck(kpiCard("", "Total nilai PO", rp(tot), fmt(M.items || 0) + " item", "buy"), "total")}${ck(kpiCard("good", "Paid", rp(M.paid), "" + p(M.paid), "ok"), "paid")}
      ${ck(kpiCard("warn", "Unpaid", rp(M.unpaid), "" + p(M.unpaid), "wait"), "unpaid")}${ck(kpiCard("bad", "Reject", rp(M.reject), "" + p(M.reject), "late"), "reject")}
      ${ck(kpiCard("", "Selisih invoice", rp(M.selisih), "", "coin"), "selisih")}</div></div></section>`;
}
// kartu By GR: klik -> rincian per GR (dihitung di browser dari data Purchase)
const grCk = (html, b) => html.replace('<div class="kpi ', `<div role="button" tabindex="0" title="Klik untuk rincian per GR" data-grb="${b}" class="kpi click `);
const GR_LABEL = { total: "Total pembelian", paid: "Sudah dibayar", unpaid: "Belum dibayar", selisih: "Selisih invoice" };
function grOpen(bucket, q = "") {
  const g = S.grDash; if (!g) return;
  S.grList = { bucket };
  const all = (g.rows[bucket] || []).slice().sort((a, b) => (b[0].date || "").localeCompare(a[0].date || "")), ql = q.toLowerCase();
  const rows = ql ? all.filter(([x]) => [x.whPo, x.whGr, x.no, x.branch, who_(x)].join(" ").toLowerCase().includes(ql)) : all;
  const sum = rows.reduce((s, r) => s + r[1], 0), shown = rows.slice(0, 300);
  const body = `<div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:10px"><span class="hint">${fmt(rows.length)} GR · ${rp(sum)} · ${esc(g.scopeLbl)}${S.branch ? " · " + esc(S.branch) : ""}</span>
      <span style="flex:1"></span><input type="search" id="grQ" placeholder="Cari No PO / No GR / supplier" value="${esc(q)}" style="max-width:260px"></div>
    ${shown.length ? `<div class="tw"><table><thead><tr><th>Tgl datang</th><th>No PO</th><th>No GR</th><th>Branch</th><th>Batch</th><th>Supplier</th><th class="n">Nilai GR (Rp)</th>${bucket !== "total" ? `<th class="n">${GR_LABEL[bucket]} (Rp)</th>` : ""}</tr></thead><tbody>
      ${shown.map(([x, v]) => `<tr class="click" ${x.whPo ? `data-pmpo="${esc(x.whPo)}" role="button" tabindex="0" title="Buka PO"` : ""}><td>${fmtDate(x.date)}</td><td style="white-space:nowrap">${esc(poNo(x))}</td><td style="white-space:nowrap">${esc(grNo(x))}</td><td>${esc(x.branch || "—")}</td><td>${esc(bFull(x.batch) || x.batch || "—")}</td><td>${esc(who_(x))}</td><td class="n">${fmt(round(num(x.total)))}</td>${bucket !== "total" ? `<td class="n"><b>${fmt(round(v))}</b></td>` : ""}</tr>`).join("")}</tbody></table></div>
      ${rows.length > shown.length ? `<p class="hint keep">Menampilkan 300 dari ${fmt(rows.length)} GR; pakai kotak cari untuk mempersempit.</p>` : ""}` : '<div class="empty">Tidak ada GR.</div>'}`;
  if (!$("#grQ")) openModal(GR_LABEL[bucket] + " · rincian per GR", body); else { $("#mBody").innerHTML = body; const i = $("#grQ"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
document.addEventListener("click", e => { const c = e.target.closest && e.target.closest("[data-grb]"); if (c) grOpen(c.dataset.grb); });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches && e.target.matches("[data-grb]")) e.target.click(); });
document.addEventListener("input", e => { if (e.target.id !== "grQ" || !S.grList) return; clearTimeout(S.grT); const v = e.target.value; S.grT = setTimeout(() => grOpen(S.grList.bucket, v), 250); });
// rincian per PO saat kartu nilai PO diklik
const PM_LABEL = { total: "Total nilai PO", paid: "Paid", unpaid: "Unpaid", reject: "Reject", selisih: "Selisih invoice" };
async function pmOpen(bucket, ctx, page = 1, q = "") {
  S.pmList = { bucket, ctx, page, q };
  openModal(PM_LABEL[bucket] + " · rincian per PO", '<div class="empty">Memuat…</div>');
  let d; try { d = await S.db.poMoneyList({ bucket, ...ctx, q, limit: 50, offset: (page - 1) * 50 }); } catch (e) { $("#mBody").innerHTML = `<div class="banner">${esc(e.message || e)}</div>`; return; }
  if (!S.pmList || S.pmList.bucket !== bucket || S.pmList.page !== page) return;
  const pages = Math.max(1, Math.ceil(d.total / 50));
  $("#mBody").innerHTML = `<div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:10px"><span class="hint">${fmt(d.total)} PO · ${rp(d.sum)}${ctx.branch ? " · " + esc(ctx.branch) : ""}${ctx.kind ? " · " + (ctx.kind === "bulk" ? "Bulk" : "Regular") : ""} · ${ctx.batch ? "batch " + esc(bFull(ctx.batch)) : "PO " + fmtDate(ctx.from) + (ctx.to ? " s/d " + fmtDate(ctx.to) : "")}</span>
      <span style="flex:1"></span><input type="search" id="pmQ" placeholder="Cari No PO" value="${esc(q)}" style="max-width:220px"></div>
    ${d.rows.length ? `<div class="tw"><table><thead><tr><th>No PO</th><th>Tanggal PO</th><th>Branch</th><th>Supplier</th><th class="n">Nilai PO (Rp)</th><th class="n">${PM_LABEL[bucket]} (Rp)</th><th>Item</th></tr></thead><tbody>
      ${d.rows.map(r => `<tr class="click" data-pmpo="${esc(r.no_po)}" tabindex="0"><td style="white-space:nowrap"><b>${esc(r.no_po)}</b></td><td>${fmtDate(r.po_date)}</td><td>${esc(r.branch)}</td><td>${esc(r.supplier || "—")}</td>
        <td class="n">${fmt(r.po_val)}</td><td class="n"><b>${fmt(r.amt)}</b></td><td>${bucket === "total" ? fmt(r.items) + " item" : fmt(r.hit) + " dari " + fmt(r.items) + ' item<div class="hint">' + esc(r.item_list || "") + "</div>"}</td></tr>`).join("")}
      </tbody></table></div>` : '<div class="empty">Tidak ada PO.</div>'}
    ${pages > 1 ? `<div class="row" style="justify-content:flex-end;gap:8px;margin-top:8px"><button class="btn sm" data-pmpg="${page - 1}" ${page <= 1 ? "disabled" : ""}>‹ Sebelumnya</button><span class="hint">Halaman ${page} / ${pages}</span><button class="btn sm" data-pmpg="${page + 1}" ${page >= pages ? "disabled" : ""}>Berikutnya ›</button></div>` : ""}
    <p class="hint" style="margin-top:8px">Klik baris untuk membuka PO.</p>`;
}
document.addEventListener("click", e => {
  const c = e.target.closest && e.target.closest("[data-pmb],[data-pmpo],[data-pmpg]"); if (!c) return;
  if (c.dataset.pmb) return pmOpen(c.dataset.pmb, c.dataset.pmctx === "home" ? S.hmCtx : S.pmCtx);
  if (c.dataset.pmpg) return pmOpen(S.pmList.bucket, S.pmList.ctx, +c.dataset.pmpg, S.pmList.q);
  if (c.dataset.pmpo) { closeModal(); return whOpen(c.dataset.pmpo, canView("pembayaran") || canView("b_pembayaran") ? "payment" : "view"); }
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches && e.target.matches("[data-pmb],[data-pmpo]")) e.target.click(); });
document.addEventListener("input", e => { if (e.target.id !== "pmQ" || !S.pmList) return; clearTimeout(S.pmT); const v = e.target.value; S.pmT = setTimeout(() => pmOpen(S.pmList.bucket, S.pmList.ctx, 1, v), 350); });
// data PO segar setiap pembayaran / keputusan berubah
window.addEventListener("hashchange", () => { S.pmon = {}; if (S.hmon) S.hmon.key = ""; });
function vDashboard() {
  const scope = S.dScope || "period"; const [f, t] = monthRange(period());
  const fBatch = S.dBatch || "", fCC = S.dCC || "", fOT = isBulk() ? S.dOT || "" : "";
  // filter batch: semua barang datang untuk batch itu, apa pun tanggalnya (sama dengan By PO)
  const inScope = x => scope === "all" || !!fBatch || (x.date >= f && x.date <= t);
  // porsi PO yang masuk filter cost center (PO bisa berisi COGS dan Supplies sekaligus)
  const share = x => { if (!fCC) return 1; const tot = num(x.total); if (!tot) return 0; const a = (x.items || []).filter(i => (i.cat || "") === fCC).reduce((s, i) => s + num(i.amount), 0); return a / tot; };
  const ccAmt = (x, cc) => (x.items || []).filter(i => (i.cat || "") === cc).reduce((s, i) => s + num(i.amount), 0);
  const allBills = TX().filter(x => x.type === "bill" && bMatch(x.batch, fBatch, S.byear.dBatch) && (!fOT || (x.orderType || "Bahan Baku") === fOT) && share(x) > 0);
  const bills = allBills.filter(inScope);
  const paidOf = x => round(x.paidDirect ? num(x.total) : paidFor(x.id));   // nominal yang benar-benar dibayar
  const agg = (keyFn, none) => {
    const m = new Map();
    bills.forEach(b => { const r = share(b), k = keyFn(b) || none; const a = m.get(k) || { key: k, po: 0, beli: 0, bayar: 0, pending: 0, late: 0, branches: new Set() }; a.po++; a.beli += num(b.total) * r; a.bayar += paidOf(b) * r; a.pending += outstanding(b) * r; if (outstanding(b) > 0 && b.due && b.due < todayStr()) a.late += outstanding(b) * r; a.branches.add(b.branch || "—"); m.set(k, a); });
    return [...m.values()];
  };
  const byBranch = agg(b => b.branch, "(tanpa branch)").sort((a, b) => b.beli - a.beli);
  const byBatch = agg(b => b.batch, "(tanpa batch)").sort((a, b) => batchNo(b.key) - batchNo(a.key) || b.key.localeCompare(a.key)).map(a => Object.assign(a, { label: bFull(a.key) || a.key }));
  // per cost center: pecah setiap PO menurut item
  const ccMap = new Map();
  bills.forEach(b => { const tot = num(b.total) || 1; ccList().map(c => c.key).filter(cc => !fCC || cc === fCC).forEach(cc => { const amt = ccAmt(b, cc); if (!amt) return; const r = amt / tot; const a = ccMap.get(cc) || { key: cc, po: 0, beli: 0, bayar: 0, pending: 0, late: 0, branches: new Set() }; a.po++; a.beli += amt; a.bayar += paidOf(b) * r; a.pending += outstanding(b) * r; if (outstanding(b) > 0 && b.due && b.due < todayStr()) a.late += outstanding(b) * r; a.branches.add(b.branch || "—"); ccMap.set(cc, a); }); });
  const byCC = [...ccMap.values()];
  // Bulk: rekap per tipe order
  const byOT = isBulk() ? agg(b => b.orderType || "Bahan Baku", "Bahan Baku").sort((a, b) => ORDER_TYPES.indexOf(a.key) - ORDER_TYPES.indexOf(b.key)) : [];
  const partial = bills.filter(x => !isPaid(x) && paidFor(x.id) > 0);
  const tot = byBranch.reduce((s, a) => ({ po: s.po + a.po, beli: s.beli + a.beli, bayar: s.bayar + a.bayar, pending: s.pending + a.pending, late: s.late + a.late }), { po: 0, beli: 0, bayar: 0, pending: 0, late: 0 });
  const pendingAll = bills.filter(x => outstanding(x) > 0).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const pend = x => outstanding(x) * share(x);
  const pendTotal = pendingAll.reduce((s, x) => s + pend(x), 0);
  const pendPg = pgRows("dash_" + S.kind, [S.branch, fBatch, S.byear.dBatch, fCC, fOT].join("|"), pendingAll);
  // selisih nominal yang benar-benar dibayar Finance vs nilai PO (revisi harga supplier)
  const paidBills = bills.filter(isPaid), realPaid = paidBills.reduce((s, x) => s + (x.paidDirect ? num(x.total) : paidFor(x.id)) * share(x), 0);
  // nilai yang ditagihkan: nilai GR dikurangi item yang di-reject Finance (bill_amount); selisih = ditagihkan − dibayar
  const billBase = x => x.bill != null ? num(x.bill) : num(x.total);
  const payDiff = paidBills.reduce((s, x) => s + billBase(x) * share(x), 0) - realPaid;   // sama dengan Selisih invoice By PO: nilai item lunas − dibayar
  const scopeLbl = scope === "all" ? "semua periode" : fBatch ? "batch " + bFull(fBatch) : monthLabel(period());
  // rincian saat kartu By GR diklik
  S.grDash = { scopeLbl, rows: { total: bills.map(x => [x, num(x.total) * share(x)]), paid: bills.filter(x => paidOf(x) > 0).map(x => [x, paidOf(x) * share(x)]),
    unpaid: pendingAll.map(x => [x, pend(x)]), selisih: paidBills.map(x => [x, (billBase(x) - (x.paidDirect ? num(x.total) : paidFor(x.id))) * share(x)]).filter(r => round(r[1])) } };
  const batches = [...new Set(TX().filter(x => x.type === "bill").map(x => x.batch).filter(Boolean))].sort((a, b) => b.localeCompare(a, "id", { numeric: true }));
  const filtLbl = [S.branch || "semua branch", fBatch ? "batch " + bFull(fBatch) : S.byear.dBatch ? "tahun " + S.byear.dBatch : "semua batch", ...(isBulk() ? [fOT ? "tipe " + fOT : "semua tipe order"] : []), fCC ? "cost center " + fCC : "semua cost center", scopeLbl].join(" · ");
  const kpi = kpiCard;
  const sumTable = (rows, first, showBranches, totals) => rows.length ? `<div class="tw"><table><thead><tr><th>${first}</th>${showBranches ? "<th>Branch</th>" : ""}<th class="n">PO</th><th class="n">Pembelian (Rp)</th><th class="n">Dibayar (Rp)</th><th class="n">Pending (Rp)</th><th>Progres bayar</th></tr></thead><tbody>${rows.map(a => { const pct = a.beli ? Math.round(a.bayar / a.beli * 100) : 0; return `<tr><td><b>${esc(a.label || a.key)}</b></td>${showBranches ? `<td>${esc([...a.branches].join(", "))}</td>` : ""}<td class="n">${a.po}</td><td class="n">${fmt(a.beli)}</td><td class="n">${fmt(a.bayar)}</td><td class="n">${round(a.pending) ? fmt(a.pending) : "—"}${round(a.late) ? `<div class="err" style="font-size:12px">${fmt(a.late)} lewat tempo</div>` : ""}</td><td style="min-width:140px"><div class="bar"><i style="width:${pct}%"></i></div><small class="muted">${pct}% dibayar</small></td></tr>`; }).join("")}${totals ? `<tr class="tot"><td>Total</td>${showBranches ? "<td></td>" : ""}<td class="n">${tot.po}</td><td class="n">${fmt(tot.beli)}</td><td class="n">${fmt(tot.bayar)}</td><td class="n">${fmt(tot.pending)}</td><td></td></tr>` : ""}</tbody></table></div>` : `<div class="empty">Tidak ada pembelian untuk filter ini.</div>`;
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  return `<section class="panel"><div class="body row" style="gap:14px">
      <span class="row" style="gap:6px"><label for="dBranch2" class="muted">Branch</label><select id="dBranch2">${branchOptsHtml(S.branch, "Semua branch")}</select></span>
      <span class="row" style="gap:6px">${batchPicker("dBatch", fBatch, { all: true })}</span>
      ${isBulk() ? `<span class="row" style="gap:6px"><label for="dOT" class="muted">Tipe order</label><select id="dOT">${opt("", "All", fOT)}${ORDER_TYPES.map(k => opt(k, k, fOT)).join("")}</select></span>` : ""}
      <span class="row" style="gap:6px"><label for="dCC" class="muted">Cost center</label><select id="dCC">${opt("", "Semua cost center", fCC)}${ccList().map(c => opt(c.key, c.label, fCC)).join("")}</select></span>
      <span class="row" style="gap:6px"><label for="dScope" class="muted">Cakupan</label><select id="dScope">${opt("period", "Periode terpilih (" + monthLabel(period()) + ")", scope)}${opt("all", "Semua periode", scope)}</select></span>
      ${(seesAll() && S.branch) || fBatch || S.byear.dBatch || fCC || fOT || scope !== "period" ? '<button class="btn sm" id="dReset">Reset filter</button>' : ""}
    </div><div class="body hint" style="padding-top:0">Menampilkan: ${esc(filtLbl)}. By PO = semua PO berdasarkan tanggal PO (termasuk barang yang belum datang); By GR = hanya barang yang sudah datang, berdasarkan tanggal kedatangan.${fCC ? " Dengan filter cost center, nilai PO campuran dihitung sesuai porsi item " + esc(fCC) + "-nya." : ""}</div></section>${poMoneyPanel(isBulk() ? "bulk" : "single", scope === "all" ? "2026-11-01" : (f < "2026-11-01" ? "2026-11-01" : f), scope === "all" ? null : t, fBatch)}
  <section class="panel"><header><h2>By GR · Pembelian ${isBulk() ? "Bulk" : "Regular"}</h2><span class="hint">${fmt(tot.po)} PO · ${esc(scopeLbl)}${S.branch ? " · " + esc(S.branch) : ""}</span></header>
    <div class="body"><div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    ${grCk(kpi("", "Total pembelian", rp(tot.beli), tot.po + " PO · " + esc(scopeLbl), "buy"), "total")}
    ${grCk(kpi("good", "Sudah dibayar", rp(tot.bayar), tot.beli ? Math.round(tot.bayar / tot.beli * 100) + "% dari pembelian" : "—", "ok"), "paid")}
    ${grCk(kpi(round(pendTotal) ? "warn" : "good", "Belum dibayar", rp(pendTotal), pendingAll.length + " PO menunggu Finance", "wait"), "unpaid")}
    ${isBulk() ? kpi(partial.length ? "warn" : "good", "Sedang dicicil", rp(partial.reduce((s, x) => s + outstanding(x), 0)), partial.length ? "Sisa dari " + partial.length + " PO yang sudah dibayar sebagian" : "Tidak ada PO yang dicicil", "late")
      : grCk(kpi(round(payDiff) ? "warn" : "good", "Selisih invoice", rp(payDiff), paidBills.length ? "nilai GR lunas (tanpa item reject) − dibayar · " + paidBills.length + " PO lunas" : "Belum ada PO lunas", "coin"), "selisih")}
    </div></div></section>
  ${dashCharts(bills, byBranch, byBatch, tot, scope, share, fBatch)}
  <section class="panel"><header><h2>Belum dibayar</h2><span class="hint">Urut tanggal PO terlama</span></header>
    ${pendingAll.length ? `<div class="tw"><table><thead><tr><th>Tanggal PO</th><th>Status</th><th>Branch</th><th>Batch</th><th>No PO</th><th>No GR</th><th>Supplier</th><th>Jenis pembayaran</th><th>${isBulk() ? "Tipe order" : "Cost center"}</th><th class="n">Total PO (Rp)</th>${isBulk() ? '<th class="n">Dibayar (Rp)</th>' : ""}<th class="n">Sisa${fCC ? " porsi " + esc(fCC) : ""} (Rp)</th><th></th></tr></thead><tbody>${pendPg.rows.map(x => `<tr class="click" data-txn="${x.id}"><td>${fmtDate(x.date)}</td><td>${statusPill(x)}</td><td>${esc(x.branch || "—")}</td><td>${esc(bFull(x.batch) || "—")}</td><td style="white-space:nowrap">${esc(poNo(x))}</td><td style="white-space:nowrap">${esc(grNo(x))}</td><td>${esc(who_(x))}</td><td>${esc(x.payType || "Full Payment")}</td><td>${esc(isBulk() ? x.orderType || "Bahan Baku" : [...new Set((x.items || []).map(i => i.cat).filter(Boolean))].join(", ") || "—")}</td><td class="n">${fmt(x.total)}</td>${isBulk() ? `<td class="n">${paidFor(x.id) ? fmt(paidFor(x.id)) : "—"}</td>` : ""}<td class="n"><b>${fmt(pend(x))}</b>${fCC && share(x) < 1 ? `<div class="muted" style="font-size:12px">sisa PO ${fmt(outstanding(x))}</div>` : ""}</td><td>${canPayPO(x) ? `<button class="btn sm pri" data-pay="${x.id}">${x.whGr ? "Buka di Payment" : "Bayar"}</button>` : ""}</td></tr>`).join("")}<tr class="tot"><td colspan="${isBulk() ? 11 : 10}">Total belum dibayar (${pendingAll.length} PO)</td><td class="n">${fmt(pendTotal)}</td><td></td></tr></tbody></table></div>${pendPg.pager}` : '<div class="empty">Tidak ada pending pembayaran untuk filter ini.</div>'}
  </section>
  <section class="panel"><header><h2>Per branch</h2></header>${sumTable(byBranch, "Branch", false, true)}</section>
  <section class="panel"><header><h2>Per batch</h2></header>${sumTable(byBatch, "Batch", true, true)}</section>
  ${isBulk() ? `<section class="panel"><header><h2>Per tipe order</h2></header>${sumTable(byOT, "Tipe order", true, false)}</section>` : ""}
  <section class="panel"><header><h2>Per cost center</h2></header>${sumTable(byCC, "Cost center", true, false)}</section>`;
}
/* ---------- Main Dashboard: ringkasan Regular Order + Bulk Order ---------- */
function vHome() {
  const scope = S.hScope || "period"; const [f, t] = monthRange(period());
  const inScope = x => scope === "all" || (x.date >= f && x.date <= t);
  const allBills = S.txns.filter(x => x.type === "bill" && (!S.branch || x.branch === S.branch));
  const bills = allBills.filter(inScope);
  const paid = x => round(num(x.total) - outstanding(x)), paidTo = x => round(paidFor(x.id) || (x.paidDirect ? num(x.total) : 0));
  const sum = (l, fn) => l.reduce((s, x) => s + fn(x), 0);
  const groups = [
    { key: "single", label: "Regular Order", href: "#dashboard", list: bills.filter(x => kindOf(x) === "single") },
    { key: "bulk", label: "Bulk Order", href: "#b_dashboard", list: bills.filter(x => kindOf(x) === "bulk") },
    ...ORDER_TYPES.map(k => ({ key: "bulk-" + k, label: k, sub: true, list: bills.filter(x => kindOf(x) === "bulk" && (x.orderType || "Bahan Baku") === k) }))
  ];
  const pendAll = allBills.filter(x => outstanding(x) > 0).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const tot = { beli: sum(bills, x => num(x.total)), bayar: sum(bills, paid), po: bills.length };
  const pendTot = sum(pendAll, outstanding), pendReg = pendAll.filter(x => kindOf(x) === "single"), pendBulk = pendAll.filter(x => kindOf(x) === "bulk");
  const payIn = S.txns.filter(x => x.type === "billpay" && (!S.branch || x.branch === S.branch) && (scope === "all" || (x.date >= f && x.date <= t)));
  const scopeLbl = scope === "all" ? "semua periode" : monthLabel(period());
  const bar = (a, b) => { const pct = b ? Math.round(a / b * 100) : 0; return `<div class="bar"><i style="width:${pct}%"></i></div><small class="muted">${pct}% dibayar</small>`; };
  const brMap = new Map();
  bills.forEach(x => { const k = x.branch || "—"; const a = brMap.get(k) || { reg: 0, bulk: 0, bayar: 0, sisa: 0 }; a[kindOf(x) === "bulk" ? "bulk" : "reg"] += num(x.total); a.bayar += paid(x); a.sisa += outstanding(x); brMap.set(k, a); });
  const brRows = [...brMap.entries()].sort((a, b) => (b[1].reg + b[1].bulk) - (a[1].reg + a[1].bulk));
  const pendPg = pgRows("home_pend", [S.branch].join("|"), pendAll);
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  const orderLink = (k, label) => canView(k === "bulk" ? "b_dashboard" : "dashboard") ? `<a href="${k === "bulk" ? "#b_dashboard" : "#dashboard"}">${esc(label)}</a>` : esc(label);
  return `<section class="panel"><div class="body row" style="gap:14px">
      <span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${branchOptsHtml(S.branch, "Semua branch")}</select></span>
      <span class="row" style="gap:6px"><label for="hScope" class="muted">Cakupan</label><select id="hScope">${opt("period", "Periode terpilih (" + monthLabel(period()) + ")", scope)}${opt("all", "Semua periode", scope)}</select></span>
      <span class="hint">Ringkasan Regular Order dan Bulk Order · ${esc(S.branch || "semua branch")} · ${esc(scopeLbl)}. Belum dibayar dihitung dari semua PO yang belum lunas.</span>
    </div></section>
  <section class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    ${kpiCard("", "Total pembelian", rp(tot.beli), tot.po + " PO · " + esc(scopeLbl), "buy")}
    ${kpiCard("good", "Sudah dibayar", rp(tot.bayar), tot.beli ? Math.round(tot.bayar / tot.beli * 100) + "% dari pembelian" : "—", "ok")}
    ${kpiCard(round(pendTot) ? "warn" : "good", "Belum dibayar", rp(pendTot), pendAll.length + " PO · Regular " + rp(sum(pendReg, outstanding)) + " · Bulk " + rp(sum(pendBulk, outstanding)), "wait")}
    ${kpiCard("", "Pembayaran Finance", rp(sum(payIn, x => num(x.total))), payIn.length + " pembayaran · " + esc(scopeLbl), "coin")}
  </section>
  <section class="panel"><header><h2>Regular Order vs Bulk Order</h2><span class="hint">${esc(scopeLbl)}</span></header>
    <div class="tw"><table><thead><tr><th>Order</th><th class="n">PO</th><th class="n">Pembelian (Rp)</th><th class="n">Dibayar (Rp)</th><th class="n">Sisa (Rp)</th><th>Progres bayar</th></tr></thead><tbody>
      ${groups.map(g => { const b = sum(g.list, x => num(x.total)), p = sum(g.list, paid), s = sum(g.list, outstanding);
        return `<tr${g.sub ? "" : ' class="sec"'}><td style="padding-left:${g.sub ? 28 : 12}px">${g.sub ? esc(g.label) : "<b>" + orderLink(g.key, g.label) + "</b>"}</td><td class="n">${g.list.length}</td><td class="n">${fmt(b)}</td><td class="n">${fmt(p)}</td><td class="n">${round(s) ? fmt(s) : "—"}</td><td style="min-width:140px">${bar(p, b)}</td></tr>`; }).join("")}
      <tr class="tot"><td>Total</td><td class="n">${tot.po}</td><td class="n">${fmt(tot.beli)}</td><td class="n">${fmt(tot.bayar)}</td><td class="n">${fmt(sum(bills, outstanding))}</td><td></td></tr>
    </tbody></table></div></section>
  <section class="panel"><header><h2>Per branch</h2></header>
    ${brRows.length ? `<div class="tw"><table><thead><tr><th>Branch</th><th class="n">Regular (Rp)</th><th class="n">Bulk (Rp)</th><th class="n">Total (Rp)</th><th class="n">Dibayar (Rp)</th><th class="n">Sisa (Rp)</th><th>Progres bayar</th></tr></thead><tbody>${brRows.map(([k, a]) => `<tr><td><b>${esc(k)}</b></td><td class="n">${fmt(a.reg)}</td><td class="n">${fmt(a.bulk)}</td><td class="n">${fmt(a.reg + a.bulk)}</td><td class="n">${fmt(a.bayar)}</td><td class="n">${round(a.sisa) ? fmt(a.sisa) : "—"}</td><td style="min-width:140px">${bar(a.bayar, a.reg + a.bulk)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Belum ada pembelian untuk filter ini.</div>'}</section>
  <section class="panel"><header><h2>Belum dibayar</h2><span class="hint">Regular dan Bulk, urut tanggal PO terlama</span></header>
    ${pendAll.length ? `<div class="tw"><table><thead><tr><th>Tanggal PO</th><th>Order</th><th>Branch</th><th>Batch</th><th>No PO</th><th>No GR</th><th>Supplier</th><th>Jenis pembayaran</th><th class="n">Total PO (Rp)</th><th class="n">Dibayar (Rp)</th><th class="n">Sisa (Rp)</th><th></th></tr></thead><tbody>${pendPg.rows.map(x => `<tr class="click" data-txn="${x.id}"><td>${fmtDate(x.date)}</td><td>${kindOf(x) === "bulk" ? "Bulk · " + esc(x.orderType || "Bahan Baku") : "Regular"}</td><td>${esc(x.branch || "—")}</td><td>${esc(bFull(x.batch) || "—")}</td><td style="white-space:nowrap">${esc(poNo(x))}</td><td style="white-space:nowrap">${esc(grNo(x))}</td><td>${esc(who_(x))}</td><td>${esc(x.payType || "Full Payment")}</td><td class="n">${fmt(x.total)}</td><td class="n">${paidTo(x) ? fmt(paidTo(x)) : "—"}</td><td class="n"><b>${fmt(outstanding(x))}</b></td><td>${canPayPO(x) ? `<button class="btn sm pri" data-pay="${x.id}">${x.whGr ? "Buka di Payment" : "Bayar"}</button>` : ""}</td></tr>`).join("")}<tr class="tot"><td colspan="10">Total belum dibayar (${pendAll.length} PO)</td><td class="n">${fmt(pendTot)}</td><td></td></tr></tbody></table></div>${pendPg.pager}` : '<div class="empty">Tidak ada PO yang belum dibayar.</div>'}</section>`;
}
/* ---------- charts ---------- */
const ICONS = {"buy": "<path d=\"M3 4h2l2.5 11h10L20 7H7\"/><circle cx=\"9\" cy=\"19\" r=\"1.5\"/><circle cx=\"17\" cy=\"19\" r=\"1.5\"/>", "ok": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 12l3 3 5-6\"/>", "wait": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>", "late": "<path d=\"M12 3l9 16H3z\"/><path d=\"M12 10v4M12 17v.5\"/>", "box": "<path d=\"M3 7l9-4 9 4-9 4z\"/><path d=\"M3 7v10l9 4 9-4V7M12 11v10\"/>", "pct": "<path d=\"M19 5L5 19\"/><circle cx=\"7\" cy=\"7\" r=\"2.5\"/><circle cx=\"17\" cy=\"17\" r=\"2.5\"/>", "layers": "<path d=\"M12 3l9 5-9 5-9-5z\"/><path d=\"M3 13l9 5 9-5\"/>", "coin": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v12\"/>"};
// Bulk Order boleh dicicil kapan saja (tidak dibatasi batch); Regular Order hanya PO di batch yang dibuka
// PO Warehouse: dibayar per GR, hanya bila PO WH sudah Closed (semua item punya GR)
const canPayPO = x => !!S.db && !x.rejected && !isPaid(x) && canEditType("billpay", kindOf(x)) && (x.whPo ? !!x.arrival : (kindOf(x) === "bulk" || openBatches().includes(x.batch)));
const kpiCard = (cls, label, val, sub, ic) => `<div class="kpi ${cls}">${ic ? `<span class="ic"><svg viewBox="0 0 24 24">${ICONS[ic]}</svg></span>` : ""}<span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
const shortRp = v => { const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " M" : a >= 1e6 ? (v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt" : a >= 1e3 ? Math.round(v / 1e3) + " rb" : String(Math.round(v)); };
const niceMax = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
const tip = t => `data-tip="${esc(t)}"`;
const yGrid = (W, L, R, T, ph, max, ticks = 4) => Array.from({ length: ticks + 1 }, (_, i) => { const v = max * i / ticks, y = T + ph - ph * i / ticks; return `<line class="gl" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"${i ? ' stroke-dasharray="2 4"' : ""}/><text class="ax" x="${L - 8}" y="${y + 4}" text-anchor="end">${shortRp(v)}</text>`; }).join("");
// tren: area + line, crosshair kolom
function trendChart(pts) {
  const W = 1000, H = 250, L = 56, R = 14, T = 14, B = 28, pw = W - L - R, ph = H - T - B;
  const max = niceMax(Math.max(0, ...pts.map(p => p.v))); const n = pts.length, step = pw / Math.max(1, n - 1);
  const X = i => L + (n === 1 ? pw / 2 : i * step), Y = v => T + ph - ph * v / max;
  const line = pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.v).toFixed(1)).join("");
  const area = line + `L${X(n - 1).toFixed(1)} ${T + ph}L${X(0).toFixed(1)} ${T + ph}Z`;
  const every = Math.ceil(n / 12);
  const xl = pts.map((p, i) => i % every && i !== n - 1 ? "" : `<text class="ax" x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>`).join("");
  const peak = pts.reduce((m, p, i) => p.v > pts[m].v ? i : m, 0);
  const hits = pts.map((p, i) => `<rect class="hit" x="${X(i) - step / 2}" y="${T}" width="${Math.max(step, 6)}" height="${ph}" ${tip(p.tip)}/>`).join("");
  const dots = pts.map((p, i) => p.v > 0 ? `<circle cx="${X(i)}" cy="${Y(p.v)}" r="${i === peak ? 5 : 3}" fill="var(--c-paid)" stroke="var(--surface)" stroke-width="2"/>` : "").join("");
  const peakLbl = pts[peak] && pts[peak].v > 0 ? `<text class="lbl" x="${X(peak)}" y="${Y(pts[peak].v) - 12}" text-anchor="middle">${shortRp(pts[peak].v)}</text>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tren pembelian">
    <defs><linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c-paid)" stop-opacity=".28"/><stop offset="1" stop-color="var(--c-paid)" stop-opacity="0"/></linearGradient></defs>
    ${yGrid(W, L, R, T, ph, max)}<path d="${area}" fill="url(#gArea)"/><path d="${line}" fill="none" stroke="var(--c-paid)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}${peakLbl}${xl}${hits}</svg>`;
}
// kolom bertumpuk: dibayar (bawah) + pending (atas)
function stackCols(rows) {
  const W = 520, H = 270, L = 48, R = 8, T = 22, B = 30, pw = W - L - R, ph = H - T - B;
  const max = niceMax(Math.max(0, ...rows.map(r => r.a + r.b))); const n = rows.length; const slot = pw / n, bw = Math.min(46, slot * .62);
  let g = yGrid(W, L, R, T, ph, max);
  rows.forEach((r, i) => {
    const cx = L + slot * i + slot / 2, x = cx - bw / 2, ha = ph * r.a / max, hb = ph * r.b / max, y0 = T + ph;
    const t = `${r.label}\nTotal ${rp(r.a + r.b)}\nDibayar ${rp(r.a)}\nPending ${rp(r.b)}`;
    if (ha > 0) g += `<path d="${barPath(x, y0 - ha, bw, ha, hb > 1 ? 0 : 4)}" fill="var(--c-paid)" ${tip(t)}/>`;
    if (hb > 0) g += `<path d="${barPath(x, y0 - ha - hb + (ha > 0 ? 0 : 0), bw, Math.max(0, hb - (ha > 0 ? 2 : 0)), 4)}" fill="var(--c-pend)" ${tip(t)}/>`;
    if (r.a + r.b > 0 && n <= 8) g += `<text class="val" x="${cx}" y="${y0 - ha - hb - 6}" text-anchor="middle">${shortRp(r.a + r.b)}</text>`;
    g += `<text class="ax" x="${cx}" y="${H - 9}" text-anchor="middle">${esc(r.label)}</text>`;
    g += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${ph}" ${tip(t)}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Pembelian per batch">${g}</svg>`;
}
// bar dengan ujung atas membulat
function barPath(x, y, w, h, r) { r = Math.min(r, h, w / 2); return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`; }
function hBarPath(x, y, w, h, r) { r = Math.min(r, w, h / 2); return `M${x} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x}Z`; }
// bar horizontal satu warna atau bertumpuk (a dibayar, b pending)
function hBars(rows, opts = {}) {
  const W = opts.W || 520, rowH = 34, L = opts.L || 120, R = 74, H = rows.length * rowH + 6, pw = W - L - R;
  const max = Math.max(1, ...rows.map(r => (r.a || 0) + (r.b || 0)));
  let g = "";
  rows.forEach((r, i) => {
    const y = 4 + i * rowH, bh = 16, by = y + (rowH - bh) / 2 - 2, wa = pw * (r.a || 0) / max, wb = pw * (r.b || 0) / max;
    const t = r.tip || `${r.label}\n${rp((r.a || 0) + (r.b || 0))}`;
    g += `<text class="lbl" x="${L - 10}" y="${by + 12}" text-anchor="end">${esc(r.label.length > 18 ? r.label.slice(0, 17) + "…" : r.label)}</text>`;
    g += `<rect x="${L}" y="${by}" width="${pw}" height="${bh}" rx="4" fill="var(--paper)"/>`;
    if (wa > 0) g += `<path d="${hBarPath(L, by, wa, bh, wb > 1 ? 0 : 4)}" fill="${opts.color || "var(--c-paid)"}" ${tip(t)}/>`;
    if (wb > 0) g += `<path d="${hBarPath(L + wa + (wa > 0 ? 2 : 0), by, Math.max(0, wb - (wa > 0 ? 2 : 0)), bh, 4)}" fill="var(--c-pend)" ${tip(t)}/>`;
    g += `<text class="val" x="${L + wa + wb + 8}" y="${by + 12}">${shortRp((r.a || 0) + (r.b || 0))}${r.pct !== undefined ? " · " + r.pct + "%" : ""}</text>`;
    g += `<rect class="hit" x="0" y="${y}" width="${W}" height="${rowH}" ${tip(t)}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "")}">${g}</svg>`;
}
// donut dibayar vs pending
function donut(paid, pend) {
  const tot = paid + pend, R = 70, r = 48, C = 90; if (!tot) return '<div class="empty">Belum ada data.</div>';
  const arc = (a0, a1) => { const p = (a, rad) => [C + rad * Math.sin(a), C - rad * Math.cos(a)]; const big = a1 - a0 > Math.PI ? 1 : 0; const [x0, y0] = p(a0, R), [x1, y1] = p(a1, R), [x2, y2] = p(a1, r), [x3, y3] = p(a0, r); return `M${x0} ${y0}A${R} ${R} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 ${big} 0 ${x3} ${y3}Z`; };
  const gap = tot && paid && pend ? 0.03 : 0; const aP = 2 * Math.PI * paid / tot;
  const seg = (a0, a1, col, t) => a1 - a0 >= 2 * Math.PI - 1e-6 ? `<circle cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="${col}" stroke-width="${R - r}" ${tip(t)}/>` : a1 > a0 ? `<path d="${arc(a0, a1)}" fill="${col}" ${tip(t)}/>` : "";
  const pct = Math.round(paid / tot * 100);
  return `<svg viewBox="0 0 180 180" role="img" aria-label="Dibayar ${pct}%" style="max-width:190px;margin:auto">
    ${seg(0, Math.max(0, aP - gap / 2), "var(--c-paid)", "Dibayar\n" + rp(paid) + " (" + pct + "%)")}${seg(Math.min(2 * Math.PI, aP + gap / 2), 2 * Math.PI, "var(--c-pend)", "Pending\n" + rp(pend) + " (" + (100 - pct) + "%)")}
    <text x="${C}" y="${C - 2}" text-anchor="middle" style="font:700 26px var(--font-display);fill:var(--ink)">${pct}%</text><text x="${C}" y="${C + 18}" text-anchor="middle" class="ax">dibayar</text></svg>`;
}
// aktual vs target per box
function targetBars(rows) {
  const W = 520, rowH = 36, L = 108, R = 96, H = rows.length * rowH + 22, pw = W - L - R;
  const max = Math.max(1, ...rows.map(r => Math.max(r.actual, r.target))) * 1.05; let g = "";
  rows.forEach((r, i) => {
    const y = 4 + i * rowH, bh = 14, by = y + (rowH - bh) / 2 - 2, wa = pw * r.actual / max, tx = L + pw * r.target / max, over = r.target > 0 && r.actual > r.target;
    const t = `${r.label}\nAktual ${rp(r.actual)}/box\nTarget ${r.target ? rp(r.target) + "/box" : "belum diisi"}${r.target ? "\n" + (over ? "Lebih " + rp(r.actual - r.target) : "Sisa " + rp(r.target - r.actual)) : ""}`;
    g += `<text class="lbl" x="${L - 10}" y="${by + 11}" text-anchor="end">${esc(r.label)}</text><rect x="${L}" y="${by}" width="${pw}" height="${bh}" rx="4" fill="var(--paper)"/>`;
    if (wa > 0) g += `<path d="${hBarPath(L, by, wa, bh, 4)}" fill="${over ? "var(--tomato)" : "var(--c-paid)"}" ${tip(t)}/>`;
    if (r.target > 0) g += `<line x1="${tx}" x2="${tx}" y1="${by - 5}" y2="${by + bh + 5}" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round"/>`;
    g += `<text class="val" x="${Math.max(L + wa, r.target ? tx : 0) + 8}" y="${by + 11}">${fmt(r.actual)}${r.target ? " / " + fmt(r.target) : ""}${over ? " ▲" : ""}</text>`;
    g += `<rect class="hit" x="0" y="${y}" width="${W}" height="${rowH}" ${tip(t)}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cost per box dibanding target">${g}</svg>`;
}
// waterfall alur stok (Rp)
function waterfall(steps) {
  const W = 520, H = 270, L = 48, R = 8, T = 22, B = 44, pw = W - L - R, ph = H - T - B;
  let run = 0; const bars = steps.map(s => { let a, b; if (s.kind === "total") { a = 0; b = s.v; run = s.v; } else if (s.kind === "down") { a = run - s.v; b = run; run -= s.v; } else { a = run; b = run + s.v; run += s.v; } return { ...s, lo: Math.min(a, b), hi: Math.max(a, b) }; });
  const lo = Math.min(0, ...bars.map(b => b.lo)), max = niceMax(Math.max(1, ...bars.map(b => b.hi)) - lo) + lo;
  const Y = v => T + ph - ph * (v - lo) / (max - lo); const n = bars.length, slot = pw / n, bw = Math.min(54, slot * .6);
  let g = yGrid(W, L, R, T, ph, max);
  bars.forEach((b, i) => {
    const x = L + slot * i + (slot - bw) / 2, y1 = Y(b.hi), h = Math.max(1, Y(b.lo) - y1);
    const col = b.kind === "down" ? "var(--c-pend)" : b.kind === "total" ? "var(--ink)" : "var(--c-paid)"; const t = `${b.label}\n${b.kind === "down" ? "−" : b.kind === "up" ? "+" : ""}${rp(b.v)}`;
    g += `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" rx="4" fill="${col}" ${b.kind === "total" ? 'fill-opacity=".8"' : ""} ${tip(t)}/>`;
    if (i < n - 1) { const yy = b.kind === "down" ? Y(b.lo) : Y(b.hi); g += `<line x1="${x + bw}" x2="${x + slot}" y1="${yy}" y2="${yy}" stroke="var(--muted)" stroke-dasharray="3 3"/>`; }
    g += `<text class="val" x="${x + bw / 2}" y="${y1 - 6}" text-anchor="middle">${b.kind === "down" ? "−" : ""}${shortRp(b.v)}</text>`;
    const words = b.label.split(" "); g += `<text class="ax" x="${x + bw / 2}" y="${H - 26}" text-anchor="middle">${esc(words.slice(0, 2).join(" "))}</text>${words.length > 2 ? `<text class="ax" x="${x + bw / 2}" y="${H - 12}" text-anchor="middle">${esc(words.slice(2).join(" "))}</text>` : ""}`;
    g += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${ph}" ${tip(t)}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Alur stok">${g}</svg>`;
}
// meter % cost
function meter(pct, limit) {
  const v = Math.max(0, Math.min(100, pct || 0)), R = 78, C = 100, a = Math.PI * v / 100; const p = t => [C - R * Math.cos(t), C - R * Math.sin(t)];
  const [x1, y1] = p(a), over = limit && pct > limit;
  return `<svg viewBox="0 0 200 120" role="img" aria-label="% cost ${pct.toFixed(1)}%" style="max-width:240px;margin:auto">
    <path d="M${C - R} ${C}A${R} ${R} 0 0 1 ${C + R} ${C}" fill="none" stroke="var(--paper)" stroke-width="16" stroke-linecap="round"/>
    ${v > 0 ? `<path d="M${C - R} ${C}A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}" fill="none" stroke="${over ? "var(--tomato)" : "var(--c-paid)"}" stroke-width="16" stroke-linecap="round"/>` : ""}
    <text x="${C}" y="${C - 12}" text-anchor="middle" style="font:700 28px var(--font-display);fill:var(--ink)">${(pct || 0).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</text><text x="${C}" y="${C + 8}" text-anchor="middle" class="ax">cost dari est. income</text></svg>`;
}
const legend = items => `<div class="legend">${items.map(([c, l]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}</div>`;
document.addEventListener("mouseover", e => { const t = e.target.closest && e.target.closest("[data-tip]"); const el = $("#ctip"); if (!el) return; if (!t) { el.hidden = true; return; } const [h, ...rest] = t.dataset.tip.split("\n"); el.innerHTML = "<b>" + esc(h) + "</b>" + (rest.length ? "\n" + esc(rest.join("\n")) : ""); el.hidden = false; });
document.addEventListener("mousemove", e => { const el = $("#ctip"); if (!el || el.hidden) return; const w = el.offsetWidth, h = el.offsetHeight; let x = e.clientX + 14, y = e.clientY - h - 12; if (x + w > innerWidth - 8) x = e.clientX - w - 14; if (y < 8) y = e.clientY + 18; el.style.left = x + "px"; el.style.top = y + "px"; });
function dashCharts(bills, byBranch, byBatch, tot, scope, share, fBatch) {
  const PL = legend([["var(--c-paid)", "Dibayar"], ["var(--c-pend)", "Pending"]]);
  // tren
  let pts, trendTitle;
  if (scope === "all") {
    const m = new Map(); bills.forEach(b => { const k = b.date.slice(0, 7); m.set(k, (m.get(k) || 0) + num(b.total) * share(b)); });
    const keys = [...m.keys()].sort(); pts = keys.map(k => ({ label: monthLabel(k), v: m.get(k), tip: monthLabel(k) + "\nPembelian " + rp(m.get(k)) })); trendTitle = "Tren pembelian per bulan";
  } else {
    const [f, t] = monthRange(period()); const m = new Map(); bills.forEach(b => m.set(b.date, (m.get(b.date) || 0) + num(b.total) * share(b)));
    pts = []; for (let d = f; d <= t; d = addDays(d, 1)) { const v = m.get(d) || 0; const cnt = bills.filter(b => b.date === d).length; pts.push({ label: String(+d.slice(8)), v, tip: fmtDate(d) + "\nPembelian " + rp(v) + (cnt ? "\n" + cnt + " PO" : "") }); }
    trendTitle = "Tren pembelian harian · " + monthLabel(period());
  }
  // kategori
  const km = new Map(); bills.forEach(b => (b.items || []).forEach(i => { const k = i.kategori || "Tanpa kategori"; km.set(k, (km.get(k) || 0) + num(i.amount)); }));
  let kat = [...km.entries()].sort((a, b) => b[1] - a[1]); if (kat.length > 7) { const rest = kat.slice(6).reduce((s, x) => s + x[1], 0); kat = kat.slice(0, 6).concat([["Lainnya", rest]]); }
  const katTot = kat.reduce((s, x) => s + x[1], 0) || 1;
  // jenis pembayaran
  const pm = new Map(); const ids = new Set(bills.map(b => b.id));
  TX().forEach(x => { let k = null, v = 0; if (x.type === "billpay" && ids.has(x.refId)) { k = x.payType || "Full Payment"; const b = bills.find(y => y.id === x.refId); v = num(x.total) * share(b); } else if (x.type === "bill" && x.paidDirect && ids.has(x.id)) { k = (x.payType || "Full Payment"); v = num(x.total) * share(x); } if (k) pm.set(k, (pm.get(k) || 0) + v); });
  const pay = PAY_TYPES.map(p => [p.key, pm.get(p.key) || 0]); const payTot = pay.reduce((s, x) => s + x[1], 0);
  const batchRows = byBatch.slice().reverse().slice(-10).map(r => ({ label: (r.label || r.key).replace("(tanpa batch)", "—").replace(/ · \d{4}$/, ""), a: r.bayar, b: r.pending }));
  return `<section class="cgrid">
    <section class="panel full"><header><h2>${esc(trendTitle)}</h2><span class="hint" hidden>Arahkan kursor ke grafik untuk detail</span></header><div class="body chart">${bills.length ? trendChart(pts) : '<div class="empty">Belum ada pembelian untuk filter ini.</div>'}</div></section>
    <section class="panel"><header><h2>Status pembayaran</h2>${PL}</header><div class="body chart" style="display:grid;grid-template-columns:190px 1fr;gap:18px;align-items:center">${donut(tot.bayar, tot.pending)}
      <div style="display:flex;flex-direction:column;gap:12px"><div><span class="hint"><i class="dot" style="background:var(--c-paid)"></i>Dibayar</span><div style="font:700 20px var(--font-display)">${rp(tot.bayar)}</div></div><div><span class="hint"><i class="dot" style="background:var(--c-pend)"></i>Pending</span><div style="font:700 20px var(--font-display)">${rp(tot.pending)}</div></div><div class="hint">Dari total pembelian ${rp(tot.beli)} (${tot.po} PO)</div></div></div></section>
    <section class="panel"><header><h2>Pembelian per batch</h2>${PL}</header><div class="body chart">${batchRows.length ? stackCols(batchRows) : '<div class="empty">Belum ada data.</div>'}</div></section>
    <section class="panel"><header><h2>Pembelian per branch</h2>${PL}</header><div class="body chart">${byBranch.length ? hBars(byBranch.slice(0, 10).map(r => ({ label: r.key, a: r.bayar, b: r.pending, tip: r.key + "\nTotal " + rp(r.beli) + "\nDibayar " + rp(r.bayar) + "\nPending " + rp(r.pending) + "\n" + r.po + " PO" })), { label: "Pembelian per branch" }) : '<div class="empty">Belum ada data.</div>'}</div></section>
    <section class="panel"><header><h2>Pembelian per kategori</h2></header><div class="body chart">${kat.length ? hBars(kat.map(([k, v]) => ({ label: k, a: v, pct: Math.round(v / katTot * 100), tip: k + "\n" + rp(v) + " (" + Math.round(v / katTot * 100) + "%)" })), { label: "Pembelian per kategori" }) : '<div class="empty">Belum ada data.</div>'}</div></section>
    <section class="panel full"><header><h2>Pembayaran per jenis</h2><span class="hint">Total dibayar ${rp(payTot)}</span></header><div class="body chart">${payTot ? hBars(pay.map(([k, v]) => ({ label: k, a: v, pct: Math.round(v / payTot * 100), tip: k + "\n" + rp(v) + " (" + Math.round(v / payTot * 100) + "%)" })), { label: "Pembayaran per jenis", W: 1000, L: 160 }) : '<div class="empty">Belum ada pembayaran untuk filter ini.</div>'}</div></section>
  </section>`;
}
function vPembayaran() {
  const [f, t] = monthRange(period());
  const pf = S.pf || (S.pf = { pt: "", st: "belum" });
  const paidRows = TX().filter(x => (x.type === "billpay" || (x.type === "bill" && x.paidDirect)) && x.date >= f && x.date <= t
    && bMatch(x.batch || (x.type === "billpay" ? (S.txns.find(b => b.id === x.refId) || {}).batch : ""), S.pyBatch || "", S.byear.pyBatch)).sort(byDateDesc);
  const pos = TX().filter(x => x.type === "bill" && bMatch(x.batch, S.pyBatch || "", S.byear.pyBatch) && ptMatch(x, pf.pt) && stMatch(x, pf.st)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const unpaid = TX().filter(x => x.type === "bill" && !isPaid(x));
  const payOf = x => TX().find(p => p.refId === x.id);
  const bulk = isBulk();
  const posPg = pgRows("pypo_" + S.kind, JSON.stringify([S.branch, S.pyBatch, S.byear.pyBatch, pf]), pos), paidPg = pgRows("pyh_" + S.kind, [S.branch, f, S.pyBatch, S.byear.pyBatch].join("|"), paidRows);
  const rowCells = x => { if (bulk) { const pd = paidFor(x.id); return `<td class="n">${fmt(x.total)}</td><td class="n">${pd ? fmt(pd) : "—"}</td><td class="n">${outstanding(x) ? `<b>${fmt(outstanding(x))}</b>` : "—"}</td>`; }
    const p = payOf(x), paid = p ? num(p.total) : 0, diff = p ? paid - num(x.total) : 0;
    return `<td class="n">${fmt(x.total)}</td><td class="n">${p ? fmt(paid) : "—"}</td><td class="n">${diff ? (diff > 0 ? "+" : "") + fmt(diff) : "—"}</td>`; };
  const tab = S.payTab || "proses";
  const tabs = `<section class="panel"><div class="tabs"><button data-paytab="proses" class="${tab === "proses" ? "on" : ""}">Proses pembayaran</button><button data-paytab="sup" class="${tab === "sup" ? "on" : ""}">Summary per supplier</button></div></section>`;
  if (tab === "sup") return tabs + vPaySupplier();
  return tabs + whPanel("payment") + `
  <section class="panel"><header><h2>Riwayat pembayaran ${monthLabel(period())}${S.pyBatch ? " · batch " + esc(bFull(S.pyBatch)) : S.byear.pyBatch ? " · tahun " + esc(S.byear.pyBatch) : ""}</h2></header>
    ${paidRows.length ? `<div class="tw"><table><thead><tr><th>Tanggal bayar</th><th>Kode bayar</th><th>Branch</th><th>No PO</th><th>No GR</th><th>Supplier</th><th>Jenis</th><th class="n">Jumlah (Rp)</th></tr></thead><tbody>${paidPg.rows.map(x => { const r = payRef(x); return `<tr class="click" data-txn="${x.id}"><td style="white-space:nowrap">${fmtDate(x.date)}</td><td style="white-space:nowrap"><b>${esc(x.no)}</b></td><td>${esc(x.branch || "—")}</td><td style="white-space:nowrap">${esc(r.po)}</td><td style="white-space:nowrap">${esc(r.gr)}</td><td>${esc(who_(x))}</td><td><span class="pill type">${esc(x.payType || "Full Payment")}</span></td><td class="n">${fmt(x.total)}</td></tr>`; }).join("")}</tbody></table></div>${paidPg.pager}` : '<div class="empty">Belum ada pembayaran di periode ini.</div>'}
  </section>`;
}
// No PO / No GR dari pembayaran (atau purchase yang dibayar langsung)
function payRef(x) { const b = x.type === "bill" ? x : S.txns.find(t => t.id === x.refId) || {};
  return { po: b.whPo || (b.whGr ? "" : b.no) || x.refNo || "—", gr: grNo(b), bill: b }; }
// Payment › Summary per supplier: untuk Head Finance cek pembayaran berdasarkan tanggal bayar
function payStatePs() { const [f, t] = monthRange(period()); return S.ps || (S.ps = { from: f, to: t, ord: "", q: "", open: {} }); }
function paySupData() {
  const ps = payStatePs(), q = (ps.q || "").toLowerCase();
  const rows = S.txns.filter(x => (x.type === "billpay" || (x.type === "bill" && x.paidDirect)) && (!S.branch || x.branch === S.branch) && myBranches().includes(x.branch)
    && (!ps.from || x.date >= ps.from) && (!ps.to || x.date <= ps.to) && (!ps.ord || kindOf(x) === ps.ord))
    .map(x => { const r = payRef(x); return { x, sup: who_(x) || who_(r.bill) || "(tanpa supplier)", po: r.po, gr: r.gr }; })
    .filter(r => !q || [r.sup, r.po, r.gr, r.x.no, r.x.branch].join(" ").toLowerCase().includes(q));
  const m = new Map();
  rows.forEach(r => { const a = m.get(r.sup) || { sup: r.sup, total: 0, n: 0, dates: new Map() }; a.total += num(r.x.total); a.n++;
    const d = a.dates.get(r.x.date) || { date: r.x.date, total: 0, list: [] }; d.total += num(r.x.total); d.list.push(r); a.dates.set(r.x.date, d); m.set(r.sup, a); });
  return { rows, sups: [...m.values()].sort((a, b) => b.total - a.total) };
}
const PS_COLS = [["date", "Tanggal bayar"], ["sup", "Supplier"], ["no", "No Payment"], ["po", "No PO"], ["gr", "No GR"], ["amt", "Nominal (Rp)"]];
function paySupSorted() {
  const ps = payStatePs(), { rows } = paySupData(), k = (ps.sort || {}).k || "date", dir = (ps.sort || {}).dir || (k === "date" || k === "amt" ? -1 : 1);
  const val = r => k === "date" ? r.x.date : k === "sup" ? r.sup.toLowerCase() : k === "no" ? r.x.no : k === "po" ? r.po : k === "gr" ? r.gr : num(r.x.total);
  return { rows: rows.slice().sort((a, b) => { const va = val(a), vb = val(b); const c = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "id", { numeric: true });
    return c * dir || a.x.date.localeCompare(b.x.date) * -1 || a.sup.localeCompare(b.sup) || a.x.no.localeCompare(b.x.no); }), k, dir };
}
function vPaySupplier() {
  const ps = payStatePs(), { rows, k, dir } = paySupSorted(), total = rows.reduce((s, r) => s + num(r.x.total), 0), kpi = kpiCard;
  const sups = new Set(rows.map(r => r.sup)).size, days = new Set(rows.map(r => r.x.date)).size;
  const pr = pgRows("pssup", JSON.stringify([ps.from, ps.to, ps.ord, ps.q, ps.sort, S.branch]), rows);
  const th = ([key, l]) => `<th class="sortable${key === "amt" ? " n" : ""}" data-pssort="${key}" title="Urutkan">${l} <span class="caret">${k === key ? (dir > 0 ? "▲" : "▼") : "↕"}</span></th>`;
  return `<section class="panel"><div class="body row" style="gap:14px">
      <span class="row" style="gap:6px"><label for="psFrom" class="muted">Tanggal bayar</label><input type="date" id="psFrom" value="${esc(ps.from)}"><span class="muted">s/d</span><input type="date" id="psTo" value="${esc(ps.to)}"></span>
      <span class="row" style="gap:6px"><label for="psOrd" class="muted">Order</label><select id="psOrd"><option value="">Regular + Bulk</option><option value="single" ${ps.ord === "single" ? "selected" : ""}>Regular</option><option value="bulk" ${ps.ord === "bulk" ? "selected" : ""}>Bulk</option></select></span>
      <span class="row" style="gap:6px;flex:1"><label for="psQ" class="muted">Cari</label><input type="search" id="psQ" value="${esc(ps.q)}" placeholder="Supplier, No Payment, No PO, No GR" style="flex:1;min-width:180px"></span>
    </div></section>
  <section class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    ${kpi("", "Total dibayar", rp(total), (ps.from ? fmtDate(ps.from) : "awal") + " – " + (ps.to ? fmtDate(ps.to) : "sekarang"), "coin")}
    ${kpi("", "Supplier", String(sups), rows.length + " pembayaran", "buy")}
    ${kpi("", "Hari pembayaran", String(days), days ? "rata-rata " + rp(total / days) + " / hari" : "—", "ok")}
  </section>
  <section class="panel"><header><h2>Summary pembayaran per supplier</h2><span class="hint" hidden>Klik judul kolom untuk mengurutkan; klik baris untuk detail pembayaran.</span><button class="btn" id="psXlsx">Unduh Excel</button></header>
    ${rows.length ? `<div class="tw"><table><thead><tr>${PS_COLS.map(th).join("")}</tr></thead><tbody>${pr.rows.map(r => `<tr class="click" data-txn="${r.x.id}"><td style="white-space:nowrap">${fmtDate(r.x.date)}</td><td><b>${esc(r.sup)}</b></td><td style="white-space:nowrap">${esc(r.x.no)}</td><td style="white-space:nowrap">${esc(r.po)}</td><td style="white-space:nowrap">${esc(r.gr)}</td><td class="n">${fmt(r.x.total)}</td></tr>`).join("")}
      <tr class="tot"><td colspan="5">Total ${rows.length} pembayaran · ${sups} supplier</td><td class="n">${fmt(total)}</td></tr></tbody></table></div>${pr.pager}` : '<div class="empty">Belum ada pembayaran di rentang tanggal ini.</div>'}
  </section>`;
}
function downloadPaySup() {
  const ps = payStatePs(), { rows } = paySupSorted();
  if (!rows.length) return toast("Tidak ada data untuk diunduh.");
  saveXlsx("Summary_pembayaran_supplier_" + (ps.from || "awal") + "_sd_" + (ps.to || "sekarang") + ".xlsx", buildXlsxBook([{ name: "Summary pembayaran", cols: [["Tanggal bayar", "date", 14], ["Supplier", "", 34], ["No Payment", "", 14], ["No PO", "", 22], ["No GR", "", 24], ["Nominal", "money", 16]],
    rows: rows.map(r => [r.x.date, r.sup, r.x.no, r.po, r.gr, num(r.x.total)]) }]));
}
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-paytab],[data-pssort],#psXlsx"); if (!el) return;
  if (el.dataset.paytab) { S.payTab = el.dataset.paytab; return render(); }
  const ps = payStatePs();
  if (el.dataset.pssort) { const k = el.dataset.pssort, cur = ps.sort || { k: "date", dir: -1 }; ps.sort = cur.k === k ? { k, dir: -(cur.dir || 1) } : { k, dir: k === "date" || k === "amt" ? -1 : 1 }; return render(); }
  if (el.id === "psXlsx") return downloadPaySup();
});
document.addEventListener("change", e => { const id = e.target.id; if (!["psFrom", "psTo", "psOrd"].includes(id)) return; const ps = payStatePs();
  if (id === "psFrom") ps.from = e.target.value; if (id === "psTo") ps.to = e.target.value; if (id === "psOrd") ps.ord = e.target.value; render(); });
document.addEventListener("input", e => { if (e.target.id !== "psQ") return; const ps = payStatePs(); ps.q = e.target.value; clearTimeout(ps.qT);
  ps.qT = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $("#psQ"); if (n) { n.focus(); if (pos != null) n.setSelectionRange(pos, pos); } }, 400); });
const chip = (l, v) => `<div class="chip"><span>${esc(l)}</span><b>${rp(v)}</b></div>`;
function renderModuleTable(mod) {
  if (!$("#tbl")) return;
  const [f, t] = monthRange(period()); const q = S.q.toLowerCase();
  const rows = TX().filter(x => TYPES[x.type]?.module === mod && x.date >= f && x.date <= t)
    .filter(x => !q || [x.no, x.whPo, x.whGr, x.memo, batchOf(x), contactName(x.contactId), x.contactName, ...(x.items || []).map(i => (i.kategori || "") + " " + (i.desc || ""))].join(" ").toLowerCase().includes(q)).sort(byDateDesc);
  const pr = pgRows("mod_" + S.kind, [period(), q, S.branch].join("|"), rows);
  $("#tbl").innerHTML = rows.length ? txTable(pr.rows) + pr.pager : `<div class="empty">Belum ada transaksi di ${monthLabel(period())}${q ? " yang cocok dengan pencarian" : ""}.</div>`;
}

/* ---------- Akuntansi ---------- */
function vAkuntansi() {
  const tabs = `<div class="tabs" role="tablist"><button data-ak="akun" class="${S.akTab === "akun" ? "on" : ""}">Daftar akun</button><button data-ak="jurnal" class="${S.akTab === "jurnal" ? "on" : ""}">Jurnal umum</button></div>`;
  if (S.akTab === "jurnal") {
    const [f, t] = monthRange(period());
    const rows = TX().filter(x => x.type === "journal" && x.date >= f && x.date <= t).sort(byDateDesc);
    return `<section class="panel"><header><h2>Jurnal umum ${monthLabel(period())}</h2>${newButtons("akuntansi")}</header>${tabs}
      ${rows.length ? txTable(rows) : '<div class="empty">Belum ada jurnal umum bulan ini. Gunakan untuk sisa bahan akhir bulan, pengakuan paket langganan, dan penyusutan.</div>'}</section>`;
  }
  const [, t] = monthRange(period()); const b = balances("", t);
  const body = CATS.map(cat => {
    const list = S.accounts.filter(a => a.cat === cat);
    return `<tr class="sec"><td colspan="4">${cat}</td></tr>` + list.map(a => `<tr><td>${esc(a.code)}</td><td>${esc(a.name)}${a.kas ? ' <span class="pill ok">Kas/Bank</span>' : ""}</td><td class="n">${fmt(bal(a.cat, b[a.code]))}</td><td><button class="btn sm" data-editacc="${esc(a.code)}" ${S.canWrite ? "" : "disabled"}>Ubah</button></td></tr>`).join("");
  }).join("");
  return `<section class="panel"><header><h2>Daftar akun</h2><button class="btn pri" data-newacc ${S.canWrite ? "" : "disabled"}>+ Akun baru</button></header>${tabs}
    <div class="tw"><table><thead><tr><th>Kode</th><th>Nama akun</th><th class="n">Saldo per ${fmtDate(t)}</th><th></th></tr></thead><tbody>${body}</tbody></table></div></section>`;
}

/* ---------- Kontak ---------- */
function vKontak() {
  const rows = [...S.contacts].sort((a, b) => a.name.localeCompare(b.name));
  const owe = id => S.txns.filter(x => x.contactId === id && (x.type === "invoice" || x.type === "bill")).reduce((s, x) => s + (x.type === "invoice" ? outstanding(x) : -outstanding(x)), 0);
  return `<section class="panel"><header><h2>Pelanggan &amp; supplier</h2><button class="btn pri" data-newcontact ${S.canWrite ? "" : "disabled"}>+ Kontak baru</button></header>
    ${rows.length ? `<div class="tw"><table><thead><tr><th>Nama</th><th>Jenis</th><th>Telepon</th><th class="n">Saldo (Rp)</th><th></th></tr></thead><tbody>${rows.map(c => {
      const o = owe(c.id);
      return `<tr><td>${esc(c.name)}<div class="muted">${esc(c.note || "")}</div></td><td><span class="pill type">${esc(c.kind)}</span></td><td>${esc(c.phone || "")}</td><td class="n">${o ? fmt(Math.abs(o)) + '<div class="muted">' + (o > 0 ? "piutang" : "utang") + "</div>" : "—"}</td><td><button class="btn sm" data-editcontact="${esc(c.id)}" ${S.canWrite ? "" : "disabled"}>Ubah</button></td></tr>`;
    }).join("")}</tbody></table></div>` : '<div class="empty">Belum ada kontak.</div>'}</section>`;
}

/* ---------- Laporan ---------- */
function vLaporan() {
  const [f, t] = monthRange(period());
  if (!S.rep.from || S.rep.lastPeriod !== period()) { S.rep.from = f; S.rep.to = t; S.rep.lastPeriod = period(); }
  const opt = (v, l) => `<option value="${v}" ${S.rep.type === v ? "selected" : ""}>${l}</option>`;
  return `<section class="panel"><header><h2>Laporan keuangan</h2>
      <div class="row">
        <label for="rType" class="muted">Laporan</label><select id="rType">${opt("lr", "Laba Rugi")}${opt("nr", "Neraca")}${opt("ns", "Neraca Saldo")}${opt("bb", "Buku Besar")}${opt("au", "Piutang & Utang")}</select>
        <label for="rFrom" class="muted">Dari</label><input type="date" id="rFrom" value="${S.rep.from}">
        <label for="rTo" class="muted">Sampai</label><input type="date" id="rTo" value="${S.rep.to}">
        <span id="rAcctWrap" ${S.rep.type === "bb" ? "" : "hidden"}><label for="rAcct" class="muted">Akun</label> <select id="rAcct">${S.accounts.map(a => `<option value="${esc(a.code)}" ${S.rep.acct === a.code ? "selected" : ""}>${esc(accLabel(a.code))}</option>`).join("")}</select></span>
        <button class="btn" id="rCopy">Salin ke Excel</button>
      </div></header><div id="report"></div></section>`;
}
function renderReport() {
  const { type, from, to } = S.rep; const el = $("#report"); if (!el) return;
  const line = (label, v, cls = "", code = "") => `<tr class="${cls}"><td>${esc(code)}</td><td class="${cls ? "" : "ind"}">${esc(label)}</td><td class="n">${v === null ? "" : fmt(v)}</td></tr>`;
  if (type === "lr") {
    const p = pl(from, to); let h = "";
    const sect = (cat, title, totLabel) => {
      h += `<tr class="sec"><td colspan="3">${title}</td></tr>`;
      S.accounts.filter(a => a.cat === cat).forEach(a => { const v = bal(cat, p.b[a.code]); if (v) h += line(a.name, v, "", a.code); });
      h += line(totLabel, p[cat], "tot");
    };
    sect("Pendapatan", "Pendapatan", "Total pendapatan");
    sect("HPP", "Harga pokok penjualan", "Total HPP");
    h += line("Laba kotor", p.kotor, "tot");
    sect("Beban", "Beban operasional", "Total beban operasional");
    h += line("Laba bersih", p.bersih, "grand");
    const mg = p.Pendapatan ? (p.bersih / p.Pendapatan * 100).toFixed(1).replace(".", ",") + "%" : "—";
    const fc = p.Pendapatan ? (p.HPP / p.Pendapatan * 100).toFixed(1).replace(".", ",") + "%" : "—";
    el.innerHTML = `<div class="body muted">${esc(branchLabel())} · Periode ${fmtDate(from)} – ${fmtDate(to)} · Margin laba bersih ${mg} · Food cost (HPP/pendapatan) ${fc}</div><div class="tw"><table><thead><tr><th>Kode</th><th>Keterangan</th><th class="n">Jumlah (Rp)</th></tr></thead><tbody>${h}</tbody></table></div>`;
  } else if (type === "nr") {
    const b = balances("", to); let h = ""; const tot = {};
    for (const cat of ["Aset", "Liabilitas", "Ekuitas"]) {
      h += `<tr class="sec"><td colspan="3">${cat}</td></tr>`; tot[cat] = 0;
      S.accounts.filter(a => a.cat === cat).forEach(a => { const v = bal(cat, b[a.code]); tot[cat] += v; if (v) h += line(a.name, v, "", a.code); });
      if (cat === "Ekuitas") { const p = pl("", to); tot.Ekuitas += p.bersih; h += line("Laba berjalan (belum ditutup)", p.bersih); }
      h += line("Total " + cat.toLowerCase(), tot[cat], "tot");
    }
    const le = tot.Liabilitas + tot.Ekuitas, diff = round(tot.Aset - le);
    h += line("Total liabilitas + ekuitas", le, "grand");
    el.innerHTML = `<div class="body ${diff ? "err" : "muted"}">${esc(branchLabel())} · Posisi per ${fmtDate(to)} · ${diff ? "Tidak seimbang, selisih " + rp(diff) + ". Periksa jurnal yang memakai kode akun yang sudah dihapus." : "Seimbang: total aset = liabilitas + ekuitas."}</div><div class="tw"><table><thead><tr><th>Kode</th><th>Keterangan</th><th class="n">Jumlah (Rp)</th></tr></thead><tbody>${h}</tbody></table></div>`;
  } else if (type === "ns") {
    const b = balances(from, to); let td = 0, tc = 0;
    const codes = [...new Set([...S.accounts.map(a => a.code), ...Object.keys(b)])];
    const rows = codes.filter(c => b[c] && (b[c].d || b[c].c)).map(c => { td += b[c].d; tc += b[c].c; return `<tr><td>${esc(c)}</td><td>${esc(accName(c))}</td><td class="n">${fmt(b[c].d)}</td><td class="n">${fmt(b[c].c)}</td></tr>`; }).join("");
    el.innerHTML = `<div class="body ${round(td - tc) ? "err" : "muted"}">Mutasi ${fmtDate(from)} – ${fmtDate(to)} · ${round(td - tc) ? "Debit dan kredit tidak sama" : "Debit = kredit"}</div><div class="tw"><table><thead><tr><th>Kode</th><th>Akun</th><th class="n">Debit (Rp)</th><th class="n">Kredit (Rp)</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="empty">Tidak ada mutasi.</td></tr>'}<tr class="tot"><td></td><td>Total</td><td class="n">${fmt(td)}</td><td class="n">${fmt(tc)}</td></tr></tbody></table></div>`;
  } else if (type === "bb") {
    const code = S.rep.acct || (S.accounts[0] || {}).code; if (!code) { el.innerHTML = '<div class="empty">Belum ada akun.</div>'; return; }
    S.rep.acct = code; const cat = (S.acc[code] || {}).cat || "Aset";
    let run = bal(cat, balances("", addDays(from, -1))[code]);
    const rows = [];
    TX().filter(t => t.date >= from && t.date <= to).sort((a, b) => a.date.localeCompare(b.date) || (a.no || "").localeCompare(b.no || "")).forEach(t => (t.lines || []).forEach(l => {
      if (l.acct !== code) return; const d = num(l.debit), c = num(l.credit); run += DEBIT_CATS.has(cat) ? d - c : c - d;
      rows.push(`<tr class="click" data-txn="${t.id}"><td>${fmtDate(t.date)}</td><td>${esc(t.no)}</td><td>${esc(l.memo || t.memo || contactName(t.contactId) || "")}</td><td class="n">${d ? fmt(d) : ""}</td><td class="n">${c ? fmt(c) : ""}</td><td class="n">${fmt(run)}</td></tr>`);
    }));
    const open = bal(cat, balances("", addDays(from, -1))[code]);
    el.innerHTML = `<div class="body muted">${esc(accLabel(code))} · saldo normal ${DEBIT_CATS.has(cat) ? "debit" : "kredit"}</div><div class="tw"><table><thead><tr><th>Tanggal</th><th>No.</th><th>Keterangan</th><th class="n">Debit</th><th class="n">Kredit</th><th class="n">Saldo</th></tr></thead><tbody>
      <tr class="sec"><td colspan="5">Saldo awal ${fmtDate(from)}</td><td class="n">${fmt(open)}</td></tr>${rows.join("")}<tr class="tot"><td colspan="5">Saldo akhir ${fmtDate(to)}</td><td class="n">${fmt(run)}</td></tr></tbody></table></div>`;
  } else {
    const open = TX().filter(x => (x.type === "invoice" || x.type === "bill") && outstanding(x) > 0 && x.date <= to).sort((a, b) => (a.due || "").localeCompare(b.due || ""));
    const sec = (ty, title) => {
      const list = open.filter(x => x.type === ty); const tot = list.reduce((s, x) => s + outstanding(x), 0);
      return `<tr class="sec"><td colspan="6">${title}</td></tr>` + (list.map(x => `<tr class="click" data-txn="${x.id}"><td>${esc(x.no)}</td><td>${esc(contactName(x.contactId) || x.contactName || "")}</td><td>${fmtDate(x.date)}</td><td>${x.due ? fmtDate(x.due) : "—"}</td><td>${statusPill(x)}</td><td class="n">${fmt(outstanding(x))}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">Tidak ada.</td></tr>') + `<tr class="tot"><td colspan="5">Total</td><td class="n">${fmt(tot)}</td></tr>`;
    };
    el.innerHTML = `<div class="tw"><table><thead><tr><th>No.</th><th>Supplier</th><th>Tanggal</th><th>Jatuh tempo</th><th>Status</th><th class="n">Sisa (Rp)</th></tr></thead><tbody>${sec("invoice", "Piutang pelanggan")}${sec("bill", "Utang supplier")}</tbody></table></div>`;
  }
}

/* ---------- modal ---------- */
function openModal(title, html) { $("#mTitle").textContent = title; $("#mBody").innerHTML = html; $("#modal").hidden = false; const f = $("#mBody").querySelector("input,select,textarea,button"); if (f) f.focus(); }
function closeModal() { $("#modal").hidden = true; $("#mBody").innerHTML = ""; F = null; }

/* ---------- transaction forms ---------- */
const acctOpts = (filter, sel, blank = true) => (blank ? '<option value="">— pilih akun —</option>' : "") + CATS.map(cat => {
  const list = S.accounts.filter(a => a.cat === cat && filter(a)); if (!list.length) return "";
  return `<optgroup label="${cat}">${list.map(a => `<option value="${esc(a.code)}" ${a.code === sel ? "selected" : ""}>${esc(a.code + " · " + a.name)}</option>`).join("")}</optgroup>`;
}).join("");
const contactOpts = (kinds, sel) => '<option value="">— pilih kontak —</option>' + S.contacts.filter(c => kinds.includes(c.kind) || c.kind === "Pelanggan & Supplier").sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("");
const LINE_FILTER = {
  invoice: a => a.cat === "Pendapatan",
  receipt: a => a.cat === "Pendapatan" || a.code === PREPAID,
  bill: a => !a.kas && a.code !== AP && ["Aset", "HPP", "Beban"].includes(a.cat),
  spend: a => !a.kas,
  receive: a => !a.kas,
  journal: () => true
};

function openForm(type, preset = {}) {
  const refDoc = preset.refId ? S.txns.find(t => t.id === preset.refId) : null;
  const kind = refDoc ? kindOf(refDoc) : S.kind;
  if (!S.db || !canEditType(type, kind)) { toast("Role Anda tidak bisa mengisi " + TYPES[type].label + "."); return; }
  if (type === "billpay" && !refDoc) { toast("Klik Bayar pada PO yang akan dibayar."); return; }
  const today = todayStr(); const kas = kasAccounts(); const bank = kas.find(a => /bank/i.test(a.name)) || kas[0] || {};
  F = { type, kind, branch: S.branch || (myBranches().includes(lsGet("hg_lastBranch")) ? lsGet("hg_lastBranch") : (seesAll() ? "" : myBranches()[0])), date: today, no: nextNo(type, today), memo: "", contactId: "", due: "", acct: "", acct2: "", amount: "", refId: "", gross: "", comm: "", platform: "GoFood", lines: [] };
  if (type === "invoice") { F.due = addDays(today, 14); F.lines = [{ desc: "", acct: "4103", qty: 1, price: "" }]; }
  if (type === "bill") { F.supplier = ""; F.batch = defaultBatch(allowedBatches()); F.orderType = kind === "bulk" ? "Bahan Baku" : ""; F.lines = [blankBillLine()]; }
  if (type === "receipt") { F.acct = (kas[0] || {}).code || ""; F.lines = [{ desc: "", acct: "4102", amount: "" }]; }
  if (type === "spend") { F.acct = (kas[0] || {}).code || ""; F.lines = [{ desc: "", acct: "", amount: "" }]; }
  if (type === "receive") { F.acct = bank.code || ""; F.lines = [{ desc: "", acct: "", amount: "" }]; }
  if (type === "app" || type === "custpay" || type === "billpay") F.acct = bank.code || "";
  if (type === "billpay" || type === "bill") F.payType = "Full Payment";
  if (type === "transfer") { F.acct = bank.code || ""; F.acct2 = (kas.find(a => a.code !== bank.code) || {}).code || ""; }
  if (type === "journal") F.lines = [{ acct: "", memo: "", debit: "", credit: "" }, { acct: "", memo: "", debit: "", credit: "" }];
  Object.assign(F, preset);
  if ((type === "custpay" || type === "billpay") && F.refId) { const r = S.txns.find(t => t.id === F.refId); if (r) { if (preset.amount === undefined) F.amount = outstanding(r); F.contactId = r.contactId || ""; if (r.branch) F.branch = r.branch; } }
  if (type === "billpay") { F.date = ""; F.no = nextNo(type, today); }
  F.autoNo = F.no;
  openModal((kind === "bulk" ? "Bulk Order · " : "") + TYPES[type].label, formHtml());
  updateTotals(); applyPayType();
}
function payHint() {
  const r = S.txns.find(t => t.id === F.refId);
  if (!r) return "Pilih PO yang dibayar. Jenis pembayaran mengikuti PO.";
  if (kindOf(r) === "bulk") { const pd = paidFor(r.id), sisa = outstanding(r), after = sisa - round(num(F.amount));
    return "Total " + r.no + ": " + rp(r.total) + (pd ? " · sudah dibayar " + rp(pd) : "") + " · sisa " + rp(sisa) + ". Boleh dibayar sebagian; sisa setelah pembayaran ini: " + rp(Math.max(0, after)) + "."; }
  const diff = round(num(F.amount)) - round(num(r.total));
  return "Total " + r.no + ": " + rp(r.total) + ". Ubah jumlah bila ada revisi harga dari supplier (isi nominal yang benar-benar dibayar)." + (F.amount !== "" && diff ? " Selisih dari PO: " + (diff > 0 ? "+" : "") + rp(diff) + "." : "");
}
// jenis pembayaran & rekening mengikuti PO (Petty Cash Advance -> Kas, lainnya -> Bank)
function applyPayType() {
  if (!F || F.type !== "billpay") return;
  const r = S.txns.find(t => t.id === F.refId);
  F.payType = r ? (r.payType || "Full Payment") : "";
  const show = $("#f_payTypeShow"); if (show) show.value = F.payType;
  const kas = kasAccounts(); const cash = kas.find(a => /kas/i.test(a.name) && !/bank/i.test(a.name)), bank = kas.find(a => /bank/i.test(a.name));
  F.acct = ((F.payType === "Petty Cash Advance" ? cash : bank) || kas[0] || { code: F.payType === "Petty Cash Advance" ? "1101" : "1102" }).code;
  const h = $("#payHint"); if (h) h.textContent = payHint(); updateTotals();
}
function fld(label, inner, wide) { return `<div class="field ${wide ? "wide" : ""}"><label>${label}</label>${inner}</div>`; }
function inp(k, type = "text", attrs = "") { return `<input id="f_${k}" data-f="${k}" type="${type}" value="${esc(F[k])}" ${attrs}>`; }
function moneyInp(k) { return `<input id="f_${k}" data-f="${k}" type="text" class="money" inputmode="numeric" value="${esc(moneyFmt(F[k]))}" style="text-align:right">`; }
function sel(k, opts) { return `<select id="f_${k}" data-f="${k}">${opts}</select>`; }
function formHtml() {
  const t = F.type; const kasF = a => a.kas; let h = '<div class="fgrid">';
  const ro = 'readonly class="auto" tabindex="-1"';
  // Bayar tagihan: hanya nominal & keterangan yang bisa diubah
  if (t === "billpay") h += fld("Tanggal bayar *", inp("date", "date", `required min="${todayStr()}" title="Tanggal uang dibayarkan ke supplier (hari ini atau setelahnya)"`)) + fld("Branch", `<input id="f_branchShow" value="${esc(F.branch)}" ${ro}>`) + fld("Kode bayar", `<input id="f_noShow" value="${esc(F.no)}" ${ro} title="Kode final (OUT + brand + tahun bulan + urut, mis. OUTHG2612001) dibuat otomatis saat simpan">`);
  else h += fld('<span>Tanggal</span>', inp("date", "date", "required")) + fld("Branch", sel("branch", '<option value="">— pilih branch —</option>' + myBranches().map(b => `<option ${b === F.branch ? "selected" : ""}>${b}</option>`).join(""))) + fld(t === "bill" ? "No. PO" : "No. bukti", inp("no"));
  if (t === "invoice") h += fld("Pelanggan", sel("contactId", contactOpts(["Pelanggan"], F.contactId))) + fld("Jatuh tempo", inp("due", "date"));
  if (t === "bill") h += `<datalist id="vendorList">${[...new Set([...S.master.vendors, ...S.contacts.filter(c => c.kind !== "Pelanggan").map(c => c.name)])].sort((a, b) => a.localeCompare(b)).map(v => `<option value="${esc(v)}"></option>`).join("")}</datalist>` + fld("Supplier", inp("supplier", "text", 'list="vendorList" placeholder="Ketik atau pilih vendor" autocomplete="off"')) + fld("Batch", sel("batch", '<option value="">— pilih batch —</option>' + allowedBatches().map(b => `<option value="${esc(b)}" ${b === F.batch ? "selected" : ""}>${esc(bFull(b) + (batchRangeShort(b) ? " (" + batchRangeShort(b) + ")" : ""))}</option>`).join(""))) + fld("Jenis pembayaran", sel("payType", PAY_TYPES.map(p => `<option value="${p.key}" ${p.key === F.payType ? "selected" : ""}>${p.key}</option>`).join(""))) + (F.kind === "bulk" ? fld("Tipe order", sel("orderType", ORDER_TYPES.map(k => `<option ${k === F.orderType ? "selected" : ""}>${k}</option>`).join(""))) : "");
  if (t === "receipt") h += fld("Setor ke", sel("acct", acctOpts(kasF, F.acct))) + fld("Pelanggan (opsional)", sel("contactId", contactOpts(["Pelanggan"], F.contactId)));
  if (t === "spend") h += fld("Bayar dari", sel("acct", acctOpts(kasF, F.acct))) + fld("Dibayar ke (opsional)", sel("contactId", contactOpts(["Supplier", "Pelanggan"], F.contactId)));
  if (t === "receive") h += fld("Masuk ke", sel("acct", acctOpts(kasF, F.acct))) + fld("Dari (opsional)", sel("contactId", contactOpts(["Pelanggan", "Supplier"], F.contactId)));
  if (t === "transfer") h += fld("Dari", sel("acct", acctOpts(kasF, F.acct))) + fld("Ke", sel("acct2", acctOpts(kasF, F.acct2))) + fld("Jumlah (Rp)", moneyInp("amount"));
  if (t === "app") {
    h += fld("Platform", sel("platform", ["GoFood", "GrabFood", "ShopeeFood", "Lainnya"].map(p => `<option ${p === F.platform ? "selected" : ""}>${p}</option>`).join("")));
    h += fld("Masuk ke rekening", sel("acct", acctOpts(kasF, F.acct)));
    h += fld("Penjualan kotor (Rp)", inp("gross", "number", 'min="0" step="1" inputmode="numeric"')) + fld("Komisi/potongan (Rp)", inp("comm", "number", 'min="0" step="1" inputmode="numeric"'));
  }
  if (t === "billpay") {
    const r = S.txns.find(x => x.id === F.refId) || {};
    h += fld("Tagihan", `<input id="f_refShow" value="${esc(r.no + " · " + who_(r) + " · total " + rp(r.total) + (kindOf(r) === "bulk" ? " · sisa " + rp(outstanding(r)) : ""))}" ${ro}>`, true);
    h += fld("Jenis pembayaran", `<input id="f_payTypeShow" value="${esc(F.payType || "")}" ${ro} title="Mengikuti jenis pembayaran di PO">`) + fld("Jumlah dibayar (Rp)", moneyInp("amount"));
    h += `<div class="field wide"><span class="hint" id="payHint">${esc(payHint())}</span></div>`;
  }
  if (t === "custpay") {
    const src = S.txns.filter(x => x.type === (t === "custpay" ? "invoice" : "bill") && (outstanding(x) > 0 || x.id === F.refId) && (t !== "billpay" || openBatches().includes(x.batch))).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    h += fld(t === "custpay" ? "Invoice" : "Tagihan", sel("refId", '<option value="">— pilih —</option>' + src.map(x => `<option value="${x.id}" ${x.id === F.refId ? "selected" : ""}>${esc(x.no + " · " + (contactName(x.contactId) || x.contactName || "") + " · sisa " + rp(outstanding(x)))}</option>`).join("")), true);
    if (t === "billpay") h += fld("Jenis pembayaran", `<input id="f_payTypeShow" value="${esc(F.payType || "")}" readonly class="auto" title="Mengikuti jenis pembayaran di PO">`) + fld("Jumlah dibayar (Rp)", moneyInp("amount"));
    else h += fld("Setor ke", sel("acct", acctOpts(kasF, F.acct))) + fld("Jumlah (Rp)", moneyInp("amount"));
    if (t === "billpay") h += `<div class="field wide"><span class="hint" id="payHint">${esc(payHint())}</span></div>`;
  }
  h += fld("Keterangan", inp("memo", "text", `placeholder="${t === "bill" ? "Contoh: Belanja mingguan pasar induk" : t === "billpay" ? "Contoh: DP 50% sesuai invoice supplier" : "Contoh: Katering rapat PT Sehat, 50 box"}"`), true) + "</div>";
  if (LINE_FILTER[t]) h += `<div id="linesWrap">${linesHtml()}</div>`;
  if (t === "journal") h += `<div class="row"><span class="hint">Template akhir bulan:</span>
    <button class="btn sm" type="button" data-tpl="opname">Sisa bahan akhir bulan</button>
    <button class="btn sm" type="button" data-tpl="langganan">Akui paket langganan</button>
    <button class="btn sm" type="button" data-tpl="susut">Penyusutan</button></div>`;
  h += `<div class="formfoot"><div class="sum" id="fSum"></div><span class="err" id="fErr" role="alert"></span><button class="btn" type="button" id="fCancel">Batal</button><button class="btn pri" type="button" id="fSave">Simpan</button></div>`;
  return h;
}
function linesHtml() {
  const t = F.type; const filt = LINE_FILTER[t];
  if (t === "journal") return `<div class="tw"><table class="lines"><thead><tr><th>Akun</th><th>Keterangan baris</th><th class="n">Debit (Rp)</th><th class="n">Kredit (Rp)</th><th></th></tr></thead><tbody>${F.lines.map((l, i) => `<tr>
    <td style="min-width:220px"><select data-li="${i}" data-k="acct" aria-label="Akun baris ${i + 1}">${acctOpts(filt, l.acct)}</select></td>
    <td><input data-li="${i}" data-k="memo" value="${esc(l.memo)}" aria-label="Keterangan baris ${i + 1}"></td>
    <td><input data-li="${i}" data-k="debit" type="number" min="0" step="1" value="${esc(l.debit)}" aria-label="Debit baris ${i + 1}"></td>
    <td><input data-li="${i}" data-k="credit" type="number" min="0" step="1" value="${esc(l.credit)}" aria-label="Kredit baris ${i + 1}"></td>
    <td class="del"><button class="btn sm" type="button" data-delline="${i}" aria-label="Hapus baris ${i + 1}">×</button></td></tr>`).join("")}</tbody></table></div><button class="btn sm" type="button" id="addLine">+ Baris</button>`;
  const qty = t === "invoice";
  if (t === "bill") return billLinesHtml();
  return `<div class="tw"><table class="lines"><thead><tr><th>Uraian</th><th>Akun</th>${qty ? '<th class="n">Qty</th><th class="n">Harga (Rp)</th>' : ""}<th class="n">Jumlah (Rp)</th><th></th></tr></thead><tbody>${F.lines.map((l, i) => `<tr>
    <td style="min-width:180px"><input data-li="${i}" data-k="desc" value="${esc(l.desc)}" placeholder="${qty ? "Contoh: Nasi box sehat" : "Uraian"}" aria-label="Uraian baris ${i + 1}"></td>
    <td style="min-width:210px"><select data-li="${i}" data-k="acct" aria-label="Akun baris ${i + 1}">${acctOpts(filt, l.acct)}</select></td>
    ${qty ? `<td style="width:80px"><input data-li="${i}" data-k="qty" type="number" min="0" step="1" value="${esc(l.qty)}" aria-label="Qty baris ${i + 1}"></td><td style="width:130px"><input data-li="${i}" data-k="price" type="number" min="0" step="1" value="${esc(l.price)}" aria-label="Harga baris ${i + 1}"></td><td class="n" data-amt="${i}">${fmt(num(l.qty) * num(l.price))}</td>`
          : `<td style="width:150px"><input data-li="${i}" data-k="amount" type="number" min="0" step="1" value="${esc(l.amount)}" aria-label="Jumlah baris ${i + 1}"></td>`}
    <td class="del"><button class="btn sm" type="button" data-delline="${i}" aria-label="Hapus baris ${i + 1}">×</button></td></tr>`).join("")}</tbody></table></div><button class="btn sm" type="button" id="addLine">+ Baris</button>
    ${t === "receipt" ? '<p class="hint">Paket langganan yang dibayar di muka: pilih akun 2102 Pendapatan Diterima di Muka, lalu akui sebagai penjualan lewat Jurnal Umum di akhir bulan.</p>' : ""}
`;
}
function blankBillLine() { return { kategori: "", desc: "", sku: "", qty: 1, uomBuy: "", conv: 1, uom: "", price: "", mPrice: 0, cat: F ? ccDefault(F.kind, F.orderType, "") : "COGS" }; }
/* ---- baris pembelian: UOM beli + konversi ke UOM master ----
 * qty & harga diisi dalam UOM beli; jumlah = qty × harga.
 * Bila UOM beli ≠ UOM master, konversi wajib (1 UOM beli = x UOM master) dan qty stok = qty × konversi. */
const uomEq = (a, b) => normKey(a) === normKey(b);
const lineSame = l => !l.uom || !l.uomBuy || uomEq(l.uomBuy, l.uom);
const lineQtyUom = l => lineSame(l) ? num(l.qty) : Math.round(num(l.qty) * num(l.conv) * 1e6) / 1e6;
function convHint(l) {
  if (!l.uom || lineSame(l)) return "";
  return num(l.conv) > 0 && num(l.qty) > 0 ? "= " + fmtQty(lineQtyUom(l)) + " " + esc(l.uom) : "1 " + esc(String(l.uomBuy).toUpperCase()) + " = ? " + esc(l.uom);
}
function billLinesHtml() {
  const uoms = [...new Set(S.master.rows.map(r => String(r[5] || "").toUpperCase()).filter(Boolean))].sort();
  return `<datalist id="itemListAll">${itemOptions("")}</datalist><datalist id="uomList">${uoms.map(u => `<option value="${esc(u)}"></option>`).join("")}</datalist>
    <div class="tw"><table class="lines"><thead><tr><th>Kategori</th><th>Item Name</th><th class="n">Qty</th><th>UOM Beli</th><th class="n">Konversi</th><th>UOM</th><th class="n">Harga/UOM Beli (Rp)</th><th>Cost Center</th><th class="n">Jumlah (Rp)</th><th></th></tr></thead><tbody>${F.lines.map((l, i) => { const same = lineSame(l); return `<tr>
    <td style="min-width:110px"><input data-li="${i}" data-k="kategori" value="${esc(l.kategori)}" placeholder="Otomatis" class="auto" readonly tabindex="-1" aria-label="Kategori baris ${i + 1} (otomatis dari master item)"></td>
    <td style="min-width:190px"><input data-li="${i}" data-k="desc" list="itemListAll" value="${esc(l.desc)}" placeholder="Pilih item dari master" autocomplete="off" aria-label="Item name baris ${i + 1}"><div class="hint" data-skuh="${i}">${esc(l.sku || "")}</div></td>
    <td style="width:80px"><input data-li="${i}" data-k="qty" type="number" min="0" step="any" value="${esc(l.qty)}" aria-label="Qty baris ${i + 1}"></td>
    <td style="width:86px"><input data-li="${i}" data-k="uomBuy" list="uomList" value="${esc(l.uomBuy)}" placeholder="${esc(l.uom || "PCS")}" autocomplete="off" style="text-transform:uppercase" aria-label="UOM beli baris ${i + 1}"></td>
    <td style="width:96px"><input data-li="${i}" data-k="conv" type="number" min="0" step="any" value="${same ? "" : esc(l.conv)}" placeholder="${same ? "—" : "wajib"}" ${same ? "disabled" : ""} aria-label="Konversi baris ${i + 1}"><div class="hint" data-convh="${i}">${convHint(l)}</div></td>
    <td style="width:70px"><input data-li="${i}" data-k="uom" value="${esc(l.uom)}" placeholder="Otomatis" class="auto" readonly tabindex="-1" aria-label="UOM master baris ${i + 1}"></td>
    <td style="width:120px"><input data-li="${i}" data-k="price" type="number" min="0" step="1" value="${esc(l.price)}" aria-label="Harga per UOM beli baris ${i + 1}"></td>
    <td style="width:110px"><select data-li="${i}" data-k="cat" aria-label="Cost center baris ${i + 1}" title="${esc(PURCHASE_CATS.map(c => c.label + ": " + c.desc).join(" · "))}">${PURCHASE_CATS.filter(c => ccFor(F.kind, F.orderType).includes(c.key)).map(c => `<option value="${c.key}" ${l.cat === c.key ? "selected" : ""}>${c.label}</option>`).join("")}</select></td>
    <td class="n" data-amt="${i}">${fmt(round(num(l.qty) * num(l.price)))}</td>
    <td class="del"><button class="btn sm" type="button" data-delline="${i}" aria-label="Hapus baris ${i + 1}">×</button></td></tr>`; }).join("")}</tbody></table></div><button class="btn sm" type="button" id="addLine">+ Baris</button>
    <p class="hint">${F.kind === "bulk" ? "Pilihan item mengikuti <b>tipe order</b>: Packaging = kategori Packaging, Asset = kategori Asset, Bahan Baku = kategori selain keduanya. " : "Regular Order memakai master item selain kategori Packaging dan Asset (keduanya lewat Bulk Order). "}${S.master.meta ? "Item wajib dipilih dari master item; kategori dan UOM terisi otomatis dan terkunci. Isi <b>UOM Beli</b> sesuai satuan dari supplier. Bila sama dengan UOM, harga terisi dari master (bisa diubah). Bila berbeda, isi <b>konversi</b> (1 UOM beli = berapa UOM) dan harga per UOM beli. Jumlah = Qty × Harga. Stok dan recap memakai qty hasil konversi." : "Master item masih kosong. Minta administrator mengisinya di Setting › Master Item."} Item belum ada? Tambahkan dulu di Setting › Master Item.</p>`;
}
// item yang boleh dipilih: Single = selain Packaging & Asset; Bulk = sesuai tipe order
const itemAllowed = (it, kind = F ? F.kind : S.kind, ot = F ? F.orderType : "") => !!it && (kind === "bulk" ? catGroup(it.cat) === (ot || "Bahan Baku") : catGroup(it.cat) === "Bahan Baku");
const allowLabel = () => F && F.kind === "bulk" ? "tipe order " + (F.orderType || "Bahan Baku") : "Regular Order (selain Packaging & Asset)";
function itemOptions(cat) {
  const all = Object.values(S.master.byKey).filter(i => itemAllowed(i)).sort((a, b) => a.name.localeCompare(b.name));
  const first = cat && S.master.byCat[cat] ? all.filter(i => i.cat === cat) : [];
  const rest = first.length ? all.filter(i => i.cat !== cat) : all;
  return [...first, ...rest].map(i => `<option value="${esc(i.name)}" label="${esc(i.cat + (i.uom ? " · " + i.uom : ""))}"></option>`).join("");
}
function lineAmt(l) { if (F.type === "bill") return round(num(l.qty) * num(l.price)); return F.type === "invoice" ? round(num(l.qty) * num(l.price)) : round(num(l.amount)); }
function updateTotals() {
  if (!F) return; const t = F.type; let s = "";
  if (t === "journal") { const d = F.lines.reduce((a, l) => a + num(l.debit), 0), c = F.lines.reduce((a, l) => a + num(l.credit), 0); s = `Debit <b>${fmt(d)}</b> · Kredit <b>${fmt(c)}</b> ${round(d - c) ? '<span class="pill late">selisih ' + fmt(d - c) + "</span>" : d ? '<span class="pill ok">seimbang</span>' : ""}`; }
  else if (LINE_FILTER[t]) { F.lines.forEach((l, i) => { const c = document.querySelector(`[data-amt="${i}"]`); if (c) c.textContent = fmt(lineAmt(l)); }); s = `Total <b>${rp(F.lines.reduce((a, l) => a + lineAmt(l), 0))}</b>`; }
  else if (t === "app") s = `Uang masuk bersih <b>${rp(num(F.gross) - num(F.comm))}</b>` + (num(F.gross) ? ` <span class="hint">komisi ${(num(F.comm) / num(F.gross) * 100).toFixed(1).replace(".", ",")}%</span>` : "");
  else s = `Jumlah <b>${rp(num(F.amount))}</b>`;
  $("#fSum").innerHTML = s;
}
function buildTxn() {
  const t = F.type; const L = []; const dr = (acct, v, memo = "") => { if (round(v)) L.push({ acct, debit: round(v), credit: 0, memo }); }; const cr = (acct, v, memo = "") => { if (round(v)) L.push({ acct, debit: 0, credit: round(v), memo }); };
  if (!F.date) throw t === "billpay" ? "Isi tanggal bayar." : "Isi tanggal transaksi.";
  if (t === "billpay" && F.date < todayStr()) throw "Tanggal bayar tidak boleh mundur (minimal hari ini).";
  if (!myBranches().includes(F.branch)) throw "Pilih branch.";
  if (!F.no.trim()) throw t === "bill" ? "Isi No. PO." : "Isi nomor bukti.";
  if (S.txns.some(x => x.no === F.no.trim())) throw (t === "bill" ? "No. PO " : "Nomor bukti ") + F.no + " sudah dipakai. Ganti nomornya.";
  if (t === "bill") F.lines.forEach(l => { l.acct = (pcat(l.cat) || {}).acct || ""; });
  const lines = (F.lines || []).filter(l => lineAmt(l) || l.desc || num(l.debit) || num(l.credit) || (t !== "bill" && l.acct));
  if (t === "bill") lines.forEach((l, i) => {
    const n = i + 1, it = masterItem("", l.desc);
    if (!String(l.desc || "").trim()) throw "Isi item name di baris " + n + ".";
    if (!it) throw "Item \"" + l.desc + "\" di baris " + n + " belum ada di master item. Tambahkan dulu di Setting › Master Item.";
    if (!itemAllowed(it)) throw "Item " + it.name + " (kategori " + it.cat + ") di baris " + n + " tidak bisa dipilih untuk " + allowLabel() + ".";
    if (!ccFor(F.kind, F.orderType).includes(l.cat)) { l.cat = ccDefault(F.kind, F.orderType, it.cat); l.acct = (pcat(l.cat) || {}).acct || ""; }
    l.desc = it.name; l.kategori = it.cat; l.sku = it.sku || ""; l.uom = String(it.uom || l.uomBuy || "").toUpperCase();
    l.uomBuy = String(l.uomBuy || l.uom).trim().toUpperCase();
    if (num(l.qty) <= 0) throw "Isi qty di baris " + n + ".";
    if (!l.uomBuy) throw "Isi UOM beli di baris " + n + ".";
    if (!lineSame(l) && num(l.conv) <= 0) throw "Isi konversi di baris " + n + ": 1 " + l.uomBuy + " = berapa " + l.uom + "?";
    if (num(l.price) <= 0) throw "Isi harga per " + l.uomBuy + " di baris " + n + ".";
    if (!S.acc[l.acct]) throw "Akun " + l.acct + " untuk kategori " + l.cat + " belum ada. Tambahkan di menu Akuntansi.";
  });
  const needAcct = () => { if (!F.acct) throw "Pilih akun kas/bank."; };
  let total = 0, extra = {};
  if (["invoice", "receipt", "bill", "spend", "receive"].includes(t)) {
    if (!lines.length) throw "Tambahkan minimal satu baris dengan jumlah.";
    lines.forEach((l, i) => { if (!l.acct) throw "Pilih akun di baris " + (i + 1) + "."; if (lineAmt(l) <= 0) throw "Jumlah di baris " + (i + 1) + " harus lebih dari 0."; });
    total = lines.reduce((a, l) => a + lineAmt(l), 0);
    extra.items = lines.map(l => {
      if (t === "bill") {
        // qty & price disimpan dalam UOM master (dipakai stok, recap, detail); data pembelian asli di qtyBuy/uomBuy/conv/priceBuy
        const qU = lineQtyUom(l), amt = lineAmt(l), same = lineSame(l);
        return { desc: l.desc || "", acct: l.acct, cat: l.cat, kategori: l.kategori, sku: l.sku || "", uom: l.uom, qty: qU, price: qU ? Math.round(amt / qU * 100) / 100 : 0, amount: amt,
                 qtyBuy: num(l.qty), uomBuy: l.uomBuy, conv: same ? 1 : num(l.conv), priceBuy: num(l.price) };
      }
      return { desc: l.desc || "", acct: l.acct, qty: t === "invoice" ? num(l.qty) : 1, price: t === "invoice" ? num(l.price) : lineAmt(l), amount: lineAmt(l) };
    });
  }
  if (t === "invoice") { if (!F.contactId) throw "Pilih pelanggan."; dr(AR, total, "Piutang " + contactName(F.contactId)); lines.forEach(l => cr(l.acct, lineAmt(l), l.desc)); extra.due = F.due || ""; }
  if (t === "bill") {
    F.supplier = String(F.supplier || "").trim();
    if (!allowedBatches().includes(F.batch)) throw "Pilih batch (hanya 2 batch sebelumnya sampai 2 batch sesudah batch berjalan).";
    if (!F.supplier) throw "Isi supplier.";
    if (!PAY_KEYS.includes(F.payType)) throw "Pilih jenis pembayaran.";
    if (F.kind === "bulk" && !ORDER_TYPES.includes(F.orderType)) throw "Pilih tipe order.";
    extra.kind = F.kind === "bulk" ? "bulk" : "single"; if (F.kind === "bulk") extra.orderType = F.orderType;
    lines.forEach(l => dr(l.acct, lineAmt(l), l.cat + " · " + (l.kategori ? l.kategori + " · " : "") + l.desc + " " + fmtQty(num(l.qty)) + " " + l.uomBuy + (lineSame(l) ? "" : " (" + fmtQty(lineQtyUom(l)) + " " + l.uom + ")")));
    // semua PO menunggu pembayaran Finance
    cr(AP, total, "Utang " + F.supplier); extra.due = ""; extra.payType = F.payType;
    extra.contactName = F.supplier; extra.batch = String(F.batch || "").trim();
  }
  if (t === "receipt") { needAcct(); dr(F.acct, total); lines.forEach(l => cr(l.acct, lineAmt(l), l.desc)); }
  if (t === "spend") { needAcct(); lines.forEach(l => dr(l.acct, lineAmt(l), l.desc)); cr(F.acct, total); }
  if (t === "receive") { needAcct(); dr(F.acct, total); lines.forEach(l => cr(l.acct, lineAmt(l), l.desc)); }
  if (t === "transfer") { needAcct(); if (!F.acct2 || F.acct2 === F.acct) throw "Pilih rekening tujuan yang berbeda."; total = round(num(F.amount)); if (total <= 0) throw "Isi jumlah transfer."; dr(F.acct2, total); cr(F.acct, total); }
  if (t === "app") { needAcct(); const g = round(num(F.gross)), c = round(num(F.comm)); if (g <= 0) throw "Isi penjualan kotor."; if (c < 0 || c > g) throw "Komisi harus antara 0 dan penjualan kotor."; total = g - c; dr(F.acct, total, "Pencairan " + F.platform); dr(COMM, c, "Komisi " + F.platform); cr(APPSALES, g, "Penjualan " + F.platform); extra.platform = F.platform; extra.gross = g; extra.comm = c; }
  if (t === "custpay" || t === "billpay") {
    needAcct(); const r = S.txns.find(x => x.id === F.refId); if (!r) throw "Pilih " + (t === "custpay" ? "invoice" : "tagihan") + " yang dibayar.";
    total = round(num(F.amount)); if (total <= 0) throw "Isi jumlah pembayaran.";
    if (outstanding(r) <= 0) throw r.no + " sudah dibayar.";
    if (t === "custpay" && total > outstanding(r)) throw "Jumlah melebihi sisa " + rp(outstanding(r)) + ".";
    if (t === "billpay") {
      if (kindOf(r) === "bulk") { if (total > outstanding(r)) throw "Jumlah melebihi sisa " + rp(outstanding(r)) + "."; }
      else if (!openBatches().includes(r.batch)) throw "PO ini di luar batch yang dibuka (2 batch sebelumnya sampai 2 batch sesudahnya).";
      extra.payType = r.payType || "Full Payment"; extra.kind = kindOf(r);
    }
    if (t === "custpay") { dr(F.acct, total); cr(AR, total, "Pelunasan " + r.no); } else { dr(AP, total, "Pelunasan " + r.no); cr(F.acct, total); }
    extra.refId = r.id; extra.refNo = r.no; extra.batch = r.batch || ""; F.contactId = r.contactId || F.contactId;
  }
  if (t === "journal") {
    lines.forEach((l, i) => { if (!l.acct) throw "Pilih akun di baris " + (i + 1) + "."; if (num(l.debit) && num(l.credit)) throw "Baris " + (i + 1) + ": isi debit atau kredit saja."; if (!num(l.debit) && !num(l.credit)) throw "Baris " + (i + 1) + " belum ada jumlahnya."; });
    if (lines.length < 2) throw "Jurnal butuh minimal dua baris.";
    lines.forEach(l => num(l.debit) ? dr(l.acct, num(l.debit), l.memo) : cr(l.acct, num(l.credit), l.memo));
    const d = L.reduce((a, l) => a + l.debit, 0), c = L.reduce((a, l) => a + l.credit, 0);
    if (d !== c) throw "Debit (" + fmt(d) + ") dan kredit (" + fmt(c) + ") harus sama."; total = d;
  }
  const d = L.reduce((a, l) => a + l.debit, 0), c = L.reduce((a, l) => a + l.credit, 0);
  if (d !== c || !L.length) throw "Jurnal tidak seimbang. Periksa isian.";
  return Object.assign({ type: t, branch: F.branch, no: F.no.trim(), date: F.date, memo: F.memo.trim(), contactId: F.contactId || "", contactName: contactName(F.contactId) || "", total: round(total), lines: L, createdAt: new Date().toISOString() }, extra);
}
/* Peringatan: harga per UOM master hasil input berbeda > 30% dari harga master item (tetap boleh disimpan) */
const PRICE_WARN = 0.3;
function priceWarnings(doc) {
  if (doc.type !== "bill") return [];
  return (doc.items || []).flatMap(i => {
    const ref = masterPrice(masterItem("", i.desc), doc.contactName);
    if (!ref || !i.price) return [];
    const diff = (i.price - ref) / ref;
    return Math.abs(diff) > PRICE_WARN ? [`${i.desc}: Rp${fmt(Math.round(i.price))}/${i.uom} vs master Rp${fmt(ref)}/${i.uom} (${diff > 0 ? "+" : ""}${Math.round(diff * 100)}%)`] : [];
  });
}
async function saveForm() {
  let doc; try { doc = buildTxn(); } catch (e) { $("#fErr").textContent = typeof e === "string" ? e : "Periksa kembali isian."; return; }
  const btn = $("#fSave");
  const warns = priceWarnings(doc);
  if (warns.length && !F.warnOk) {
    F.warnOk = true; btn.textContent = "Tetap simpan";
    $("#fErr").textContent = "Harga jauh dari master, cek lagi konversi/harga: " + warns.join("; ") + ". Klik Tetap simpan kalau sudah benar.";
    return;
  }
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    if (doc.type === "bill" && doc.contactName) {
      let c = S.contacts.find(x => normKey(x.name) === normKey(doc.contactName));
      if (!c) { const ref = S.db.collection("contacts").doc(); await ref.set({ name: doc.contactName, kind: "Supplier", phone: "", note: "Dari master vendor" }); c = { id: ref.id }; }
      doc.contactId = c.id;
    }
    if (doc.no === F.autoNo || doc.type === "billpay") doc.no = await assignNo(doc.type, doc.date);
    const ref = await S.db.collection("txns").add(doc); lsSet("hg_lastBranch", doc.branch); if (doc.type === "bill") lsSet("hg_lastBatch", doc.batch || "");
    closeModal(); toast(TYPES[doc.type].label + " " + doc.no + " tersimpan." + (doc.type === "billpay" && kindOf(doc) === "bulk" ? (() => { const r = S.txns.find(x => x.id === doc.refId); const sisa = r ? Math.max(0, round(num(r.total) - paidFor(r.id) - num(doc.total))) : 0; return sisa ? " Sisa " + rp(sisa) + "." : " PO lunas."; })() : "")); }
  catch (e) { handleWriteError(e); $("#fErr").textContent = writeMsg(e); btn.disabled = false; btn.textContent = "Simpan"; }
}
function writeMsg(e) { const c = e && e.code; return c === "quota_exceeded" ? "Kapasitas penyimpanan penuh. Hapus transaksi lama atau gabungkan penjualan harian." : c === "invalid_argument" || c === "permission-denied" ? "Penyimpanan ditolak. Role atau branch Anda tidak mengizinkan ini." : "Gagal menyimpan. Coba lagi sebentar."; }
function handleWriteError(e) { }

const TEMPLATES = {
  opname: [{ acct: "1104", memo: "Sisa bahan di gudang akhir bulan (hasil hitung fisik)", debit: "", credit: "" }, { acct: "5101", memo: "Dikurangkan dari COGS bulan ini", debit: "", credit: "" }],
  langganan: [{ acct: "2102", memo: "Paket langganan yang sudah dikirim", debit: "", credit: "" }, { acct: "4101", memo: "Pengakuan penjualan paket langganan", debit: "", credit: "" }],
  susut: [{ acct: "6107", memo: "Penyusutan bulanan (harga beli ÷ umur bulan)", debit: "", credit: "" }, { acct: "1203", memo: "Akumulasi penyusutan", debit: "", credit: "" }]
};

/* ---------- detail ---------- */
function openDetail(id) {
  const t = S.txns.find(x => x.id === id); if (!t) return;
  const payments = S.txns.filter(x => x.refId === id).sort((a, b) => a.date.localeCompare(b.date));
  const isDoc = t.type === "invoice" || t.type === "bill";
  const canW = !!S.db && canEditType(t.type, kindOf(t)) && !(t.type === "bill" && t.whGr);   // purchase dari GR tidak diedit manual
  let h = `<div class="dl"><div><span>Tanggal</span>${fmtDate(t.date)}</div><div><span>Branch</span>${canW ? `<span class="row" style="gap:6px"><select id="dBranch" aria-label="Branch transaksi"><option value="">—</option>${myBranches().map(b => `<option ${b === t.branch ? "selected" : ""}>${b}</option>`).join("")}</select><button class="btn sm" id="dBranchSave" data-id="${t.id}">Simpan</button></span>` : esc(t.branch || "—")}</div>${t.whGr ? "" : `<div><span>${t.type === "bill" ? "No. PO" : t.type === "billpay" ? "Kode bayar" : "No. bukti"}</span>${esc(t.no)}</div>`}<div><span>Jenis</span>${esc(TYPES[t.type]?.label || t.type)}</div>`;
  if (t.contactId || t.contactName) h += `<div><span>Supplier</span>${esc(contactName(t.contactId) || t.contactName)}</div>`;
  if (batchOf(t)) h += `<div><span>Batch</span>${esc(bFull(batchOf(t)))}</div>`;
  if (t.type === "billpay") { const r = S.txns.find(x => x.id === t.refId); if (r && r.whGr) h += `<div><span>No PO</span>${esc(r.whPo)}</div><div><span>No GR</span>${esc(r.whGr)}</div>`; }
  if (t.whGr) h += `<div><span>No PO</span>${esc(t.whPo)} <button class="btn sm" data-whpo="${esc(t.whPo)}">Buka PO</button></div><div><span>No GR</span>${esc(t.whGr)}</div><div><span>Tanggal kedatangan</span>${t.arrival ? fmtDate(t.arrival) : "—"}</div><div><span>Status PO WH</span>${whStatusOf(t.whPo) || "—"}</div>`;
  h += `<div><span>Order</span>${kindOf(t) === "bulk" ? "Bulk Order" + (t.orderType ? " · " + esc(t.orderType) : "") : "Regular Order"}</div>`;
  if (t.type === "bill" && kindOf(t) === "bulk") h += `<div><span>Dibayar Finance</span>${rp(paidFor(t.id))} <span class="muted">dari ${payments.length} pembayaran</span></div>`;
  else if (t.type === "bill" && isPaid(t) && !t.paidDirect) { const pd = paidFor(t.id), df = pd - num(t.total); h += `<div><span>Dibayar Finance</span>${rp(pd)}${df ? ` <span class="muted">(${df > 0 ? "+" : ""}${rp(df)} dari PO)</span>` : ""}</div>`; }
  if (t.due) h += `<div><span>Jatuh tempo</span>${fmtDate(t.due)}</div>`;
  if (t.refNo) h += `<div><span>Untuk</span>${esc(t.refNo)}</div>`;
  if (t.payType) h += `<div><span>Jenis pembayaran</span>${esc(t.payType)}</div>`;
  h += `<div><span>Jumlah</span><b>${rp(t.total)}</b></div>`;
  if (t.type === "bill" && t.final != null && !(kindOf(t) === "single" && isPaid(t))) h += `<div><span>Harga final Finance</span><b>${rp(t.final)}</b>${num(t.final) !== num(t.total) ? ` <span class="muted">(${rp(num(t.final) - num(t.total))} dari nilai GR)</span>` : ""}${t.payNote ? `<div class="muted">${esc(t.payNote)}</div>` : ""}</div>`;
  if (t.type === "bill" && t.rejected) h += `<div><span>Pembayaran</span><span class="pill late">Ditolak Finance</span> <span class="muted">${esc(t.payNote || "")}</span></div>`;
  if (t.createdAt) { const [dIn, tIn] = wibParts(t.createdAt); h += `<div><span>Diinput</span>${fmtDate(dIn)}, ${tIn} WIB</div>`; }
  if (isDoc) h += `<div><span>Status</span>${statusPill(t)} <div class="muted">Sisa ${rp(outstanding(t))}</div></div>`;
  h += `</div>${t.memo ? `<p style="margin:0">${esc(t.memo)}</p>` : ""}`;
  if (t.type === "bill" && t.items && t.items.length) h += `<div class="tw"><table><thead><tr><th>Kategori</th><th>Item Name</th><th class="n">Qty</th><th>UOM</th><th class="n">Harga</th><th>Cost Center</th><th class="n">Jumlah</th></tr></thead><tbody>${t.items.map(i => `<tr><td>${esc(i.kategori || "—")}</td><td>${esc(i.desc)}${i.sku ? `<div class="hint">${esc(i.sku)}</div>` : ""}</td><td class="n">${i.uom ? fmtQty(i.qty) : "—"}${buyHint(i)}</td><td>${esc(i.uom || "—")}</td><td class="n">${i.uom ? fmt(i.price) : "—"}${i.uomBuy && !uomEq(i.uomBuy, i.uom) ? `<div class="hint">${fmt(i.priceBuy)} / ${esc(i.uomBuy)}</div>` : ""}</td><td>${esc(i.cat || accLabel(i.acct))}</td><td class="n">${fmt(i.amount)}</td></tr>`).join("")}</tbody></table></div>`;
  else if (t.items && t.items.length) h += `<div class="tw"><table><thead><tr><th>Uraian</th><th>${t.type === "bill" ? "Kategori" : "Akun"}</th>${t.type === "invoice" ? '<th class="n">Qty</th><th class="n">Harga</th>' : ""}<th class="n">Jumlah</th></tr></thead><tbody>${t.items.map(i => `<tr><td>${esc(i.desc)}</td><td>${esc(i.cat ? i.cat : accLabel(i.acct))}</td>${t.type === "invoice" ? `<td class="n">${fmt(i.qty)}</td><td class="n">${fmt(i.price)}</td>` : ""}<td class="n">${fmt(i.amount)}</td></tr>`).join("")}</tbody></table></div>`;
  if (t.paidDirect) h += `<p class="muted" style="margin:0">Dibayar langsung dari ${esc(accName(t.payFrom))}.</p>`;
  else if (isDoc) h += `<h3 style="font-size:14px">Pembayaran</h3>${payments.length ? `<div class="tw"><table><tbody>${payments.map(p => `<tr class="click" data-txn="${p.id}"><td>${fmtDate(p.date)}</td><td>${esc(p.no)}</td><td>${esc(p.payType || "")}</td><td>${esc(accName(p.lines.find(l => l.acct !== AR && l.acct !== AP)?.acct))}</td><td class="n">${fmt(p.total)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted" style="margin:0">Belum ada pembayaran.</p>'}`;
  // purchase dari GR: approve / bayar hanya lewat menu Payment
  const canPay = isDoc && !t.whGr && (t.type === "invoice" ? outstanding(t) > 0 && canEditType("custpay") : canPayPO(t));
  if (t.whGr && t.type === "bill" && !isPaid(t) && !t.rejected) h += '<p class="hint" style="margin:0">Approve / pembayaran GR ini dilakukan Finance di menu Payment (klik PO, isi tanggal bayar, lalu Approve).</p>';
  const locked = isDoc && payments.length;
  h += `<div class="formfoot"><span class="sum"></span>${canPay ? `<button class="btn pri" data-pay="${t.id}">${t.type === "invoice" ? "Terima pembayaran" : t.whGr && kindOf(t) === "single" ? "Approve / Reject" : "Bayar tagihan"}</button>` : ""}
    ${canW && (t.type !== "billpay" || canDeletePay()) ? `<button class="btn danger" id="delTx" data-id="${t.id}" ${locked ? 'disabled title="Hapus pembayarannya dulu"' : ""}>Hapus transaksi</button>` : ""}<span class="err" id="fErr" role="alert">${locked ? "" : ""}</span></div>`;
  if (locked && canW) h += '<p class="hint keep">Transaksi ini sudah punya pembayaran. Hapus pembayarannya dulu bila ingin menghapus.</p>';
  F = null; openModal((kindOf(t) === "bulk" ? "Bulk Order · " : "") + TYPES[t.type]?.label + " " + (t.whGr ? t.whPo + " · GR " + t.whGr : t.no), h);
}
async function saveBranch(btn) {
  const b = $("#dBranch").value; if (!myBranches().includes(b)) { $("#fErr").textContent = "Pilih branch."; return; }
  btn.disabled = true;
  try { await S.db.doc("txns/" + btn.dataset.id).update({ branch: b }); toast("Branch diubah ke " + b + "."); closeModal(); }
  catch (e) { handleWriteError(e); $("#fErr").textContent = writeMsg(e); btn.disabled = false; }
}
async function deleteTxn(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik sekali lagi untuk menghapus"; return; }
  btn.disabled = true;
  try { await S.db.doc("txns/" + btn.dataset.id).delete(); closeModal(); toast("Transaksi dihapus."); }
  catch (e) { handleWriteError(e); $("#fErr").textContent = writeMsg(e); btn.disabled = false; }
}

/* ---------- accounts & contacts forms ---------- */
function openAccForm(code) {
  const a = code ? S.acc[code] : { code: "", name: "", cat: "Beban", kas: false };
  const used = code && S.txns.some(t => (t.lines || []).some(l => l.acct === code));
  openModal(code ? "Ubah akun " + code : "Akun baru", `<div class="fgrid">
    ${fld("Kode", `<input id="a_code" value="${esc(a.code)}" ${code ? "readonly" : ""} inputmode="numeric" placeholder="Misal 6111">`)}
    ${fld("Nama akun", `<input id="a_name" value="${esc(a.name)}">`)}
    ${fld("Kategori", `<select id="a_cat">${CATS.map(c => `<option ${c === a.cat ? "selected" : ""}>${c}</option>`).join("")}</select>`)}
    ${fld("Akun kas/bank?", `<label class="row" style="font-weight:500;color:var(--ink)"><input type="checkbox" id="a_kas" ${a.kas ? "checked" : ""}> Muncul di pilihan kas &amp; bank</label>`)}
  </div><p class="hint">Kategori menentukan posisi akun di laporan. Aset, HPP, dan Beban bersaldo normal debit; Liabilitas, Ekuitas, dan Pendapatan bersaldo normal kredit.</p>
  <div class="formfoot"><span class="sum"></span><span class="err" id="fErr" role="alert"></span>${code && !used ? `<button class="btn danger" id="aDel" data-code="${esc(code)}">Hapus akun</button>` : ""}<button class="btn" id="fCancel">Batal</button><button class="btn pri" id="aSave" data-code="${esc(code || "")}">Simpan</button></div>
  ${used ? '<p class="hint keep">Akun ini sudah dipakai di transaksi, jadi tidak bisa dihapus.</p>' : ""}`);
}
async function saveAcc(btn) {
  const code = ($("#a_code").value || "").trim(), name = $("#a_name").value.trim(), cat = $("#a_cat").value, kas = $("#a_kas").checked;
  if (!/^[0-9A-Za-z.-]{2,12}$/.test(code)) { $("#fErr").textContent = "Kode akun 2–12 karakter, angka atau huruf."; return; }
  if (!name) { $("#fErr").textContent = "Isi nama akun."; return; }
  if (!btn.dataset.code && S.acc[code]) { $("#fErr").textContent = "Kode " + code + " sudah dipakai."; return; }
  btn.disabled = true;
  try { await S.db.doc("accounts/" + code).set({ code, name, cat, kas }); closeModal(); toast("Akun " + code + " tersimpan."); }
  catch (e) { handleWriteError(e); $("#fErr").textContent = writeMsg(e); btn.disabled = false; }
}
function openContactForm(id) {
  const c = id ? S.contacts.find(x => x.id === id) : { name: "", kind: "Pelanggan", phone: "", note: "" };
  openModal(id ? "Ubah kontak" : "Kontak baru", `<div class="fgrid">
    ${fld("Nama", `<input id="c_name" value="${esc(c.name)}">`)}
    ${fld("Jenis", `<select id="c_kind">${["Pelanggan", "Supplier", "Pelanggan & Supplier"].map(k => `<option ${k === c.kind ? "selected" : ""}>${k}</option>`).join("")}</select>`)}
    ${fld("Telepon/WA", `<input id="c_phone" value="${esc(c.phone || "")}" inputmode="tel">`)}
    ${fld("Catatan", `<input id="c_note" value="${esc(c.note || "")}" placeholder="Alamat kirim, pantangan makanan, termin">`, true)}
  </div><div class="formfoot"><span class="sum"></span><span class="err" id="fErr" role="alert"></span><button class="btn" id="fCancel">Batal</button><button class="btn pri" id="cSave" data-id="${esc(id || "")}">Simpan</button></div>`);
}
async function saveContact(btn) {
  const name = $("#c_name").value.trim(); if (!name) { $("#fErr").textContent = "Isi nama kontak."; return; }
  const data = { name, kind: $("#c_kind").value, phone: $("#c_phone").value.trim(), note: $("#c_note").value.trim() };
  btn.disabled = true;
  try { const ref = btn.dataset.id ? S.db.doc("contacts/" + btn.dataset.id) : S.db.collection("contacts").doc(); await ref.set(data); closeModal(); toast("Kontak tersimpan."); }
  catch (e) { handleWriteError(e); $("#fErr").textContent = writeMsg(e); btn.disabled = false; }
}

/* ---------- events ---------- */
document.addEventListener("click", e => {
  const sk = e.target.closest("#skSave,#skPrev,#skAddBtn,[data-skdel]");
  if (sk) {
    const w = S.stkDraft[stkId(S.branch, S.stkBatch)];
    if (sk.id === "skSave") return saveStok(sk);
    if (sk.id === "skPrev") { const prev = S.stock[stkId(S.branch, prevBatch(S.stkBatch))]; if (!prev) return; const map = new Map(prev.items.map(r => [stkKey(r), r])); w.rows.forEach(r => { const p = map.get(stkKey(r)); if (p && p.curQty !== "") r.prevQty = num(p.curQty); }); prev.items.forEach(p => { if (num(p.curQty) > 0 && !w.rows.some(r => stkKey(r) === stkKey(p))) w.rows.push({ name: p.name, uom: p.uom, kategori: p.kategori, sku: p.sku, prevQty: num(p.curQty), curQty: "" }); }); w.dirty = true; toast("Stock awal diisi dari " + bFull(prevBatch(S.stkBatch)) + "."); return render(); }
    if (sk.id === "skAddBtn") { const v = $("#skAdd").value.trim(); if (!v) return; const it = masterItem("", v); const r = { name: it ? it.name : v, uom: it ? it.uom : "", kategori: it ? it.cat : "", sku: it ? it.sku : "", prevQty: "", curQty: "" }; if (w.rows.some(x => stkKey(x) === stkKey(r))) { toast("Item sudah ada di daftar."); return; } w.rows.push(r); w.dirty = true; return render(); }
    if (sk.dataset.skdel !== undefined) { w.rows.splice(+sk.dataset.skdel, 1); w.dirty = true; return render(); }
  }
  if (e.target.closest("#rcFcReload")) { const k = locOf(S.branch) + "|" + S.stkBatch; delete S.rcFc[k]; return renderRecap(); }
  if (e.target.closest("#rcSrcTg")) { S.rcSrc = !S.rcSrc; return renderRecap(); }
  const rc = e.target.closest("#rcSave,#rcCopy,#rcLock,#rcUnlock,#rcUnlockGo");
  if (rc) {
    if (rc.id === "rcSave") return saveRecap(rc);
    if (rc.id === "rcLock") return rcLock(rc);
    if (rc.id === "rcUnlock") return rcUnlockForm();
    if (rc.id === "rcUnlockGo") return rcUnlock(rc);
    const txt2 = [...document.querySelectorAll("#rcBody table")].map(t => [...t.rows].map(r => [...r.cells].map(c => { const i = c.querySelector("input"); return (i ? i.value : c.innerText).replace(/\s+/g, " ").trim(); }).join("\t")).join("\n")).join("\n\n");
    navigator.clipboard.writeText(txt2).then(() => toast("Recap disalin. Tempel di Excel atau Google Sheets."), () => toast("Browser menolak menyalin. Blok tabelnya lalu tekan Ctrl+C.")); return;
  }
  const dt = e.target.closest("[data-dtview],#dtCopy");
  if (dt) {
    const d = dtState();
    if (dt.dataset.dtview) { d.view = dt.dataset.dtview; return render(); }
    if (dt.id === "dtCopy") { const tbl = document.querySelector("#dtTbl table"); if (!tbl) return; const tsv = [...tbl.rows].map(r => [...r.cells].map(c => c.innerText.replace(/\s+/g, " ").trim()).join("\t")).join("\n"); navigator.clipboard.writeText(tsv).then(() => toast("Tabel disalin. Tempel di Excel atau Google Sheets."), () => toast("Browser menolak menyalin. Blok tabelnya lalu tekan Ctrl+C.")); return; }
  }
  const el = e.target.closest("[data-new],[data-txn],[data-ak],[data-newacc],[data-editacc],[data-newcontact],[data-editcontact],[data-pay],[data-delline],[data-tpl],#addLine,#fSave,#fCancel,#mClose,#delTx,#aSave,#aDel,#cSave,#rCopy,#syncBtn,#dBranchSave,#dReset");
  if (!el) { if (e.target.id === "modal") closeModal(); return; }
  if (el.dataset.new) return openForm(el.dataset.new);
  if (el.dataset.txn) return openDetail(el.dataset.txn);
  if (el.dataset.ak) { S.akTab = el.dataset.ak; return render(); }
  if (el.hasAttribute("data-newacc")) return openAccForm(null);
  if (el.dataset.editacc) return openAccForm(el.dataset.editacc);
  if (el.hasAttribute("data-newcontact")) return openContactForm(null);
  if (el.dataset.editcontact) return openContactForm(el.dataset.editcontact);
  if (el.dataset.pay) {
    const t = S.txns.find(x => x.id === el.dataset.pay);
    // Regular Order dari GR Warehouse: Finance menentukan nominal final lalu Approve / Reject di jendela PO
    if (t && t.type === "bill" && t.whGr) { closeModal(); return whOpen(t.whPo, "payment"); }
    closeModal(); return openForm(t.type === "invoice" ? "custpay" : "billpay", { refId: t.id });
  }
  if (el.dataset.delline !== undefined && F) { F.lines.splice(+el.dataset.delline, 1); if (!F.lines.length) addLine(); $("#linesWrap").innerHTML = linesHtml(); return updateTotals(); }
  if (el.dataset.tpl && F) { F.lines = TEMPLATES[el.dataset.tpl].map(l => ({ ...l })); if (!F.memo) { F.memo = el.textContent + " " + monthLabel(F.date.slice(0, 7)); $("#f_memo").value = F.memo; } $("#linesWrap").innerHTML = linesHtml(); return updateTotals(); }
  switch (el.id) {
    case "addLine": addLine(); $("#linesWrap").innerHTML = linesHtml(); return updateTotals();
    case "fSave": return saveForm();
    case "fCancel": case "mClose": return closeModal();
    case "delTx": return deleteTxn(el);
    case "aSave": return saveAcc(el);
    case "cSave": return saveContact(el);
    case "aDel": return deleteAcc(el);
    case "rCopy": return copyReport(el);
    case "syncBtn": return syncMaster(el);
    case "dBranchSave": return saveBranch(el);
    case "dReset": S.dBatch = ""; S.byear.dBatch = ""; S.dCC = ""; S.dOT = ""; S.dScope = "period"; S.branch = ""; enforceBranch(); lsSet("hg_branch", S.branch); $("#branch").value = S.branch; return render();
  }
});
function addLine() { F.lines.push(F.type === "journal" ? { acct: "", memo: "", debit: "", credit: "" } : F.type === "invoice" ? { desc: "", acct: "4103", qty: 1, price: "" } : F.type === "bill" ? blankBillLine() : { desc: "", acct: "", amount: "" }); }
async function deleteAcc(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  try { await S.db.doc("accounts/" + btn.dataset.code).delete(); closeModal(); toast("Akun dihapus."); } catch (e) { $("#fErr").textContent = writeMsg(e); }
}
async function copyReport(btn) {
  const tbl = document.querySelector("#report table"); if (!tbl) return;
  const tsv = [...tbl.rows].map(r => [...r.cells].map(c => c.innerText.replace(/\s+/g, " ").trim()).join("\t")).join("\n");
  try { await navigator.clipboard.writeText(tsv); toast("Laporan disalin. Tempel di Excel atau Google Sheets."); } catch { toast("Browser menolak menyalin. Blok tabelnya lalu tekan Ctrl+C."); }
}
function billLineChanged(i, k) {
  const l = F.lines[i];
  const q = key => document.querySelector(`[data-li="${i}"][data-k="${key}"]`);
  const put = (key, v) => { l[key] = v; const el = q(key); if (el && document.activeElement !== el) el.value = v; };
  const paint = () => {
    const same = lineSame(l), c = q("conv");
    if (c) { c.disabled = same; c.placeholder = same ? "—" : "wajib"; if (same) c.value = ""; }
    const h = document.querySelector(`[data-convh="${i}"]`); if (h) h.innerHTML = convHint(l);
    const u = q("uomBuy"); if (u) u.placeholder = l.uom || "PCS";
  };
  // UOM beli sama -> harga master (bisa diubah); berbeda -> harga dikosongkan & konversi wajib
  const applyUom = force => {
    const same = lineSame(l);
    if (!force && l._same === same) return paint();
    l._same = same;
    if (same) { l.conv = 1; put("price", l.mPrice || ""); }
    else { l.conv = ""; put("price", ""); }
    paint();
  };
  if (k === "desc") {
    const it0 = masterItem("", l.desc), it = itemAllowed(it0) ? it0 : null;
    const fe = $("#fErr"); if (fe) fe.textContent = it0 && !it ? "Item " + it0.name + " (kategori " + it0.cat + ") tidak bisa dipilih untuk " + allowLabel() + "." : "";
    if (it && l.lastItem !== it.name) {
      l.lastItem = it.name; l.sku = it.sku || ""; put("kategori", it.cat); put("uom", String(it.uom || "").toUpperCase());
      // UOM beli ikut item baru, kecuali sudah diubah manual (autoUom = false)
      if (!l.uomBuy || l.autoUom !== false) { put("uomBuy", l.uom); l.autoUom = true; }
      l.mPrice = masterPrice(it, F.supplier) || 0;
      l.cat = ccDefault(F.kind, F.orderType, it.cat); const cc = q("cat"); if (cc) cc.value = l.cat;
      applyUom(true);
    } else if (!it) {
      l.lastItem = ""; l.sku = ""; l.mPrice = 0; put("kategori", ""); put("uom", ""); paint();
    }
    const sh = document.querySelector(`[data-skuh="${i}"]`); if (sh) sh.textContent = l.sku || "";
  }
  if (k === "uomBuy") { l.uomBuy = String(l.uomBuy || "").toUpperCase(); l.autoUom = !l.uom || uomEq(l.uomBuy, l.uom); applyUom(false); }
  if (k === "conv" || k === "qty") paint();
}
document.addEventListener("input", e => {
  const el = e.target;
  if (el.id === "q") { S.q = el.value; return renderModuleTable(S.view.replace(/^b_/, "")); }
  if (el.id === "dtQ") { dtState().q = el.value; return renderDetailTable(); }
  if (el.dataset.sk !== undefined) { const w = S.stkDraft[stkId(S.branch, S.stkBatch)]; w.rows[+el.dataset.sk][el.dataset.skf] = el.value; return stkUpdateRow(+el.dataset.sk); }
  if (el.id === "period") return render();
  if (!F) return;
  const fe = $("#fErr"); if (fe && fe.textContent) fe.textContent = "";
  if (F.warnOk) { F.warnOk = false; const sb = $("#fSave"); if (sb) sb.textContent = "Simpan"; }
  if (el.dataset.f) {
    F[el.dataset.f] = el.classList.contains("money") ? String(moneyVal(el.value)) : el.value;
    if (el.dataset.f === "supplier" && F.type === "bill") F.lines.forEach((l, i) => { const it = masterItem("", l.desc); const pr = masterPrice(it, F.supplier); if (it && pr) { l.mPrice = pr; if (lineSame(l) && !num(l.price)) { l.price = pr; const pIn = document.querySelector(`[data-li="${i}"][data-k="price"]`); if (pIn) pIn.value = pr; } } });
    if (el.dataset.f === "refId") { const r = S.txns.find(t => t.id === el.value); if (r) { F.amount = outstanding(r); $("#f_amount").value = moneyFmt(F.amount); if (r.branch) { F.branch = r.branch; $("#f_branch").value = r.branch; } } applyPayType(); }
    if (el.dataset.f === "date" && F.type === "billpay") { F.no = F.autoNo = nextNo("billpay", F.date || todayStr()); const n = $("#f_noShow"); if (n) n.value = F.no; }
    if (el.dataset.f === "amount" && F.type === "billpay") { const h = $("#payHint"); if (h) h.textContent = payHint(); }
    if (el.dataset.f === "orderType" && F.type === "bill") {
      const before = F.lines.length; F.lines = F.lines.filter(l => !l.desc || itemAllowed(masterItem("", l.desc)));
      F.lines.forEach(l => { if (!ccFor(F.kind, F.orderType).includes(l.cat)) l.cat = ccDefault(F.kind, F.orderType, l.kategori); });
      if (!F.lines.length) F.lines = [blankBillLine()];
      $("#linesWrap").innerHTML = linesHtml(); if (F.lines.length < before || before !== F.lines.length) toast("Item yang tidak sesuai tipe order " + F.orderType + " dihapus dari PO.");
    }
  }
  if (el.dataset.li !== undefined) {
    const l = F.lines[+el.dataset.li]; l[el.dataset.k] = el.value;
    if (F.type === "bill") billLineChanged(+el.dataset.li, el.dataset.k);
    if (F.type === "journal" && (el.dataset.k === "debit" || el.dataset.k === "credit") && el.value) {
      // a two-line journal mirrors the amount to the other side
      if (F.lines.length === 2) { const o = F.lines[1 - +el.dataset.li], ok = el.dataset.k === "debit" ? "credit" : "debit"; if (!num(o.debit) && !num(o.credit) || num(o[ok])) { o[ok] = el.value; o[el.dataset.k] = ""; const inpO = document.querySelector(`[data-li="${1 - +el.dataset.li}"][data-k="${ok}"]`); if (inpO) inpO.value = el.value; } }
    }
  }
  updateTotals();
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.id === "dScope") { S.dScope = el.value; return render(); }
  if (el.id === "skBranch") { S.branch = el.value; lsSet("hg_branch", S.branch); $("#branch").value = S.branch; return render(); }
  if (el.id === "skBatch") { S.stkBatch = el.value; return render(); }
  if (el.id === "rcBranch") { S.branch = el.value; lsSet("hg_branch", S.branch); $("#branch").value = S.branch; return render(); }
  if (el.id === "rcBatch") { S.stkBatch = el.value; return render(); }
  if (el.id === "rcStart" || el.dataset.rc !== undefined) {
    if (!S.rcDraft[stkId(S.branch, S.stkBatch)]) return;
    rcCommit(el);
    setTimeout(() => { const a = document.activeElement, k = a && a.dataset ? a.dataset.rc : null; renderRecap(); if (k) { const n = document.querySelector(`[data-rc="${CSS.escape(k)}"]`); if (n) n.focus(); } }, 0);
    return;
  }
  if (el.id === "dtBatch") { dtState().batch = el.value; return renderDetailTable(); }
  if (el.id === "dtPt") { dtState().pt = el.value; return renderDetailTable(); }
  if (el.id === "pyBatch") { S.pyBatch = el.value; S.wh.pg = 1; return render(); }
  if (el.id === "pyPt") { (S.pf || (S.pf = { pt: "", st: "belum" })).pt = el.value; return render(); }
  if (el.id === "pySt") { (S.pf || (S.pf = { pt: "", st: "belum" })).st = el.value; return render(); }
  if (el.id === "dtSt") { dtState().st = el.value; return renderDetailTable(); }
  if (el.id === "dtCC") { dtState().cc = el.value; return renderDetailTable(); }
  if (el.id === "dtBranch") { S.branch = el.value; lsSet("hg_branch", S.branch); $("#branch").value = S.branch; $("#viewTitle").textContent = viewTitle(); return renderDetailTable(); }
  if (el.id === "dBatch") { S.dBatch = el.value; return render(); }
  if (el.id === "dCC") { S.dCC = el.value; return render(); }
  if (el.id === "dOT") { S.dOT = el.value; return render(); }
  if (el.id === "hScope") { S.hScope = el.value; return render(); }
  if (el.id === "hBranch") { S.hBranch = el.value; return render(); }
  if (el.id === "dtOt") { dtState().ot = el.value; return renderDetailTable(); }
  if (el.id === "dBranch2") { S.branch = el.value; lsSet("hg_branch", S.branch); $("#branch").value = S.branch; return render(); }
  if (el.id === "branch") { S.branch = el.value; lsSet("hg_branch", S.branch); return render(); }
  if (el.id === "rType") { S.rep.type = el.value; $("#rAcctWrap").hidden = el.value !== "bb"; return renderReport(); }
  if (el.id === "rFrom") { S.rep.from = el.value; return renderReport(); }
  if (el.id === "rTo") { S.rep.to = el.value; return renderReport(); }
  if (el.id === "rAcct") { S.rep.acct = el.value; return renderReport(); }
  if (F && (el.dataset.f || el.dataset.li !== undefined)) el.dispatchEvent(new Event("input", { bubbles: true }));
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#modal").hidden) closeModal(); });

/* ---------- data ---------- */
let rerenderT = null;
function scheduleRender() {
  clearTimeout(rerenderT);
  rerenderT = setTimeout(() => { if ($("#modal").hidden) render(); else if (!F) { /* detail open: leave it */ } }, 60);
}
async function init() {
  $("#period").value = todayStr().slice(0, 7);
  route();
  let db = null;
  try { db = (typeof claude !== "undefined" && claude.use) ? await claude.use("db") : null; } catch { db = null; }
  S.db = db; S.dbChecked = true;
  if (!db) { setStatus("Penyimpanan tidak tersedia", true); S.canWrite = false; render(); return; }
  try { const u = await claude.use("user"); if (u && u.role) S.me = { username: u.username, email: String(u.email || "").toLowerCase(), name: u.name || "", role: u.role, branch: u.branch || "" }; } catch { }
  if (!S.me) { setStatus("Akun belum terdaftar", true); render(); return; }
  if (!seesAll() && !S.me.branch) { S.me = null; setStatus("Akun belum punya branch", true); render(); return; }
  hookAccess(db); hookBatches(db);
  // user yang dibatasi branch hanya mengambil data branch-nya (aturan akses database juga hanya mengembalikan branch-nya)
  const scoped = col => seesAll() ? db.collection(col) : db.collection(col).where("branch", "==", S.me.branch);
  const timer = setTimeout(() => setStatus("Disconnected", true), 10000);
  const confirmed = { a: false, c: false, t: false };
  const done = (k, snap) => { S.ready[k] = true; if (!snap.metadata.fromCache) confirmed[k] = true; if (confirmed.a && confirmed.c && confirmed.t) { clearTimeout(timer); setStatus("Connected"); } scheduleRender(); };
  const fail = e => { clearTimeout(timer); setStatus(e && e.code === "revoked" ? "Akses berubah. Muat ulang halaman." : "Disconnected", true); };
  db.collection("accounts").onSnapshot(s => { S.accounts = s.docs.map(d => ({ ...d.data(), code: d.id })).filter(a => a.name).sort((a, b) => String(a.code).localeCompare(String(b.code))); S.acc = Object.fromEntries(S.accounts.map(a => [a.code, a])); done("a", s); }, fail);
  db.collection("contacts").onSnapshot(s => { S.contacts = s.docs.map(d => ({ ...d.data(), id: d.id })).filter(c => c.name); done("c", s); }, fail);
  scoped("stock").onSnapshot(s => { S.stock = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); scheduleRender(); }, () => {});
  scoped("recap").onSnapshot(s => { S.recap = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); scheduleRender(); }, () => {});
  db.collection("master").onSnapshot(s => {
    const docs = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); const meta = docs.meta || null; const rows = [];
    if (meta) for (let i = 0; i < meta.chunks; i++) (docs["vendor_" + i]?.rows || []).forEach(r => rows.push([r.c, r.s, r.n, r.v, r.p, r.u]));
    buildMaster(rows, meta); scheduleRender();
  }, () => {});
  // S.txnsAll = semua bisnis (Main Dashboard & Laporan); S.txns = bisnis aktif (proses per bisnis)
  scoped("txns").onSnapshot(s => { S.txnsAll = s.docs.map(d => ({ ...d.data(), id: d.id })); S.txns = S.txnsAll.filter(t => (t.bisnis || "HG") === curBis()); done("t", s); if (!s.metadata.fromCache) syncCounters(); }, fail);
}
window.addEventListener("hashchange", route);
let started = false;
const start = () => { if (!started) { started = true; init(); } };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

/* menu laci di HP */
document.addEventListener("click", e => {
  const t = e.target.closest && e.target.closest("#navToggle");
  if (t) { const open = document.body.classList.toggle("navopen"); t.setAttribute("aria-expanded", String(open)); return; }
  if (e.target.closest && e.target.closest("#nav a[href]")) { document.body.classList.remove("navopen"); const b = $("#navToggle"); if (b) b.setAttribute("aria-expanded", "false"); }
});
window.addEventListener("hashchange", () => document.body.classList.remove("navopen"));
