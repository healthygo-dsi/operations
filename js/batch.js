/* HealthyGo – Master Batch.
 * Satu baris per minggu (Senin–Minggu). Nomor batch = weeknum; minggu yang ditandai LIBUR ikut nomor batch
 * sebelumnya (periodenya digabung) dan nomor sesudahnya bergeser turun.
 * Kode batch di transaksi: "<tahun>-B<nn>" (contoh "2026-B46"); di layar tampil "B46" + filter tahun terpisah.
 * Dimuat setelah app.js dan access.js.
 */
"use strict";

Object.assign(S, { batches: [], batchesReady: false, byear: {}, bDraft: null, bYear: 0 });
let BINFO = new Map();                                         // kode batch -> { key, year, no, start, end }

const bKey = (y, n) => y + "-B" + String(n).padStart(2, "0");
const bYearOf = k => { const m = String(k || "").match(/^(\d{4})-/); return m ? +m[1] : 0; };
const bLabel = k => { const m = String(k || "").match(/B\d+$/); return m ? m[0] : String(k || ""); };
const B_RECENT = "__5";   // pilihan filter "5 batch terakhir" (= data yang dimuat saat login)
const bFull = k => k === B_RECENT ? "5 batch terakhir" : k ? (bYearOf(k) ? bLabel(k) + " · " + bYearOf(k) : bLabel(k)) : "";
// batch potong jendela data (batch ke-5 terakhir yang sudah dimulai)
const winCut = () => { const w = S.db && S.db.txnsWin ? S.db.txnsWin() : null; if (w && w.cut) return w.cut;
  const started = BATCHES.filter(k => (batchPeriod(k) || {}).start <= todayStr()); return started.length >= 5 ? started[started.length - 5] : (started[0] || ""); };
const shortDate = d => d ? new Date(d + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "";
const batchRangeShort = k => { const p = BINFO.get(k); return p ? shortDate(p.start) + " – " + shortDate(p.end) : ""; };
const dayName = d => new Date(d + "T00:00:00").toLocaleDateString("id-ID", { weekday: "long" });

function rebuildBatches() {
  const m = new Map();
  for (const w of S.batches) {
    const k = bKey(w.year, w.no), a = m.get(k);
    if (!a) m.set(k, { key: k, year: w.year, no: w.no, start: w.start, end: w.end, weeks: 1 });
    else { if (w.start < a.start) a.start = w.start; if (w.end > a.end) a.end = w.end; a.weeks++; }
  }
  BINFO = m;
  const keys = [...m.values()].sort((a, b) => a.start.localeCompare(b.start)).map(x => x.key);
  BATCHES.length = 0; BATCHES.push(...keys);
}
const batchPeriod = k => BINFO.get(k) || null;
function currentBatch(d = todayStr()) {
  for (const p of BINFO.values()) if (p.start <= d && d <= p.end) return p.key;
  return "";
}
// batch yang boleh diisi: batch berjalan + 2 batch sebelumnya (administrator: semua)
function openBatches() {
  const c = currentBatch(); if (!c) return [];
  const i = BATCHES.indexOf(c);
  return BATCHES.slice(Math.max(0, i - 2), i + 3).reverse();   // 2 batch sebelum, batch berjalan, 2 batch sesudah
}
const allowedBatches = () => openBatches();   // berlaku untuk semua role, termasuk administrator
const bMatch = (k, f, yr) => f === B_RECENT ? (k || "") >= winCut() : f ? (k || "") === f : (!yr || bYearOf(k) === +yr);
const defaultBatch = list => { const c = currentBatch(); return list.includes(c) ? c : (list[0] || ""); };

/* Pemilih tahun + batch.
 *  mode filter (all:true): ada "Semua tahun" dan "Semua batch"; daftar = semua batch yang dikenal + yang ada di data.
 *  mode input: daftar = list yang diberikan (mis. 3 batch terbuka). */
function batchPicker(id, cur, opt = {}) {
  // filter: batch yang sudah dimulai (sampai minggu ini) + batch yang ada di data; tanpa batch masa depan
  const fromData = opt.all ? S.txns.map(t => t.batch).filter(Boolean) : [];
  const base = opt.list || (opt.all ? BATCHES.filter(k => (batchPeriod(k) || {}).start <= todayStr()) : BATCHES);
  const list = [...new Set([...base, ...fromData])].sort((a, b) => ((batchPeriod(a) || {}).start || a).localeCompare((batchPeriod(b) || {}).start || b));
  const years = [...new Set(list.map(bYearOf).filter(Boolean))].sort((a, b) => b - a);
  let yr = S.byear[id];
  if (yr === undefined) yr = opt.all ? (cur ? bYearOf(cur) : "") : (bYearOf(cur) || bYearOf(currentBatch()) || years[0] || "");
  const shown = list.filter(k => !yr || bYearOf(k) === +yr).reverse();
  const o = (v, l, c) => `<option value="${esc(v)}" ${String(v) === String(c) ? "selected" : ""}>${esc(l)}</option>`;
  return `<label for="${id}Y" class="muted">Tahun</label><select id="${id}Y" data-byear="${id}">${opt.all ? o("", "Semua tahun", yr) : ""}${years.map(y => o(y, y, yr)).join("")}</select>`
    + `<label for="${id}" class="muted" style="margin-left:6px">Batch</label><select id="${id}">${opt.recent && !yr ? o(B_RECENT, "5 batch terakhir", cur) : ""}${opt.all ? o("", "Semua batch", cur) : ""}${shown.map(k => o(k, bLabel(k) + (batchRangeShort(k) ? " (" + batchRangeShort(k) + ")" : yr ? "" : " · " + bYearOf(k)), cur)).join("")}</select>`;
}
// setelah tahun diganti: filter -> "semua batch" di tahun itu; input -> batch terbaru di tahun itu
const BATCH_HOOKS = {
  dBatch: () => { S.dBatch = ""; },
  dtBatch: () => { dtState().batch = ""; },
  pyBatch: () => { S.pyBatch = ""; if (S.wh) S.wh.pg = 1; },
  skBatch: y => { const l = BATCHES.filter(k => bYearOf(k) === +y), started = l.filter(k => (batchPeriod(k) || {}).start <= todayStr()); S.stkBatch = (started.length ? started : l).slice(-1)[0] || S.stkBatch; },
  rcBatch: y => BATCH_HOOKS.skBatch(y),
  rpBatch: () => { rpState().batch = ""; S.rpSo = null; }
};

function hookBatches(db) {
  db.collection("batches").onSnapshot(s => {
    S.batches = s.docs.map(d => ({ ...d.data(), id: d.id }));
    S.batchesReady = true; rebuildBatches();
    if (!S.stkBatch || !BATCHES.includes(S.stkBatch)) S.stkBatch = currentBatch() || BATCHES[BATCHES.length - 1] || "";
    scheduleRender();
  }, () => { S.batchesReady = true; scheduleRender(); });
}

/* ---------- Setting › Master Batch ---------- */
function isoWeeks(year) {
  const jan4 = new Date(Date.UTC(year, 0, 4)), dow = (jan4.getUTCDay() + 6) % 7;
  const mon1 = new Date(jan4); mon1.setUTCDate(jan4.getUTCDate() - dow);
  const dec28 = new Date(Date.UTC(year, 11, 28)), d28 = (dec28.getUTCDay() + 6) % 7;
  const monLast = new Date(dec28); monLast.setUTCDate(dec28.getUTCDate() - d28);
  const n = Math.round((monLast - mon1) / 6048e5) + 1;
  const iso = d => d.toISOString().slice(0, 10);
  return Array.from({ length: n }, (_, i) => { const a = new Date(mon1); a.setUTCDate(mon1.getUTCDate() + i * 7); const z = new Date(a); z.setUTCDate(a.getUTCDate() + 6); return { week: i + 1, start: iso(a), end: iso(z) }; });
}
// libur ikut batch sebelumnya: nomor = jumlah minggu kerja sejauh ini (minimal 1)
function numberWeeks(rows) { let n = 0; return rows.map(r => { if (!r.holiday) n++; return { ...r, no: Math.max(1, n) }; }); }
function bDraftFor(year) {
  const have = S.batches.filter(b => b.year === year).sort((a, b) => a.week - b.week);
  const rows = have.length ? have.map(b => ({ week: b.week, start: b.start, end: b.end, holiday: !!b.holiday })) : isoWeeks(year).map(w => ({ ...w, holiday: false }));
  return { year, rows, saved: have.length > 0, dirty: !have.length };
}
function setBatch() {
  const years = [...new Set(S.batches.map(b => b.year))].sort((a, b) => a - b);
  const thisYear = new Date().getFullYear();
  if (!S.bYear) S.bYear = years.includes(thisYear) ? thisYear : (years[years.length - 1] || thisYear);
  if (!S.bDraft || S.bDraft.year !== S.bYear) S.bDraft = bDraftFor(S.bYear);
  const d = S.bDraft, rows = numberWeeks(d.rows), cur = currentBatch();
  const genYears = [...new Set([...years, thisYear - 1, thisYear, thisYear + 1, thisYear + 2])].sort((a, b) => a - b);
  const used = new Set(S.txns.map(t => t.batch).filter(k => bYearOf(k) === d.year));
  return `<section class="panel"><header><h2>Master batch ${d.year}</h2>
      <span class="hint">${d.saved ? (d.dirty ? "Ada perubahan yang belum di-apply." : "Tersimpan.") : "Belum disimpan. Periksa minggu libur lalu klik Apply changes."}</span>
      <label class="muted" for="bYear">Tahun</label><select id="bYear">${genYears.map(y => `<option ${y === d.year ? "selected" : ""}>${y}</option>`).join("")}</select>
      <button class="btn" id="bReset" ${d.dirty && d.saved ? "" : "disabled"}>Batalkan</button><button class="btn pri" id="bApply" ${d.dirty ? "" : "disabled"}>Apply changes</button></header>
    <div class="tw"><table><thead><tr><th>Minggu</th><th>Periode (Senin – Minggu)</th><th>Batch</th><th>Status</th><th class="n">Transaksi</th></tr></thead><tbody>${rows.map((r, i) => {
      const k = bKey(d.year, r.no), isCur = r.start <= todayStr() && todayStr() <= r.end;
      return `<tr${isCur ? ' style="background:var(--leaf-soft)"' : ""}><td>W${String(r.week).padStart(2, "0")}</td><td>${fmtDate(r.start)} – ${fmtDate(r.end)}${isCur ? ' <span class="pill type">Minggu ini</span>' : ""}</td>
        <td><b>${bLabel(k)}</b>${r.holiday ? ' <span class="muted">(gabung)</span>' : ""}</td>
        <td><button class="btn sm ${r.holiday ? "danger" : ""}" data-bhol="${i}">${r.holiday ? "Libur · batalkan" : "Tandai libur"}</button></td>
        <td class="n">${used.has(k) ? S.txns.filter(t => t.batch === k).length : ""}</td></tr>`; }).join("")}</tbody></table></div></section>
    <p class="hint">Batch mengikuti weeknum (Senin–Minggu). Klik <b>Tandai libur</b> pada minggu libur: minggu itu digabung ke batch sebelumnya dan nomor batch sesudahnya bergeser turun. Klik <b>Apply changes</b> untuk menyimpan; bisa diubah lagi kapan saja.
    Purchase, Payment, dan Opening Stock hanya bisa diisi untuk 2 batch sebelumnya, batch berjalan, dan 2 batch sesudahnya${cur ? " (sekarang " + openBatches().map(bLabel).join(", ") + ")" : ""}; filter tetap bisa melihat semua batch. Mengubah libur setelah ada transaksi tidak mengubah kode batch transaksi yang sudah tersimpan.</p>`;
}
async function applyBatches(btn) {
  const d = S.bDraft; if (!d) return;
  btn.disabled = true;
  try {
    await S.db.saveBatches(numberWeeks(d.rows).map(r => ({ id: d.year + "-W" + String(r.week).padStart(2, "0"), year: d.year, week: r.week, start: r.start, end: r.end, no: r.no, holiday: r.holiday })));
    const saved = numberWeeks(d.rows).map(r => ({ id: d.year + "-W" + String(r.week).padStart(2, "0"), year: d.year, week: r.week, start: r.start, end: r.end, no: r.no, holiday: !!r.holiday }));
    S.batches = [...S.batches.filter(x => x.year !== d.year), ...saved];   // tampilkan hasil simpan langsung, tidak menunggu realtime
    rebuildBatches();
    S.bDraft = null; render(); toast("Master batch " + d.year + " tersimpan.");
  } catch (e) { btn.disabled = false; toast(fsErr(e)); }
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-bhol],#bApply,#bReset"); if (!el) return;
  if (!isAdmin()) return toast("Hanya administrator.");
  if (el.dataset.bhol !== undefined) { const r = S.bDraft.rows[+el.dataset.bhol]; r.holiday = !r.holiday; S.bDraft.dirty = true; const y = window.scrollY; render(); window.scrollTo(0, y); return; }
  if (el.id === "bApply") return applyBatches(el);
  if (el.id === "bReset") { S.bDraft = null; return render(); }
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.id === "bYear") { S.bYear = +el.value; S.bDraft = null; return render(); }
  if (el.dataset.byear) { const id = el.dataset.byear; S.byear[id] = el.value; if (BATCH_HOOKS[id]) BATCH_HOOKS[id](el.value); return render(); }
});
