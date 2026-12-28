/* Data transaksi dimuat bertahap: saat login hanya 5 batch terakhir + purchase lama yang belum lunas.
 * File ini memeriksa filter di menu yang sedang dibuka; kalau butuh batch / periode lebih lama, data itu diambil saat itu juga. */
const txWin = () => (S.db && S.db.txnsWin ? S.db.txnsWin() : null);
function txNeed() {
  const w = txWin(); if (!w || w.all || !w.ready || !w.cut) return null;
  const cut = w.cut, cutStart = w.start || (batchPeriod(cut) || {}).start || "";
  const old = k => !!k && k !== B_RECENT && k < cut;
  const yearB = y => BATCHES.filter(k => bYearOf(k) === +y && k < cut);
  const pick = (f, yr) => f === B_RECENT ? null : f ? (old(f) ? { batches: [f] } : null) : yr ? { batches: yearB(yr) } : "all";
  const perOld = () => { const [f] = monthRange(period()); return !!cutStart && f < cutStart; };
  const withPrev = b => { const i = BATCHES.indexOf(b); return [b, i > 0 ? BATCHES[i - 1] : ""].filter(old); };
  const v = S.view;
  if (v === "detail" || v === "b_detail") { const d = dtState(); return pick(d.batch || "", S.byear.dtBatch); }
  if (v === "report") { const r = rpState(); if (r.menu === "admin" || r.menu === "stok") return null; return pick(r.batch || "", S.byear.rpBatch); }
  if (v === "dashboard" || v === "b_dashboard") {
    const dashPerm = isAdmin() ? "edit" : (S.roles[S.me.role]?.perms?.dashboard || "none");
    if (v === "dashboard" && canView("recap") && (S.dTab === "recap" || dashPerm === "none")) { const n = withPrev(S.stkBatch); return n.length ? { batches: n } : null; }
    if (S.dBatch) return old(S.dBatch) ? { batches: [S.dBatch] } : null;
    if (S.byear.dBatch) return { batches: yearB(S.byear.dBatch) };
    if ((S.dScope || "period") === "all") return "all";
    return perOld() ? "all" : null;
  }
  if (v === "home") {
    if (S.hTab === "prpo" || S.hTab === "shrink") return null;
    if (S.hTab === "po") return (S.hScope || "period") === "all" || perOld() ? "all" : null;
    const P = homePeriod(), n = [...new Set([...P.batches, ...P.prev, ...homeTrend(P).flatMap(x => x.batches)])].filter(old);
    return n.length ? { batches: n } : null;
  }
  if (["stokawal", "stokberjalan", "b_stok", "recap"].includes(v)) { const n = withPrev(S.stkBatch); return n.length ? { batches: n } : null; }
  if (["pembayaran", "b_pembayaran", "pembelian", "b_pembelian"].includes(v)) {
    if (S.pyBatch) return old(S.pyBatch) ? { batches: [S.pyBatch] } : null;
    if (S.byear.pyBatch) return { batches: yearB(S.byear.pyBatch) };
    return perOld() ? "all" : null;
  }
  if (["akuntansi", "laporan", "beranda"].includes(v)) return "all";
  return null;
}
const _txAsked = new Set();
let txLoading = 0;
function txEnsure() {
  if (!S.db || !S.db.txnsMore) return;
  let n; try { n = txNeed(); } catch { return; }
  if (!n || (n.batches && !n.batches.length)) return;
  const key = JSON.stringify(n); if (_txAsked.has(key)) return; _txAsked.add(key);
  txLoading++; txBadge();
  S.db.txnsMore(n === "all" ? { all: true } : n)
    .catch(e => { _txAsked.delete(key); toast("Data lama gagal dimuat: " + ((e && e.message) || e)); })
    .finally(() => { txLoading--; txBadge(); });
}
function txBadge() {
  let el = document.getElementById("txLoad");
  if (!txLoading) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "txLoad"; el.className = "tx-load"; el.setAttribute("role", "status"); el.textContent = "Memuat data batch lama…"; document.body.appendChild(el); }
}
// PO Warehouse dari batch lama: ambil purchase-nya supaya status GR / bayar benar
function txEnsurePos(rows) {
  const w = txWin(); if (!w || w.all || !w.cut || !S.db.txnsMore) return Promise.resolve(false);
  const pos = [...new Set((rows || []).filter(r => r && r.no_po && (!r.batch || r.batch < w.cut)).map(r => r.no_po))];
  return pos.length ? S.db.txnsMore({ pos }).catch(() => false) : Promise.resolve(false);
}
const _txRender0 = render;
render = function () { _txRender0.apply(this, arguments); txEnsure(); };
// sebagian filter hanya menggambar ulang tabel (tanpa render penuh): periksa juga setelah setiap perubahan / klik
document.addEventListener("change", () => setTimeout(txEnsure, 0));
document.addEventListener("click", () => setTimeout(txEnsure, 0));
