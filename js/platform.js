/* HealthyGo – lapisan platform untuk Supabase.
 *
 * app.js & access.js memanggil kemampuan lewat `claude.use(...)`:
 *   claude.use("db")    -> database dengan API mirip Firestore (collection/doc/onSnapshot/set/update/delete/add/batch)
 *                          di sini: tabel Supabase { id, data jsonb } + Realtime
 *   claude.use("mcp")   -> mcp.callTool("Google Sheets", tool, input) => Apps Script SheetsProxy (POST)
 *   claude.use("user")  -> profil akun: { username, name, role, branch }
 *   claude.use("admin") -> { createLogin, setPassword } untuk menu Akun (login username + password, tanpa email)
 */
(function () {
  "use strict";
  const cfg = window.HG_CONFIG || {};
  if (!window.supabase || !cfg.supabaseUrl || /ISI_/.test(cfg.supabaseUrl + " " + cfg.supabaseKey)) {
    console.error("HealthyGo: isi js/config.js dulu (supabaseUrl & supabaseKey).");
    document.addEventListener("DOMContentLoaded", () => {
      const v = document.getElementById("view");
      if (v) v.innerHTML = '<div class="banner">Konfigurasi belum diisi. Buka <b>js/config.js</b> lalu isi supabaseUrl dan supabaseKey (Langkah 4 di panduan).</div>';
    });
    window.claude = { use: async () => null };
    return;
  }
  // bisnis aktif (HG / BK / ALL). Dikirim ke database lewat header x-bisnis; ganti bisnis = muat ulang halaman.
  const BIS_LIST = ["HG", "BK"];
  let BIS = "HG"; try { const v = sessionStorage.getItem("hg_bisnis"); if (v && BIS_LIST.includes(v)) BIS = v; } catch { }
  try { document.body.dataset.bisnis = BIS; } catch { }
  window.HG_BISNIS = { cur: BIS, list: BIS_LIST, set(v) { try { sessionStorage.setItem("hg_bisnis", v); } catch { } location.reload(); } };
  // tabel dimuat untuk semua bisnis (Main Dashboard & Laporan lintas bisnis); proses dipisah di aplikasi per bisnis aktif
  const bisOk = () => true;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    global: { headers: { "x-bisnis": BIS } }
  });
  const siteUrl = () => location.origin + location.pathname;
  // header bisnis per permintaan: Main Dashboard & Laporan memakai filter bisnis sendiri (window.HG_VIEW_BIS), selain itu bisnis aktif
  const _rpc = sb.rpc.bind(sb);
  const rpcB = (fn, args, opts) => { const b = _rpc(fn, args, opts), v = (window.HG_VIEW_BIS && window.HG_VIEW_BIS()) || BIS; return v !== BIS && b && b.setHeader ? b.setHeader("x-bisnis", v) : b; };
  // Login dengan username: di Supabase Auth disimpan sebagai <username>@hg.local (tidak pernah dikirimi email).
  // Akun lama yang memakai email asli tetap bisa masuk dengan mengetik emailnya.
  const LOGIN_DOMAIN = "hg.local";
  const toEmail = u => { u = String(u || "").trim().toLowerCase(); return u.includes("@") ? u : u + "@" + LOGIN_DOMAIN; };

  /* =================== database =================== *
   * Aplikasi bekerja dengan "dokumen" (txns, stock, recap, ...). Lapisan ini menerjemahkannya
   * ke tabel Supabase berkolom (purchases, payments, stock_counts, ...) lewat SPECS di bawah.
   * API ke aplikasi tetap mirip Firestore: collection/where/onSnapshot/doc/get/set/update/delete/add/batch. */
  const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const newId = () => { const c = "abcdefghijklmnopqrstuvwxyz0123456789", a = crypto.getRandomValues(new Uint8Array(20)); return Array.from(a, b => c[b % 36]).join(""); };
  const N = v => v === null || v === undefined || v === "" ? 0 : Number(v);
  const NN = v => v === null || v === undefined || v === "" ? null : Number(v);        // angka atau null
  const E = v => v === null || v === undefined ? "" : v;                                 // null -> ""
  const fq = n => (+n || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
  const AP = "2101";
  function dbErr(e) {
    if (!e) return e;
    const denied = e.code === "42501" || /row-level security|permission denied|hanya administrator|tidak diizinkan/i.test(e.message || "");
    return { code: denied ? "permission-denied" : (e.code || "unknown"), message: e.message || String(e) };
  }
  const denied = () => ({ code: "permission-denied", message: "Ditolak" });
  async function q(promise) { const { data, error } = await promise; if (error) throw dbErr(error); return data; }

  /* ---- konversi dokumen <-> baris ---- */
  function billFromRows(rs) {
    rs = rs.slice().sort((a, b) => a.line_no - b.line_no);
    const h = rs[0];
    const items = rs.map(r => ({ desc: r.item_name, acct: r.account_code, cat: r.cost_center, kategori: r.category, sku: r.sku, uom: r.uom,
      qty: N(r.qty), price: N(r.price), amount: N(r.amount), cost: r.cost_amount == null ? null : N(r.cost_amount), qtyBuy: N(r.qty_buy), uomBuy: r.uom_buy, conv: N(r.conversion) || 1, priceBuy: N(r.price_buy) }));
    const d = { type: "bill", no: h.po_no, date: h.po_date, branch: h.branch, batch: h.batch, contactId: E(h.vendor_id), contactName: h.vendor_name,
      memo: h.memo, total: N(h.po_total), due: E(h.due_date), payType: h.payment_type || "Full Payment", kind: h.order_kind || "single", orderType: h.order_type || "", whPo: h.wh_po_no || "", whGr: h.wh_gr_no || "", bisnis: h.bisnis || "HG", arrival: E(h.arrival_date), final: h.final_amount == null ? null : N(h.final_amount), bill: h.bill_amount == null ? null : N(h.bill_amount), rejected: !!h.pay_rejected, payNote: h.pay_note || "", invoiceNo: h.invoice_no || "", invoiceDate: E(h.invoice_date), payBank: h.pay_bank || "", items, createdAt: h.created_at, createdBy: h.created_by };
    if (h.paid_direct) Object.assign(d, { paidDirect: true, payFrom: h.payment_method, payType: h.payment_type || "Full Payment", due: "" });
    d.lines = items.map(i => ({ acct: i.acct, debit: i.amount, credit: 0,
      memo: i.cat + " · " + (i.kategori ? i.kategori + " · " : "") + i.desc + " " + fq(i.qtyBuy) + " " + i.uomBuy + (i.uomBuy && i.uomBuy !== i.uom ? " (" + fq(i.qty) + " " + i.uom + ")" : "") }));
    d.lines.push({ acct: h.paid_direct ? h.payment_method : AP, debit: 0, credit: d.total, memo: (h.paid_direct ? "Bayar " : "Utang ") + (h.vendor_name || "pembelian") });
    return d;
  }
  function billToRows(d) {
    return (d.items || []).map((i, n) => ({
      line_no: n + 1, po_no: d.no, po_date: d.date, branch: d.branch, batch: d.batch || "", vendor_id: d.contactId || null, vendor_name: d.contactName || "",
      payment_method: d.paidDirect ? (d.payFrom || "") : "tempo", paid_direct: !!d.paidDirect, payment_type: d.payType || "Full Payment",
      due_date: d.due || null, memo: d.memo || "", po_total: N(d.total), category: i.kategori || "", sku: i.sku || "", item_name: i.desc || "",
      cost_center: i.cat || "", account_code: i.acct || "", qty_buy: i.qtyBuy ?? N(i.qty), uom_buy: i.uomBuy || i.uom || "", conversion: i.conv ?? 1,
      qty: N(i.qty), uom: i.uom || "", price_buy: i.priceBuy ?? N(i.price), price: N(i.price), amount: N(i.amount),
      created_at: d.createdAt || null, created_by: d.createdBy || null, order_kind: d.kind === "bulk" ? "bulk" : "single", order_type: d.orderType || "", wh_po_no: d.whPo || "", wh_gr_no: d.whGr || "", arrival_date: d.arrival || null }));
  }
  function payFromRow(r) {
    const amt = N(r.amount);
    return { type: "billpay", no: r.pay_no, date: r.pay_date, branch: r.branch, batch: r.batch, refId: r.purchase_id, refNo: r.po_no,
      contactId: E(r.vendor_id), contactName: r.vendor_name, payType: r.payment_type, kind: r.order_kind || "single", bisnis: r.bisnis || "HG", total: amt, memo: r.memo, createdAt: r.created_at, createdBy: r.created_by,
      lines: [{ acct: AP, debit: amt, credit: 0, memo: "Pelunasan " + r.po_no }, { acct: r.account_code, debit: 0, credit: amt, memo: "" }] };
  }
  function payToRow(id, d) {
    const cr = (d.lines || []).find(l => N(l.credit) > 0 && l.acct !== AP);
    const r = { id, pay_no: d.no, pay_date: d.date, branch: d.branch, batch: d.batch || "", purchase_id: d.refId || "", po_no: d.refNo || "",
      vendor_id: d.contactId || null, vendor_name: d.contactName || "", payment_type: d.payType || "Full Payment", account_code: cr ? cr.acct : (d.acct || ""),
      amount: N(d.total), memo: d.memo || "", order_kind: d.kind === "bulk" ? "bulk" : "single" };
    if (d.createdAt) r.created_at = d.createdAt;
    return r;
  }
  const RECAP_T = { "Bahan Baku": "target_bahan_baku", "Bumbu": "target_bumbu", "Lainnya": "target_lainnya", "Karbohidrat": "target_karbohidrat",
    "Sayur": "target_sayur", "Protein": "target_protein", "Buah/Pastry": "target_buah_pastry", "Gas LPG/Alam": "target_gas" };
  const PERM_COL = { dashboard: "perm_dashboard", pembelian: "perm_purchase", detail: "perm_purchase_detail", pembayaran: "perm_payment",
    stokawal: "perm_stock_prev", stokberjalan: "perm_stock_current", recap: "perm_cost_recap",
    b_dashboard: "perm_bulk_dashboard", b_pembelian: "perm_bulk_purchase", b_detail: "perm_bulk_purchase_detail", b_pembayaran: "perm_bulk_payment", b_stok: "perm_bulk_stock", home: "perm_main_dashboard",
    s_in: "perm_stk_in", s_out: "perm_stk_out", s_return: "perm_stk_return", s_waste: "perm_stk_waste", s_fix: "perm_stk_fix", s_cost: "perm_stk_cost", s_opname: "perm_stk_opname", s_card: "perm_stk_card", s_tf: "perm_stk_tf", s_resep: "perm_stk_resep" };
  const groupBy = (rows, k) => { const m = new Map(); for (const r of rows) { const g = m.get(r[k]); if (g) g.push(r); else m.set(r[k], [r]); } return m; };
  const one = (rows, pk, fn) => new Map(rows.map(r => [r[pk], fn(r)]));

  // Satu entri per koleksi aplikasi: tabel sumber, cara membangun dokumen, cara menulis.
  const SPECS = {
    txns: {
      tables: [{ t: "purchases", pk: "id", key: "purchase_id", branch: true }, { t: "payments", pk: "id", key: "id", branch: true }, { t: "pay_outside", pk: "purchase_id", key: "purchase_id" }],
      win: true,
      build: r => { const m = new Map(); for (const [id, rs] of groupBy(r.purchases, "purchase_id")) m.set(id, billFromRows(rs)); for (const p of r.payments) m.set(p.id, payFromRow(p));
        for (const o of r.pay_outside || []) { const d = m.get(o.purchase_id); if (d && d.type === "bill") { d.paidOutside = true; d.paidOutsideNote = o.note || ""; } } return m; },
      async write(id, d) {
        if (d.type === "bill") { if (!(d.items || []).length) throw { code: "invalid", message: "PO tanpa item" }; await q(rpcB("hg_save_purchase", { p_purchase_id: id, p_rows: billToRows(d) })); }
        else if (d.type === "billpay") { const rows = await q(sb.from("payments").upsert(payToRow(id, d)).select("id")); if (!rows.length) throw denied(); }
        else throw { code: "unsupported", message: "Jenis transaksi " + d.type + " tidak didukung" };
      },
      async remove(id) {
        const a = await q(sb.from("purchases").delete().eq("purchase_id", id).select("id"));
        const b = await q(sb.from("payments").delete().eq("id", id).select("id"));
        return a.length + b.length;
      }
    },
    contacts: {
      tables: [{ t: "vendors", pk: "id", key: "id" }],
      build: r => one(r.vendors, "id", v => ({ name: v.name, kind: v.kind, phone: v.phone, note: v.note })),
      write: (id, d) => upsertOne("vendors", { id, name: d.name || "", kind: d.kind || "Supplier", phone: d.phone || "", note: d.note || "" }, "id"),
      remove: id => delWhere("vendors", "id", id)
    },
    accounts: {
      tables: [{ t: "chart_of_accounts", pk: "code", key: "code" }],
      build: r => one(r.chart_of_accounts, "code", a => ({ code: a.code, name: a.name, cat: a.category, kas: a.is_cash })),
      write: (id, d) => upsertOne("chart_of_accounts", { code: id, name: d.name || "", category: d.cat || "", is_cash: !!d.kas }, "code"),
      remove: id => delWhere("chart_of_accounts", "code", id)
    },
    stock: {
      tables: [{ t: "stock_counts", pk: "id", key: "stock_id", branch: true }],
      build: r => { const m = new Map(); for (const [id, rs] of groupBy(r.stock_counts, "stock_id")) { rs.sort((a, b) => a.line_no - b.line_no); const h = rs[0];
        m.set(id, { branch: h.branch, batch: h.batch, kind: h.order_kind || "single", bisnis: h.bisnis || "HG", updatedAt: rs.reduce((x, y) => x > y.updated_at ? x : y.updated_at, ""), items: rs.map(x => ({ name: x.item_name, uom: x.uom,
          kategori: x.category, sku: x.sku, prevQty: N(x.prev_qty), buyQty: N(x.buy_qty), curQty: x.cur_qty === null ? "" : N(x.cur_qty), usedQty: x.used_qty === null ? "" : N(x.used_qty), price: N(x.price) })) }); } return m; },
      write: (id, d) => q(rpcB("hg_save_stock", { p_stock_id: id, p_rows: (d.items || []).map((i, n) => ({ line_no: n + 1, branch: d.branch, batch: d.batch,
        category: i.kategori || "", sku: i.sku || "", item_name: i.name || "", uom: i.uom || "", prev_qty: N(i.prevQty), buy_qty: N(i.buyQty), cur_qty: NN(i.curQty),
        used_qty: NN(i.usedQty), price: N(i.price), updated_at: d.updatedAt || null, order_kind: d.kind === "bulk" ? "bulk" : "single" })) })),
      remove: id => delWhere("stock_counts", "stock_id", id)
    },
    recap: {
      tables: [{ t: "cost_recaps", pk: "id", key: "id", branch: true }],
      build: r => one(r.cost_recaps, "id", x => { const targets = {}; for (const [k, c] of Object.entries(RECAP_T)) if (x[c] !== null && x[c] !== undefined) targets[k] = N(x[c]);
        return { branch: x.branch, batch: x.batch, bisnis: x.bisnis || "HG", start: E(x.start_date), porsi: x.total_portions === null ? "" : N(x.total_portions), avgPrice: x.avg_price === null ? "" : N(x.avg_price),
          foodCost: x.food_cost === null ? "" : N(x.food_cost), gas: x.gas_amount == null ? "" : N(x.gas_amount), gasDaily: x.gas_daily || {}, foodRev: x.food_cost_rev || {}, targets, updatedAt: x.updated_at, locked: !!x.locked, lockedAt: x.locked_at || "", lockedBy: x.locked_by || "", snapshot: x.snapshot || null }; }),
      write: (id, d) => { const row = { id, branch: d.branch, batch: d.batch, start_date: d.start || null, total_portions: NN(d.porsi), avg_price: NN(d.avgPrice), food_cost: NN(d.foodCost), gas_amount: NN(d.gas), gas_daily: d.gasDaily && Object.keys(d.gasDaily).length ? d.gasDaily : null,
          food_cost_rev: d.foodRev && Object.keys(d.foodRev).length ? d.foodRev : null };
        for (const [k, c] of Object.entries(RECAP_T)) row[c] = NN((d.targets || {})[k]); return upsertOne("cost_recaps", row, "id"); },
      remove: id => delWhere("cost_recaps", "id", id)
    },
    master: {   // dibaca dalam bentuk lama (meta + potongan 700 baris); ditulis lewat db.replaceItems()
      tables: [{ t: "items", pk: "id", key: "id" }, { t: "app_settings", pk: "key", key: "key" }], reload: true,
      build: r => { const m = new Map(); const rows = r.items.slice().sort((a, b) => a.sort_order - b.sort_order || a.id - b.id); if (!rows.length) return m;
        const set = Object.fromEntries(r.app_settings.map(x => [x.key, x.value])), CH = 700, chunks = Math.ceil(rows.length / CH);
        for (let i = 0; i < chunks; i++) m.set("vendor_" + i, { rows: rows.slice(i * CH, (i + 1) * CH).map(x => ({ c: x.category, s: x.sku, n: x.item_name, v: x.vendor, p: N(x.price), u: x.uom })) });
        m.set("meta", { chunks, count: rows.length, syncedAt: set.items_synced_at || "", source: set.items_source || "" }); return m; },
      write: () => { throw { code: "unsupported", message: "Pakai db.replaceItems" }; },
      remove: () => { throw { code: "unsupported", message: "Pakai db.replaceItems" }; }
    },
    users: {   // dokumen per username; login dibuat/dihapus lewat fungsi database (lihat admin di bawah)
      tables: [{ t: "users", pk: "username", key: "username" }],
      build: r => one(r.users, "username", u => ({ username: u.username, loginEmail: u.login_email, name: u.name, role: u.role, branch: u.branch, active: u.active, createdAt: u.created_at, updatedAt: u.updated_at })),
      write: (id, d) => upsertOne("users", { username: id, login_email: d.loginEmail || toEmail(id), name: d.name || "", role: d.role, branch: d.branch, active: d.active !== false }, "username"),
      async remove(id) { await q(rpcB("hg_admin_delete_login", { p_username: id })); return 1; }
    },
    roles: {
      tables: [{ t: "roles", pk: "id", key: "id" }],
      build: r => one(r.roles, "id", x => ({ name: x.name, desc: x.description, system: x.is_system, perms: Object.fromEntries(Object.entries(PERM_COL).map(([m, c]) => [m, x[c]])), reports: Array.isArray(x.report_access) ? x.report_access : [] })),
      write: (id, d) => { const row = { id, name: d.name || id, description: d.desc || "", is_system: !!d.system, report_access: Array.isArray(d.reports) ? d.reports : [] };
        for (const [m, c] of Object.entries(PERM_COL)) row[c] = ((d.perms || {})[m]) || "none"; return upsertOne("roles", row, "id"); },
      remove: id => delWhere("roles", "id", id)
    },
    branches: {
      tables: [{ t: "branches", pk: "id", key: "id" }],
      build: r => one(r.branches, "id", b => ({ name: b.name, active: b.active, order: b.sort_order, bisnis: Array.isArray(b.bisnis) && b.bisnis.length ? b.bisnis : ["HG"] })),
      write: (id, d) => upsertOne("branches", { id, name: d.name, active: d.active !== false, sort_order: d.order ?? 999, bisnis: Array.isArray(d.bisnis) && d.bisnis.length ? d.bisnis : ["HG"] }, "id"),
      remove: id => delWhere("branches", "id", id)
    },
    batches: {   // master batch: satu dokumen per minggu
      tables: [{ t: "batches", pk: "id", key: "id" }],
      build: r => one(r.batches, "id", b => ({ year: b.year, week: b.week_no, start: b.start_date, end: b.end_date, no: b.batch_no, holiday: b.is_holiday })),
      write: (id, d) => upsertOne("batches", { id, year: d.year, week_no: d.week, start_date: d.start, end_date: d.end, batch_no: d.no, is_holiday: !!d.holiday }, "id"),
      remove: id => delWhere("batches", "id", id)
    },
    counters: {
      tables: [{ t: "doc_counters", pk: "prefix", key: "prefix" }],
      build: r => one(r.doc_counters, "prefix", c => ({ last: c.last_no, updatedAt: c.updated_at })),
      write: (id, d) => upsertOne("doc_counters", { prefix: id, last_no: N(d.last) }, "prefix"),
      remove: id => delWhere("doc_counters", "prefix", id)
    }
  };
  async function upsertOne(table, row, pk) { const rows = await q(sb.from(table).upsert(row).select(pk)); if (!rows.length) throw denied(); }
  async function delWhere(table, col, val) { return (await q(sb.from(table).delete().eq(col, val).select(col))).length; }
  const spec = c => { const s = SPECS[c]; if (!s) throw new Error("Koleksi tidak dikenal: " + c); return s; };

  /* ---- membaca ---- */
  const PAGE = 1000;
  async function fetchTable(tb, filters, mod) {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      let qq = sb.from(tb.t).select("*").order(tb.pk).range(from, from + PAGE - 1);
      if (qq.setHeader) qq = qq.setHeader("x-bisnis", "ALL");
      for (const [col, v] of filters) qq = qq.eq(col, v);
      if (mod) qq = mod(qq);
      const data = await q(qq);
      out.push(...data);
      if (data.length < PAGE) return out;
    }
  }
  const chunks = (arr, n) => { const r = []; for (let i = 0; i < arr.length; i += n) r.push(arr.slice(i, i + n)); return r; };
  async function fetchIn(tb, filters, col, vals) {
    const out = [];
    for (const c of chunks(vals, 150)) out.push(...await fetchTable(tb, filters, qq => qq.in(col, c)));
    return out;
  }
  async function rpcRows(fn, args, filters) {
    let b = _rpc(fn, args); if (b && b.setHeader) b = b.setHeader("x-bisnis", "ALL");
    return ((await q(b)) || []).filter(r => filters.every(([c, v]) => r[c] === v));
  }

  /* ---- transaksi: hanya N batch terakhir + purchase lama yang belum lunas; batch / PO lama diambil saat dibutuhkan ---- */
  const WIN_N = 5;
  const TXW = { cut: null, start: null, all: false, batches: new Set(), pos: new Set(), ready: false };
  window.HG_TXW = TXW;
  // ambil baris txns untuk satu permintaan: {win:true} = jendela awal, {batches:[...]}, {pos:[...]}
  async function txnsFetch(spec, filters, req) {
    const F = tb => tableFilters(tb, filters);
    const [tP, tY, tO] = spec.tables;
    const out = { purchases: [], payments: [], pay_outside: [] };
    if (req.win) {
      const [a, b, c, d, e] = await Promise.all([
        fetchTable(tP, F(tP), qq => qq.or(`batch.gte.${TXW.cut},po_date.gte.${TXW.start}`)), rpcRows("hg_open_old", { p_cut: TXW.cut }, F(tP)),
        fetchTable(tY, F(tY), qq => qq.or(`batch.gte.${TXW.cut},pay_date.gte.${TXW.start}`)), rpcRows("hg_open_old_pay", { p_cut: TXW.cut }, F(tY)),
        fetchTable(tO, F(tO))]);
      out.purchases = a.concat(b); out.payments = c.concat(d); out.pay_outside = e;
    }
    if (req.batches && req.batches.length) {
      const [a, b] = await Promise.all([fetchIn(tP, F(tP), "batch", req.batches), fetchIn(tY, F(tY), "batch", req.batches)]);
      out.purchases.push(...a); out.payments.push(...b);
    }
    if (req.pos && req.pos.length) {
      const a = await fetchIn(tP, F(tP), "wh_po_no", req.pos);
      out.purchases.push(...a);
      const ids = [...new Set(a.map(r => r.purchase_id))];
      if (ids.length) out.payments.push(...await fetchIn(tY, F(tY), "purchase_id", ids));
    }
    return out;
  }
  const txnsSubs = new Set();
  // dipanggil aplikasi: muat batch / PO lama, atau semua data ({all:true})
  async function txnsMore(req) {
    if (TXW.all) return false;
    if (req.all) { TXW.all = true; await Promise.all([...txnsSubs].map(s => s.reload())); return true; }
    const nb = (req.batches || []).filter(k => k && TXW.cut && k < TXW.cut && !TXW.batches.has(k));
    const np = (req.pos || []).filter(k => k && !TXW.pos.has(k));
    if (!nb.length && !np.length) return false;
    nb.forEach(k => TXW.batches.add(k)); np.forEach(k => TXW.pos.add(k));
    await Promise.all([...txnsSubs].map(s => s.more({ batches: nb, pos: np })));
    return true;
  }
  // filter where("branch", ...) dari aplikasi hanya diterapkan ke tabel yang punya kolom branch
  const tableFilters = (tb, filters) => filters.filter(([f]) => f === "branch" ? tb.branch : true).map(([f, v]) => [f === "id" ? tb.key : f, v]);
  async function buildDocs(c, filters) {
    const s = spec(c), r = {};
    await Promise.all(s.tables.map(async tb => { r[tb.t] = await fetchTable(tb, tableFilters(tb, filters)); }));
    return s.build(r);
  }

  class Snap {
    constructor(id, data) { this.id = id; this._d = data; this.exists = data !== undefined && data !== null; }
    data() { return clone(this._d); }
  }

  // realtime: satu kanal per tabel, dibagi ke semua listener
  const channels = {};
  function tableChannel(table) {
    if (channels[table]) return channels[table];
    const ch = { subs: new Set(), status: "" };
    ch.channel = sb.channel("hg-" + table)
      .on("postgres_changes", { event: "*", schema: "public", table }, p => ch.subs.forEach(s => s.change(table, p)))
      .subscribe(status => {
        const was = ch.status; ch.status = status;
        if (status === "SUBSCRIBED" && was && was !== "SUBSCRIBED") ch.subs.forEach(s => s.reloadSoon());   // tersambung lagi -> muat ulang (digabung bila beberapa kanal sekaligus)
      });
    return (channels[table] = ch);
  }
  // kembali ke tab: data sudah terjaga oleh realtime (kanal yang putus memuat ulang sendiri saat tersambung lagi);
  // muat ulang penuh hanya bila tab ditinggal lebih dari 10 menit
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") { hiddenAt = Date.now(); return; }
    if (!hiddenAt || Date.now() - hiddenAt < 10 * 60e3) return;
    hiddenAt = 0;
    const seen = new Set(); Object.values(channels).forEach(ch => ch.subs.forEach(s => { if (!seen.has(s)) { seen.add(s); s.reloadSoon(); } }));
  });

  function listen(c, filters, onDocs, onErr) {
    const s = spec(c), rows = {}, dead = { v: false };
    const win = !!s.win && !filters.some(([f]) => f === "id");
    s.tables.forEach(tb => { rows[tb.t] = new Map(); });
    let t = null, rt = null;
    const emit = () => { clearTimeout(t); t = setTimeout(() => { if (dead.v) return; const r = {}; for (const k in rows) r[k] = [...rows[k].values()]; onDocs(s.build(r)); }, 40); };
    let rq = null, busy = null, again = false;
    const sub = {
      // beberapa pemicu dalam 1,5 detik (kanal tersambung lagi, tab aktif) digabung jadi satu muat ulang
      reloadSoon() { if (rq) return; rq = setTimeout(() => { rq = null; if (busy) { again = true; return; } busy = sub.reload().finally(() => { busy = null; if (again) { again = false; sub.reloadSoon(); } }); }, 1500); },
      async reload() {
        try {
          const fresh = {};
          if (win && !TXW.all && !TXW.cut) { const wi = await q(rpcB("hg_win_info", { p_n: WIN_N })); if (wi && wi.cut && wi.start) { TXW.cut = wi.cut; TXW.start = wi.start; } else TXW.all = true; }
          if (win && !TXW.all) Object.assign(fresh, await txnsFetch(s, filters, { win: true, batches: [...TXW.batches], pos: [...TXW.pos] }));
          else await Promise.all(s.tables.map(async tb => { fresh[tb.t] = await fetchTable(tb, tableFilters(tb, filters)); }));
          s.tables.forEach(tb => { rows[tb.t] = new Map(fresh[tb.t].map(x => [x[tb.pk], x])); });
          if (win) TXW.ready = true;
          emit();
        } catch (e) { if (onErr) onErr(e); }
      },
      async more(req) {
        if (!win) return;
        try {
          const add = await txnsFetch(s, filters, req);
          s.tables.forEach(tb => (add[tb.t] || []).forEach(x => rows[tb.t].set(x[tb.pk], x)));
          emit();
        } catch (e) { if (onErr) onErr(e); }
      },
      change(table, p) {
        if (s.reload) { clearTimeout(rt); rt = setTimeout(() => sub.reload(), 400); return; }
        const tb = s.tables.find(x => x.t === table), m = rows[table];
        if (p.eventType === "DELETE") { if (p.old && m.delete(p.old[tb.pk])) emit(); return; }
        const row = p.new || {};
        const ok = bisOk(row) && tableFilters(tb, filters).every(([col, v]) => row[col] === v);
        if (ok) m.set(row[tb.pk], row); else m.delete(row[tb.pk]);
        emit();
      }
    };
    s.tables.forEach(tb => tableChannel(tb.t).subs.add(sub));
    if (win) txnsSubs.add(sub);
    sub.reload();
    return () => { dead.v = true; txnsSubs.delete(sub); s.tables.forEach(tb => channels[tb.t] && channels[tb.t].subs.delete(sub)); };
  }

  function docRef(c, id) {
    return {
      id, path: c + "/" + id,
      async get() { const m = await buildDocs(c, [["id", id]]); return new Snap(id, m.get(id)); },
      async set(d) { await spec(c).write(id, clone(d)); },
      async update(patch) {
        const cur = await this.get();
        if (!cur.exists) throw { code: "not-found", message: c + "/" + id + " tidak ada" };
        await spec(c).write(id, Object.assign(cur.data(), clone(patch)));
      },
      async delete() {
        const n = await spec(c).remove(id);
        if (!n) { const still = await this.get().catch(() => null); if (still && still.exists) throw denied(); }
      },
      onSnapshot(cb, err) { return listen(c, [["id", id]], m => cb(new Snap(id, m.get(id))), err); }
    };
  }
  function query(c, filters) {
    return {
      where(f, op, v) { if (op !== "==") throw new Error("Hanya filter == yang didukung"); return query(c, [...filters, [f, v]]); },
      onSnapshot(cb, err) { return listen(c, filters, m => cb({ metadata: { fromCache: false }, docs: [...m].map(([id, d]) => new Snap(id, d)) }), err); },
      doc(id) { return docRef(c, id || newId()); },
      async add(d) { const ref = docRef(c, newId()); await ref.set(d); return { id: ref.id }; }
    };
  }
  const db = {
    collection: c => query(c, []),
    txnsMore, txnsWin: () => TXW,
    doc: path => { const [c, id] = path.split("/"); return docRef(c, id); },
    batch() {   // dijalankan berurutan (bukan atomik)
      const ops = [];
      return {
        set: (r, d) => { ops.push(() => r.set(d)); },
        update: (r, d) => { ops.push(() => r.update(d)); },
        delete: r => { ops.push(() => r.delete()); },
        async commit() { for (const o of ops) await o(); }
      };
    },
    // nomor dokumen berurutan lintas branch (atomik di database)
    async reportUsers() { return (await q(rpcB("hg_report_users"))) || []; },
    // ---- data Warehouse (PO WH & GR) ----
    async whPage(o) { return (await q(rpcB(o.batch || o.byear ? "hg_wh_po_page_b" : "hg_wh_po_page", { p_from: o.from, p_status: o.status, p_q: o.q || "", p_kind: o.kind, p_branch: o.branch || "", p_limit: o.limit, p_offset: o.offset, ...(o.batch || o.byear ? { p_batch: o.batch || "", p_byear: o.byear ? +o.byear : null } : {}) }))) || { total: 0, rows: [] }; },
    async whStatusCounts(from, to, branch) { return (await q(rpcB("hg_wh_status_counts", { p_from: from, p_to: to || null, p_branch: branch || "" }))) || {}; },
    async whStatus(nos) { return (await q(rpcB("hg_wh_po_status", { p_nos: nos }))) || {}; },
    async whDetail(noPo) { return (await q(rpcB("hg_wh_po_detail", { p_no_po: noPo }))) || { po: [], gr: [] }; },
    async grConvInfo(nobuks) { return (await q(rpcB("hg_gr_conv_info", { p_nobuks: nobuks }))) || []; },
    async setConv(rows) { return q(rpcB("hg_gr_conv_set", { p_rows: rows })); },
    async stockRefresh() { return q(rpcB("hg_stock_refresh")); },
    async stockSave(rows) { return q(rpcB("hg_stock_save", { p_rows: rows })); },
    async stockDelete(id) { return q(rpcB("hg_stock_delete", { p_id: id })); },
    async stockSheetStatus(branch, kind) { return (await q(rpcB("hg_stock_sheet_status", { p_branch: branch || "", p_kind: kind || "" }))) || {}; },
    async stockSheetSync(o) {
      const { data, error } = await sb.functions.invoke("stock-sheet-sync", { body: o || {} });
      if (error) { let m = error.message; try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch { } throw new Error(m); }
      if (data && data.ok === false) throw new Error(data.error || "Sinkron gagal.");
      return data;
    },
    async stockTxnPage(o) { return (await q(rpcB("hg_stock_txn_page", { p_kind: o.kind, p_branch: o.branch || "", p_from: o.from || null, p_to: o.to || null, p_q: o.q || "", p_limit: o.limit || 50, p_offset: o.offset || 0 }))) || { total: 0, rows: [] }; },
    async stockAvail(branch, date) { return (await q(rpcB("hg_stock_avail", { p_branch: branch, p_date: date }))) || {}; },
    async stockInPage(o) { return (await q(rpcB("hg_stock_in_page", { p_branch: o.branch || "", p_from: o.from || null, p_to: o.to || null, p_status: o.status || "All", p_q: o.q || "", p_limit: o.limit || 50, p_offset: o.offset || 0 }))) || { total: 0, rows: [] }; },
    async stockPending(branch) { return (await q(rpcB("hg_stock_pending", { p_branch: branch || "" }))) || []; },
    async itemMapSet(api, item) { return q(rpcB("hg_item_map_set", { p_api: api, p_item: item || "" })); },
    async itemMapList() { return (await q(sb.from("item_map").select("*").order("api_name"))) || []; },
    async stockBatchSum(branch) { return (await q(rpcB("hg_stock_batch_sum", { p_branch: branch || "" }))) || []; },
    async boxBatch(branch) { const m = /^(BK|GT) (.*)$/.exec(branch || ""); return (await q(rpcB("hg_box_batch", { p_branch: m ? m[2] : branch || "", p_bisnis: m ? m[1] : (BIS === "ALL" ? "HG" : BIS) }))) || {}; },
    async stockItems(branch, batch) { return (await q(rpcB("hg_stock_items", { p_branch: branch || "", p_batch: batch }))) || []; },
    async homeCost(batches) { return (await q(rpcB("hg_home_cost", { p_batches: batches }))) || { stk: [], box: [] }; },
    async stockSo(branch, from, to) { return (await q(rpcB("hg_stock_so", { p_branch: branch || "", p_from: from, p_to: to }))) || []; },
    async stockMovement(branch, from, to, limit, offset) { return (await q(rpcB("hg_stock_movement", { p_branch: branch || "", p_from: from, p_to: to, p_limit: limit || 5000, p_offset: offset || 0 }))) || []; },
    async stockOpname(branch, from, to) { return (await q(rpcB("hg_stock_opname", { p_branch: branch || "", p_from: from, p_to: to }))) || []; },
    async grPhotos(nobuks) { return nobuks.length ? (await q(rpcB("hg_gr_photos", { p_nobuks: nobuks }))) || {} : {}; },
    async recipes() {
      const [r, it] = await Promise.all([q(sb.from("recipes").select("*").order("product")), q(sb.from("recipe_items").select("*"))]);
      return (r || []).map(x => ({ ...x, items: (it || []).filter(i => i.recipe_id === x.id).sort((a, b) => a.item.localeCompare(b.item)) }));
    },
    async recipeSave(p) { return q(rpcB("hg_recipe_save", { p })); },
    async recipeDelete(id) { return q(rpcB("hg_recipe_delete", { p_id: id })); },
    async tfPage(o) { return q(rpcB("hg_tf_page", { p_loc: o.loc || "", p_status: o.status || "", p_from: o.from || null, p_to: o.to || null, p_limit: o.limit || 50, p_offset: o.offset || 0 })); },
    async tfSave(p) { return q(rpcB("hg_tf_save", { p })); },
    async tfReceive(id, date, items) { return q(rpcB("hg_tf_receive", { p_id: id, p_date: date, p_items: items })); },
    async tfDelete(id) { return q(rpcB("hg_tf_delete", { p_id: id })); },
    async stockCard(branch, item) { return (await q(rpcB("hg_stock_card", { p_branch: branch, p_item: item }))) || []; },
    async settingGet(key) { const r = await q(sb.from("app_settings").select("value").eq("key", key)); return r && r[0] ? r[0].value : ""; },
    async settingSet(key, value) { return q(sb.from("app_settings").upsert({ key, value }, { onConflict: "key" }).select("key")); },
    async poItems(noPo) { return (await q(rpcB("hg_po_items", { p_no_po: noPo }))) || []; },
    async poItemAct(noPo, item, action, note) { return q(rpcB("hg_po_item_act", { p_no_po: noPo, p_item: item, p_action: action, p_note: note || "" })); },
    async prpo(batch, branch) { return (await q(rpcB("hg_prpo", { p_batch: batch, p_branch: branch || "" }))) || []; },
    async shrink(branch) { return (await q(rpcB("hg_shrink", { p_branch: branch || "" }))) || []; },
    async shrinkDetail(branches, batches, items) { return (await q(rpcB("hg_shrink_detail", { p_branches: branches, p_batches: batches, p_items: items }))) || {}; },
    async poMoney(from, to, branch, kind, batch) { return (await q(rpcB("hg_po_money", { p_from: from || null, p_to: to || null, p_branch: branch || "", p_kind: kind || "", p_batch: batch || "" }))) || { tot: {}, branch: [], batch: [] }; },
    async poMoneyList(o) { return (await q(rpcB("hg_po_money_list", { p_bucket: o.bucket, p_from: o.from || null, p_to: o.to || null, p_branch: o.branch || "", p_kind: o.kind || "", p_q: o.q || "", p_limit: o.limit || 50, p_offset: o.offset || 0, p_batch: o.batch || "" }))) || { total: 0, rows: [] }; },
    async poItemReport(from, to, branch, kind) { return (await q(rpcB("hg_po_item_report", { p_from: from || null, p_to: to || null, p_branch: branch || "", p_kind: kind || "" }))) || []; },
    async poClose(noPo, close, note) { return q(rpcB("hg_po_close", { p_no_po: noPo, p_close: !!close, p_note: note || "" })); },
    async payDecide(rows) { return q(rpcB("hg_pay_decide", { p_rows: rows })); },
    async payInvoiceSet(rows) { return q(rpcB("hg_pay_invoice_set", { p_rows: rows })); },
    async bankList() { let all = [], off = 0; for (;;) { const r = (await q(sb.from("supplier_banks").select("*").order("supplier").order("id").range(off, off + 999))) || []; all = all.concat(r); if (r.length < 1000) break; off += 1000; } return all; },
    async bankSave(rows) { return q(rpcB("hg_supplier_bank_save", { p_rows: rows })); },
    async supplierNames() { return (await q(rpcB("hg_supplier_names"))) || []; },
    async recapLock(id, branch, batch, snap) { return q(rpcB("hg_recap_lock", { p_id: id, p_branch: branch, p_batch: batch, p_snapshot: snap })); },
    async recapUnlock(id, reason) { return q(rpcB("hg_recap_unlock", { p_id: id, p_reason: reason })); },
    async bankDelete(id) { return q(rpcB("hg_supplier_bank_delete", { p_id: id })); },
    async setArrival(items, payType) { return q(rpcB("hg_set_arrival", { p_items: items, p_pay_type: payType || "Full Payment" })); },
    async poPayInfo(noPo) { return (await q(rpcB("hg_po_pay_info", { p_no_po: noPo }))) || {}; },
    async poPaySet(noPo, payType) { return q(rpcB("hg_po_pay_set", { p_no_po: noPo, p_pay_type: payType || "" })); },
    async supplierRules() { return (await q(rpcB("hg_supplier_rules"))) || { rules: [], suppliers: [] }; },
    async supplierRuleSet(supplier, payType) { return q(rpcB("hg_supplier_rule_set", { p_supplier: supplier, p_pay_type: payType || "" })); },
    async unconfirmGr(nobuk) { return q(rpcB("hg_unconfirm_gr", { p_nobuk: nobuk })); },
    async whSyncStatus() { return (await q(rpcB("hg_wh_sync_status"))) || {}; },
    async bmapList() { return (await q(sb.from("branch_api_map").select("*").order("api_name"))) || []; },
    async bmapSet(api, branch) { return q(sb.from("branch_api_map").upsert({ api_name: api, branch, updated_at: new Date().toISOString() }).select()); },
    async bmapDelete(api) { return q(sb.from("branch_api_map").delete().eq("api_name", api).select()); },
    async nextNo(prefix, localMax) { return q(rpcB("hg_next_no", { p_prefix: prefix, p_local: localMax || 0 })); },
    // ganti seluruh master item; rows = [[kategori, sku, item name, vendor, harga, uom], ...]
    async replaceItems(rows, source) {
      return q(rpcB("hg_replace_items", { p_rows: rows.map((r, i) => ({ sort_order: i + 1, category: r[0] || "", sku: r[1] || "", item_name: r[2] || "",
        vendor: r[3] || "", price: N(r[4]), uom: r[5] || "" })), p_source: source || "" }));
    },
    // simpan banyak minggu master batch sekaligus (satu permintaan)
    async saveBatches(docs) {
      const rows = docs.map(d => ({ id: d.id, year: d.year, week_no: d.week, start_date: d.start, end_date: d.end, batch_no: d.no, is_holiday: !!d.holiday }));
      const out = await q(sb.from("batches").upsert(rows).select("id"));
      if (out.length !== rows.length) throw denied();
    },
    runTransaction() { throw new Error("Pakai db.nextNo"); }
  };

  /* =================== login =================== */
  let nextMsg = "", recovering = false;
  // halaman login penuh (aplikasi di belakangnya tidak terlihat)
  const card = inner => '<div style="display:flex;flex-direction:column;align-items:center;gap:22px;width:92%;max-width:380px">'
    + '<img src="img/logo-hg-putih.png" alt="HealthyGo – your go-to healthy friend" style="width:190px;height:auto">'
    + '<div style="background:var(--surface,#fff);color:var(--ink,#123);border-radius:18px;padding:28px 30px;width:100%;box-shadow:0 24px 60px -24px rgba(0,0,0,.55);text-align:center;font-family:inherit">'
    + '<h2 style="margin:0 0 6px;font-size:20px">Masuk</h2><p id="hgLoginMsg" role="alert" style="margin:0 0 16px;color:var(--muted,#567);font-size:14px"></p>' + inner + '</div>'
    + '<span style="color:rgba(255,255,255,.6);font-size:12px">HealthyGo Operation</span></div>';
  function overlay(html) {
    let el = document.getElementById("hgLogin");
    if (!el) {
      el = document.createElement("div"); el.id = "hgLogin";
      el.setAttribute("style", "position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:radial-gradient(120% 90% at 20% 0%,#1f7a4f 0%,#155b3a 45%,#0b3322 100%);overflow:auto;padding:24px 0");
      document.body.appendChild(el);
    }
    el.innerHTML = card(html); el.hidden = false; return el;
  }
  const say = m => { const e = document.getElementById("hgLoginMsg"); if (e) e.textContent = m; };
  // kolom password dengan ikon mata (lihat / sembunyikan)
  const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.7 0 3.2-.5 4.5-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  const pwField = (id, ph, ac, extra = "") => '<span class="pw-wrap" style="position:relative;display:block"><input id="' + id + '" type="password" placeholder="' + ph + '" autocomplete="' + ac + '" required ' + extra + ' style="width:100%;padding-right:40px;box-sizing:border-box">'
    + '<button type="button" class="pw-eye" data-pweye="' + id + '" aria-label="Tampilkan password" title="Tampilkan password" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;color:var(--muted,#567);padding:4px;display:flex">' + EYE + '</button></span>';
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-pweye]"); if (!b) return; e.preventDefault();
    const i = document.getElementById(b.dataset.pweye); if (!i) return; const show = i.type === "password"; i.type = show ? "text" : "password";
    b.innerHTML = show ? EYE_OFF : EYE; b.setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password"); b.title = b.getAttribute("aria-label"); i.focus(); });
  function loginOverlay(msg) {
    if (BIS !== "HG") { try { sessionStorage.setItem("hg_bisnis", "HG"); } catch { } location.reload(); return; }   // login baru selalu mulai di HealthyGo
    const el = overlay('<form id="hgPwForm" style="display:flex;flex-direction:column;gap:8px;text-align:left">'
      + '<input id="hgUserIn" type="text" placeholder="Username" autocomplete="username" autocapitalize="none" spellcheck="false" required>'
      + pwField("hgPw", "Password", "current-password")
      + '<button class="btn pri" type="submit" style="justify-content:center;padding:10px">Masuk</button>'
      + '<span style="font-size:12.5px;color:var(--muted,#567);text-align:center">Lupa password? Minta administrator menggantinya di menu Users.</span></form>');
    let idleMsg = ""; try { if (localStorage.getItem("hg_idleOut")) { idleMsg = "Sesi berakhir karena tidak ada aktivitas 15 menit. Silakan masuk lagi."; localStorage.removeItem("hg_idleOut"); } } catch { }
    say(msg || idleMsg || "Masuk dengan username dan password dari administrator.");
    el.querySelector("#hgPwForm").onsubmit = async e => {
      e.preventDefault(); say("Memeriksa…");
      const { error } = await sb.auth.signInWithPassword({ email: toEmail(el.querySelector("#hgUserIn").value), password: el.querySelector("#hgPw").value });
      if (error) say(/invalid/i.test(error.message) ? "Username atau password salah." : "Login gagal: " + error.message);
    };
  }
  function changePasswordOverlay() {
    const el = overlay('<form id="hgChPw" style="display:flex;flex-direction:column;gap:8px;text-align:left">'
      + pwField("hgPw1", "Password baru (min. 6 karakter)", "new-password", 'minlength="6"')
      + pwField("hgPw2", "Ulangi password baru", "new-password")
      + '<button class="btn pri" type="submit" style="justify-content:center;padding:10px">Simpan password</button>'
      + '<button class="btn" type="button" id="hgChCancel" style="justify-content:center;padding:10px">Batal</button></form>');
    say("Ganti password akun Anda.");
    el.querySelector("#hgChCancel").onclick = () => { el.hidden = true; };
    el.querySelector("#hgChPw").onsubmit = async e => {
      e.preventDefault();
      const a = el.querySelector("#hgPw1").value, b = el.querySelector("#hgPw2").value;
      if (a.length < 6) return say("Password minimal 6 karakter.");
      if (a !== b) return say("Kedua password tidak sama.");
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) return say("Gagal: " + error.message);
      el.hidden = true;
    };
  }
  function newPasswordOverlay(session) {
    const el = overlay('<form id="hgNewPw" style="display:flex;flex-direction:column;gap:8px;text-align:left">'
      + pwField("hgPw1", "Password baru (min. 6 karakter)", "new-password", 'minlength="6"')
      + pwField("hgPw2", "Ulangi password baru", "new-password")
      + '<button class="btn pri" type="submit" style="justify-content:center;padding:10px">Simpan password</button></form>');
    say("Buat password baru untuk " + ((session && session.user && session.user.email) || "akun Anda") + ".");
    el.querySelector("#hgNewPw").onsubmit = async e => {
      e.preventDefault();
      const a = el.querySelector("#hgPw1").value, b = el.querySelector("#hgPw2").value;
      if (a.length < 6) return say("Password minimal 6 karakter.");
      if (a !== b) return say("Kedua password tidak sama.");
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) return say("Gagal: " + error.message);
      recovering = false; history.replaceState(null, "", siteUrl()); check(session);
    };
  }


  /* ---- sesi berakhir otomatis: 15 menit tanpa aktivitas (semua tab dihitung bersama) ---- */
  const IDLE_MS = 15 * 60e3, WARN_MS = 2 * 60e3, LS_ACT = "hg_lastAct";
  let idleExempt = false, idleWarnEl = null, idleLastWrite = 0, idleOutGoing = false;
  const lastAct = () => { try { return +localStorage.getItem(LS_ACT) || 0; } catch { return 0; } };
  const markAct = force => { const n = Date.now(); if (!force && n - idleLastWrite < 10e3) return; idleLastWrite = n; try { localStorage.setItem(LS_ACT, String(n)); } catch { } };
  const tvOn = () => document.body.classList.contains("tv");
  function idleHideWarn() { if (idleWarnEl) { idleWarnEl.remove(); idleWarnEl = null; } }
  function idleShowWarn(left) {
    if (!idleWarnEl) {
      idleWarnEl = document.createElement("div"); idleWarnEl.id = "hgIdleWarn"; idleWarnEl.setAttribute("role", "alertdialog");
      idleWarnEl.setAttribute("style", "position:fixed;inset:0;z-index:120;display:grid;place-items:center;background:rgba(10,30,20,.45)");
      idleWarnEl.innerHTML = '<div style="background:#fff;border-radius:14px;padding:22px 24px;max-width:360px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.3)"><h3 style="margin:0 0 8px">Sesi akan berakhir</h3>'
        + '<p style="margin:0 0 14px;color:#567">Tidak ada aktivitas hampir 15 menit. Anda akan keluar otomatis dalam <b id="hgIdleLeft"></b>.</p>'
        + '<button class="btn pri" id="hgIdleStay" style="justify-content:center;width:100%;padding:10px">Tetap masuk</button></div>';
      document.body.appendChild(idleWarnEl);
      idleWarnEl.querySelector("#hgIdleStay").onclick = () => { markAct(true); idleHideWarn(); };
    }
    const s = Math.max(0, Math.ceil(left / 1000)); idleWarnEl.querySelector("#hgIdleLeft").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  async function idleLogout() {
    if (idleOutGoing) return; idleOutGoing = true; idleHideWarn();
    try { localStorage.setItem("hg_idleOut", "1"); localStorage.removeItem(LS_ACT); } catch { }
    try { await sb.auth.signOut({ scope: "local" }); } catch { }
    location.replace(siteUrl());
  }
  function idleTick() {
    if (!current || idleOutGoing) return;
    if (idleExempt || tvOn()) { markAct(); idleHideWarn(); return; }
    const idle = Date.now() - lastAct();
    if (idle >= IDLE_MS) return idleLogout();
    if (idle >= IDLE_MS - WARN_MS) idleShowWarn(IDLE_MS - idle); else idleHideWarn();
  }
  ["pointerdown", "keydown", "wheel", "touchstart", "mousemove", "scroll"].forEach(ev => window.addEventListener(ev, () => { if (current && !idleWarnEl) markAct(); }, { passive: true, capture: true }));
  window.addEventListener("storage", e => { if (e.key === LS_ACT && idleWarnEl && Date.now() - lastAct() < IDLE_MS - WARN_MS) idleHideWarn(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") idleTick(); });
  window.addEventListener("focus", idleTick);
  setInterval(idleTick, 1000);
  async function idleLoadExempt(username) {
    try { const r = await sb.from("app_settings").select("value").eq("key", "idle_exempt"); const v = (r.data && r.data[0] && r.data[0].value) || "";
      idleExempt = v.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean).includes(String(username || "").toLowerCase()); } catch { idleExempt = false; }
  }

  let resolveSession, current = null;
  const sessionPromise = new Promise(r => { resolveSession = r; });
  function deny(msg) { nextMsg = msg; sb.auth.signOut(); }
  async function check(session, fresh) {
    if (!session) { loginOverlay(nextMsg); nextMsg = ""; return; }
    if (current) return;                                    // sudah masuk; token diperbarui saja
    const email = (session.user.email || "").toLowerCase();
    const { data, error } = await sb.from("users").select("*").eq("login_email", email).maybeSingle();
    if (error) return deny("Tidak bisa memeriksa akun: " + error.message);
    const p = data && { username: data.username, name: data.name, role: data.role, branch: data.branch, active: data.active };
    const who = p ? p.username : email.replace("@" + LOGIN_DOMAIN, "");
    if (!p) return deny("Akun " + who + " belum terdaftar. Hubungi administrator.");
    if (p.active === false) return deny("Akun " + who + " sedang dinonaktifkan. Hubungi administrator.");
    await idleLoadExempt(p.username);
    // laptop tidur / tab dibuka lagi setelah lebih dari 15 menit -> sesi berakhir
    if (!fresh && !idleExempt && lastAct() && Date.now() - lastAct() >= IDLE_MS) { current = { session, p }; return idleLogout(); }
    markAct(true);
    const el = document.getElementById("hgLogin"); if (el) el.hidden = true;
    current = { session, p: Object.assign({}, p, { email }) };
    userChip(email, p);
    resolveSession(current);
  }
  // tampilkan latar login sejak awal supaya isi aplikasi tidak sempat terlihat sebelum login dicek
  document.addEventListener("DOMContentLoaded", () => { if (!current && !document.getElementById("hgLogin")) { overlay('<div class="hint">Memuat…</div>'); } });
  sb.auth.onAuthStateChange((event, session) => {
    // jangan memanggil supabase langsung di dalam callback ini (bisa macet); tunda sebentar
    setTimeout(() => {
      if (event === "PASSWORD_RECOVERY") { recovering = true; return newPasswordOverlay(session); }
      if (recovering) return;
      if (event === "SIGNED_OUT") { if (current) return location.reload(); return check(null); }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") check(session, event === "SIGNED_IN");
    }, 0);
  });
  // dipanggil saat server menolak akses: kalau sesi login sudah hilang/kedaluwarsa, coba perbarui; gagal → kembali ke halaman login
  let sessChecking = false;
  window.hgSessionCheck = async () => {
    if (sessChecking || !current) return; sessChecking = true;
    try {
      const { data } = await sb.auth.getSession();
      if (!data || !data.session) return location.reload();
      const r = await sb.auth.refreshSession();
      if (r.error || !r.data || !r.data.session) return location.reload();
    } catch { } finally { setTimeout(() => { sessChecking = false; }, 60000); }
  };
  function userChip(email, p) {
    const foot = document.querySelector(".side .foot");
    if (!foot || document.getElementById("hgUser")) return;
    const d = document.createElement("div");
    d.id = "hgUser";
    const ic = path => '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
    d.innerHTML = '<div class="uc-top"><span class="uc-av" aria-hidden="true"></span><div class="uc-id"><b class="uc-name"></b><div id="hgRole" class="uc-role"></div></div></div>'
      + '<div class="uc-act"><a href="#" id="hgChPwLink" title="Ganti password">' + ic('<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 20 3M16 7l3 3M14 9l2 2"/>') + 'Password</a>'
      + '<a href="#" id="hgOut" title="Keluar dari akun">' + ic('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>') + 'Keluar</a></div>';
    const nm = p.name || p.username;
    d.querySelector(".uc-name").textContent = nm; d.querySelector(".uc-name").title = "Masuk sebagai " + p.username;
    d.querySelector(".uc-av").textContent = (nm.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("") || "?").toUpperCase();
    d.querySelector("#hgChPwLink").onclick = e => { e.preventDefault(); changePasswordOverlay(); };
    d.querySelector("#hgOut").onclick = e => { e.preventDefault(); try { localStorage.removeItem(LS_ACT); } catch { } sb.auth.signOut({ scope: "local" }).then(() => location.replace(siteUrl())); };
    foot.appendChild(d);
  }

  /* =================== Google Sheets lewat Apps Script =================== */
  const mcp = {
    async callTool(server, tool, input) {
      if (!cfg.sheetsProxyUrl) throw { code: "server_not_connected" };
      await sessionPromise;
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw { code: "needs_reauth" };
      let res;
      try {
        // text/plain = "simple request", tanpa preflight CORS ke Apps Script
        res = await fetch(cfg.sheetsProxyUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ idToken: session.access_token, tool, input }) });
      } catch (e) { throw { code: "server_unavailable" }; }
      let j; try { j = await res.json(); } catch (e) { throw { code: "server_unavailable" }; }
      if (!j.ok) throw { code: j.code || "tool_error", message: j.error };
      return { payload: j.payload };
    }
  };

  /* =================== fungsi administrator =================== */
  const admin = {
    // membuat login + profil sekaligus (fungsi database; tanpa email)
    createLogin: u => q(rpcB("hg_admin_create_login", { p_username: u.username, p_password: u.password, p_name: u.name, p_role: u.role, p_branch: u.branch, p_active: u.active !== false })),
    setPassword: (username, password) => q(rpcB("hg_admin_set_password", { p_username: username, p_password: password }))
  };

  window.claude = {
    async use(cap) {
      if (cap === "db") { await sessionPromise; return db; }
      if (cap === "mcp") return mcp;
      if (cap === "admin") return admin;
      if (cap === "user") {
        const { session, p } = await sessionPromise;
        return { username: p.username, email: p.email, name: p.name || p.username, role: p.role, branch: p.branch, can: async () => true };
      }
      return null;
    }
  };
})();
