/* HealthyGo – Stok gudang per branch (rata-rata bergerak): Out, Return, Waste, Perlu Dilengkapi, Food Cost, Stok Opname, Kartu Stok.
 * Stok In otomatis dari GR Warehouse (tanggal kedatangan). Semua hitungan di Supabase (stock_ledger). Dimuat setelah home.js. */
"use strict";

const STK_KIND = { s_out: "out", s_return: "return", s_waste: "waste" };
const STK_LABEL = { out: "Out", return: "Return", waste: "Waste", in: "In (GR)", tin: "Mutasi masuk", tout: "Mutasi keluar", pin: "Hasil produksi", pout: "Bahan produksi" };
S.stk = { cache: {}, loading: {}, form: null, q: "", pg: {}, from: "", to: "", batch: "", grp: "", itemQ: "", cardItem: "", opFrom: "", opTo: "", start: null, maps: null };

// cache data async: key -> {data, err}; render ulang setelah selesai
function stkGet(key, fn) {
  const c = S.stk.cache[key];
  if (c) return c;
  if (!S.stk.loading[key] && S.db) {
    S.stk.loading[key] = true;
    fn().then(d => { S.stk.cache[key] = { data: d }; }).catch(e => { S.stk.cache[key] = { err: e.message || String(e) }; })
      .finally(() => { delete S.stk.loading[key]; if (String(S.view).startsWith("s_") || S.view === "setting") render(); });
  }
  return null;
}
function stkReset(prefix) { for (const k of Object.keys(S.stk.cache)) if (!prefix || k.startsWith(prefix)) delete S.stk.cache[k]; }
const stkItems = () => {
  if (S.stk._items && S.stk._itemsN === S.master.rows.length) return S.stk._items;
  const m = new Map(); Object.values(S.master.byKey).forEach(i => { const k = i.name.trim().toLowerCase(); if (!m.has(k)) m.set(k, i); });
  S.stk._itemsN = S.master.rows.length; return (S.stk._items = [...m.values()].sort((a, b) => a.name.localeCompare(b.name)));
};
const stkItem = name => stkItems().find(i => i.name.trim().toLowerCase() === String(name || "").trim().toLowerCase());
const stkDatalist = () => `<datalist id="stkItems">${stkItems().map(i => `<option value="${esc(i.name)}">${esc(i.uom || "")} · ${esc(i.cat || "")}</option>`).join("")}</datalist>`;
const stkLoading = (c, msg) => !c ? `<div class="empty">${msg || "Memuat…"}</div>` : c.err ? `<div class="banner">${esc(c.err)}</div>` : "";
const stkNeedBranch = what => `<section class="panel"><div class="empty">Pilih branch di kanan atas untuk ${what}.</div></section>`;
const q2 = n => fmtQty(Math.round((+n || 0) * 1000) / 1000);
// foto item GR (thumbnail, klik = buka ukuran penuh) & foto invoice dari API Inbound
const grThumbs = (imgs, item) => (imgs || []).length ? `<span class="gr-thumbs">${imgs.slice(0, 4).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener" title="Foto ${esc(item || "")} ${i + 1}"><img src="${esc(u)}" loading="lazy" alt="Foto ${esc(item || "")}"></a>`).join("")}${imgs.length > 4 ? `<a href="${esc(imgs[4])}" target="_blank" rel="noopener" class="muted">+${imgs.length - 4}</a>` : ""}</span>` : "";
// foto sebagai tautan di kolom tersendiri (klik = buka foto)
const grPhotoLinks = (inv, imgs) => { imgs = [...new Set(imgs || [])];
  const h = (inv ? `<a href="${esc(inv)}" target="_blank" rel="noopener" class="ph-link">🧾 Invoice</a>` : "")
    + imgs.slice(0, 6).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener" class="ph-link">📷 ${imgs.length > 1 ? "Foto " + (i + 1) : "Foto item"}</a>`).join("")
    + (imgs.length > 6 ? `<span class="muted">+${imgs.length - 6}</span>` : "");
  return h ? `<span class="ph-links">${h}</span>` : '<span class="muted">—</span>'; };
// foto item dilipat: baru muncul saat diklik
const grItemPhotos = imgs => { imgs = [...new Set(imgs || [])]; return imgs.length ? `<details class="ph-item"><summary>📷 ${imgs.length} foto item</summary>${grPhotoLinks("", imgs)}</details>` : ""; };
const grPhotoCell = (p, item) => { if (!p) return '<span class="muted">—</span>'; const imgs = (p.items || {})[String(item || "").trim().toLowerCase()] || [];
  return (p.invoice ? grPhotoLinks(p.invoice, []) : "") + grItemPhotos(imgs) || '<span class="muted">—</span>'; };
// lokasi stok: dapur branch, Mini Warehouse branch ("MW <branch>"), atau DC. '' = semua dapur, '@mw' = semua Mini Warehouse
const stkLoc = () => locOf(S.branch === "DC" ? "DC" : (S.stk.site === "mw" ? (S.branch ? "MW " + S.branch : "@mw") : S.branch));
const stkLocLabel = (l = stkLoc()) => l === "" ? "semua branch" : l === "@mw" ? "semua Mini Warehouse" : l;
const stkSiteSel = () => S.branch === "DC" ? "" : `<select id="stkSite" aria-label="Lokasi stok"><option value="">Dapur (branch)</option><option value="mw" ${S.stk.site === "mw" ? "selected" : ""}>Mini Warehouse</option></select>`;
const STK_IN_K = ["in", "tin", "pin", "return"], STK_OUT_K = ["out", "tout", "pout"];
const stkSign = k => STK_IN_K.includes(k) ? 1 : STK_OUT_K.includes(k) ? -1 : 0;
function stkDownload(name, cols, rows) {
  if (!rows.length) return toast("Tidak ada data untuk diunduh.");
  const blob = new Blob([buildXlsx(name, cols, rows)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = ("HealthyGo_" + name + (S.branch ? "_" + S.branch : "")).replace(/\s+/g, "") + ".xlsx";
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function stkPager(key, total, size) {
  const pages = Math.max(1, Math.ceil(total / size)), p = Math.min(S.stk.pg[key] || 1, pages);
  return pages > 1 ? `<div class="body row pager" style="justify-content:flex-end;gap:8px"><span class="hint">${fmt((p - 1) * size + 1)}–${fmt(Math.min(p * size, total))} dari ${fmt(total)}</span>
    <button class="btn sm" data-stkpg="${key}|${p - 1}" ${p <= 1 ? "disabled" : ""}>‹ Sebelumnya</button><span class="hint">Halaman ${p} / ${pages}</span>
    <button class="btn sm" data-stkpg="${key}|${p + 1}" ${p >= pages ? "disabled" : ""}>Berikutnya ›</button></div>` : "";
}
function stkRange() { if (!S.stk.from) { const [f, t] = monthRange(period()); S.stk.from = f; S.stk.to = t; } return [S.stk.from, S.stk.to]; }

/* =================== Stok In (hanya lihat) =================== */
const STK_IN_ST = ["All", "Belum diisi tgl kedatangan", "Masuk stok", "Perlu konversi", "Perlu padanan item", "Sebelum tanggal mulai stok", "Asset (bukan stok)"];
const stkInPill = s => s === "Masuk stok" ? '<span class="pill ok">Masuk stok</span>' : s === "Sebelum tanggal mulai stok" ? '<span class="pill type">Sebelum tgl mulai</span>' : s === "Asset (bukan stok)" ? '<span class="pill type">Asset</span>' : `<span class="pill due">${esc(s)}</span>`;
function vStockIn() {
  const br = locOf(S.branch), [from, to] = stkRange(), st = S.stk.inSt || "All", size = 50, pg = S.stk.pg.in || 1;
  const key = ["in", br, from, to, st, S.stk.q, pg].join("|"); S.stk.inKey = key; const c = stkGet(key, () => S.db.stockInPage({ branch: br, from, to, status: st, q: S.stk.q, limit: size, offset: (pg - 1) * size }));
  const d = c && c.data, cnt = (d && d.counts) || {}, fix = canView("s_fix"), conv = S.canWrite;
  let h = `<section class="panel"><header><h2>Stok In dari GR ${esc(br || "semua branch")}</h2>
      <span class="row" style="gap:6px"><label class="muted" for="stkFrom">Tanggal</label><input type="date" id="stkFrom" value="${esc(from)}"><label class="muted" for="stkTo">s/d</label><input type="date" id="stkTo" value="${esc(to)}"></span>
      <select id="stkInSt" aria-label="Status">${STK_IN_ST.map(s => `<option value="${esc(s)}" ${s === st ? "selected" : ""}>${s === "All" ? "Semua status" : esc(s)}${s !== "All" && cnt[s] !== undefined ? " (" + fmt(cnt[s]) + ")" : ""}</option>`).join("")}</select>
      <input type="search" id="stkQ" placeholder="Cari item / No GR / No PO" value="${esc(S.stk.q)}" style="max-width:220px"></header>
    <p class="hint" style="padding:0 18px">Tanggal kedatangan otomatis dari tanggal terima di sistem Warehouse (API) dan tidak perlu diisi lagi. ${conv ? "Hanya GR lama yang belum punya tanggal terima dari API yang masih bisa diisi manual. " : ""}${conv ? "Isi konversi satuan di kolom Qty stok untuk baris yang satuan GR-nya beda dengan master item (isi 1 satuan GR dalam satuan master item; total harga tetap), lalu klik Simpan konversi. " : ""}Baris GR otomatis masuk stok bila tanggal kedatangan sudah ada, tanggalnya sejak <b>${d ? esc(fmtDate(d.start)) : "…"}</b> (tanggal mulai stok), item sudah terpasang ke master item, dan satuannya sama atau sudah dikonversi. Asset tidak masuk stok. Tanggal = tanggal kedatangan, atau tanggal GR bila belum diisi.</p>`;
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const ph = d.rows.length ? stkGet("ph|" + key, () => S.db.grPhotos ? S.db.grPhotos([...new Set(d.rows.map(r => r.nobuk))]) : Promise.resolve({})) : null, PH = (ph && ph.data) || {};
  const apiDate = r => (PH[r.nobuk] || {}).received_at, canArr = r => conv && (!r.paid || isAdmin()) && !!(ph && ph.data) && !apiDate(r);
  const hasConv = conv && d.rows.some(r => r.item && !r.same_uom && r.arrival_date), hasArr = d.rows.some(canArr);
  S.stk.arr = S.stk.arr || {};
  h += `<div class="body row" style="gap:10px;flex-wrap:wrap"><span class="chips">${STK_IN_ST.slice(1).map(s => `<button class="btn sm ${s === st ? "pri" : ""}" data-stkinst="${esc(s)}">${esc(s)} · ${fmt(cnt[s] || 0)}</button>`).join("")}</span>
    <span style="flex:1"></span>${hasArr ? `<span class="row" style="gap:6px"><label class="muted" for="stkPt">Jenis pembayaran</label><select id="stkPt">${PAY_TYPES.map(p => `<option ${S.stk.pt === p.key ? "selected" : ""}>${p.key}</option>`).join("")}</select></span><button class="btn pri" id="stkArrSave">Simpan tanggal kedatangan</button>` : ""}
    ${hasConv ? '<button class="btn pri" id="stkConvAll">Simpan konversi</button>' : ""}</div>`;
  h += d.rows.length ? `<div class="tw"><table><thead><tr><th>Tanggal</th><th>Tanggal kedatangan</th>${!br ? "<th>Branch</th>" : ""}<th>No GR</th><th>No PO</th><th>Batch</th><th>Item GR</th><th class="n">Qty GR</th><th>Master item</th><th class="n">Qty stok</th><th class="n">Harga / satuan stok</th><th class="n">Total (Rp)</th><th>Jenis</th><th>Status</th><th>Foto</th></tr></thead><tbody>
    ${d.rows.map(r => { const sq = r.stock_qty == null ? null : num(r.stock_qty), act = r.status === "Perlu padanan item" && fix ? ' <a href="#s_fix" class="hint">pasangkan</a>' : r.status === "Belum diisi tgl kedatangan" ? ' <span class="hint">menunggu tanggal terima dari API</span>' : "";
      const av = S.stk.arr[r.nobuk] !== undefined ? S.stk.arr[r.nobuk] : (r.arrival_date || "");
      const arrCell = isBypass(r.nobuk) ? `${fmtDate(r.arrival_date)} <span class="pill type" title="PO ${esc(r.pay_type || "Advance")}: dianggap datang di tanggal PO">Bypass</span>` : apiDate(r) ? `${r.arrival_date ? fmtDate(r.arrival_date) : fmtDate(String(apiDate(r)).slice(0, 10))} <span class="pill ok" title="Tanggal terima dari sistem Warehouse">API</span>` : canArr(r) ? `<input type="date" data-stkarr="${esc(r.nobuk)}" value="${esc(av)}" aria-label="Tanggal kedatangan ${esc(r.nobuk)}">${r.arrival_date ? "" : `<div class="hint">GR ${fmtDate(r.date)}</div>`}` : r.arrival_date ? fmtDate(r.arrival_date) + (r.paid ? ' <span class="muted">(sudah dibayar)</span>' : "") : `<span class="muted">${ph && ph.data ? "belum ada" : "…"}</span>`;
      return `<tr><td>${fmtDate(r.date)}${r.arrival_date ? "" : ' <span class="muted">(GR)</span>'}</td><td style="white-space:nowrap">${arrCell}</td>${!br ? `<td>${esc(r.branch)}</td>` : ""}<td style="white-space:nowrap">${esc(isBypass(r.nobuk) ? "Bypass GR" : r.nobuk)}</td><td style="white-space:nowrap">${esc(r.no_po)}</td><td>${esc(bLabel(r.batch))}</td>
        <td>${esc(r.api_item)}</td><td class="n">${q2(r.qty)} ${esc(r.uom)}</td><td>${r.item ? esc(r.item) : '<span class="muted">—</span>'}</td>
        <td class="n" style="white-space:nowrap">${conv && r.item && !r.same_uom && r.arrival_date ? `1 ${esc(r.uom)} = <input type="number" step="any" min="0" style="width:80px;text-align:right" data-stkconv="${esc([r.nobuk, r.api_item, r.uom].join("|"))}" data-old="${esc(r.factor ?? "")}" value="${esc(r.factor ?? "")}" aria-label="Isi 1 ${esc(r.uom)} ${esc(r.api_item)} dalam ${esc(r.item_uom)}"> ${esc(r.item_uom)}${sq != null ? `<div class="hint">= ${q2(sq)} ${esc(r.item_uom)}</div>` : ""}`
          : sq != null ? q2(sq) + " " + esc(r.item_uom || r.uom) + (!r.same_uom && r.factor ? ` <span class="muted">(×${fmtQty(r.factor)})</span>` : "") : "—"}</td>
        <td class="n">${sq ? fmt(Math.round(num(r.amount) / sq)) : "—"}</td><td class="n">${fmt(Math.round(r.amount))}</td><td>${esc(r.grp || "")}</td><td style="white-space:nowrap">${stkInPill(r.status)}${act}</td><td style="white-space:nowrap">${ph ? grPhotoCell(PH[r.nobuk], r.api_item) : '<span class="muted">…</span>'}</td></tr>`; }).join("")}
    <tr class="sec"><td colspan="${br ? 10 : 11}"><b>${fmt(d.total)} baris GR</b></td><td class="n"><b>${fmt(Math.round(d.amount))}</b></td><td colspan="3"></td></tr>
    </tbody></table></div>${stkPager("in", d.total, size)}` : '<div class="empty">Tidak ada baris GR pada filter ini.</div>';
  return h + "</section>";
}

/* =================== Out / Return / Waste =================== */
function stkNewForm(kind) {
  const t = todayStr();
  return { kind, id: null, date: t, menu: kind === "waste" ? "" : t, rows: [{ item: "", qty: "", note: "" }, { item: "", qty: "", note: "" }, { item: "", qty: "", note: "" }] };
}
function vStockTxn() {
  const kind = STK_KIND[S.view], edit = S.canWrite, br = locOf(S.branch), [from, to] = stkRange();
  if (!S.stk.form || S.stk.form.kind !== kind) S.stk.form = stkNewForm(kind);
  const f = S.stk.form, menuReq = kind !== "waste";
  let h = "";
  const shc = stkGet("sheet|" + br + "|" + kind, () => S.db.stockSheetStatus(br, kind)), sh = shc && shc.data;
  const isSheet = !!(sh && (sh.branches || []).includes(br)), sheetLive = !!(sh && sh.live);
  if (sh && (isSheet || !br)) h += stkSheetPanel(sh, br, kind, edit);
  if (edit && !(isSheet && sheetLive)) {
    if (!br) h += stkNeedBranch("mengisi " + STK_LABEL[kind]);
    else {
      const avail = kind === "out" ? stkGet("avail|" + br + "|" + f.date, () => S.db.stockAvail(br, f.date)) : null, av = avail && avail.data || {};
      h += `<section class="panel"><header><h2>${f.id ? "Ubah" : "Input"} ${STK_LABEL[kind]} · ${esc(br)}</h2>
          <span class="hint" hidden>${kind === "out" ? "Barang keluar dari gudang ke kitchen. Ditolak bila melebihi stok." : kind === "return" ? "Sisa barang dikembalikan kitchen ke gudang. Tidak boleh melebihi Out pada tanggal menu yang sama." : "Barang rusak/basi yang dibuang. Hanya rekap: tidak mengurangi stok gudang dan tidak masuk Food Cost."}</span></header>
        <div class="body"><div class="fgrid">
          ${fld(kind === "out" ? "Tanggal keluar" : kind === "return" ? "Tanggal return" : "Tanggal waste", `<input type="date" id="stkDate" value="${esc(f.date)}">`)}
          ${menuReq ? fld("Tanggal menu", `<input type="date" id="stkMenu" value="${esc(f.menu)}">`) + `<div class="field"><label>Batch</label><div style="padding:9px 0"><b>${esc(bFull(currentBatch(f.menu || f.date)) || "—")}</b></div></div>` : `<div class="field"><label>Batch</label><div style="padding:9px 0"><b>${esc(bFull(currentBatch(f.date)) || "—")}</b></div></div>`}
        </div>
        <div class="tw" style="margin-top:12px"><table><thead><tr><th style="width:36%">Item</th><th class="n">Qty</th><th>Satuan</th>${kind === "out" ? '<th class="n">Stok tersedia</th>' : ""}<th>Keterangan</th><th></th></tr></thead><tbody>
          ${f.rows.map((r, i) => { const it = stkItem(r.item), a = it ? av[it.name] : null, over = kind === "out" && it && num(r.qty) > (a ? +a[0] : 0) + 1e-9;
            return `<tr><td><input list="stkItems" data-stkrow="${i}|item" value="${esc(r.item)}" placeholder="Ketik nama item" aria-label="Item baris ${i + 1}" style="width:100%">${r.item && !it ? '<div class="hint" style="color:var(--tomato)">tidak ada di master item</div>' : ""}</td>
              <td class="n"><input type="number" step="any" min="0" data-stkrow="${i}|qty" value="${esc(r.qty)}" aria-label="Qty baris ${i + 1}" style="width:100px;text-align:right"></td>
              <td>${esc(it ? it.uom || "—" : "")}</td>
              ${kind === "out" ? `<td class="n">${it ? (avail ? `<span style="${over ? "color:var(--tomato);font-weight:600" : ""}">${q2(a ? a[0] : 0)}</span>` : "…") : ""}</td>` : ""}
              <td><input data-stkrow="${i}|note" value="${esc(r.note)}" aria-label="Keterangan baris ${i + 1}" style="width:100%"></td>
              <td>${f.id ? "" : `<button class="btn sm" data-stkdelrow="${i}" aria-label="Hapus baris ${i + 1}">×</button>`}</td></tr>`; }).join("")}
        </tbody></table></div>
        <div class="formfoot" style="margin-top:12px">${f.id ? "" : '<button class="btn" id="stkAddRow">+ Baris</button>'}<span class="sum">${f.rows.filter(r => r.item && num(r.qty) > 0).length} item diisi</span>
          ${f.id ? '<button class="btn" id="stkCancel">Batal ubah</button>' : ""}<button class="btn pri" id="stkSave">Simpan ${STK_LABEL[kind]}</button></div>
        <span class="err" id="stkErr" role="alert"></span></div>${stkDatalist()}</section>`;
    }
  }
  // daftar
  const pgSize = 50, pg = S.stk.pg[kind] || 1, key = ["txn", kind, br, from, to, S.stk.q, pg].join("|");
  const c = stkGet(key, () => S.db.stockTxnPage({ kind, branch: br, from, to, q: S.stk.q, limit: pgSize, offset: (pg - 1) * pgSize }));
  const d = c && c.data;
  h += `<section class="panel"><header><h2>Riwayat ${STK_LABEL[kind]}</h2>
      <span class="row" style="gap:6px"><label class="muted" for="stkFrom">Dari</label><input type="date" id="stkFrom" value="${esc(from)}"><label class="muted" for="stkTo">s/d</label><input type="date" id="stkTo" value="${esc(to)}"></span>
      <input type="search" id="stkQ" placeholder="Cari item / keterangan" value="${esc(S.stk.q)}" style="max-width:220px">
      <button class="btn sm" id="stkXls">Unduh Excel</button></header>
    ${stkLoading(c) || (d.rows.length ? `<div class="tw"><table><thead><tr>${!br ? "<th>Branch</th>" : ""}<th>Tanggal</th>${kind !== "waste" ? "<th>Tanggal menu</th>" : ""}<th>Item</th><th class="n">Qty</th><th>Satuan</th><th class="n">Harga (Rp)</th><th class="n">Total (Rp)</th><th>Keterangan</th><th>Oleh</th>${edit ? "<th></th>" : ""}</tr></thead><tbody>
      ${d.rows.map(r => `<tr>${!br ? `<td>${esc(r.branch)}</td>` : ""}<td>${fmtDate(r.tx_date)}</td>${kind !== "waste" ? `<td>${fmtDate(r.menu_date || "")}</td>` : ""}<td>${esc(r.item)}</td><td class="n">${q2(r.qty)}</td><td>${esc(r.uom || "")}</td>
        <td class="n">${r.price == null ? "…" : fmt(r.price)}</td><td class="n">${r.amount == null ? "…" : fmt(r.amount)}</td><td>${esc(r.note || "")}</td><td class="muted">${esc(r.created_by || "")}</td>
        ${edit ? `<td class="n" style="white-space:nowrap">${r.source === "sheet" ? '<span class="muted" title="Ubah di Google Sheet, lalu sinkron">dari sheet</span>' : `<button class="btn sm" data-stkedit="${esc(r.id)}">Ubah</button> <button class="btn sm" data-stkdel="${esc(r.id)}">Hapus</button>`}</td>` : ""}</tr>`).join("")}
      <tr class="sec"><td colspan="${(br ? 0 : 1) + (kind !== "waste" ? 3 : 2)}"><b>Total ${fmt(d.total)} baris</b></td><td class="n"><b>${q2(d.qty)}</b></td><td></td><td></td><td class="n"><b>${fmt(d.amount)}</b></td><td colspan="${edit ? 3 : 2}"></td></tr>
      </tbody></table></div>${stkPager(kind, d.total, pgSize)}` : '<div class="empty">Belum ada data pada rentang tanggal ini.</div>')}</section>`;
  return h;
}
// Out / Return / Waste CK Kapuk & CK Pamulang diambil dari Google Sheet "Movement Stock Warehouse HG"
function stkSheetPanel(sh, br, kind, edit) {
  const L = sh.last, when = L && L.at ? new Date(L.at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "";
  const last = L ? `Terakhir sinkron ${esc(when)} (${esc(L.mode || "")}${L.by_user ? ", " + esc(L.by_user) : ""}): ${fmt(L.inserted || 0)} baru, ${fmt(L.deleted || 0)} dihapus, ${fmt(L.held || 0)} ditahan.${/^GAGAL/.test(L.status || "") ? ` <span style="color:var(--tomato)">${esc(L.status)}</span>` : ""}` : "Belum pernah sinkron.";
  const hold = sh.hold || [];
  return `<section class="panel"><header><h2>Data dari Google Sheet${br ? " · " + esc(br) : ""}</h2>
      <span class="hint" hidden>${esc((sh.branches || []).join(" dan "))}: Out, Return dan Waste diambil dari sheet Movement Stock Warehouse HG, otomatis tiap malam. Tombol Sinkron mengambil perubahan 14 hari terakhir sekarang.</span>
      ${edit && sh.live ? '<button class="btn pri sm" id="stkSheetSync">Sinkron sheet</button>' : ""}</header>
    <div class="body"><div>${sh.live ? last : '<span class="muted">Belum aktif: data sheet belum dimasukkan ke stok. Input manual masih dipakai.</span>'}</div>
    ${sh.live && hold.length ? `<details style="margin-top:10px"><summary><b style="color:var(--tomato)">${fmt(sh.hold_n)} baris sheet ditahan</b> <span class="muted">· perbaiki di sheet, lalu sinkron</span></summary>
      <div class="tw" style="margin-top:8px"><table><thead><tr><th>Tab</th><th class="n">Baris</th><th>Tanggal</th><th>Item</th><th class="n">Qty</th><th>Alasan</th></tr></thead><tbody>
      ${hold.map(x => `<tr><td>${esc(x.tab || "")}</td><td class="n">${x.row_no || ""}</td><td>${x.tx_date ? fmtDate(x.tx_date) : "—"}</td><td>${esc(x.item_raw || "")}</td><td class="n">${x.qty == null ? "—" : q2(x.qty)}</td><td>${esc(x.reason || "")}</td></tr>`).join("")}
      </tbody></table></div>${sh.hold_n > hold.length ? `<div class="hint">Menampilkan ${hold.length} dari ${fmt(sh.hold_n)}.</div>` : ""}</details>` : ""}</div></section>`;
}
async function stkSheetSync(btn) {
  btn.disabled = true; btn.textContent = "Menyinkronkan…";
  try { const r = await S.db.stockSheetSync({ days: 14 }); toast(`Sinkron selesai: ${fmt(r.inserted || 0)} baru, ${fmt(r.deleted || 0)} dihapus, ${fmt(r.held || 0)} ditahan.`); stkReset(); }
  catch (e) { toast(e.message || String(e)); stkReset("sheet|"); }
  return render();
}
async function stkSave(btn) {
  const f = S.stk.form, kind = f.kind, err = $("#stkErr"); err.textContent = "";
  if (!f.date) return err.textContent = "Isi tanggal.";
  if (kind !== "waste" && !f.menu) return err.textContent = "Isi tanggal menu.";
  if (kind === "out" && f.date > f.menu) return err.textContent = "Tanggal keluar tidak boleh setelah tanggal menu.";
  const rows = f.rows.filter(r => r.item || r.qty);
  const bad = rows.filter(r => !stkItem(r.item)); if (bad.length) return err.textContent = "Item tidak ada di master item: " + bad.map(r => r.item || "(kosong)").join(", ");
  const neg = rows.filter(r => !(num(r.qty) > 0) && !f.id); if (neg.length) return err.textContent = "Isi qty lebih dari 0 untuk: " + neg.map(r => r.item).join(", ");
  if (!rows.length) return err.textContent = "Isi minimal satu item.";
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    await S.db.stockSave(rows.map(r => ({ id: f.id, kind, branch: locOf(S.branch), tx_date: f.date, menu_date: kind === "waste" ? null : f.menu, item: stkItem(r.item).name, qty: num(r.qty), note: r.note || "" })));
    toast(rows.length + " " + STK_LABEL[kind] + " tersimpan."); S.stk.form = stkNewForm(kind); stkReset();
  } catch (e) { btn.disabled = false; btn.textContent = "Simpan " + STK_LABEL[kind]; err.textContent = e.message || String(e); return; }
  render();
}

/* =================== Perlu Dilengkapi =================== */
function vStockFix() {
  const br = locOf(S.branch), c = stkGet("pending|" + br, () => S.db.stockPending(br)), edit = S.canWrite;
  const maps = stkGet("maps", () => S.db.itemMapList());
  let h = `<section class="panel"><header><h2>Item GR yang belum dipasangkan</h2><span class="hint">Tanggal mulai stok: <b>${esc(fmtDate(stkStart() || "") || "—")}</b>. GR dengan tanggal kedatangan sejak tanggal itu otomatis masuk stok, kecuali yang di bawah ini.</span></header>`;
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const rows = c.data.filter(r => r.reason === "item"), items = new Map(), conv = [];
  rows.filter(r => r.reason === "item").forEach(r => { const k = r.api_item.trim().toLowerCase(); const a = items.get(k) || { api: r.api_item, n: 0, qty: 0, uom: r.uom, amount: 0, branches: new Set() }; a.n++; a.amount += num(r.amount); a.branches.add(r.branch); items.set(k, a); });
  if (!rows.length) h += '<div class="empty">Semua item GR sudah terpasang ke master item.</div>';
  h += `<p class="hint" style="padding:0 18px">Konversi satuan diisi di menu Stok › Stok In (filter status Perlu konversi).</p>`;
  if (items.size) h += `<header style="border-top:1px solid var(--line)"><h2>Pasangkan item GR ke master item (${fmt(items.size)})</h2><span class="hint" hidden>Cukup sekali per nama; GR berikutnya dengan nama yang sama otomatis ikut.</span></header>
    <div class="tw"><table><thead><tr><th>Nama item di GR</th><th class="n">Baris GR</th><th>Branch</th><th class="n">Nilai (Rp)</th><th style="width:34%">Master item</th>${edit ? "<th></th>" : ""}</tr></thead><tbody>
    ${[...items.values()].sort((a, b) => b.amount - a.amount).map(a => `<tr><td><b>${esc(a.api)}</b> <span class="muted">${esc(a.uom || "")}</span></td><td class="n">${fmt(a.n)}</td><td>${esc([...a.branches].join(", "))}</td><td class="n">${fmt(a.amount)}</td>
      <td>${edit ? `<input list="stkItems" data-stkmap="${esc(a.api)}" placeholder="Pilih master item" style="width:100%" aria-label="Master item untuk ${esc(a.api)}">` : "—"}</td>${edit ? `<td><button class="btn sm pri" data-stkmapsave="${esc(a.api)}">Simpan</button></td>` : ""}</tr>`).join("")}
    </tbody></table></div>`;
  if (conv.length) h += `<header style="border-top:1px solid var(--line)"><h2>2. Konversi satuan (${fmt(conv.length)} baris GR)</h2><span class="hint" hidden>Satuan GR beda dengan satuan master item. Isi berapa isi 1 satuan GR dalam satuan master item; total harga tetap.</span></header>
    <div class="tw"><table><thead><tr><th>No GR</th><th>Tgl kedatangan</th><th>Branch</th><th>Item GR</th><th class="n">Qty GR</th><th>Master item</th><th>Isi 1 satuan GR</th>${edit ? "<th></th>" : ""}</tr></thead><tbody>
    ${conv.map(r => { const k = [r.nobuk, r.api_item, r.uom].join("|"); return `<tr><td style="white-space:nowrap">${esc(r.nobuk)}</td><td>${fmtDate(r.arrival_date)}</td><td>${esc(r.branch)}</td><td>${esc(r.api_item)}</td><td class="n">${q2(r.qty)} ${esc(r.uom)}</td><td>${esc(r.item)} <span class="muted">(${esc(r.item_uom)})</span></td>
      <td style="white-space:nowrap">1 ${esc(r.uom)} = ${edit ? `<input type="number" step="any" min="0" style="width:90px" data-stkconv="${esc(k)}" aria-label="Isi 1 ${esc(r.uom)} ${esc(r.api_item)}">` : "—"} ${esc(r.item_uom)}</td>
      ${edit ? `<td><button class="btn sm pri" data-stkconvsave="${esc(k)}">Simpan</button></td>` : ""}</tr>`; }).join("")}
    </tbody></table></div>`;
  h += "</section>";
  // padanan tersimpan
  const m = maps && maps.data || [];
  h += `<section class="panel"><header><h2>Padanan item tersimpan (${fmt(m.length)})</h2><span class="hint" hidden>Nama item GR yang sama persis dengan master item tidak perlu dipasangkan.</span></header>
    ${stkLoading(maps) || (m.length ? `<div class="tw"><table><thead><tr><th>Nama item di GR</th><th>Master item</th><th>Diubah oleh</th>${edit ? "<th></th>" : ""}</tr></thead><tbody>
      ${m.map(x => `<tr><td>${esc(x.api_name)}</td><td>${esc(x.item)}</td><td class="muted">${esc(x.updated_by || "")}</td>${edit ? `<td class="n"><button class="btn sm" data-stkunmap="${esc(x.api_name)}">Hapus</button></td>` : ""}</tr>`).join("")}</tbody></table></div>` : '<div class="empty">Belum ada padanan.</div>')}
    ${stkDatalist()}</section>`;
  return h;
}

/* =================== Food Cost =================== */
function stkBatches(sum) {
  const set = new Set(sum.map(r => r.batch).filter(Boolean)); const cur = currentBatch(); if (cur) set.add(cur);
  return [...set].sort();
}
// hitungan Food Cost satu batch (dipakai tampilan & unduhan Excel)
function stkCostModel(sum, box, b, batches) {
  const bi = batches.indexOf(b), prev = bi > 0 ? batches[bi - 1] : "";
  const agg = (batch, grp, kinds, field = "amount") => sum.filter(r => r.batch === batch && (!grp || r.grp === grp) && kinds.includes(r.kind)).reduce((s, r) => s + num(r[field]), 0);
  const upto = (batch, grp, field = "amount") => sum.filter(r => r.batch < batch && (!grp || r.grp === grp)).reduce((s, r) => s + stkSign(r.kind) * num(r[field]), 0);
  const fc = (batch, grp) => agg(batch, grp, ["out"]) - agg(batch, grp, ["return"]);
  const cpb = batch => box[batch] ? fc(batch, "") / box[batch] : null;
  const unp = sum.filter(r => r.batch <= b && num(r.unpriced) > 0).reduce((s, r) => s + num(r.unpriced), 0);
  const hasTin = sum.some(r => r.kind === "tin"), hasTout = sum.some(r => r.kind === "tout"), hasP = sum.some(r => r.kind === "pin" || r.kind === "pout");
  const mv = [["Stock awal", (x, g) => upto(x, g)], ["Stock in (GR)", (x, g) => agg(x, g, ["in"])], ...(hasTin ? [["Mutasi masuk", (x, g) => agg(x, g, ["tin"])]] : []), ...(hasP ? [["Hasil produksi (resep)", (x, g) => agg(x, g, ["pin"])], ["Bahan dipakai produksi", (x, g) => agg(x, g, ["pout"])]] : []),
    ["Stock out", (x, g) => agg(x, g, ["out"])], ["Return", (x, g) => agg(x, g, ["return"])], ...(hasTout ? [["Mutasi keluar", (x, g) => agg(x, g, ["tout"])]] : []),
    ["Food Cost (Out − Return)", (x, g) => fc(x, g), 1], ["Sisa stock", (x, g) => upto(x, g) + agg(x, g, STK_IN_K) - agg(x, g, STK_OUT_K)], ["Waste (rekap)", (x, g) => agg(x, g, ["waste"]), 2]]
    .map(([l, fn, st]) => ({ label: l, st, bb: Math.round(fn(b, "Bahan Baku")), pk: Math.round(fn(b, "Packaging")), tot: Math.round(fn(b, "")), prev: prev ? Math.round(fn(prev, "")) : null }));
  const catOf = r => r.category || "Tanpa kategori";
  const cq = (cat, kinds) => sum.filter(r => r.batch === b && catOf(r) === cat && kinds.includes(r.kind)).reduce((s, r) => s + num(r.amount), 0);
  const cup = cat => sum.filter(r => r.batch < b && catOf(r) === cat).reduce((s, r) => s + stkSign(r.kind) * num(r.amount), 0);
  const cats = [...new Set(sum.map(catOf))].sort().map(ct => { const aw = cup(ct), i = cq(ct, ["in", "tin", "pin"]), o = cq(ct, ["out"]), r = cq(ct, ["return"]), w = cq(ct, ["waste"]), tf = cq(ct, ["tout", "pout"]);
    return { cat: ct, aw: Math.round(aw), i: Math.round(i), o: Math.round(o), r: Math.round(r), tf: Math.round(tf), fc: Math.round(o - r), sisa: Math.round(aw + i + r - o - tf), w: Math.round(w) }; }).filter(x => x.aw || x.i || x.o || x.r || x.w || x.tf);
  return { b, prev, bi, fc, cpb, unp, mv, cats, box: box[b] ?? null, boxPrev: prev ? box[prev] ?? null : null };
}
function vStockCost() {
  const br = stkLoc(), c = stkGet("bsum|" + br, () => S.db.stockBatchSum(br)), cb = stkGet("box|" + br, () => S.db.boxBatch(br));
  if (stkLoading(c) || stkLoading(cb)) return `<section class="panel">${stkLoading(c) || stkLoading(cb)}</section>`;
  const sum = c.data, box = cb.data || {}, batches = stkBatches(sum);
  const b = S.stk.batch && batches.includes(S.stk.batch) ? S.stk.batch : (currentBatch() || batches[batches.length - 1] || "");
  const M = stkCostModel(sum, box, b, batches), { prev, bi, fc, cpb } = M;
  const card = (label, a, p, money = true) => { const fm = v => v == null ? "—" : money ? rp(v) : fmt(v); const df = a != null && p != null ? a - p : null;
    return `<div class="kpi"><span>${label}</span><b>${fm(a)}</b><small>${prev ? bLabel(prev) + ": " + fm(p) + (df != null ? ` · selisih <span style="color:${df > 0 ? "var(--tomato)" : "var(--leaf)"}">${df > 0 ? "+" : ""}${money ? fmt(Math.round(df)) : fmt(df)}</span>` : "") : "&nbsp;"}</small></div>`; };
  const u = M.unp;
  let h = `<section class="panel"><header><h2>Food Cost ${esc(stkLocLabel(br))}</h2>${stkSiteSel()}
      <span class="row" style="gap:6px"><label class="muted" for="stkBatch">Batch</label><select id="stkBatch">${batches.slice().reverse().map(x => `<option value="${esc(x)}" ${x === b ? "selected" : ""}>${esc(bFull(x))}</option>`).join("")}</select></span>
      <button class="btn sm" id="stkCostXls">Unduh Excel</button></header>
    <div class="body"><div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      ${card("Total box HG", M.box, M.boxPrev, false)}${card("Food Cost (Out − Return)", fc(b, ""), prev ? fc(prev, "") : null)}
      ${card("Cost / Box", cpb(b), prev ? cpb(prev) : null)}
      <div class="kpi ${u ? "warn" : "good"}"><span>Status harga</span><b style="font-size:18px">${u ? "⚠ " + fmt(u) + " baris tanpa harga" : "Lengkap"}</b><small>${u ? "GR bernilai Rp 0 sampai batch ini; Food Cost belum real cost." : "Semua barang masuk punya harga GR."}</small></div>
    </div></div>
    <div class="tw"><table><thead><tr><th>Movement (Rp)</th><th class="n">Bahan Baku</th><th class="n">Packaging</th><th class="n">Total</th>${prev ? `<th class="n">Total ${esc(bLabel(prev))}</th>` : ""}</tr></thead><tbody>
      ${M.mv.map(m => `<tr${m.st === 1 ? ' class="sec"' : ""}><td>${m.st === 1 ? "<b>" + m.label + "</b>" : m.st === 2 ? '<span class="muted">' + m.label + "</span>" : m.label}</td><td class="n">${fmt(m.bb)}</td><td class="n">${fmt(m.pk)}</td><td class="n"><b>${fmt(m.tot)}</b></td>${prev ? `<td class="n">${fmt(m.prev)}</td>` : ""}</tr>`).join("")}
    </tbody></table></div>`;
  // per kategori
  h += `<header style="border-top:1px solid var(--line)"><h2>Per kategori · ${esc(bFull(b))}</h2></header><div class="tw"><table><thead><tr><th>Kategori</th><th class="n">Stock awal (Rp)</th><th class="n">In (Rp)</th><th class="n">Out (Rp)</th><th class="n">Return (Rp)</th>${M.cats.some(x => x.tf) ? '<th class="n">Kirim (Rp)</th>' : ""}<th class="n">Food Cost (Rp)</th><th class="n">Sisa (Rp)</th><th class="n">Waste (Rp)</th></tr></thead><tbody>
    ${M.cats.map(x => `<tr><td>${esc(x.cat)}</td><td class="n">${fmt(x.aw)}</td><td class="n">${fmt(x.i)}</td><td class="n">${fmt(x.o)}</td><td class="n">${fmt(x.r)}</td>${M.cats.some(y => y.tf) ? `<td class="n">${fmt(x.tf)}</td>` : ""}<td class="n"><b>${fmt(x.fc)}</b></td><td class="n">${fmt(x.sisa)}</td><td class="n">${fmt(x.w)}</td></tr>`).join("")}
    </tbody></table></div></section>`;
  // tren
  const last = batches.slice(Math.max(0, bi - 11), bi + 1);
  if (last.length > 1 && typeof barLine === "function") h += `<div class="grid2"><section class="panel"><header><h2>Food Cost per batch</h2></header>${barLine(last.map(bLabel), last.map(x => fc(x, "Bahan Baku")), last.map(x => fc(x, "Packaging")), "Bahan Baku", "Packaging")}</section>
    <section class="panel"><header><h2>Cost / Box per batch</h2></header>${area2(last.map(bLabel), last.map(x => cpb(x) || 0), last.map(() => 0), "Cost / Box", "")}</section></div>`;
  // rekap per item
  h += stkItemTable(br, b);
  return h;
}
function stkItemTable(br, b) {
  const c = stkGet("items|" + br + "|" + b, () => S.db.stockItems(br, b));
  let h = `<section class="panel"><header><h2>Rekap per item · ${esc(bFull(b))}</h2>
    <select id="stkGrp" aria-label="Jenis"><option value="">Semua jenis</option>${["Bahan Baku", "Packaging"].map(g => `<option ${S.stk.grp === g ? "selected" : ""}>${g}</option>`).join("")}</select>
    <input type="search" id="stkItemQ" placeholder="Cari item" value="${esc(S.stk.itemQ)}" style="max-width:200px"><button class="btn sm" id="stkItemXls">Unduh Excel</button></header>`;
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const qq = S.stk.itemQ.trim().toLowerCase(), rows = c.data.filter(r => (!S.stk.grp || r.grp === S.stk.grp) && (!qq || r.item.toLowerCase().includes(qq)));
  const size = 50, p = Math.min(S.stk.pg.items || 1, Math.max(1, Math.ceil(rows.length / size))), part = rows.slice((p - 1) * size, p * size);
  const T = k => rows.reduce((s, r) => s + num(r[k]), 0), hasTf = rows.some(r => num(r.tf_q));
  h += rows.length ? `<div class="tw"><table><thead><tr><th>Item</th><th>Kategori</th><th>Satuan</th><th class="n">Saldo awal</th><th class="n">In</th><th class="n">Out</th><th class="n">Return</th>${hasTf ? '<th class="n">Kirim</th>' : ""}<th class="n">Saldo akhir</th><th class="n">Food Cost (Rp)</th><th class="n">Saldo akhir (Rp)</th><th class="n">Harga rata-rata</th><th class="n">Waste</th><th>Harga</th></tr></thead><tbody>
    ${part.map(r => { const ak = num(r.aw_q) + num(r.in_q) - num(r.out_q) + num(r.ret_q) - num(r.tf_q), aa = num(r.aw_a) + num(r.in_a) - num(r.out_a) + num(r.ret_a) - num(r.tf_a);
      return `<tr><td>${esc(r.item)}</td><td>${esc(r.category || "")}</td><td>${esc(r.uom || "")}</td><td class="n">${q2(r.aw_q)}</td><td class="n">${q2(r.in_q)}</td><td class="n">${q2(r.out_q)}</td><td class="n">${q2(r.ret_q)}</td>${hasTf ? `<td class="n">${q2(r.tf_q)}</td>` : ""}
        <td class="n" style="${ak < -1e-6 ? "color:var(--tomato)" : ""}"><b>${q2(ak)}</b></td><td class="n">${fmt(Math.round(num(r.out_a) - num(r.ret_a)))}</td><td class="n">${fmt(Math.round(aa))}</td><td class="n">${r.avg == null ? "—" : fmt(Math.round(r.avg))}</td>
        <td class="n">${num(r.ws_q) ? q2(r.ws_q) + ' <span class="muted">(' + fmt(Math.round(r.ws_a)) + ")</span>" : "—"}</td><td>${num(r.unp) ? '<span class="pill due">⚠ belum lengkap</span>' : '<span class="pill ok">OK</span>'}</td></tr>`; }).join("")}
    <tr class="sec"><td colspan="${hasTf ? 9 : 8}"><b>Total ${fmt(rows.length)} item</b></td><td class="n"><b>${fmt(Math.round(T("out_a") - T("ret_a")))}</b></td><td class="n"><b>${fmt(Math.round(T("aw_a") + T("in_a") - T("out_a") + T("ret_a") - T("tf_a")))}</b></td><td></td><td class="n"><b>${fmt(Math.round(T("ws_a")))}</b></td><td></td></tr>
    </tbody></table></div>${stkPager("items", rows.length, size)}` : '<div class="empty">Belum ada pergerakan stok di batch ini.</div>';
  return h + "</section>";
}

/* =================== Stok Opname =================== */
function vStockOpname() {
  const br = stkLoc();
  if (!S.stk.opTo) { const t = new Date(); S.stk.opTo = todayStr(); t.setDate(t.getDate() - 6); S.stk.opFrom = t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()); }
  const c = stkGet(["op", br, S.stk.opFrom, S.stk.opTo].join("|"), () => S.db.stockOpname(br, S.stk.opFrom, S.stk.opTo));
  let h = `<section class="panel"><header><h2>Stok Opname ${esc(stkLocLabel(br))}</h2>${stkSiteSel()}
    <span class="row" style="gap:6px"><label class="muted" for="stkOpFrom">Dari</label><input type="date" id="stkOpFrom" value="${esc(S.stk.opFrom)}"><label class="muted" for="stkOpTo">s/d</label><input type="date" id="stkOpTo" value="${esc(S.stk.opTo)}"></span>
    <select id="stkGrp" aria-label="Jenis"><option value="">Semua jenis</option>${["Bahan Baku", "Packaging"].map(g => `<option ${S.stk.grp === g ? "selected" : ""}>${g}</option>`).join("")}</select>
    <input type="search" id="stkItemQ" placeholder="Cari item" value="${esc(S.stk.itemQ)}" style="max-width:200px"><button class="btn sm" id="stkOpXls">Unduh Excel</button></header>
    <p class="hint" style="padding:0 18px">Berdasarkan tanggal kejadian. Sisa = saldo sebelum "Dari" + In − Out + Return − Kirim (mutasi keluar) di dalam rentang. In termasuk transfer masuk. Waste hanya rekap. Pakai untuk mencocokkan dengan stok fisik gudang.</p>`;
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const qq = S.stk.itemQ.trim().toLowerCase(), rows = c.data.filter(r => (!S.stk.grp || r.grp === S.stk.grp) && (!qq || r.item.toLowerCase().includes(qq)));
  const sisa = r => [num(r.aw_q) + num(r.in_q) - num(r.out_q) + num(r.ret_q) - num(r.tf_q), num(r.aw_a) + num(r.in_a) - num(r.out_a) + num(r.ret_a) - num(r.tf_a)];
  const hasTf = rows.some(r => num(r.tf_q));
  const size = 50, p = Math.min(S.stk.pg.op || 1, Math.max(1, Math.ceil(rows.length / size))), part = rows.slice((p - 1) * size, p * size);
  const ada = rows.filter(r => sisa(r)[0] > 1e-6).length, minus = rows.filter(r => sisa(r)[0] < -1e-6).length;
  h += `<div class="body"><span class="hint">${fmt(rows.length)} item · <b>${fmt(ada)}</b> ada stok${minus ? ` · <span style="color:var(--tomato)">${fmt(minus)} minus</span>` : ""} · nilai sisa <b>${rp(rows.reduce((s, r) => s + sisa(r)[1], 0))}</b></span></div>`;
  h += rows.length ? `<div class="tw"><table><thead><tr><th>Item</th><th>Kategori</th><th>Satuan</th><th class="n">Saldo awal</th><th class="n">In</th><th class="n">Out</th><th class="n">Return</th>${hasTf ? '<th class="n">Kirim</th>' : ""}<th class="n">Waste</th><th class="n">Sisa</th><th class="n">Sisa (Rp)</th><th class="n">Harga rata-rata</th><th>Status</th></tr></thead><tbody>
    ${part.map(r => { const [sq, sa] = sisa(r); return `<tr><td>${esc(r.item)}</td><td>${esc(r.category || "")}</td><td>${esc(r.uom || "")}</td><td class="n">${q2(r.aw_q)}</td><td class="n">${q2(r.in_q)}</td><td class="n">${q2(r.out_q)}</td><td class="n">${q2(r.ret_q)}</td>${hasTf ? `<td class="n">${q2(r.tf_q)}</td>` : ""}<td class="n">${q2(r.ws_q)}</td>
      <td class="n"><b>${q2(sq)}</b></td><td class="n">${fmt(Math.round(sa))}</td><td class="n">${sq > 1e-6 ? fmt(Math.round(sa / sq)) : "—"}</td><td>${sq > 1e-6 ? '<span class="pill ok">Ada</span>' : sq < -1e-6 ? '<span class="pill late">Minus</span>' : '<span class="pill type">Habis</span>'}</td></tr>`; }).join("")}
    </tbody></table></div>${stkPager("op", rows.length, size)}` : '<div class="empty">Belum ada pergerakan stok.</div>';
  return h + "</section>";
}

/* =================== Kartu Stok & Harga Harian =================== */
function vStockCard() {
  const br = stkLoc();
  if (!br || br === "@mw") return stkNeedBranch("melihat kartu stok");
  const it = stkItem(S.stk.cardItem);
  let h = `<section class="panel"><header><h2>Kartu Stok ${esc(br)}</h2>${stkSiteSel()}<input list="stkItems" id="stkCardItem" value="${esc(S.stk.cardItem)}" placeholder="Ketik nama item" style="max-width:320px" aria-label="Item">
    ${it ? '<button class="btn sm" id="stkCardXls">Unduh Excel</button>' : ""}</header>${stkDatalist()}`;
  if (!it) return h + '<div class="empty">Pilih item untuk melihat riwayat stok, harga rata-rata, dan saldo per hari.</div></section>';
  const c = stkGet("card|" + br + "|" + it.name, () => S.db.stockCard(br, it.name));
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const rows = c.data, uom = it.uom || "";
  if (!rows.length) return h + '<div class="empty">Belum ada pergerakan stok untuk item ini.</div></section>';
  // harga harian
  const days = new Map(); rows.forEach(r => { const d = days.get(r.date) || { date: r.date, in_q: 0, in_a: 0, out_q: 0, out_a: 0, ret_q: 0, ret_a: 0, ws_q: 0, bal_q: 0, bal_a: 0, avg: 0 };
    const k = r.kind === "in" || r.kind === "tin" || r.kind === "pin" ? "in" : r.kind === "out" || r.kind === "tout" || r.kind === "pout" ? "out" : r.kind === "return" ? "ret" : "ws"; d[k + "_q"] += num(r.qty); if (k !== "ws") d[k + "_a"] += num(r.amount);
    d.bal_q = num(r.bal_qty); d.bal_a = num(r.bal_amt); d.avg = num(r.avg); days.set(r.date, d); });
  const last = rows[rows.length - 1];
  h += `<div class="body"><div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="kpi"><span>Saldo sekarang</span><b>${q2(last.bal_qty)} ${esc(uom)}</b><small>${rp(last.bal_amt)}</small></div>
      <div class="kpi"><span>Harga rata-rata</span><b>${rp(Math.round(last.avg))}</b><small>per ${esc(uom || "satuan")}</small></div>
      <div class="kpi ${rows.some(r => !r.priced) ? "warn" : ""}"><span>Status harga</span><b style="font-size:18px">${rows.some(r => r.kind === "in" && !r.priced) ? "⚠ Ada GR tanpa harga" : "Lengkap"}</b><small>&nbsp;</small></div></div></div>
    <header style="border-top:1px solid var(--line)"><h2>Harga harian</h2></header>
    <div class="tw"><table><thead><tr><th>Tanggal</th><th class="n">Qty in</th><th class="n">Rp in</th><th class="n">Harga beli</th><th class="n">Qty out</th><th class="n">Rp out</th><th class="n">Qty return</th><th class="n">Waste</th><th class="n">Saldo qty</th><th class="n">Saldo Rp</th><th class="n">Harga rata-rata</th></tr></thead><tbody>
      ${[...days.values()].reverse().map(d => `<tr><td>${fmtDate(d.date)}</td><td class="n">${d.in_q ? q2(d.in_q) : "—"}</td><td class="n">${d.in_q ? fmt(Math.round(d.in_a)) : "—"}</td><td class="n">${d.in_q ? fmt(Math.round(d.in_a / d.in_q)) : "—"}</td>
        <td class="n">${d.out_q ? q2(d.out_q) : "—"}</td><td class="n">${d.out_q ? fmt(Math.round(d.out_a)) : "—"}</td><td class="n">${d.ret_q ? q2(d.ret_q) : "—"}</td><td class="n">${d.ws_q ? q2(d.ws_q) : "—"}</td>
        <td class="n"><b>${q2(d.bal_q)}</b></td><td class="n">${fmt(Math.round(d.bal_a))}</td><td class="n">${fmt(Math.round(d.avg))}</td></tr>`).join("")}
    </tbody></table></div>
    <header style="border-top:1px solid var(--line)"><h2>Semua transaksi</h2></header>
    <div class="tw"><table><thead><tr><th>Tanggal</th><th>Jenis</th><th>Referensi</th><th>Batch</th><th>Tgl menu</th><th class="n">Qty</th><th class="n">Harga</th><th class="n">Total (Rp)</th><th class="n">Saldo qty</th><th class="n">Saldo Rp</th><th class="n">Rata-rata</th><th>Keterangan</th></tr></thead><tbody>
      ${rows.slice().reverse().map(r => `<tr><td>${fmtDate(r.date)}</td><td>${r.kind === "in" ? '<span class="pill ok">In (GR)</span>' : r.kind === "tin" ? '<span class="pill ok">Mutasi masuk</span>' : r.kind === "pin" ? '<span class="pill ok">Hasil produksi</span>' : r.kind === "pout" ? '<span class="pill due">Bahan produksi</span>' : r.kind === "tout" ? '<span class="pill due">Mutasi keluar</span>' : r.kind === "out" ? '<span class="pill due">Out</span>' : r.kind === "return" ? '<span class="pill type">Return</span>' : '<span class="pill late">Waste</span>'}</td>
        <td>${["in", "tin", "tout", "pin", "pout"].includes(r.kind) || String(r.ref).startsWith("TF") ? esc(r.ref) + (r.by ? ' <span class="muted">· ' + esc(r.by) + "</span>" : "") : '<span class="muted">' + esc(r.by || "") + "</span>"}</td><td>${esc(bLabel(r.batch))}</td><td>${r.menu_date ? fmtDate(r.menu_date) : ""}</td>
        <td class="n">${r.kind === "out" || r.kind === "tout" || r.kind === "pout" ? "−" : r.kind === "waste" ? "(" : ""}${q2(r.qty)}${r.kind === "waste" ? ")" : ""}</td><td class="n">${fmt(Math.round(r.price))}${r.kind === "in" && !r.priced ? " ⚠" : ""}</td><td class="n">${fmt(Math.round(r.amount))}</td>
        <td class="n">${q2(r.bal_qty)}</td><td class="n">${fmt(Math.round(r.bal_amt))}</td><td class="n">${fmt(Math.round(r.avg))}</td><td>${esc(r.note || "")}</td></tr>`).join("")}
    </tbody></table></div></section>`;
  return h;
}

/* =================== Settings › Stok =================== */
function stkStart() { const c = stkGet("start", () => S.db.settingGet("stock_start")); return c && c.data || ""; }
function stockSettingsPanel() {
  const st = stkStart(), c = S.stk.cache.start;
  return `<section class="panel"><header><h2>Tanggal mulai stok</h2></header><div class="body">
    ${!c ? '<div class="empty">Memuat…</div>' : `<div class="row" style="gap:10px;flex-wrap:wrap"><label for="stkStart">GR dengan tanggal kedatangan sejak</label><input type="date" id="stkStart" value="${esc(st)}"><button class="btn pri" id="stkStartSave">Simpan</button></div>
    <p class="hint">Stok awal semua branch = 0 per tanggal ini. GR sebelum tanggal ini tidak masuk stok. Setelah diubah, seluruh stok dihitung ulang otomatis (beberapa menit).</p>`}</div></section>
    <section class="panel"><header><h2>Data box</h2></header><div class="body"><p class="hint" style="margin:0">Jumlah box (kolom Qty) dikirim dari spreadsheet Box › box_fix setiap hari jam 6 pagi lewat Apps Script, memakai akun dengan role <b>Sinkron Box</b>. Food Cost memakai bisnis HG.</p></div></section>`;
}

/* =================== daftar view & event =================== */
Object.assign(XVIEWS, { s_in: vStockIn, s_out: vStockTxn, s_return: vStockTxn, s_waste: vStockTxn, s_fix: vStockFix, s_cost: vStockCost, s_opname: vStockOpname, s_card: vStockCard });

// data stok ikut berubah bila branch / periode diganti
let _stkSig = "";
const _stkRender0 = render;
render = function () {
  const sig = S.branch + "|" + period();
  if (sig !== _stkSig) { if (_stkSig && _stkSig.split("|")[1] !== period()) { S.stk.from = ""; } _stkSig = sig; S.stk.pg = {}; }
  const a = document.activeElement, dk = a && a.dataset ? ["stkrow", "tfrow", "rsrow"].find(k => a.dataset[k]) : null;
  const keep = a && a.matches && a.matches("[data-stkrow],[data-tfrow],[data-rsrow],#stkQ,#stkItemQ") ? { sel: dk ? `[data-${dk}="${a.dataset[dk]}"]` : "#" + a.id, pos: a.selectionStart } : null;
  _stkRender0.apply(this, arguments);
  if (keep) { const el = document.querySelector(keep.sel); if (el) { el.focus(); try { el.setSelectionRange(keep.pos, keep.pos); } catch { /* number */ } } }
};

document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest("#stkSheetSync,#stkSave,#stkAddRow,#stkCancel,[data-stkdelrow],[data-stkedit],[data-stkdel],[data-stkpg],[data-stkmapsave],[data-stkunmap],[data-stkconvsave],[data-stkinst],#stkStartSave,#stkConvAll,#stkArrSave,#stkXls,#stkCostXls,#stkItemXls,#stkOpXls,#stkCardXls");
  if (!el) return;
  const f = S.stk.form;
  if (el.id === "stkSheetSync") return stkSheetSync(el);
  if (el.id === "stkSave") return stkSave(el);
  if (el.id === "stkAddRow") { f.rows.push({ item: "", qty: "", note: "" }); return render(); }
  if (el.id === "stkCancel") { S.stk.form = stkNewForm(f.kind); return render(); }
  if (el.dataset.stkdelrow) { f.rows.splice(+el.dataset.stkdelrow, 1); if (!f.rows.length) f.rows.push({ item: "", qty: "", note: "" }); return render(); }
  if (el.id === "stkArrSave") {
    const cc = S.stk.cache[S.stk.inKey], rows = cc && cc.data ? cc.data.rows : [];
    const cur = new Map(rows.map(r => [r.nobuk, r.arrival_date || ""])), items = Object.entries(S.stk.arr).filter(([nb, v]) => cur.has(nb) && v !== cur.get(nb)).map(([nobuk, date]) => ({ nobuk, date }));
    if (!items.length) return toast("Belum ada tanggal kedatangan yang diubah.");
    el.disabled = true; el.textContent = "Menyimpan…";
    try { await S.db.setArrival(items, S.stk.pt || "Full Payment"); items.forEach(i => delete S.stk.arr[i.nobuk]); toast(items.length + " GR tersimpan."); stkReset(); }
    catch (er) { toast(er.message || String(er)); el.disabled = false; el.textContent = "Simpan tanggal kedatangan"; return; }
    return render();
  }
  if (el.id === "stkConvAll") {
    const rows = [...document.querySelectorAll("#view [data-stkconv]")].filter(i => i.value !== i.dataset.old).map(i => { const [nobuk, item, uom] = i.dataset.stkconv.split("|"); return { nobuk, item, uom, factor: num(i.value) }; });
    if (!rows.length) return toast("Belum ada konversi yang diubah.");
    if (rows.some(r => r.factor < 0)) return toast("Angka konversi tidak boleh minus.");
    el.disabled = true; el.textContent = "Menyimpan…";
    try { await S.db.setConv(rows); toast(rows.length + " konversi tersimpan."); stkReset(); } catch (er) { toast(er.message || String(er)); }
    return render();
  }
  if (el.dataset.stkinst) { S.stk.inSt = S.stk.inSt === el.dataset.stkinst ? "All" : el.dataset.stkinst; S.stk.pg.in = 1; return render(); }
  if (el.dataset.stkpg) { const [k, p] = el.dataset.stkpg.split("|"); S.stk.pg[k] = +p; return render(); }
  if (el.dataset.stkedit) {
    const c = Object.entries(S.stk.cache).find(([k, v]) => k.startsWith("txn|") && v.data && v.data.rows.some(r => r.id === el.dataset.stkedit));
    const r = c && c[1].data.rows.find(x => x.id === el.dataset.stkedit); if (!r) return;
    S.stk.form = { kind: r.kind, id: r.id, date: r.tx_date, menu: r.menu_date || "", rows: [{ item: r.item, qty: String(r.qty), note: r.note || "" }] };
    render(); window.scrollTo({ top: 0, behavior: "smooth" }); return;
  }
  if (el.dataset.stkdel) {
    if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Yakin?"; return; }
    el.disabled = true;
    try { await S.db.stockDelete(el.dataset.stkdel); toast("Dihapus."); stkReset(); } catch (er) { toast(er.message || String(er)); }
    return render();
  }
  if (el.dataset.stkmapsave) {
    const api = el.dataset.stkmapsave, inp = document.querySelector(`[data-stkmap="${CSS.escape(api)}"]`), it = stkItem(inp && inp.value);
    if (!it) return toast("Pilih master item dari daftar.");
    el.disabled = true;
    try { await S.db.itemMapSet(api, it.name); toast(api + " → " + it.name + " tersimpan."); stkReset(); } catch (er) { el.disabled = false; return toast(er.message || String(er)); }
    return render();
  }
  if (el.dataset.stkunmap) {
    if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Yakin?"; return; }
    try { await S.db.itemMapSet(el.dataset.stkunmap, ""); toast("Padanan dihapus."); stkReset(); } catch (er) { toast(er.message || String(er)); }
    return render();
  }
  if (el.dataset.stkconvsave) {
    const k = el.dataset.stkconvsave, [nobuk, item, uom] = k.split("|"), inp = document.querySelector(`[data-stkconv="${CSS.escape(k)}"]`), v = num(inp && inp.value);
    if (!(v > 0)) return toast("Isi angka konversi lebih dari 0.");
    el.disabled = true;
    try { await S.db.setConv([{ nobuk, item, uom, factor: v }]); toast("Konversi tersimpan."); stkReset(); } catch (er) { el.disabled = false; return toast(er.message || String(er)); }
    return render();
  }
  if (el.id === "stkStartSave") {
    const v = $("#stkStart").value; if (!v) return toast("Isi tanggal.");
    el.disabled = true;
    try { await S.db.settingSet("stock_start", v); toast("Tanggal mulai stok disimpan. Stok dihitung ulang dalam beberapa menit."); stkReset(); } catch (er) { el.disabled = false; return toast(er.message || String(er)); }
    return render();
  }
  // unduh Excel
  const br = stkLoc();
  if (el.id === "stkXls") {
    const kind = STK_KIND[S.view], [from, to] = stkRange();
    el.disabled = true;
    try { const d = await S.db.stockTxnPage({ kind, branch: locOf(S.branch), from, to, q: S.stk.q, limit: 500, offset: 0 }); let rows = d.rows, off = 500;
      while (rows.length < d.total) { const more = await S.db.stockTxnPage({ kind, branch: locOf(S.branch), from, to, q: S.stk.q, limit: 500, offset: off }); if (!more.rows.length) break; rows = rows.concat(more.rows); off += 500; }
      stkDownload(STK_LABEL[kind] + "_" + from + "_sd_" + to, [["Branch", "", 14], ["Tanggal", "date", 12], ["Tanggal Menu", "date", 12], ["Batch", "", 10], ["Item", "", 30], ["Qty", "num", 10], ["Satuan", "", 10], ["Harga", "money", 12], ["Total Rp", "money", 14], ["Keterangan", "", 24], ["Oleh", "", 14]],
        rows.map(r => [r.branch, r.tx_date, r.menu_date || "", bLabel(currentBatch(kind === "waste" ? r.tx_date : r.menu_date || r.tx_date)), r.item, r.qty, r.uom || "", Math.round(num(r.price)), Math.round(num(r.amount)), r.note || "", r.created_by || ""]));
    } catch (er) { toast(er.message || String(er)); }
    el.disabled = false; return;
  }
  if (el.id === "stkItemXls" || el.id === "stkCostXls") {
    const b = ($("#stkBatch") || {}).value || S.stk.batch, c = S.stk.cache["items|" + br + "|" + b]; if (!c || !c.data) return toast("Data belum dimuat.");
    const cols = [["Item", "", 30], ["Kategori", "", 14], ["Jenis", "", 12], ["Satuan", "", 10], ["Saldo Awal Qty", "num", 12], ["Saldo Awal Rp", "money", 14], ["Qty In", "num", 10], ["Rp In", "money", 14], ["Qty Out", "num", 10], ["Rp Out", "money", 14], ["Qty Return", "num", 10], ["Rp Return", "money", 14], ["Food Cost Rp", "money", 14], ["Saldo Akhir Qty", "num", 12], ["Saldo Akhir Rp", "money", 14], ["Harga Rata-rata", "money", 14], ["Qty Waste", "num", 10], ["Rp Waste", "money", 12], ["Status Harga", "", 16]];
    cols.splice(12, 0, ["Qty Kirim", "num", 10], ["Rp Kirim", "money", 12]);
    const rows = c.data.map(r => { const ak = num(r.aw_q) + num(r.in_q) - num(r.out_q) + num(r.ret_q) - num(r.tf_q), aa = num(r.aw_a) + num(r.in_a) - num(r.out_a) + num(r.ret_a) - num(r.tf_a);
        return [r.item, r.category, r.grp, r.uom, r.aw_q, Math.round(r.aw_a), r.in_q, Math.round(r.in_a), r.out_q, Math.round(r.out_a), r.ret_q, Math.round(r.ret_a), num(r.tf_q), Math.round(num(r.tf_a)), Math.round(num(r.out_a) - num(r.ret_a)), ak, Math.round(aa), r.avg == null ? "" : Math.round(r.avg), r.ws_q, Math.round(r.ws_a), num(r.unp) ? "Harga belum lengkap" : "OK"]; });
    if (el.id === "stkItemXls") return stkDownload("FoodCost_" + bLabel(b), cols, rows);
    const cs = S.stk.cache["bsum|" + br], cb = S.stk.cache["box|" + br]; if (!cs || !cs.data || !cb) return toast("Data belum dimuat.");
    const M = stkCostModel(cs.data, cb.data || {}, b, stkBatches(cs.data)), pv = M.prev ? bLabel(M.prev) : "", B = v => ({ v, s: "b" }), Bm = v => ({ v, t: "money", s: "b" });
    const rek = [
      [B("Food Cost " + stkLocLabel(br) + " · " + bFull(b))], [],
      { head: true, cells: ["Indikator", bLabel(b), ...(pv ? [pv, "Selisih"] : [])] },
      ["Total box HG", { v: M.box ?? "", t: "num" }, ...(pv ? [{ v: M.boxPrev ?? "", t: "num" }, { v: M.box != null && M.boxPrev != null ? M.box - M.boxPrev : "", t: "num" }] : [])],
      ["Food Cost (Out − Return)", { v: Math.round(M.fc(b, "")), t: "money" }, ...(pv ? [{ v: Math.round(M.fc(M.prev, "")), t: "money" }, { v: Math.round(M.fc(b, "") - M.fc(M.prev, "")), t: "money" }] : [])],
      ["Cost / Box", { v: M.cpb(b) == null ? "" : Math.round(M.cpb(b)), t: "money" }, ...(pv ? [{ v: M.cpb(M.prev) == null ? "" : Math.round(M.cpb(M.prev)), t: "money" }, { v: M.cpb(b) != null && M.cpb(M.prev) != null ? Math.round(M.cpb(b) - M.cpb(M.prev)) : "", t: "money" }] : [])],
      ["Status harga", M.unp ? M.unp + " baris tanpa harga" : "Lengkap"], [],
      { head: true, cells: ["Movement (Rp)", "Bahan Baku", "Packaging", "Total", ...(pv ? ["Total " + pv] : [])] },
      ...M.mv.map(m => { const f = m.st === 1 ? Bm : v => ({ v, t: "money" }); return [m.st === 1 ? B(m.label) : m.label, f(m.bb), f(m.pk), Bm(m.tot), ...(pv ? [f(m.prev)] : [])]; }), [],
      [B("Per kategori · " + bFull(b))],
      { head: true, cells: ["Kategori", "Stock awal (Rp)", "In (Rp)", "Out (Rp)", "Return (Rp)", "Kirim (Rp)", "Food Cost (Rp)", "Sisa (Rp)", "Waste (Rp)"] },
      ...M.cats.map(x => [x.cat, ...[x.aw, x.i, x.o, x.r, x.tf].map(v => ({ v, t: "money" })), Bm(x.fc), { v: x.sisa, t: "money" }, { v: x.w, t: "money" }])
    ];
    const tot = k => M.cats.reduce((s, x) => s + x[k], 0);
    if (M.cats.length) rek.push([B("Total"), ...["aw", "i", "o", "r", "tf", "fc", "sisa", "w"].map(k => Bm(tot(k)))]);
    saveXlsx(("HealthyGo_FoodCost_" + bLabel(b) + (br && br !== "@mw" ? "_" + br : br === "@mw" ? "_MiniWarehouse" : "")).replace(/\s+/g, "") + ".xlsx", buildXlsxBook([
      { name: "Rekap", plain: true, cols: [["", "", 28], ["", "", 16], ["", "", 16], ["", "", 16], ["", "", 16], ["", "", 16], ["", "", 16], ["", "", 16], ["", "", 16]], rows: rek },
      { name: "Rincian per item", cols, rows }]));
    return toast("Food Cost " + bLabel(b) + " diunduh (Rekap + Rincian per item).");
  }
  if (el.id === "stkOpXls") {
    const c = S.stk.cache[["op", br, S.stk.opFrom, S.stk.opTo].join("|")]; if (!c || !c.data) return toast("Data belum dimuat.");
    return stkDownload("StokOpname_" + S.stk.opFrom + "_sd_" + S.stk.opTo, [["Item", "", 30], ["Kategori", "", 14], ["Jenis", "", 12], ["Satuan", "", 10], ["Saldo Awal Qty", "num", 12], ["Saldo Awal Rp", "money", 14], ["Qty In", "num", 10], ["Rp In", "money", 14], ["Qty Out", "num", 10], ["Rp Out", "money", 14], ["Qty Return", "num", 10], ["Rp Return", "money", 14], ["Qty Kirim", "num", 10], ["Rp Kirim", "money", 12], ["Qty Waste", "num", 10], ["Rp Waste", "money", 12], ["Sisa Qty", "num", 12], ["Sisa Rp", "money", 14]],
      c.data.map(r => [r.item, r.category, r.grp, r.uom, r.aw_q, Math.round(r.aw_a), r.in_q, Math.round(r.in_a), r.out_q, Math.round(r.out_a), r.ret_q, Math.round(r.ret_a), num(r.tf_q), Math.round(num(r.tf_a)), r.ws_q, Math.round(r.ws_a), num(r.aw_q) + num(r.in_q) - num(r.out_q) + num(r.ret_q) - num(r.tf_q), Math.round(num(r.aw_a) + num(r.in_a) - num(r.out_a) + num(r.ret_a) - num(r.tf_a))]));
  }
  if (el.id === "stkCardXls") {
    const it = stkItem(S.stk.cardItem), c = it && S.stk.cache["card|" + br + "|" + it.name]; if (!c || !c.data) return toast("Data belum dimuat.");
    return stkDownload("KartuStok_" + it.name, [["Tanggal", "date", 12], ["Jenis", "", 10], ["Referensi", "", 34], ["Batch", "", 10], ["Tanggal Menu", "date", 12], ["Qty", "num", 10], ["Harga", "money", 12], ["Total Rp", "money", 14], ["Saldo Qty", "num", 12], ["Saldo Rp", "money", 14], ["Harga Rata-rata", "money", 14], ["Keterangan", "", 20]],
      c.data.map(r => [r.date, STK_LABEL[r.kind], ["in", "tin", "tout", "pin", "pout"].includes(r.kind) ? r.ref : r.by || "", bLabel(r.batch), r.menu_date || "", r.qty, Math.round(r.price), Math.round(r.amount), r.bal_qty, Math.round(r.bal_amt), Math.round(r.avg), r.note || ""]));
  }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset && t.dataset.stkrow && S.stk.form) {
    const [i, k] = t.dataset.stkrow.split("|"); S.stk.form.rows[+i][k] = t.value;
    if (k === "item" && stkItem(t.value)) render();   // satuan & stok tersedia
    else if (k === "qty" && S.stk.form.kind === "out") render();
    return;
  }
  if (t.id === "stkQ") { S.stk.q = t.value; S.stk.pg = {}; clearTimeout(S.stk.qT); S.stk.qT = setTimeout(render, 300); }
  if (t.id === "stkItemQ") { S.stk.itemQ = t.value; S.stk.pg.items = 1; S.stk.pg.op = 1; clearTimeout(S.stk.qT); S.stk.qT = setTimeout(render, 250); }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "stkDate") { if (S.stk.form.date === t.value) return; S.stk.form.date = t.value; return render(); }
  if (t.id === "stkMenu") { if (S.stk.form.menu === t.value) return; S.stk.form.menu = t.value; return render(); }
  if (t.id === "stkFrom" || t.id === "stkTo") { if (S.stk[t.id === "stkFrom" ? "from" : "to"] === t.value) return; S.stk[t.id === "stkFrom" ? "from" : "to"] = t.value; S.stk.pg = {}; return render(); }
  if (t.dataset && t.dataset.stkarr) { S.stk.arr = S.stk.arr || {}; S.stk.arr[t.dataset.stkarr] = t.value; document.querySelectorAll(`[data-stkarr="${CSS.escape(t.dataset.stkarr)}"]`).forEach(i => { if (i !== t) i.value = t.value; }); return; }
  if (t.id === "stkPt") { S.stk.pt = t.value; return; }
  if (t.id === "stkInSt") { S.stk.inSt = t.value; S.stk.pg.in = 1; return render(); }
  if (t.id === "stkBatch") { if (S.stk.batch === t.value) return; S.stk.batch = t.value; S.stk.pg.items = 1; return render(); }
  if (t.id === "stkGrp") { if (S.stk.grp === t.value) return; S.stk.grp = t.value; S.stk.pg.items = 1; S.stk.pg.op = 1; return render(); }
  if (t.id === "stkOpFrom" || t.id === "stkOpTo") { if (S.stk[t.id === "stkOpFrom" ? "opFrom" : "opTo"] === t.value) return; S.stk[t.id === "stkOpFrom" ? "opFrom" : "opTo"] = t.value; return render(); }
  if (t.id === "stkSite") { S.stk.site = t.value; S.stk.pg = {}; return render(); }
  if (t.id === "stkCardItem") { if (S.stk.cardItem === t.value) return; S.stk.cardItem = t.value; return render(); }
});
// buka menu stok = data segar
window.addEventListener("hashchange", () => { if (location.hash.startsWith("#s_")) { stkReset(); render(); } });
