/* HealthyGo – Mutasi stok (DC → Mini Warehouse → kitchen, antar kitchen) dan master Resep (konversi otomatis Stok In DC). Dimuat setelah stock.js. */
"use strict";

S.tf = { st: "", from: "", to: "", pg: 1, form: null, recv: null };
S.rs = { form: null };
const TF_ST = ["In Progress", "Diterima"];
const tfPill = s => s === "Diterima" ? '<span class="pill ok">Diterima</span>' : '<span class="pill due">In Progress</span>';
const tfBranches = () => (seesAll() ? BRANCHES : myBranches()).filter(b => b && b !== "DC");
const tfBase = l => locSplit(l).branch;   // lokasi tanpa awalan bisnis
const tfFromOpts = () => [...(seesAll() || S.branch === "DC" || (S.me && S.me.branch === "DC") ? ["DC"] : []), ...tfBranches().map(b => "MW " + b), ...tfBranches()].map(l => locOf(l));
const tfToOpts = from => { const f = tfBase(from || ""); return (f === "DC" ? BRANCHES.filter(b => b && b !== "DC").map(b => "MW " + b) : f.startsWith("MW ") ? [f.slice(3)] : f ? BRANCHES.filter(b => b && b !== "DC" && b !== f) : []).map(l => locOf(l)); };
const tfRoute = f0 => { const f = tfBase(f0 || ""); return f === "DC" ? "DC → Mini Warehouse (perlu konfirmasi terima)" : f.startsWith("MW ") ? "Mini Warehouse → kitchen (langsung masuk stok kitchen)" : "Antar kitchen (langsung masuk stok kitchen tujuan)"; };
function tfRange() { if (!S.tf.from) { const [f, t] = monthRange(period()); S.tf.from = f; S.tf.to = t; } return [S.tf.from, S.tf.to]; }
function tfNewForm() {
  const from = S.branch === "DC" ? locOf("DC") : S.branch ? locOf("MW " + S.branch) : (tfFromOpts()[0] || "");
  return { from, to: tfToOpts(from)[0] || "", date: todayStr(), note: "", rows: [{ item: "", qty: "" }] };
}

/* =================== Mutasi Stok =================== */
function vStockTf() {
  const [from, to] = tfRange(), size = 50, pg = S.stk.pg.tf || 1, loc = S.branch || "";
  const key = ["tf", loc, S.tf.st, from, to, pg].join("|");
  const c = stkGet(key, () => S.db.tfPage({ loc, status: S.tf.st, from, to, limit: size, offset: (pg - 1) * size }));
  let h = "";
  if (S.canWrite) h += tfFormHtml();
  h += `<section class="panel"><header><h2>Mutasi stok ${esc(loc || "semua lokasi")}</h2>
    <span class="row" style="gap:6px"><label class="muted" for="tfFrom">Tgl kirim</label><input type="date" id="tfFrom" value="${esc(from)}"><label class="muted" for="tfTo">s/d</label><input type="date" id="tfTo" value="${esc(to)}"></span></header>
    <div class="body row" style="gap:6px;padding-top:0">${["", ...TF_ST].map(s => { const n = s ? ((c && c.data && c.data.counts) || {})[s] : null;
      return `<button class="btn sm ${S.tf.st === s ? "primary" : ""}" data-tfst="${esc(s)}">${s || "Semua"}${n != null ? " · " + fmt(n) : ""}</button>`; }).join("")}</div>
    <p class="hint" style="padding:0 18px">DC → Mini Warehouse berstatus <b>In Progress</b> sampai Mini Warehouse mengisi tanggal kedatangan; qty yang kurang/rusak otomatis jadi waste di DC. Mini Warehouse → kitchen dan mutasi antar kitchen langsung masuk stok kitchen tujuan (dihitung sebagai pembelian kitchen penerima dan mengurangi biaya kitchen pengirim). Harga = harga rata-rata stok pengirim.</p>`;
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const rows = c.data.rows || [];
  if (!rows.length) return h + '<div class="empty">Belum ada mutasi di rentang ini.</div></section>';
  h += `<div class="tw"><table><thead><tr><th>No</th><th>Tgl kirim</th><th>Dari</th><th>Ke</th><th>Item</th><th class="n">Nilai (Rp)</th><th>Status</th><th>Tgl datang</th><th>Oleh</th><th></th></tr></thead><tbody>
    ${rows.map(t => { const its = t.items || [], val = its.reduce((s, i) => s + num(i.price) * num(i.qty), 0), canRecv = S.canWrite && t.status === "In Progress";
      const canDel = S.canWrite && (t.status === "In Progress" || isAdmin());
      const recv = S.tf.recv && S.tf.recv.id === t.id;
      return `<tr><td><b>${esc(t.no)}</b>${t.note ? `<div class="muted" style="font-size:12px">${esc(t.note)}</div>` : ""}</td><td>${fmtDate(t.tx_date)}</td><td>${esc(t.from_loc)}</td><td>${esc(t.to_loc)}</td>
        <td>${its.map(i => `${esc(i.item)} <b>${q2(i.qty)}</b> ${esc(i.uom || "")}${i.recv_qty != null && num(i.recv_qty) !== num(i.qty) ? ` <span style="color:var(--tomato)">(diterima ${q2(i.recv_qty)})</span>` : ""}`).join("<br>")}</td>
        <td class="n">${val ? fmt(Math.round(val)) : "—"}</td><td>${tfPill(t.status)}</td><td>${t.recv_date ? fmtDate(t.recv_date) : "—"}</td>
        <td class="muted">${esc(t.created_by || "")}${t.recv_by && t.recv_by !== t.created_by ? " · " + esc(t.recv_by) : ""}</td>
        <td style="white-space:nowrap">${canRecv && !recv ? `<button class="btn sm primary" data-tfrecv="${esc(t.id)}">Terima</button> ` : ""}${canDel ? `<button class="btn sm danger" data-tfdel="${esc(t.id)}">Hapus</button>` : ""}</td></tr>
        ${recv ? `<tr class="sec"><td colspan="10"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
            <label>Tanggal kedatangan<br><input type="date" id="tfRecvDate" value="${esc(S.tf.recv.date)}" min="${esc(t.tx_date)}"></label>
            ${its.map(i => `<label>${esc(i.item)} (kirim ${q2(i.qty)} ${esc(i.uom || "")})<br><input type="number" step="any" min="0" max="${num(i.qty)}" data-tfrq="${esc(i.id)}" value="${esc(S.tf.recv.q[i.id] ?? String(i.qty))}" style="width:120px"></label>`).join("")}
            <button class="btn primary" data-tfrecvsave="${esc(t.id)}">Simpan penerimaan</button><button class="btn" id="tfRecvCancel">Batal</button></div>
            <p class="hint" style="margin:6px 0 0">Isi qty yang benar-benar diterima. Selisih dengan qty kirim dicatat sebagai waste di ${esc(t.from_loc)}.</p></td></tr>` : ""}`; }).join("")}
    </tbody></table></div>${stkPager("tf", c.data.total, size)}`;
  return h + "</section>";
}
function tfFormHtml() {
  const f = S.tf.form || (S.tf.form = tfNewForm()), froms = tfFromOpts();
  if (!froms.length) return "";
  if (!froms.includes(f.from)) f.from = froms[0];
  const tos = tfToOpts(f.from); if (!tos.includes(f.to)) f.to = tos[0] || "";
  const av = f.from && f.date ? stkGet("avail|" + f.from + "|" + f.date, () => S.db.stockAvail(f.from, f.date)) : null, A = (av && av.data) || {};
  const opt = (v, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(v)}</option>`;
  const withStock = Object.entries(A).filter(([, v]) => num(v[0]) > 1e-6).map(([k]) => k).sort();
  return `<section class="panel"><header><h2>Mutasi stok</h2><span class="hint">${tfRoute(f.from)}</span></header>
    <div class="body"><div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-end">
      <label>Dari<br><select id="tfFFrom">${froms.map(v => opt(v, f.from)).join("")}</select></label>
      <label>Ke<br><select id="tfFTo">${tos.map(v => opt(v, f.to)).join("")}</select></label>
      <label>Tanggal kirim<br><input type="date" id="tfFDate" value="${esc(f.date)}"></label>
      <label style="flex:1;min-width:200px">Keterangan<br><input id="tfFNote" value="${esc(f.note)}" placeholder="opsional"></label>
      ${tfBase(f.from).startsWith("MW ") ? '<button class="btn" id="tfNeed" title="Qty = pemakaian (Out − Return) branch ini di batch sebelumnya, untuk item yang ada di Mini Warehouse">Isi dari kebutuhan batch lalu</button>' : ""}
    </div>
    <datalist id="tfItems">${withStock.map(k => `<option value="${esc(k)}">stok ${q2(A[k][0])} ${esc(A[k][2] || "")}</option>`).join("")}</datalist>
    <div class="tw" style="margin-top:10px"><table><thead><tr><th>Item</th><th class="n">Stok di ${esc(f.from)}</th><th class="n">Qty kirim</th><th>Satuan</th><th class="n">Harga rata-rata</th><th></th></tr></thead><tbody>
      ${f.rows.map((r, i) => { const it = stkItem(r.item), a = it ? A[it.name] : null, over = a && num(r.qty) > num(a[0]) + 1e-9;
        return `<tr><td><input list="tfItems" data-tfrow="${i}|item" value="${esc(r.item)}" placeholder="Ketik nama item" style="min-width:240px"></td>
          <td class="n">${it ? (a ? q2(a[0]) : "0") : "—"}</td><td class="n"><input type="number" step="any" min="0" data-tfrow="${i}|qty" value="${esc(r.qty)}" style="width:110px;${over ? "border-color:var(--tomato)" : ""}"></td>
          <td>${esc(it ? it.uom || "" : "")}</td><td class="n">${a ? fmt(Math.round(num(a[1]))) : "—"}</td><td><button class="btn sm" data-tfdelrow="${i}" aria-label="Hapus baris">✕</button></td></tr>`; }).join("")}
    </tbody></table></div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn" id="tfAddRow">+ Tambah item</button><span style="flex:1"></span><button class="btn" id="tfReset">Kosongkan</button><button class="btn primary" id="tfSave">Simpan mutasi</button></div>
    </div></section>`;
}

/* =================== Resep =================== */
function vStockResep() {
  const c = stkGet("recipes", () => S.db.recipes());
  let h = "";
  if (S.canWrite) {
    const f = S.rs.form || (S.rs.form = { id: null, product: "", note: "", active: true, rows: [{ item: "", qty: "" }] }), pi = stkItem(f.product);
    h += `<section class="panel"><header><h2>${f.id ? "Ubah resep" : "Resep baru"}</h2><span class="hint">komposisi untuk 1 ${esc(pi ? pi.uom || "satuan" : "satuan")} barang jadi</span></header>${stkDatalist()}
      <div class="body"><div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-end">
        <label>Barang jadi (master item)<br><input list="stkItems" id="rsProd" value="${esc(f.product)}" placeholder="mis. Seasoning" style="min-width:240px"></label>
        <label style="flex:1;min-width:200px">Catatan<br><input id="rsNote" value="${esc(f.note)}"></label>
        <label class="row" style="gap:6px"><input type="checkbox" id="rsActive" ${f.active ? "checked" : ""}> Aktif</label></div>
      <div class="tw" style="margin-top:10px"><table><thead><tr><th>Bahan</th><th class="n">Qty per 1 ${esc(pi ? pi.uom || "" : "")}</th><th>Satuan (master)</th><th></th></tr></thead><tbody>
        ${f.rows.map((r, i) => { const it = stkItem(r.item); return `<tr><td><input list="stkItems" data-rsrow="${i}|item" value="${esc(r.item)}" placeholder="Ketik nama bahan" style="min-width:240px"></td>
          <td class="n"><input type="number" step="any" min="0" data-rsrow="${i}|qty" value="${esc(r.qty)}" style="width:120px"></td><td>${esc(it ? it.uom || "" : "")}</td>
          <td><button class="btn sm" data-rsdelrow="${i}" aria-label="Hapus baris">✕</button></td></tr>`; }).join("")}
      </tbody></table></div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn" id="rsAddRow">+ Tambah bahan</button><span style="flex:1"></span><button class="btn" id="rsReset">Batal</button><button class="btn primary" id="rsSave">Simpan resep</button></div>
      <p class="hint" style="margin-top:8px">Qty bahan ditulis dalam satuan master item (mis. 0,5 KG atau 1 PCS). GR di branch DC yang berisi bahan-bahan ini otomatis masuk stok sebagai barang jadi: jumlahnya = berapa resep yang bisa dibentuk dari isi GR, harganya dari harga GR bahan. Kelebihan bahan masuk sebagai "sisa resep".</p></div></section>`;
  }
  h += `<section class="panel"><header><h2>Daftar resep</h2><span class="hint">berlaku untuk Stok In DC</span></header>`;
  if (stkLoading(c)) return h + stkLoading(c) + "</section>";
  const list = c.data || [];
  if (!list.length) return h + '<div class="empty">Belum ada resep.</div></section>';
  h += `<div class="tw"><table><thead><tr><th>Barang jadi</th><th>Komposisi</th><th>Status</th><th>Diubah</th><th></th></tr></thead><tbody>
    ${list.map(r => { const pi = stkItem(r.product); return `<tr><td><b>1 ${esc(pi ? pi.uom || "" : "")} ${esc(r.product)}</b>${r.note ? `<div class="muted" style="font-size:12px">${esc(r.note)}</div>` : ""}</td>
      <td>${r.items.map(i => { const it = stkItem(i.item); return `${q2(i.qty)} ${esc(it ? it.uom || "" : "")} ${esc(i.item)}`; }).join(" + ")}</td>
      <td>${r.active ? '<span class="pill ok">Aktif</span>' : '<span class="pill type">Nonaktif</span>'}</td><td class="muted">${esc(r.updated_by || "")} · ${fmtDate(String(r.updated_at).slice(0, 10))}</td>
      <td style="white-space:nowrap">${S.canWrite ? `<button class="btn sm" data-rsedit="${esc(r.id)}">Ubah</button> <button class="btn sm danger" data-rsdel="${esc(r.id)}">Hapus</button>` : ""}</td></tr>`; }).join("")}
  </tbody></table></div></section>`;
  return h;
}

Object.assign(XVIEWS, { s_tf: vStockTf, s_resep: vStockResep });

document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest("[data-tfst],[data-tfrecv],[data-tfrecvsave],#tfRecvCancel,[data-tfdel],#tfAddRow,#tfReset,#tfSave,[data-tfdelrow],#tfNeed,#rsAddRow,#rsReset,#rsSave,[data-rsdelrow],[data-rsedit],[data-rsdel]");
  if (!el) return;
  const f = S.tf.form, rf = S.rs.form;
  if (el.dataset.tfst !== undefined) { S.tf.st = el.dataset.tfst; S.tf.pg = 1; S.stk.pg.tf = 1; return render(); }
  if (el.dataset.tfrecv) { S.tf.recv = { id: el.dataset.tfrecv, date: todayStr(), q: {} }; return render(); }
  if (el.id === "tfRecvCancel") { S.tf.recv = null; return render(); }
  if (el.dataset.tfrecvsave) {
    const r = S.tf.recv; if (!r || !r.date) return toast("Isi tanggal kedatangan.");
    const items = [...document.querySelectorAll("[data-tfrq]")].map(i => ({ id: i.dataset.tfrq, recv_qty: num(i.value) }));
    if (items.some(i => i.recv_qty < 0)) return toast("Qty diterima tidak boleh minus.");
    el.disabled = true; el.textContent = "Menyimpan…";
    try { await S.db.tfReceive(r.id, r.date, items); toast("Penerimaan tersimpan. Stok Mini Warehouse bertambah."); S.tf.recv = null; stkReset(); }
    catch (er) { toast(er.message || String(er)); el.disabled = false; el.textContent = "Simpan penerimaan"; return; }
    return render();
  }
  if (el.dataset.tfdel) {
    if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Yakin?"; return; }
    el.disabled = true;
    try { await S.db.tfDelete(el.dataset.tfdel); toast("Kiriman dihapus."); stkReset(); } catch (er) { toast(er.message || String(er)); }
    return render();
  }
  if (el.id === "tfAddRow") { f.rows.push({ item: "", qty: "" }); return render(); }
  if (el.dataset.tfdelrow) { f.rows.splice(+el.dataset.tfdelrow, 1); if (!f.rows.length) f.rows.push({ item: "", qty: "" }); return render(); }
  if (el.id === "tfReset") { S.tf.form = tfNewForm(); return render(); }
  if (el.id === "tfNeed") {
    const br = f.to, i = BATCHES.indexOf(currentBatch(f.date)), pb = i > 0 ? BATCHES[i - 1] : ""; if (!br || !pb) return toast("Batch sebelumnya tidak ditemukan.");
    el.disabled = true; el.textContent = "Menghitung…";
    try {
      const [need, avail] = await Promise.all([S.db.stockItems(br, pb), S.db.stockAvail(f.from, f.date)]);
      const rows = need.map(r => ({ item: r.item, need: num(r.out_q) - num(r.ret_q) })).filter(r => r.need > 1e-6 && avail[r.item] && num(avail[r.item][0]) > 1e-6)
        .map(r => ({ item: r.item, qty: String(Math.round(Math.min(r.need, num(avail[r.item][0])) * 1000) / 1000) }));
      if (!rows.length) toast(`Tidak ada item ${f.from} yang dipakai ${br} di ${bLabel(pb)}.`);
      else { f.rows = rows; toast(rows.length + " item diisi dari pemakaian " + br + " " + bLabel(pb) + " (maksimal stok tersedia)."); }
    } catch (er) { toast(er.message || String(er)); }
    return render();
  }
  if (el.id === "tfSave") {
    const items = f.rows.filter(r => r.item.trim() || num(r.qty)).map(r => ({ item: (stkItem(r.item) || {}).name || r.item, qty: num(r.qty) }));
    if (!items.length) return toast("Isi minimal 1 item.");
    if (items.some(i => !stkItem(i.item))) return toast("Ada item yang tidak ada di master item.");
    if (items.some(i => !(i.qty > 0))) return toast("Qty harus lebih dari 0.");
    if (!f.to) return toast("Pilih tujuan.");
    el.disabled = true; el.textContent = "Mengirim…";
    try { const no = await S.db.tfSave({ from: f.from, to: f.to, date: f.date, note: f.note, items }); toast(`Kiriman ${no} tersimpan${tfBase(f.from) === "DC" ? " (In Progress)" : " dan masuk stok " + f.to}.`); S.tf.form = tfNewForm(); stkReset(); }
    catch (er) { toast(er.message || String(er)); el.disabled = false; el.textContent = "Kirim"; return; }
    return render();
  }
  // resep
  if (el.id === "rsAddRow") { rf.rows.push({ item: "", qty: "" }); return render(); }
  if (el.dataset.rsdelrow) { rf.rows.splice(+el.dataset.rsdelrow, 1); if (!rf.rows.length) rf.rows.push({ item: "", qty: "" }); return render(); }
  if (el.id === "rsReset") { S.rs.form = null; return render(); }
  if (el.dataset.rsedit) {
    const r = ((S.stk.cache.recipes || {}).data || []).find(x => x.id === el.dataset.rsedit); if (!r) return;
    S.rs.form = { id: r.id, product: r.product, note: r.note || "", active: r.active, rows: r.items.map(i => ({ item: i.item, qty: String(i.qty) })) };
    render(); window.scrollTo({ top: 0, behavior: "smooth" }); return;
  }
  if (el.dataset.rsdel) {
    if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Yakin?"; return; }
    el.disabled = true;
    try { await S.db.recipeDelete(el.dataset.rsdel); toast("Resep dihapus. Stok DC dihitung ulang."); stkReset(); } catch (er) { toast(er.message || String(er)); }
    return render();
  }
  if (el.id === "rsSave") {
    const it = stkItem(rf.product); if (!it) return toast("Pilih barang jadi dari master item.");
    const items = rf.rows.filter(r => r.item.trim() || num(r.qty)).map(r => ({ item: (stkItem(r.item) || {}).name || r.item, qty: num(r.qty) }));
    if (!items.length) return toast("Isi minimal 1 bahan.");
    if (items.some(i => !stkItem(i.item))) return toast("Ada bahan yang tidak ada di master item.");
    if (items.some(i => !(i.qty > 0))) return toast("Qty bahan harus lebih dari 0.");
    el.disabled = true; el.textContent = "Menyimpan…";
    try { await S.db.recipeSave({ id: rf.id, product: it.name, note: rf.note, active: rf.active, items }); toast("Resep tersimpan. Stok DC dihitung ulang."); S.rs.form = null; stkReset(); }
    catch (er) { toast(er.message || String(er)); el.disabled = false; el.textContent = "Simpan resep"; return; }
    return render();
  }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset && t.dataset.tfrow && S.tf.form) { const [i, k] = t.dataset.tfrow.split("|"); S.tf.form.rows[+i][k] = t.value; if (k === "item" && stkItem(t.value)) render(); return; }
  if (t.dataset && t.dataset.rsrow && S.rs.form) { const [i, k] = t.dataset.rsrow.split("|"); S.rs.form.rows[+i][k] = t.value; if (k === "item" && stkItem(t.value)) render(); return; }
  if (t.id === "tfFNote" && S.tf.form) { S.tf.form.note = t.value; return; }
  if (t.id === "rsNote" && S.rs.form) { S.rs.form.note = t.value; return; }
  if (t.dataset && t.dataset.tfrq && S.tf.recv) { S.tf.recv.q[t.dataset.tfrq] = t.value; return; }
});
document.addEventListener("change", e => {
  const t = e.target, f = S.tf.form;
  if (t.id === "tfFFrom") { f.from = t.value; f.to = tfToOpts(f.from)[0] || ""; return render(); }
  if (t.id === "tfFTo") { f.to = t.value; return render(); }
  if (t.id === "tfFDate") { f.date = t.value; return render(); }
  if (t.id === "tfRecvDate" && S.tf.recv) { S.tf.recv.date = t.value; return; }
  if (t.id === "tfFrom" || t.id === "tfTo") { S.tf[t.id === "tfFrom" ? "from" : "to"] = t.value; S.tf.pg = 1; S.stk.pg.tf = 1; return render(); }
  if (t.id === "rsProd" && S.rs.form) { S.rs.form.product = t.value; return render(); }
  if (t.id === "rsActive" && S.rs.form) { S.rs.form.active = t.checked; return; }
});

// Kolom teks/cari yang sedang diketik tetap fokus walau halaman digambar ulang (data masuk, sinkron, realtime)
{ const _rKeep = render; render = function () {
    const a = document.activeElement, keep = a && a.id && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && !/^(checkbox|radio|file|date|button|submit)$/i.test(a.type || "") ? { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd } : null;
    _rKeep.apply(this, arguments);
    if (!keep) return;
    const n = document.getElementById(keep.id);
    if (!n || n === document.activeElement) return;
    if (n.value !== keep.v) n.value = keep.v;
    n.focus(); try { if (keep.s != null) n.setSelectionRange(keep.s, keep.e); } catch { }
  }; }
