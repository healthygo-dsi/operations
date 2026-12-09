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
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const siteUrl = () => location.origin + location.pathname;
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
      qty: N(r.qty), price: N(r.price), amount: N(r.amount), qtyBuy: N(r.qty_buy), uomBuy: r.uom_buy, conv: N(r.conversion) || 1, priceBuy: N(r.price_buy) }));
    const d = { type: "bill", no: h.po_no, date: h.po_date, branch: h.branch, batch: h.batch, contactId: E(h.vendor_id), contactName: h.vendor_name,
      memo: h.memo, total: N(h.po_total), due: E(h.due_date), payType: h.payment_type || "Full Payment", kind: h.order_kind || "single", orderType: h.order_type || "", whPo: h.wh_po_no || "", whGr: h.wh_gr_no || "", arrival: E(h.arrival_date), final: h.final_amount == null ? null : N(h.final_amount), bill: h.bill_amount == null ? null : N(h.bill_amount), rejected: !!h.pay_rejected, payNote: h.pay_note || "", items, createdAt: h.created_at, createdBy: h.created_by };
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
      contactId: E(r.vendor_id), contactName: r.vendor_name, payType: r.payment_type, kind: r.order_kind || "single", total: amt, memo: r.memo, createdAt: r.created_at, createdBy: r.created_by,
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
      tables: [{ t: "purchases", pk: "id", key: "purchase_id", branch: true }, { t: "payments", pk: "id", key: "id", branch: true }],
      build: r => { const m = new Map(); for (const [id, rs] of groupBy(r.purchases, "purchase_id")) m.set(id, billFromRows(rs)); for (const p of r.payments) m.set(p.id, payFromRow(p)); return m; },
      async write(id, d) {
        if (d.type === "bill") { if (!(d.items || []).length) throw { code: "invalid", message: "PO tanpa item" }; await q(sb.rpc("hg_save_purchase", { p_purchase_id: id, p_rows: billToRows(d) })); }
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
        m.set(id, { branch: h.branch, batch: h.batch, kind: h.order_kind || "single", updatedAt: rs.reduce((x, y) => x > y.updated_at ? x : y.updated_at, ""), items: rs.map(x => ({ name: x.item_name, uom: x.uom,
          kategori: x.category, sku: x.sku, prevQty: N(x.prev_qty), buyQty: N(x.buy_qty), curQty: x.cur_qty === null ? "" : N(x.cur_qty), usedQty: x.used_qty === null ? "" : N(x.used_qty), price: N(x.price) })) }); } return m; },
      write: (id, d) => q(sb.rpc("hg_save_stock", { p_stock_id: id, p_rows: (d.items || []).map((i, n) => ({ line_no: n + 1, branch: d.branch, batch: d.batch,
        category: i.kategori || "", sku: i.sku || "", item_name: i.name || "", uom: i.uom || "", prev_qty: N(i.prevQty), buy_qty: N(i.buyQty), cur_qty: NN(i.curQty),
        used_qty: NN(i.usedQty), price: N(i.price), updated_at: d.updatedAt || null, order_kind: d.kind === "bulk" ? "bulk" : "single" })) })),
      remove: id => delWhere("stock_counts", "stock_id", id)
    },
    recap: {
      tables: [{ t: "cost_recaps", pk: "id", key: "id", branch: true }],
      build: r => one(r.cost_recaps, "id", x => { const targets = {}; for (const [k, c] of Object.entries(RECAP_T)) if (x[c] !== null && x[c] !== undefined) targets[k] = N(x[c]);
        return { branch: x.branch, batch: x.batch, start: E(x.start_date), porsi: x.total_portions === null ? "" : N(x.total_portions), avgPrice: x.avg_price === null ? "" : N(x.avg_price),
          foodCost: x.food_cost === null ? "" : N(x.food_cost), targets, updatedAt: x.updated_at }; }),
      write: (id, d) => { const row = { id, branch: d.branch, batch: d.batch, start_date: d.start || null, total_portions: NN(d.porsi), avg_price: NN(d.avgPrice), food_cost: NN(d.foodCost) };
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
      async remove(id) { await q(sb.rpc("hg_admin_delete_login", { p_username: id })); return 1; }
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
      build: r => one(r.branches, "id", b => ({ name: b.name, active: b.active, order: b.sort_order })),
      write: (id, d) => upsertOne("branches", { id, name: d.name, active: d.active !== false, sort_order: d.order ?? 999 }, "id"),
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
  async function fetchTable(tb, filters) {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      let qq = sb.from(tb.t).select("*").order(tb.pk).range(from, from + PAGE - 1);
      for (const [col, v] of filters) qq = qq.eq(col, v);
      const data = await q(qq);
      out.push(...data);
      if (data.length < PAGE) return out;
    }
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
        if (status === "SUBSCRIBED" && was && was !== "SUBSCRIBED") ch.subs.forEach(s => s.reload());   // tersambung lagi -> muat ulang
      });
    return (channels[table] = ch);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const seen = new Set(); Object.values(channels).forEach(ch => ch.subs.forEach(s => { if (!seen.has(s)) { seen.add(s); s.reload(); } }));
  });

  function listen(c, filters, onDocs, onErr) {
    const s = spec(c), rows = {}, dead = { v: false };
    s.tables.forEach(tb => { rows[tb.t] = new Map(); });
    let t = null, rt = null;
    const emit = () => { clearTimeout(t); t = setTimeout(() => { if (dead.v) return; const r = {}; for (const k in rows) r[k] = [...rows[k].values()]; onDocs(s.build(r)); }, 40); };
    const sub = {
      async reload() {
        try {
          const fresh = {};
          await Promise.all(s.tables.map(async tb => { fresh[tb.t] = await fetchTable(tb, tableFilters(tb, filters)); }));
          s.tables.forEach(tb => { rows[tb.t] = new Map(fresh[tb.t].map(x => [x[tb.pk], x])); });
          emit();
        } catch (e) { if (onErr) onErr(e); }
      },
      change(table, p) {
        if (s.reload) { clearTimeout(rt); rt = setTimeout(() => sub.reload(), 400); return; }
        const tb = s.tables.find(x => x.t === table), m = rows[table];
        if (p.eventType === "DELETE") { if (p.old && m.delete(p.old[tb.pk])) emit(); return; }
        const row = p.new || {};
        const ok = tableFilters(tb, filters).every(([col, v]) => row[col] === v);
        if (ok) m.set(row[tb.pk], row); else m.delete(row[tb.pk]);
        emit();
      }
    };
    s.tables.forEach(tb => tableChannel(tb.t).subs.add(sub));
    sub.reload();
    return () => { dead.v = true; s.tables.forEach(tb => channels[tb.t] && channels[tb.t].subs.delete(sub)); };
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
    async reportUsers() { return (await q(sb.rpc("hg_report_users"))) || []; },
    // ---- data Warehouse (PO WH & GR) ----
    async whPage(o) { return (await q(sb.rpc("hg_wh_po_page", { p_from: o.from, p_status: o.status, p_q: o.q || "", p_kind: o.kind, p_branch: o.branch || "", p_limit: o.limit, p_offset: o.offset }))) || { total: 0, rows: [] }; },
    async whStatusCounts(from, to, branch) { return (await q(sb.rpc("hg_wh_status_counts", { p_from: from, p_to: to || null, p_branch: branch || "" }))) || {}; },
    async whStatus(nos) { return (await q(sb.rpc("hg_wh_po_status", { p_nos: nos }))) || {}; },
    async whDetail(noPo) { return (await q(sb.rpc("hg_wh_po_detail", { p_no_po: noPo }))) || { po: [], gr: [] }; },
    async grConvInfo(nobuks) { return (await q(sb.rpc("hg_gr_conv_info", { p_nobuks: nobuks }))) || []; },
    async setConv(rows) { return q(sb.rpc("hg_gr_conv_set", { p_rows: rows })); },
    async stockRefresh() { return q(sb.rpc("hg_stock_refresh")); },
    async stockSave(rows) { return q(sb.rpc("hg_stock_save", { p_rows: rows })); },
    async stockDelete(id) { return q(sb.rpc("hg_stock_delete", { p_id: id })); },
    async stockTxnPage(o) { return (await q(sb.rpc("hg_stock_txn_page", { p_kind: o.kind, p_branch: o.branch || "", p_from: o.from || null, p_to: o.to || null, p_q: o.q || "", p_limit: o.limit || 50, p_offset: o.offset || 0 }))) || { total: 0, rows: [] }; },
    async stockAvail(branch, date) { return (await q(sb.rpc("hg_stock_avail", { p_branch: branch, p_date: date }))) || {}; },
    async stockInPage(o) { return (await q(sb.rpc("hg_stock_in_page", { p_branch: o.branch || "", p_from: o.from || null, p_to: o.to || null, p_status: o.status || "All", p_q: o.q || "", p_limit: o.limit || 50, p_offset: o.offset || 0 }))) || { total: 0, rows: [] }; },
    async stockPending(branch) { return (await q(sb.rpc("hg_stock_pending", { p_branch: branch || "" }))) || []; },
    async itemMapSet(api, item) { return q(sb.rpc("hg_item_map_set", { p_api: api, p_item: item || "" })); },
    async itemMapList() { return (await q(sb.from("item_map").select("*").order("api_name"))) || []; },
    async stockBatchSum(branch) { return (await q(sb.rpc("hg_stock_batch_sum", { p_branch: branch || "" }))) || []; },
    async boxBatch(branch) { return (await q(sb.rpc("hg_box_batch", { p_branch: branch || "", p_bisnis: "HG" }))) || {}; },
    async stockItems(branch, batch) { return (await q(sb.rpc("hg_stock_items", { p_branch: branch || "", p_batch: batch }))) || []; },
    async homeCost(batches) { return (await q(sb.rpc("hg_home_cost", { p_batches: batches }))) || { stk: [], box: [] }; },
    async stockSo(branch, from, to) { return (await q(sb.rpc("hg_stock_so", { p_branch: branch || "", p_from: from, p_to: to }))) || []; },
    async stockMovement(branch, from, to, limit, offset) { return (await q(sb.rpc("hg_stock_movement", { p_branch: branch || "", p_from: from, p_to: to, p_limit: limit || 5000, p_offset: offset || 0 }))) || []; },
    async stockOpname(branch, from, to) { return (await q(sb.rpc("hg_stock_opname", { p_branch: branch || "", p_from: from, p_to: to }))) || []; },
    async grPhotos(nobuks) { return nobuks.length ? (await q(sb.rpc("hg_gr_photos", { p_nobuks: nobuks }))) || {} : {}; },
    async recipes() {
      const [r, it] = await Promise.all([q(sb.from("recipes").select("*").order("product")), q(sb.from("recipe_items").select("*"))]);
      return (r || []).map(x => ({ ...x, items: (it || []).filter(i => i.recipe_id === x.id).sort((a, b) => a.item.localeCompare(b.item)) }));
    },
    async recipeSave(p) { return q(sb.rpc("hg_recipe_save", { p })); },
    async recipeDelete(id) { return q(sb.rpc("hg_recipe_delete", { p_id: id })); },
    async tfPage(o) { return q(sb.rpc("hg_tf_page", { p_loc: o.loc || "", p_status: o.status || "", p_from: o.from || null, p_to: o.to || null, p_limit: o.limit || 50, p_offset: o.offset || 0 })); },
    async tfSave(p) { return q(sb.rpc("hg_tf_save", { p })); },
    async tfReceive(id, date, items) { return q(sb.rpc("hg_tf_receive", { p_id: id, p_date: date, p_items: items })); },
    async tfDelete(id) { return q(sb.rpc("hg_tf_delete", { p_id: id })); },
    async stockCard(branch, item) { return (await q(sb.rpc("hg_stock_card", { p_branch: branch, p_item: item }))) || []; },
    async settingGet(key) { const r = await q(sb.from("app_settings").select("value").eq("key", key)); return r && r[0] ? r[0].value : ""; },
    async settingSet(key, value) { return q(sb.from("app_settings").upsert({ key, value }, { onConflict: "key" }).select("key")); },
    async poItems(noPo) { return (await q(sb.rpc("hg_po_items", { p_no_po: noPo }))) || []; },
    async poItemAct(noPo, item, action, note) { return q(sb.rpc("hg_po_item_act", { p_no_po: noPo, p_item: item, p_action: action, p_note: note || "" })); },
    async poMoney(from, to, branch, kind, batch) { return (await q(sb.rpc("hg_po_money", { p_from: from || null, p_to: to || null, p_branch: branch || "", p_kind: kind || "", p_batch: batch || "" }))) || { tot: {}, branch: [], batch: [] }; },
    async poMoneyList(o) { return (await q(sb.rpc("hg_po_money_list", { p_bucket: o.bucket, p_from: o.from || null, p_to: o.to || null, p_branch: o.branch || "", p_kind: o.kind || "", p_q: o.q || "", p_limit: o.limit || 50, p_offset: o.offset || 0, p_batch: o.batch || "" }))) || { total: 0, rows: [] }; },
    async poItemReport(from, to, branch, kind) { return (await q(sb.rpc("hg_po_item_report", { p_from: from || null, p_to: to || null, p_branch: branch || "", p_kind: kind || "" }))) || []; },
    async poClose(noPo, close, note) { return q(sb.rpc("hg_po_close", { p_no_po: noPo, p_close: !!close, p_note: note || "" })); },
    async payDecide(rows) { return q(sb.rpc("hg_pay_decide", { p_rows: rows })); },
    async setArrival(items, payType) { return q(sb.rpc("hg_set_arrival", { p_items: items, p_pay_type: payType || "Full Payment" })); },
    async unconfirmGr(nobuk) { return q(sb.rpc("hg_unconfirm_gr", { p_nobuk: nobuk })); },
    async whSyncStatus() { return (await q(sb.rpc("hg_wh_sync_status"))) || {}; },
    async bmapList() { return (await q(sb.from("branch_api_map").select("*").order("api_name"))) || []; },
    async bmapSet(api, branch) { return q(sb.from("branch_api_map").upsert({ api_name: api, branch, updated_at: new Date().toISOString() }).select()); },
    async bmapDelete(api) { return q(sb.from("branch_api_map").delete().eq("api_name", api).select()); },
    async nextNo(prefix, localMax) { return q(sb.rpc("hg_next_no", { p_prefix: prefix, p_local: localMax || 0 })); },
    // ganti seluruh master item; rows = [[kategori, sku, item name, vendor, harga, uom], ...]
    async replaceItems(rows, source) {
      return q(sb.rpc("hg_replace_items", { p_rows: rows.map((r, i) => ({ sort_order: i + 1, category: r[0] || "", sku: r[1] || "", item_name: r[2] || "",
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
  function loginOverlay(msg) {
    const el = overlay('<form id="hgPwForm" style="display:flex;flex-direction:column;gap:8px;text-align:left">'
      + '<input id="hgUserIn" type="text" placeholder="Username" autocomplete="username" autocapitalize="none" spellcheck="false" required>'
      + '<input id="hgPw" type="password" placeholder="Password" autocomplete="current-password" required>'
      + '<button class="btn pri" type="submit" style="justify-content:center;padding:10px">Masuk</button>'
      + '<span style="font-size:12.5px;color:var(--muted,#567);text-align:center">Lupa password? Minta administrator menggantinya di menu Users.</span></form>');
    say(msg || "Masuk dengan username dan password dari administrator.");
    el.querySelector("#hgPwForm").onsubmit = async e => {
      e.preventDefault(); say("Memeriksa…");
      const { error } = await sb.auth.signInWithPassword({ email: toEmail(el.querySelector("#hgUserIn").value), password: el.querySelector("#hgPw").value });
      if (error) say(/invalid/i.test(error.message) ? "Username atau password salah." : "Login gagal: " + error.message);
    };
  }
  function changePasswordOverlay() {
    const el = overlay('<form id="hgChPw" style="display:flex;flex-direction:column;gap:8px;text-align:left">'
      + '<input id="hgPw1" type="password" placeholder="Password baru (min. 6 karakter)" autocomplete="new-password" required minlength="6">'
      + '<input id="hgPw2" type="password" placeholder="Ulangi password baru" autocomplete="new-password" required>'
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
      + '<input id="hgPw1" type="password" placeholder="Password baru (min. 6 karakter)" autocomplete="new-password" required minlength="6">'
      + '<input id="hgPw2" type="password" placeholder="Ulangi password baru" autocomplete="new-password" required>'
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


  let resolveSession, current = null;
  const sessionPromise = new Promise(r => { resolveSession = r; });
  function deny(msg) { nextMsg = msg; sb.auth.signOut(); }
  async function check(session) {
    if (!session) { loginOverlay(nextMsg); nextMsg = ""; return; }
    if (current) return;                                    // sudah masuk; token diperbarui saja
    const email = (session.user.email || "").toLowerCase();
    const { data, error } = await sb.from("users").select("*").eq("login_email", email).maybeSingle();
    if (error) return deny("Tidak bisa memeriksa akun: " + error.message);
    const p = data && { username: data.username, name: data.name, role: data.role, branch: data.branch, active: data.active };
    const who = p ? p.username : email.replace("@" + LOGIN_DOMAIN, "");
    if (!p) return deny("Akun " + who + " belum terdaftar. Hubungi administrator.");
    if (p.active === false) return deny("Akun " + who + " sedang dinonaktifkan. Hubungi administrator.");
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
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") check(session);
    }, 0);
  });
  function userChip(email, p) {
    const foot = document.querySelector(".side .foot");
    if (!foot || document.getElementById("hgUser")) return;
    const d = document.createElement("div");
    d.id = "hgUser"; d.style.cssText = "font-size:12px";
    d.innerHTML = 'Masuk sebagai <b></b><div id="hgRole" class="muted"></div><a href="#" id="hgChPwLink" style="color:inherit">Ganti password</a> · <a href="#" id="hgOut" style="color:inherit">Keluar</a>';
    d.querySelector("b").textContent = p.name || p.username; d.querySelector("b").title = p.username;
    d.querySelector("#hgChPwLink").onclick = e => { e.preventDefault(); changePasswordOverlay(); };
    d.querySelector("#hgOut").onclick = e => { e.preventDefault(); sb.auth.signOut().then(() => location.replace(siteUrl())); };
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
    createLogin: u => q(sb.rpc("hg_admin_create_login", { p_username: u.username, p_password: u.password, p_name: u.name, p_role: u.role, p_branch: u.branch, p_active: u.active !== false })),
    setPassword: (username, password) => q(sb.rpc("hg_admin_set_password", { p_username: username, p_password: password }))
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
