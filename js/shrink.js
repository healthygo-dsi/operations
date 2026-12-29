/* Main Dashboard – tab "Shrinkage": selisih per pos dari data AppSheet Movement Stock (setara file "Rekap Hasil Appsheet Shrinkage").
 * Data transaksi dikirim Apps Script SupabaseShrinkage.gs tiap pagi; rekap per pos dihitung di server (hg_shrink).
 * % selisih memakai rumus yang sama dengan sheet Dashboard. Batas selisih (untuk warna) diatur di Setting › Shrinkage. */
const SH_POS = [["out_wh", "Out Warehouse"], ["in_prep", "In Prepare"], ["out_prep", "Out Prepare"], ["in_sk", "In Stock Keeper"], ["out_sk", "Out Stock Keeper"],
  ["in_kit", "In Kitchen"], ["out_kit", "Out Kitchen"], ["in_plat", "In Plating"], ["ret", "Return"]];
const SH_NAME = Object.fromEntries(SH_POS);
// 5 pos yang dinilai (urutan = batas selisih di pengaturan)
const SH_STEP = [
  { k: "wp", label: "Warehouse→Prepare", from: "out_wh", to: "in_prep", desc: "Out Warehouse − In Prepare" },
  { k: "p", label: "Prepare", from: "in_prep", to: "out_prep", desc: "In Prepare − Out Prepare" },
  { k: "pk", label: "Prepare→Kitchen", from: "out_prep", to: "in_kit", desc: "Out Prepare − In Kitchen" },
  { k: "m", label: "Masak", from: "in_kit", to: "out_kit", desc: "In Kitchen − Out Kitchen" },
  { k: "mp", label: "Matang→Plating", from: "out_kit", to: "in_plat", desc: "Out Kitchen − In Plating" }];
const SH_SHORT = { wp: "W→P", p: "Prepare", pk: "P→K", m: "Masak", mp: "M→P" };
const SH_HARI = ["SENIN", "SELASA", "RABU", "KAMIS", "JUM'AT", "SABTU", "MINGGU"];
const SH_DEF = { lim: [10, 25, 10, 50, 25] };
const shQ = n => (+n || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const shPct = v => v === null || v === undefined ? "–" : (Math.round(v * 1000) / 10).toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
const shSt = () => S.hsh || (S.hsh = { rows: null, synced: "", loading: false, err: "", errAt: 0 });
function shCfg() {
  if (S.shCfg === undefined) { S.shCfg = null; S.db.settingGet("shrink_cfg").then(v => { let c = {}; try { c = JSON.parse(v || "{}") || {}; } catch { c = {}; } S.shCfg = c; render(); }).catch(() => { S.shCfg = {}; render(); }); }
  const c = Object.assign({}, SH_DEF, S.shCfg || {});
  c.lim = (Array.isArray(c.lim) && c.lim.length === 5 ? c.lim : SH_DEF.lim).map(x => Math.max(0.1, +x || 0));
  return c;
}
function shLoad(force) {
  const st = shSt();
  if (st.loading || (st.rows && !force) || (st.err && Date.now() - st.errAt < 60000 && !force)) return;
  st.loading = true; st.err = "";
  S.db.shrink().then(d => {
    const meta = (d || []).find(x => x && x._meta) || {};
    st.synced = meta.synced || "";
    st.rows = (d || []).filter(x => Array.isArray(x)).map(r => {
      const v = {}; SH_POS.forEach(([k], i) => { v[k] = +r[8 + i] || 0; });
      return { br: r[0], batch: r[1], hari: r[2], sesi: r[3], tgl: r[4] || "", item: r[5], base: r[6] || r[5], kat: r[7] || "Lainnya", v, req: r[1] + "|" + r[2] + "|" + r[3] };
    });
  }).catch(e => { st.err = (e && e.message) || String(e); st.errAt = Date.now(); })
    .finally(() => { st.loading = false; if (S.view === "home" && S.hTab === "shrink") render(); });
}
const shSum = rows => { const t = {}; SH_POS.forEach(([k]) => { t[k] = 0; }); rows.forEach(r => SH_POS.forEach(([k]) => { t[k] += r.v[k]; })); return t; };
// rumus sheet Dashboard: % selisih terhadap volume masuk pos; pos tanpa input padahal ada barang masuk = 100%
function shCalc(rows, cfg) {
  const t = shSum(rows), ow = t.out_wh;
  const sel = SH_STEP.map(s => t[s.from] - t[s.to]);
  const pct = SH_STEP.map((s, i) => !ow ? 0 : i === 0 ? sel[0] / ow : (t[s.from] ? sel[i] / t[s.from] : 1));
  const has = ow > 0;
  const rel = pct.map((p, i) => Math.abs(p) / (cfg.lim[i] / 100));
  const worst = has ? rel.indexOf(Math.max(...rel)) : -1;
  const opGt = rows.filter(r => r.v.in_prep - r.v.out_prep < 0).length;
  const notes = [];
  if (has && pct.some(p => Math.abs(p) > 1)) notes.push("Ada selisih di atas 100%, cek kemungkinan salah input");
  if (opGt) notes.push(opGt + " baris Out Prepare lebih besar dari In Prepare");
  return { t, sel, pct, worst, opGt, has, sk: t.in_sk - t.out_sk, notes };
}
// warna selisih: hijau < separuh batas, kuning < batas, merah ≥ batas
const shTone = (p, i, cfg) => { const r = Math.abs(p) / (cfg.lim[i] / 100); return r >= 1 ? "#c0392b" : r >= 0.5 ? "#c77c0e" : "#1d7448"; };

/* ---------- filter ---------- */
function shPeriods(rows) {
  const today = todayStr(), bs = [...new Set(rows.map(r => r.batch))].sort().reverse();
  const ms = [...new Set(rows.map(r => (r.tgl || "").slice(0, 7)).filter(Boolean))].sort().reverse();
  return { bs, ms, def: bs.find(b => ((batchPeriod(b) || {}).end || "9999") < today) || bs.find(b => (batchPeriod(b) || {}).start <= today) || bs[0] || "" };
}
const shMonth = m => { const [y, mm] = m.split("-"); return MN_FULL[+mm - 1] + " " + y; };
const MN_FULL = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
function shFilter(rows, f, skipPer) {
  return rows.filter(r => (!f.branch || r.br === f.branch) && (!f.hari || r.hari === f.hari) && (!f.sesi || r.sesi === f.sesi) && (!f.kat || r.kat === f.kat)
    && (skipPer || !f.per || (f.per.startsWith("m:") ? (r.tgl || "").startsWith(f.per.slice(2)) : r.batch === f.per.slice(2))));
}
function shF(rows) {
  const P = shPeriods(rows); S.hs = S.hs || {};
  if (!S.hs.per || !(S.hs.per.startsWith("m:") ? P.ms.includes(S.hs.per.slice(2)) : P.bs.includes(S.hs.per.slice(2)))) S.hs.per = P.def ? "b:" + P.def : "";
  return { per: S.hs.per, hari: S.hs.hari || "", sesi: S.hs.sesi || "", kat: S.hs.kat || "", branch: homeBranch(), P };
}
const shPerLabel = per => !per ? "—" : per.startsWith("m:") ? shMonth(per.slice(2)) : bFull(per.slice(2));

const shBrOrder = b => { const d = (S.branchDocs || []).find(x => x.name === b); return d ? (d.order ?? 999) : 999; };

/* ---------- tampilan ---------- */
function vHomeShrink() {
  const st = shSt(); shLoad(); const cfg = shCfg();
  const today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), cur = currentBatch();
  const all = st.rows || [], f = shF(all), fr = shFilter(all, f);
  S.hsCur = { f, fr };
  const opt = (v, l, c) => `<option value="${esc(v)}" ${v === c ? "selected" : ""}>${esc(l)}</option>`;
  const kats = [...new Set(all.map(r => r.kat))].sort((a, b) => shKatOrder(a) - shKatOrder(b) || a.localeCompare(b));
  const filters = `<div class="hd-filters">
      <span class="row" style="gap:6px"><label for="hBranch" class="muted">Branch</label><select id="hBranch">${homeBranchOpts(homeBranch())}</select></span>
      <span class="row" style="gap:6px"><label for="hsPer" class="muted">Periode</label><select id="hsPer">${f.P.bs.length ? `<optgroup label="Batch">${f.P.bs.map(b => opt("b:" + b, bFull(b), f.per)).join("")}</optgroup><optgroup label="Bulan">${f.P.ms.map(m => opt("m:" + m, shMonth(m), f.per)).join("")}</optgroup>` : '<option value="">—</option>'}</select></span>
      <span class="row" style="gap:6px"><label for="hsHari" class="muted">Hari</label><select id="hsHari">${opt("", "Semua", f.hari)}${SH_HARI.map(h => opt(h, h.charAt(0) + h.slice(1).toLowerCase(), f.hari)).join("")}</select></span>
      <span class="row" style="gap:6px"><label for="hsSesi" class="muted">Sesi</label><select id="hsSesi">${opt("", "Semua", f.sesi)}${opt("LUNCH", "Lunch", f.sesi)}${opt("DINNER", "Dinner", f.sesi)}</select></span>
      <span class="row" style="gap:6px"><label for="hsKat" class="muted">Kategori</label><select id="hsKat">${opt("", "Semua", f.kat)}${kats.map(k => opt(k, k, f.kat)).join("")}</select></span>
      ${st.loading && st.rows ? '<span class="muted">Memuat…</span>' : ""}</div>`;
  const head = `<section class="hd-top">${homeTabs()}<span style="flex:1"></span><div class="hd-date"><b>${esc(today)}</b><span class="muted"> · Batch berjalan </span><b>${esc(cur ? bFull(cur) : "—")}</b></div>${filters}</section>`;
  if (!st.rows) return head + `<section class="panel"><div class="empty">${st.err ? "Data shrinkage gagal dimuat: " + esc(st.err) : "Memuat data shrinkage…"}</div></section>`;
  if (!all.length) return head + `<section class="panel"><div class="empty">Belum ada data shrinkage. Data dikirim dari spreadsheet "Rekap Hasil Appsheet Shrinkage" (menu Supabase Shrinkage) setiap pagi.</div></section>`;
  const c = shCalc(fr, cfg);
  const body = !fr.length ? `<section class="panel"><div class="empty">Tidak ada data untuk filter ini.</div></section>` : `
    <section class="panel hd-card"><header><h2>Alur per pos</h2><span class="hint keep">${esc(shPerLabel(f.per))}${f.branch ? " · " + esc(f.branch) : " · semua branch"}</span></header>${shFlow(c, cfg)}
      ${c.notes.length ? `<p class="hint keep" style="margin:0 16px 12px;color:#b3261e">${esc(c.notes.join(". "))}.</p>` : ""}</section>
    <section class="panel hd-card"><header><h2>Rekap per kategori</h2></header>${shKatTable(shFilter(all, Object.assign({}, f, { kat: "" })), cfg, f.kat)}</section>
    <section class="panel"><header><h2>Volume & selisih per branch</h2></header>${shBranchTable(fr, cfg)}</section>
    ${shDetail(fr)}`;
  return head + body;
}
const SH_KORD = ["Protein", "Karbohidrat", "Sayur", "Bahan Baku", "Bumbu", "Buah"];
const shKatOrder = k => { const i = SH_KORD.indexOf(k); return i < 0 ? 99 : i; };

function shFlow(c, cfg) {
  const nodes = ["out_wh", "in_prep", "out_prep", "in_kit", "out_kit", "in_plat"];
  const max = Math.max(1, ...nodes.map(k => c.t[k]));
  const box = k => `<div class="sh-node"><span>${SH_NAME[k]}</span><b>${shQ(c.t[k])}</b><i style="width:${(c.t[k] / max * 100).toFixed(1)}%"></i></div>`;
  const arrow = i => { const col = shTone(c.pct[i], i, cfg);
    return `<div class="sh-arrow" style="--t:${col}" data-ht="${esc(SH_STEP[i].label)}: ${esc(SH_STEP[i].desc)} = ${shQ(c.sel[i])} (${shPct(c.pct[i])}) · batas ${cfg.lim[i]}%">
      <small>${esc(SH_STEP[i].label)}</small><b>${shPct(c.pct[i])}</b><em>${shQ(c.sel[i])}</em><span class="ar">→</span></div>`; };
  const sk = c.t.in_sk || c.t.out_sk ? `<p class="hint keep" style="margin:0 16px 10px">Stock Keeper (khusus Kapuk): In ${shQ(c.t.in_sk)} · Out ${shQ(c.t.out_sk)} · selisih ${shQ(c.sk)}</p>` : "";
  return `<div class="sh-flow">${nodes.map((k, i) => box(k) + (i < 5 ? arrow(i) : "")).join("")}</div>${sk}
    <div class="sh-ret muted">Return ${shQ(c.t.ret)}</div>`;
}
function shKatTable(fr, cfg, sel) {
  const m = new Map(); fr.forEach(r => { const a = m.get(r.kat) || []; a.push(r); m.set(r.kat, a); });
  const ks = [...m.keys()].sort((a, b) => shKatOrder(a) - shKatOrder(b) || a.localeCompare(b));
  if (!ks.length) return '<div class="empty">Belum ada data.</div>';
  // baris atas = qty tiap pos; baris bawah = % selisih dari kolom sebelumnya ke kolom itu (dibagi qty kolom sebelumnya)
  const cols = ["out_wh", "in_prep", "out_prep", "in_kit", "out_kit", "in_plat"];
  return `<div class="tw"><table class="sh-kat"><thead><tr><th>Kategori</th><th class="n">Item</th>${cols.map(k => `<th class="n">${esc(SH_NAME[k])}</th>`).join("")}</tr></thead><tbody>
    ${ks.map(k => { const rr = m.get(k), c = shCalc(rr, cfg), n = new Set(rr.map(r => r.base.toLowerCase())).size, on = k === sel ? " on" : "";
      const pc = (i) => { const s = SH_STEP[i]; return `<td class="n" style="color:${c.has ? shTone(c.pct[i], i, cfg) : "inherit"}" data-ht="${esc(s.label)}: (${esc(SH_NAME[s.from])} − ${esc(SH_NAME[s.to])}) ÷ ${esc(SH_NAME[s.from])} = ${shQ(c.sel[i])} ÷ ${shQ(c.t[s.from])}">${c.has ? shPct(c.pct[i]) : "–"}</td>`; };
      return `<tr class="click sh-k1${on}" data-shkat="${esc(k)}" tabindex="0"><td rowspan="2"><b>${esc(k)}</b>${on ? '<small class="muted" style="display:block">dipilih</small>' : ""}</td><td class="n" rowspan="2">${n}</td>
          ${cols.map(x => `<td class="n">${c.t[x] ? shQ(c.t[x]) : "–"}</td>`).join("")}</tr>
        <tr class="click sh-k2${on}" data-shkat="${esc(k)}"><td class="n muted">–</td>${[0, 1, 2, 3, 4].map(pc).join("")}</tr>`; }).join("")}</tbody></table></div>`;
}
function shBranchTable(fr, cfg) {
  const tot = shCalc(fr, cfg), brs = [...new Set(fr.map(r => r.br))].sort((a, b) => shBrOrder(a) - shBrOrder(b));
  const row = (name, c, cls) => `<tr${cls ? ` class="${cls}"` : ""}><td><b>${esc(name)}</b></td>${["out_wh", "in_prep", "out_prep", "in_kit", "out_kit", "in_plat", "ret"].map(k => `<td class="n">${c.t[k] ? shQ(c.t[k]) : "–"}</td>`).join("")}
    ${c.sel.map((v, i) => `<td class="n" style="color:${c.has ? shTone(c.pct[i], i, cfg) : "inherit"}">${c.has ? shQ(v) : "–"}<small class="muted"> ${c.has ? shPct(c.pct[i]) : ""}</small></td>`).join("")}
    <td class="n">${c.t.in_sk || c.t.out_sk ? shQ(c.sk) : "–"}</td><td class="n">${c.opGt || "–"}</td><td>${esc(c.worst < 0 ? "–" : SH_STEP[c.worst].label)}</td><td class="sh-note">${esc(c.notes.join(". "))}</td></tr>`;
  return `<div class="tw"><table class="sh-br"><thead><tr><th>Branch</th>${["Out WH", "In Prepare", "Out Prepare", "In Kitchen", "Out Kitchen", "In Plating", "Return"].map(h => `<th class="n">${h}</th>`).join("")}
    ${SH_STEP.map(s => `<th class="n" title="${esc(s.desc)}">Selisih ${esc(s.label)}</th>`).join("")}<th class="n">Selisih Stock Keeper</th><th class="n">Baris Out Prepare &gt; In Prepare</th><th>Pos terbesar</th><th>Catatan</th></tr></thead><tbody>
    ${brs.map(b => row(b, shCalc(fr.filter(r => r.br === b), cfg))).join("")}${brs.length > 1 ? row("Semua branch", tot, "tot") : ""}</tbody></table></div>`;
}
const SH_DCOLS = ["Batch", "Hari", "Sesi", "Branch", "Kategori", "Item", "Out WH", "In Prepare", "Out Prepare", "In Kitchen", "Out Kitchen", "In Plating", "Return", "Susut Prepare", "Susut Masak", "Selisih W→P", "Selisih P→K", "Selisih M→P"];
function shDetail(fr) {
  const qq = (S.hsQ || "").trim().toLowerCase();
  const det = fr.filter(r => !qq || (r.item + " " + r.kat + " " + r.br + " " + r.hari + " " + r.sesi).toLowerCase().includes(qq))
    .slice().sort((a, b) => (a.tgl || "").localeCompare(b.tgl || "") || (a.sesi === b.sesi ? 0 : a.sesi === "LUNCH" ? -1 : 1) || a.br.localeCompare(b.br) || a.item.localeCompare(b.item));
  S.hsDet = det;
  const PG = 50, pages = Math.max(1, Math.ceil(det.length / PG)); S.tpg = S.tpg || {};
  const pg = Math.min(Math.max(S.tpg.shdet || 0, 0), pages - 1); S.tpg.shdet = pg;
  const red = v => v < 0 ? ' style="color:#c0392b"' : "";
  return `<section class="panel" id="shDet"><header><h2>Detail item</h2><span class="hint keep">${det.length.toLocaleString("id-ID")} baris</span><span style="flex:1"></span>
      <input type="search" id="hsQ" placeholder="Cari item / kategori / branch / hari" value="${esc(S.hsQ || "")}" style="max-width:260px"><button class="btn" id="hsCopy">Copy table</button></header>
    <div class="tw"><table class="pp-det sh-det"><thead><tr>${SH_DCOLS.map((h, i) => `<th${i >= 6 ? ' class="n"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>
    ${det.slice(pg * PG, pg * PG + PG).map(r => { const v = r.v; return `<tr class="click" data-shitem="${esc(r.base)}" data-shkat2="${esc(r.kat)}" tabindex="0"><td>${esc(bLabel(r.batch))}</td><td>${esc(r.hari)}</td><td>${esc(r.sesi)}</td><td>${esc(r.br)}</td><td>${esc(r.kat)}</td><td>${esc(r.item)}</td>
      ${["out_wh", "in_prep", "out_prep", "in_kit", "out_kit", "in_plat", "ret"].map(k => `<td class="n">${v[k] ? shQ(v[k]) : "–"}</td>`).join("")}
      <td class="n"${red(v.in_prep - v.out_prep)}>${shQ(v.in_prep - v.out_prep)}</td><td class="n"${red(v.in_kit - v.out_kit)}>${shQ(v.in_kit - v.out_kit)}</td>
      <td class="n"${red(v.out_wh - v.in_prep)}>${shQ(v.out_wh - v.in_prep)}</td><td class="n"${red(v.out_prep - v.in_kit)}>${shQ(v.out_prep - v.in_kit)}</td><td class="n"${red(v.out_kit - v.in_plat)}>${shQ(v.out_kit - v.in_plat)}</td></tr>`; }).join("")}
    </tbody></table></div>${dashPager("shdet", pg, pages, det.length)}</section>`;
}

/* ---------- detail per kategori / item: GR & PO, lalu alur transaksi per sesi ---------- */
function shOpenDetail(kat, item) {
  const cur = S.hsCur; if (!cur) return;
  const fr = cur.fr.filter(r => r.kat === kat && (!item || r.base.toLowerCase() === item.toLowerCase()));
  const bases = [...new Map(fr.map(r => [r.base.toLowerCase(), r.base])).values()];
  if (!bases.length) return toast("Tidak ada item untuk filter ini.");
  const branches = [...new Set(fr.map(r => r.br))], batches = [...new Set(fr.map(r => r.batch))];
  const title = (item ? item : kat) + " · " + shPerLabel(cur.f.per) + (cur.f.branch ? " · " + cur.f.branch : "");
  openModal(title, '<div class="empty">Memuat GR, PO & transaksi…</div>');
  const key = Date.now(); S.hsDetKey = key;
  S.db.shrinkDetail(branches, batches, bases).then(d => {
    if (S.hsDetKey !== key || $("#modal").hidden) return;
    $("#mBody").innerHTML = shDetailHtml(fr, bases, d || {}, cur.f, !!item);
  }).catch(e => { if (S.hsDetKey === key) $("#mBody").innerHTML = `<div class="banner">${esc(e.message || String(e))}</div>`; });
}
const shKeb = v => { v = String(v || "").trim(); if (!v || v === "0") return ""; const n = Number(v.replace(",", ".")); return isFinite(n) ? "Kebutuhan " + shQ(n) : v; };
function shDetailHtml(fr, bases, d, f, single) {
  const cfg = shCfg();
  const keep = t => (!f.hari || t[3] === f.hari) && (!f.sesi || t[4] === f.sesi) && (!f.per.startsWith("m:") || String(t[5] || "").startsWith(f.per.slice(2)));
  const tx = (d.tx || []).filter(keep), gr = d.gr || [];
  const order = Object.fromEntries(SH_POS.map(([k], i) => [k, i]));
  const sorted = bases.slice().sort((a, b) => { const va = shSum(fr.filter(r => r.base.toLowerCase() === a.toLowerCase())).out_wh, vb = shSum(fr.filter(r => r.base.toLowerCase() === b.toLowerCase())).out_wh; return vb - va || a.localeCompare(b); });
  const sec = sorted.map((base, bi) => {
    const lk = base.toLowerCase(), rr = fr.filter(r => r.base.toLowerCase() === lk), c = shCalc(rr, cfg);
    const g = gr.filter(x => String(x[2]).toLowerCase() === lk), t = tx.filter(x => String(x[8]).toLowerCase() === lk);
    const uom = (t.find(x => x[11]) || g.find(x => x[7]) || [])[11] || (g[0] || [])[7] || "";
    const grQ = g.reduce((a, x) => a + (+x[6] || 0), 0);
    const grHtml = g.length ? `<div class="tw"><table class="sh-mt"><thead><tr><th>Tanggal GR</th><th>No GR</th><th>No PO</th><th>Branch</th><th>Batch PO</th><th class="n">Qty</th><th>UOM</th></tr></thead><tbody>
        ${g.map(x => `<tr><td>${esc(fmtDate(String(x[3] || "")))}</td><td>${esc(x[4])}</td><td>${esc(x[5])}</td><td>${esc(x[0])}</td><td>${esc(bLabel(x[1]))}</td><td class="n">${shQ(x[6])}</td><td>${esc(x[7] || "")}</td></tr>`).join("")}
        <tr class="tot"><td colspan="5">Total GR</td><td class="n">${shQ(grQ)}</td><td></td></tr></tbody></table></div>`
      : `<p class="hint keep" style="margin:4px 0 8px">Tidak ada GR di branch ini untuk batch PO ${esc([...new Set(rr.map(r => bLabel(r.batch)))].join(", "))}.</p>`;
    // per sesi (Request ID): dikirim vs diterima tiap serah terima, lalu transaksinya
    const reqs = [...new Map(t.map(x => [x[0] + "|" + x[2], x])).values()];
    const sesi = reqs.map(x0 => {
      const tt = t.filter(x => x[0] === x0[0] && x[2] === x0[2]).sort((a, b) => order[a[6]] - order[b[6]] || String(a[14] || "").localeCompare(String(b[14] || "")));
      const s = {}; SH_POS.forEach(([k]) => { s[k] = 0; }); tt.forEach(x => { s[x[6]] += +x[10] || 0; });
      const steps = s.in_sk || s.out_sk ? [SH_STEP[0], SH_STEP[1], { label: "Prepare→Stock Keeper", from: "out_prep", to: "in_sk" }, { label: "Stock Keeper", from: "in_sk", to: "out_sk" },
        { label: "Stock Keeper→Kitchen", from: "out_sk", to: "in_kit" }, SH_STEP[3], SH_STEP[4]] : SH_STEP;
      const hand = steps.filter(st => s[st.from] || s[st.to]).map(st => { const a = s[st.from], b = s[st.to], sel = a - b;
        const flag = a > 0 && b === 0 ? '<span class="pill" style="background:#fdecea;color:#b3261e">belum diterima</span>' : b > a + 0.001 ? '<span class="pill" style="background:#fbf3e4;color:#8a5a00">diterima lebih</span>' : "";
        return `<tr><td>${esc(st.label)}</td><td class="n">${shQ(a)}</td><td class="n">${shQ(b)}</td><td class="n"${sel < 0 ? ' style="color:#c0392b"' : ""}>${shQ(sel)}</td><td class="n">${a ? shPct(sel / a) : "–"}</td><td>${flag}</td></tr>`; }).join("");
      const lines = tt.map(x => `<tr><td>${esc(fmtDate(String(x[14] || "")))}</td><td><b>${esc(SH_NAME[x[6]] || x[6])}</b></td><td>${esc(x[7])}${x[6] === "out_prep" && x[9] && x[9] !== x[7] ? `<small class="muted"> → ${esc(x[9])}</small>` : ""}</td><td class="n">${shQ(x[10])}</td><td>${esc(x[11] || "")}</td><td>${esc(x[12] || "")}</td><td>${esc([x[13], shKeb(x[15])].filter(Boolean).join(" · "))}</td></tr>`).join("");
      return `<div class="sh-sesi"><div class="sh-sh"><b>${esc(bLabel(x0[1]))} · ${esc(x0[3])} ${esc(x0[4])}</b><span class="muted">${esc(x0[0])} · menu ${esc(fmtDate(String(x0[5] || "")))}</span></div>
        ${hand ? `<div class="tw"><table class="sh-mt"><thead><tr><th>Serah terima</th><th class="n">Dikirim</th><th class="n">Diterima</th><th class="n">Selisih</th><th class="n">%</th><th></th></tr></thead><tbody>${hand}</tbody></table></div>` : ""}
        <details class="sh-tx"><summary><span class="sh-show">Tampilkan</span><span class="sh-hide">Sembunyikan</span> rincian transaksi (${tt.length})</summary>
        <div class="tw"><table class="sh-mt"><thead><tr><th>Tgl transaksi</th><th>Pos</th><th>Item</th><th class="n">Qty</th><th>UOM</th><th>PIC</th><th>Keterangan</th></tr></thead><tbody>${lines}</tbody></table></div></details></div>`;
    }).join("");
    const cols = ["out_wh", "in_prep", "out_prep", "in_kit", "out_kit", "in_plat"];
    return `<details class="sh-item"${single ? " open" : ""}><summary class="sh-igrid"><span class="sh-iname"><b>${esc(base)}</b><small class="muted">${esc(uom)} · ${g.length} GR · ${reqs.length} sesi</small></span>
        ${cols.map(k => `<span class="n">${c.t[k] ? shQ(c.t[k]) : "–"}</span>`).join("")}
        <span class="n muted sh-p">–</span>${[0, 1, 2, 3, 4].map(i => `<span class="n sh-p" style="color:${c.has ? shTone(c.pct[i], i, cfg) : "inherit"}" data-ht="${esc(SH_STEP[i].label)}: ${shQ(c.sel[i])} ÷ ${shQ(c.t[SH_STEP[i].from])}">${c.has ? shPct(c.pct[i]) : "–"}</span>`).join("")}</summary>
      <h4>WH In (GR)</h4>${grHtml}<h4>Alur per sesi</h4>${sesi || '<p class="hint keep">Tidak ada transaksi untuk filter ini.</p>'}</details>`;
  }).join("");
  return `<div class="sh-igrid sh-ihead"><span>Item (${bases.length})</span>${["out_wh", "in_prep", "out_prep", "in_kit", "out_kit", "in_plat"].map(k => `<span class="n">${esc(SH_NAME[k])}</span>`).join("")}</div>${sec}`;
}

/* ---------- event ---------- */
document.addEventListener("change", e => {
  const id = e.target.id; if (!["hsPer", "hsHari", "hsSesi", "hsKat"].includes(id)) return;
  S.hs = S.hs || {}; S.hs[{ hsPer: "per", hsHari: "hari", hsSesi: "sesi", hsKat: "kat" }[id]] = e.target.value; if (S.tpg) S.tpg.shdet = 0; render();
});
document.addEventListener("input", e => {
  if (e.target.id !== "hsQ") return;
  S.hsQ = e.target.value; if (S.tpg) S.tpg.shdet = 0; clearTimeout(S.hsQt);
  S.hsQt = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $("#hsQ"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { } } }, 300);
});
const shRowOpen = el => el.dataset.shkat !== undefined ? shOpenDetail(el.dataset.shkat, "") : shOpenDetail(el.dataset.shkat2, el.dataset.shitem);
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-shkat],[data-shitem]"); if (el) return shRowOpen(el);
  if (e.target.closest && e.target.closest("#hsCopy")) {
    const rows = S.hsDet || [], n = v => String(Math.round((+v || 0) * 100) / 100).replace(".", ",");
    const tsv = [SH_DCOLS.join("\t")].concat(rows.map(r => { const v = r.v; return [bLabel(r.batch), r.hari, r.sesi, r.br, r.kat, r.item, n(v.out_wh), n(v.in_prep), n(v.out_prep), n(v.in_kit), n(v.out_kit), n(v.in_plat), n(v.ret),
      n(v.in_prep - v.out_prep), n(v.in_kit - v.out_kit), n(v.out_wh - v.in_prep), n(v.out_prep - v.in_kit), n(v.out_kit - v.in_plat)].join("\t"); })).join("\n");
    navigator.clipboard.writeText(tsv).then(() => toast(rows.length + " baris disalin. Tempel di Excel atau Google Sheets."), () => toast("Browser menolak menyalin. Blok tabelnya lalu tekan Ctrl+C."));
  }
});
document.addEventListener("keydown", e => { if (e.key !== "Enter") return; const el = e.target.closest && e.target.closest("[data-shkat],[data-shitem]"); if (el) shRowOpen(el); });

/* ---------- Setting › Shrinkage (admin) ---------- */
function setShrink() {
  const c = shCfg(), adm = isAdmin(), dis = adm ? "" : "disabled";
  if (S.shCfg === null) return '<section class="panel"><div class="empty">Memuat…</div></section>';
  const inp = (id, v, extra) => `<input id="${id}" type="number" step="any" min="0" value="${esc(v)}" ${dis} style="max-width:110px" ${extra || ""}>`;
  return `<section class="panel"><header><h2>Shrinkage</h2>${adm ? '<button class="btn pri" id="shSave">Simpan</button>' : ""}</header><div class="body">
    <p class="hint" style="margin-top:0">Batas selisih per pos untuk warna di tab Shrinkage: hijau di bawah separuh batas, kuning mendekati batas, merah di atas batas.</p>
    <div class="fgrid">${SH_STEP.map((s, i) => fld(s.label + " (%)", inp("shLim" + i, c.lim[i]) + `<small class="muted">${esc(s.desc)}</small>`)).join("")}</div>
    <p class="hint">Data AppSheet dikirim dari spreadsheet "Rekap Hasil Appsheet Shrinkage" (menu Supabase Shrinkage) setiap pagi. Branch baru ditambahkan di daftar LOKASI pada skrip itu.</p></div></section>`;
}
document.addEventListener("click", async e => {
  const b = e.target.closest && e.target.closest("#shSave"); if (!b) return;
  const num = id => { const v = parseFloat($("#" + id).value); return isFinite(v) ? v : NaN; };
  const c = { lim: SH_STEP.map((s, i) => num("shLim" + i)) };
  if (c.lim.some(v => !(v > 0))) return toast("Batas selisih harus lebih dari 0.");
  b.disabled = true;
  try { await S.db.settingSet("shrink_cfg", JSON.stringify(c)); S.shCfg = c; toast("Pengaturan shrinkage tersimpan."); render(); }
  catch (er) { toast(er.message || String(er)); } finally { b.disabled = false; }
});
