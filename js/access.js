/* HealthyGo – akun, role, akses per role & per branch, menu Setting.
 * Dimuat SETELAH app.js (memakai S, VIEWS, BRANCHES, esc, fld, openModal, dst.).
 *
 * Model data:
 *   users/{username} { username, loginEmail, name, role, branch ("*" = semua branch), active }  – login username + password
 *   roles/{roleId}   { name, desc, system, perms: { dashboard: "none"|"view"|"edit", ... } }
 *   branches/{id}    { name, active, order }
 *   counters/{PO|PAY} { last }   nomor dokumen lintas branch
 * Penegakan sebenarnya ada di aturan akses database (supabase/01-skema-dan-akses.sql); file ini mengatur tampilan.
 */
"use strict";

const MENUS = [
  { key: "home",         group: "",             label: "Main Dashboard",  levels: ["none", "view"] },
  { key: "dashboard",    group: "Regular Order", label: "Dashboard",       levels: ["none", "view"] },
  { key: "detail",       group: "Regular Order", label: "Purchase Detail", levels: ["none", "view"] },
  { key: "pembayaran",   group: "Regular Order", label: "Payment",         levels: ["none", "view", "edit"] },
  { key: "stokawal",     group: "Regular Order", label: "Stock Awal",      levels: ["none", "view", "edit"] },
  { key: "stokberjalan", group: "Regular Order", label: "Stock Akhir",     levels: ["none", "view", "edit"] },
  { key: "recap",        group: "Regular Order", label: "Cost Recap (tab di Dashboard)", levels: ["none", "view", "edit"] },
  { key: "b_dashboard",  group: "Bulk Order",   label: "Dashboard",       levels: ["none", "view"] },
  { key: "b_detail",     group: "Bulk Order",   label: "Purchase Detail", levels: ["none", "view"] },
  { key: "b_pembayaran", group: "Bulk Order",   label: "Payment",         levels: ["none", "view", "edit"] },
  { key: "b_stok",       group: "Bulk Order",   label: "Update Stock",    levels: ["none", "view", "edit"] },
  { key: "s_in",         group: "Stok",         label: "Stok In",         levels: ["none", "view", "edit"] },
  { key: "s_out",        group: "Stok",         label: "Out",             levels: ["none", "view", "edit"] },
  { key: "s_return",     group: "Stok",         label: "Return",          levels: ["none", "view", "edit"] },
  { key: "s_waste",      group: "Stok",         label: "Waste",           levels: ["none", "view", "edit"] },
  { key: "s_fix",        group: "Stok",         label: "Padanan Item",    levels: ["none", "view", "edit"] },
  { key: "s_cost",       group: "Stok",         label: "Food Cost",       levels: ["none", "view"] },
  { key: "s_opname",     group: "Stok",         label: "Inventory",       levels: ["none", "view"] },
  { key: "s_card",       group: "Stok",         label: "Kartu Stok",      levels: ["none", "view"] },
  { key: "s_tf",         group: "Stok",         label: "Mutasi Stok (DC / Mini Warehouse / antar kitchen)", levels: ["none", "view", "edit"] },
  { key: "s_resep",      group: "Stok",         label: "Resep",           levels: ["none", "view", "edit"] }
];
// akses laporan per menu & sub menu (Administrator › Laporan)
const REPORT_KEYS = [
  ["single.po", "Regular Order", "PO per item (By PO)"], ["single.payment", "Regular Order", "Payment"], ["single.details", "Regular Order", "Purchase Details (By GR)"],
  ["bulk.po", "Bulk Order", "PO per item (By PO)"], ["bulk.payment", "Bulk Order", "Payment"], ["bulk.details", "Bulk Order", "Purchase Details (By GR)"],
  ["stok.movement", "Stok", "Movement Stok"],
  ["admin.users", "Administrator", "Users"]
];
const myReports = () => !S.me ? [] : isAdmin() ? REPORT_KEYS.map(k => k[0]) : ((S.roles[S.me.role] || {}).reports || []);
const ADMIN_MENUS = ["akun", "setting"];
const LEVEL_LABEL = { none: "None", view: "Viewer", edit: "Editor" };
const ADMIN_ROLE = "administrator";
const DEFAULT_ROLES = {
  administrator: { name: "Administrator", desc: "Akses penuh ke semua menu dan semua branch", system: true, perms: {} },
  purchasing: { name: "Purchasing", desc: "Mengisi pembelian (PO)", system: true,
    reports: ["single.purchase", "single.details", "bulk.purchase", "bulk.details"],
    perms: { home: "view", dashboard: "view", pembelian: "edit", detail: "view", pembayaran: "none", stokawal: "view", stokberjalan: "view", recap: "view", b_dashboard: "view", b_pembelian: "edit", b_detail: "view", b_pembayaran: "none", b_stok: "view" } },
  finance: { name: "Finance", desc: "Mengisi pembayaran PO", system: true,
    reports: ["single.purchase", "single.payment", "single.details", "bulk.purchase", "bulk.payment", "bulk.details"],
    perms: { home: "view", dashboard: "view", pembelian: "none", detail: "view", pembayaran: "edit", stokawal: "view", stokberjalan: "view", recap: "view", b_dashboard: "view", b_pembelian: "none", b_detail: "view", b_pembayaran: "edit", b_stok: "view" } },
  auditor: { name: "Auditor", desc: "Mengisi sisa stok", system: true,
    reports: ["single.details", "bulk.details"],
    perms: { home: "none", dashboard: "none", pembelian: "none", detail: "none", pembayaran: "none", stokawal: "edit", stokberjalan: "edit", recap: "none", b_dashboard: "none", b_pembelian: "none", b_detail: "none", b_pembayaran: "none", b_stok: "edit" } }
};
const DEFAULT_BRANCHES = [...BRANCHES];
const TYPE_MENU = { bill: "pembelian", billpay: "pembayaran" };

/* ---------- halaman (pagination) untuk tabel master ---------- */
const PAGE_SIZE = 50;
function paged(key, rows) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, S.pg[key] || 1), pages); S.pg[key] = p;
  const a = (p - 1) * PAGE_SIZE, part = rows.slice(a, a + PAGE_SIZE);
  const pager = rows.length > PAGE_SIZE ? `<div class="body row pager" style="justify-content:flex-end;gap:8px">
      <span class="hint">${a + 1}–${a + part.length} dari ${rows.length.toLocaleString("id-ID")}</span>
      <button class="btn sm" data-pg="${key}|${p - 1}" ${p <= 1 ? "disabled" : ""}>‹ Sebelumnya</button>
      <span class="hint">Halaman ${p} / ${pages}</span>
      <button class="btn sm" data-pg="${key}|${p + 1}" ${p >= pages ? "disabled" : ""}>Berikutnya ›</button></div>` : "";
  return { rows: part, pager };
}
Object.assign(S, { pg: {}, me: null, roles: {}, rolesReady: false, branchDocs: [], users: [], setTab: "branch", miQ: "", accDraft: null, uQ: "" });

/* ---------- cek akses ---------- */
const isAdmin = () => !!S.me && S.me.role === ADMIN_ROLE;
const seesAll = () => isAdmin() || (!!S.me && S.me.branch === "*");
function permOf(menu) {
  if (!S.me) return "none";
  if (isAdmin()) return "edit";
  if (menu === "setting" && canBank()) return "view";   // non-admin: hanya tab Rekening Supplier
  if (ADMIN_MENUS.includes(menu)) return "none";
  if (menu === "report") return myReports().length ? "view" : "none";
  const r = S.roles[S.me.role];
  // Dashboard Regular memuat tab Cost Recap: tampil bila salah satunya boleh dilihat
  if (menu === "dashboard") { const d = (r && r.perms && r.perms.dashboard) || "none"; return d !== "none" ? d : (((r && r.perms && r.perms.recap) || "none") !== "none" ? "view" : "none"); }
  return (r && r.perms && r.perms[menu]) || "none";
}
// mode "Semua brand": hanya menu baca lintas bisnis (Main Dashboard, Laporan) + administrasi
const ALL_BIS_VIEWS = ["home", "report", "akun", "setting"];
const canView = m => permOf(m) !== "none" && (!isAllBis() || ALL_BIS_VIEWS.includes(m));
const canEdit = m => permOf(m) === "edit";
// kind: "single" / "bulk" (default: menu yang sedang dibuka)
const canEditType = (t, kind = S.kind) => isAdmin() || (TYPE_MENU[t] ? canEdit((kind === "bulk" ? "b_" : "") + TYPE_MENU[t]) : false);
const myBranches = () => seesAll() ? BRANCHES : (S.me && S.me.branch ? [S.me.branch] : []);
const firstView = () => Object.keys(VIEWS).find(canView) || "";
const roleName = id => (S.roles[id] && S.roles[id].name) || DEFAULT_ROLES[id]?.name || id || "—";
const branchName = b => b === "*" ? "Semua branch" : (b || "—");
function branchOptsHtml(cur, allLabel) {
  const o = (v, l) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  return (seesAll() ? o("", allLabel) : "") + myBranches().map(b => o(b, b)).join("");
}
/* Branch user yang dibatasi selalu dikunci ke branch-nya. */
function enforceBranch() {
  if (!S.me || seesAll()) return;
  if (S.branch !== S.me.branch) { S.branch = S.me.branch; lsSet("hg_branch", S.branch); }
}
function applyBisSelect() {
  const sel = $("#bisSel"); if (!sel) return;
  const o = (v, l) => `<option value="${v}" ${v === curBis() ? "selected" : ""}>${esc(l)}</option>`;
  sel.innerHTML = Object.entries(BISNIS).map(([k, l]) => o(k, l)).join("");
  sel.title = "Brand yang sedang diproses. Main Dashboard dan Laporan punya filter brand sendiri.";
  document.body.dataset.bisnis = curBis();
  const lg = document.querySelector(".brand-logo"); if (lg) { const bk = curBis() === "BK"; lg.src = bk ? "img/logo-bekelin.png" : "img/logo-hg-putih.png"; lg.alt = bk ? "Bekelin – Hari-hari di Bekelin" : "HealthyGo – your go-to healthy friend"; }
  { const bk = curBis() === "BK", f = document.getElementById("favicon"), f2 = document.getElementById("favicon180");
    if (f) f.href = bk ? "img/fav-bk.png" : "img/fav-hg.png?v=2"; if (f2) f2.href = bk ? "img/fav-bk-180.png" : "img/fav-hg-180.png?v=2"; }
}
document.addEventListener("change", e => { if (e.target.id !== "bisSel") return; const v = e.target.value; if (v === curBis()) return;
  window.HG_BISNIS.set(v); });
function applyBranchSelect() {
  applyBisSelect();
  const sel = $("#branch"); if (!sel) return;
  enforceBranch();
  if (seesAll() && S.branch && !BRANCHES.includes(S.branch)) S.branch = "";
  sel.innerHTML = branchOptsHtml(S.branch, "Semua branch");
  sel.disabled = !seesAll();
}
function applyNav() {
  document.querySelectorAll("#nav a").forEach(a => { a.hidden = !canView(a.dataset.v); });
  // menu utama tampil bila ada sub menu yang boleh dibuka; grup menu yang sedang dibuka otomatis terbuka saat pindah halaman
  const cur = document.querySelector(`#nav a[data-v="${S.view}"]`), curGrp = cur ? cur.dataset.grp : "";
  if (S.navLastView !== S.view) { S.navLastView = S.view; if (curGrp) navOpen(curGrp, true, false); }
  document.querySelectorAll("#nav [data-navgrp]").forEach(h => {
    const g = h.dataset.navgrp; h.hidden = ![...document.querySelectorAll(`#nav a[data-grp="${g}"]`)].some(a => !a.hidden);
    const open = !!S.navOpen[g]; h.setAttribute("aria-expanded", open ? "true" : "false"); h.classList.toggle("cur", g === curGrp);
    const sub = document.querySelector(`#nav [data-sub="${g}"]`); if (sub) sub.hidden = h.hidden || !open;
  });
  const chip = $("#hgRole");
  if (chip && S.me) chip.textContent = roleName(S.me.role) + " · " + branchName(S.me.branch);
}
S.navOpen = (() => { try { return JSON.parse(localStorage.getItem("hg_nav") || "{}"); } catch { return {}; } })();
function navOpen(g, open, save = true) { S.navOpen[g] = open; if (save) lsSet("hg_nav", JSON.stringify(S.navOpen)); }
document.addEventListener("click", e => { const h = e.target.closest && e.target.closest("#nav [data-navgrp]"); if (!h) return; navOpen(h.dataset.navgrp, !S.navOpen[h.dataset.navgrp]); applyNav(); });
/* Dipanggil di awal render(). Mengembalikan HTML pengganti bila view belum boleh ditampilkan. */
function accessGate() {
  if (!S.me) return S.dbChecked ? '<div class="banner">Akun Anda belum terdaftar atau belum aktif. Hubungi administrator.</div>' : '<div class="empty">Memuat akun…</div>';
  if (!S.rolesReady) return '<div class="empty">Memuat hak akses…</div>';
  enforceBranch(); applyNav();
  if (!canView(S.view)) {
    const f = firstView();
    if (!f) return '<div class="banner">Role Anda (' + esc(roleName(S.me.role)) + ') belum diberi akses ke menu mana pun. Hubungi administrator.</div>';
    S.view = f; history.replaceState(null, "", "#" + f);
    $("#viewTitle").textContent = viewTitle();
    document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.v === S.view));
  }
  return "";
}
function lockInputs() {
  if (S.canWrite) return;
  document.querySelectorAll("#skTbl input, #rcBody input, #skAdd, #skAddBtn, [data-skdel], #skPrev").forEach(x => { x.disabled = true; });
}
// kunci input tabel stok/recap untuk role yang hanya boleh melihat
{ const _rs = renderStokTable, _rr = renderRecap;
  renderStokTable = function () { _rs(); lockInputs(); };
  renderRecap = function () { _rr(); lockInputs(); }; }

/* ---------- nomor dokumen lintas branch ---------- */
/* Format nomor: PO + YYMM + 4 digit (PO26110001), PAY + YYMM + 4 digit (PAY26110001); urutan mulai lagi tiap bulan. */
// kode bayar per bisnis: OUTHG2612001, OUTBK2612001
const noPrefix = (type, date) => TYPES[type].prefix + (type === "billpay" ? (isAllBis() ? "HG" : curBis()) : "") + String(date || todayStr()).slice(2, 4) + String(date || todayStr()).slice(5, 7);
const noDigits = p => /^OUT/.test(p) ? 3 : 4;   // kode bayar: OUT + bisnis + YYMM + 3 digit (OUTHG2612001)
function localMaxNo(prefix) {
  let max = 0; const re = new RegExp("^" + prefix + "(\\d{" + noDigits(prefix) + ",})$");
  for (const t of S.txns) { const m = re.exec(t.no || ""); if (m && +m[1] > max) max = +m[1]; }
  return max;
}
async function assignNo(type, date) {
  const p = noPrefix(type, date), local = localMaxNo(p);
  if (S.db.nextNo) return p + String(await S.db.nextNo(p, local)).padStart(noDigits(p), "0");
  const ref = S.db.doc("counters/" + p);
  const n = await S.db.runTransaction(async tx => {
    const s = await tx.get(ref);
    const last = Math.max(s.exists ? (s.data().last || 0) : 0, local);
    tx.set(ref, { last: last + 1, updatedAt: new Date().toISOString() });
    return last + 1;
  });
  return p + String(n).padStart(noDigits(p), "0");
}
async function syncCounters() {
  if (!isAdmin() || syncCounters.done) return; syncCounters.done = true;
  for (const p of ["PO", "PAY"]) {
    const max = localMaxNo(p); if (!max) continue;
    try { const ref = S.db.doc("counters/" + p); const s = await ref.get(); if (!s.exists || (s.data().last || 0) < max) await ref.set({ last: max, updatedAt: new Date().toISOString() }); } catch { }
  }
}

/* ---------- langganan data akses ---------- */
function hookAccess(db) {
  db.collection("roles").onSnapshot(s => {
    S.roles = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
    S.rolesReady = true;
    if (isAdmin()) for (const [id, r] of Object.entries(DEFAULT_ROLES)) if (!S.roles[id]) db.doc("roles/" + id).set(r).catch(() => {});
    applyNav(); scheduleRender();
  }, () => { S.rolesReady = true; scheduleRender(); });
  db.collection("branches").onSnapshot(s => {
    S.branchDocs = s.docs.map(d => ({ ...d.data(), id: d.id })).filter(b => b.name)
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
    if (!S.branchDocs.length && isAdmin() && !hookAccess.seeded) {
      hookAccess.seeded = true;
      const batch = db.batch();
      DEFAULT_BRANCHES.forEach((name, i) => batch.set(db.doc("branches/" + slug(name)), { name, active: true, order: i }));
      batch.commit().catch(() => {});
    }
    const act = S.branchDocs.filter(b => b.active !== false && (isAllBis() || (b.bisnis || ["HG"]).includes(curBis()))).map(b => b.name);
    BRANCHES.length = 0; BRANCHES.push(...(act.length || S.branchDocs.length ? act : DEFAULT_BRANCHES));
    applyBranchSelect(); scheduleRender();
  }, () => {});
  if (isAdmin()) db.collection("users").onSnapshot(s => { S.users = s.docs.map(d => ({ ...d.data(), id: d.id })); scheduleRender(); }, () => {});
  applyBranchSelect(); applyNav();
}
const slug = s => String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
const foot = (extra, saveId, data = "") => `<div class="formfoot"><span class="sum"></span><span class="err" id="fErr" role="alert"></span>${extra || ""}<button class="btn" id="fCancel">Batal</button><button class="btn pri" id="${saveId}" ${data}>Simpan</button></div>`;
const err = m => { const e = $("#fErr"); if (e) e.textContent = m; };
const fsErr = e => (e && (e.code === "permission-denied" || e.code === "invalid_argument")) ? "Ditolak: akun Anda tidak punya izin untuk ini." : "Gagal menyimpan. Coba lagi.";
const actPill = on => on === false ? '<span class="pill late">Nonaktif</span>' : '<span class="pill ok">Aktif</span>';

/* =================== MENU AKUN =================== *
 * Login dengan USERNAME + password (tanpa email asli, tanpa Google). Login dibuat oleh fungsi database. */
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const isMe = id => !!S.me && id === S.me.username;
function vAkun() {
  const q = normKey(S.uQ);
  const rows = S.users.filter(u => !q || normKey([u.name, u.id, roleName(u.role), u.branch].join(" ")).includes(q))
    .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
  const byRole = Object.keys(S.roles).map(r => [r, S.users.filter(u => u.role === r).length]).filter(x => x[1]);
  const pg = paged("akun", rows);
  return `<section class="chips">${byRole.map(([r, n]) => `<div class="chip"><span>${esc(roleName(r))}</span><b>${n} akun</b></div>`).join("")}</section>
  <section class="panel"><header><h2>Daftar akun</h2><button class="btn pri" data-uedit="">+ Akun baru</button></header>
    <div class="body row"><label for="uQ" class="muted">Cari</label><input id="uQ" type="search" value="${esc(S.uQ)}" placeholder="Nama, username, role, branch" style="flex:1;max-width:340px"></div>
    ${rows.length ? `<div class="tw"><table><thead><tr><th>Nama</th><th>Username</th><th>Role</th><th>Branch</th><th>Status</th><th></th></tr></thead><tbody>${pg.rows.map(u => `
      <tr><td><b>${esc(u.name || "—")}</b>${isMe(u.id) ? ' <span class="pill type">Anda</span>' : ""}</td><td>${esc(u.id)}</td><td><span class="pill type">${esc(roleName(u.role))}</span></td>
      <td>${esc(branchName(u.branch))}</td><td>${actPill(u.active)}</td>
      <td class="n"><button class="btn sm" data-uedit="${esc(u.id)}">Ubah</button></td></tr>`).join("")}</tbody></table></div>${pg.pager}` : '<div class="empty">Belum ada akun yang cocok.</div>'}
  </section>
  <p class="hint">Staf masuk dengan <b>username</b> dan <b>password</b>, tanpa email. Setiap akun punya satu role dan satu branch; akun dengan branch tertentu hanya bisa melihat dan mengisi data branch itu. Pilih <b>Semua branch</b> untuk akun pusat. Lupa password: buka akunnya, isi Password baru, lalu Simpan.</p>`;
}
function openUserForm(id) {
  const u = id ? S.users.find(x => x.id === id) : { name: "", role: "purchasing", branch: BRANCHES[0] || "", active: true };
  if (!u) return;
  const roleOpts = Object.keys(S.roles).sort((a, b) => (a === ADMIN_ROLE ? -1 : b === ADMIN_ROLE ? 1 : roleName(a).localeCompare(roleName(b))))
    .map(r => `<option value="${esc(r)}" ${r === u.role ? "selected" : ""}>${esc(roleName(r))}</option>`).join("");
  const allBr = [...new Set([...S.branchDocs.map(b => b.name), ...(u.branch && u.branch !== "*" ? [u.branch] : [])])];
  const brOpts = `<option value="*" ${u.branch === "*" ? "selected" : ""}>Semua branch</option>` + allBr.map(b => `<option ${b === u.branch ? "selected" : ""}>${esc(b)}</option>`).join("");
  const self = id && isMe(id);
  openModal(id ? "Ubah akun" : "Akun baru", `<div class="fgrid">
    ${fld("Nama", `<input id="u_name" value="${esc(u.name || "")}" placeholder="Nama lengkap">`)}
    ${fld("Username", `<input id="u_user" value="${esc(id || "")}" ${id ? "readonly" : ""} placeholder="misal kholis" autocomplete="off" autocapitalize="none" spellcheck="false">`)}
    ${fld("Role", `<select id="u_role" ${self ? "disabled" : ""}>${roleOpts}</select>`)}
    ${fld("Branch", `<select id="u_branch">${brOpts}</select>`)}
    ${fld(id ? "Password baru" : "Password awal", `<input id="u_pw" type="text" autocomplete="new-password" placeholder="${id ? "Kosongkan bila tidak diganti" : "Minimal 6 karakter"}">`)}
    ${fld("Status", `<label class="row" style="font-weight:500;color:var(--ink)"><input type="checkbox" id="u_active" ${u.active !== false ? "checked" : ""} ${self ? "disabled" : ""}> Aktif (boleh login)</label>`)}
  </div>
  <p class="hint keep" id="u_hint"></p>
  ${foot(id && !self ? `<button class="btn danger" id="uDel" data-id="${esc(id)}">Hapus akun</button>` : "", "uSave", `data-id="${esc(id || "")}"`)}`);
  userHint();
}
function userHint() {
  const h = $("#u_hint"); if (!h) return;
  const role = $("#u_role").value;
  if (role === ADMIN_ROLE) $("#u_branch").value = "*";
  $("#u_branch").disabled = role === ADMIN_ROLE;
  h.textContent = "Username: huruf kecil, angka, titik, minus, atau garis bawah (3-40 karakter), tidak bisa diganti setelah dibuat. Berikan username dan password ke pemilik akun; ia bisa menggantinya lewat \"Ganti password\" di sidebar. "
    + (role === ADMIN_ROLE ? "Administrator bisa mengakses semua menu dan semua branch." : "Hak menu mengikuti Setting › Akses per Role.");
}
function authErr(e) { const m = (e && e.message) || ""; return /sudah dipakai|Username|Password|Role|sendiri|tidak ditemukan|belum ada/.test(m) ? m.replace(/^.*?ERROR:\s*/, "").split("\n")[0] : fsErr(e); }
async function saveUser(btn) {
  const id = btn.dataset.id, username = ($("#u_user").value || "").trim().toLowerCase();
  const name = $("#u_name").value.trim(), role = $("#u_role").value, pw = $("#u_pw").value;
  const branch = role === ADMIN_ROLE ? "*" : $("#u_branch").value, active = isMe(id) ? true : $("#u_active").checked;
  if (!name) return err("Isi nama.");
  if (!USERNAME_RE.test(username)) return err("Username 3-40 karakter: huruf kecil, angka, titik, minus, atau garis bawah. Tanpa spasi.");
  if (!id && S.users.some(u => u.id === username)) return err("Username ini sudah dipakai.");
  if (!S.roles[role]) return err("Pilih role.");
  if (!branch) return err("Pilih branch.");
  if ((!id || pw) && pw.length < 6) return err("Password minimal 6 karakter.");
  btn.disabled = true;
  try {
    const admin = await claude.use("admin");
    if (!id) await admin.createLogin({ username, password: pw, name, role, branch, active });
    else {
      const prev = S.users.find(u => u.id === id) || {};
      await S.db.doc("users/" + id).set({ loginEmail: prev.loginEmail, name, role, branch, active });
      if (pw) await admin.setPassword(id, pw);
    }
    closeModal(); toast("Akun " + username + " tersimpan" + (pw ? ". Password: " + pw : "."));
  } catch (e) { btn.disabled = false; err(authErr(e)); }
}
async function deleteUser(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  btn.disabled = true;
  try { await S.db.doc("users/" + btn.dataset.id).delete(); closeModal(); toast("Akun " + btn.dataset.id + " dihapus. Username ini tidak bisa login lagi."); }
  catch (e) { btn.disabled = false; err(authErr(e)); }
}

/* =================== MENU SETTING =================== */
const SET_TABS = [["branch", "Master Branch"], ["batch", "Master Batch"], ["vendor", "Master Vendor"], ["item", "Master Item"], ["stok", "Stok"], ["bypass", "Bypass GR"], ["bank", "Rekening Supplier"], ["shrink", "Shrinkage"], ["role", "Master Role"], ["akses", "Akses per Role"], ["sesi", "Sesi Login"]];
function vSetting() {
  if (!isAdmin()) S.setTab = "bank";
  const tabs = `<div class="tabs">${SET_TABS.filter(([k]) => isAdmin() || k === "bank").map(([k, l]) => `<button data-settab="${k}" class="${S.setTab === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const body = { branch: () => setBranch() + whBranchMapPanel(), batch: setBatch, vendor: setVendor, item: setItem, stok: () => stockSettingsPanel(), bypass: setBypass, bank: setBankTab, shrink: setShrink, role: setRole, akses: setAkses, sesi: setSesi }[S.setTab]();
  return `<section class="panel">${tabs}</section>${body}`;
}
const usedBranch = name => S.txns.filter(t => t.branch === name).length + Object.values(S.stock).filter(s => s.branch === name).length + Object.values(S.recap).filter(s => s.branch === name).length;
function setBranch() {
  const pg = paged("branch", S.branchDocs);
  return `<section class="panel"><header><h2>Master branch</h2><button class="btn pri" data-bedit="">+ Branch baru</button></header>
    ${S.branchDocs.length ? `<div class="tw"><table><thead><tr><th>Urutan</th><th>Nama branch</th><th>Brand</th><th class="n">Transaksi</th><th class="n">Akun</th><th>Status</th><th></th></tr></thead><tbody>${pg.rows.map(b => `
      <tr><td>${b.order ?? "—"}</td><td><b>${esc(b.name)}</b></td><td>${(b.bisnis || ["HG"]).map(x => `<span class="pill type">${esc(x)}</span>`).join(" ")}</td><td class="n">${fmt(S.txns.filter(t => t.branch === b.name).length)}</td><td class="n">${S.users.filter(u => u.branch === b.name).length}</td><td>${actPill(b.active)}</td>
      <td class="n"><button class="btn sm" data-bedit="${esc(b.id)}">Ubah</button></td></tr>`).join("")}</tbody></table></div>${pg.pager}` : '<div class="empty">Belum ada branch.</div>'}</section>
    <p class="hint">Branch nonaktif tidak muncul di pilihan input baru, tetapi datanya tetap terlihat di laporan. Nama branch yang sudah dipakai transaksi atau akun tidak bisa diganti, supaya data lama tetap tersambung.</p>`;
}
function openBranchForm(id) {
  const b = id ? S.branchDocs.find(x => x.id === id) : { name: "", active: true, order: S.branchDocs.length, bisnis: ["HG"] };
  const used = id ? usedBranch(b.name) + S.users.filter(u => u.branch === b.name).length : 0;
  openModal(id ? "Ubah branch" : "Branch baru", `<div class="fgrid">
    ${fld("Nama branch", `<input id="b_name" value="${esc(b.name)}" ${used ? "readonly" : ""} placeholder="Misal CK Kapuk">`)}
    ${fld("Urutan", `<input id="b_order" type="number" min="0" step="1" value="${esc(b.order ?? "")}">`)}
    ${fld("Status", `<label class="row" style="font-weight:500;color:var(--ink)"><input type="checkbox" id="b_active" ${b.active !== false ? "checked" : ""}> Aktif</label>`)}
    ${fld("Dipakai brand", Object.entries(BISNIS).map(([k, l]) => `<label class="row" style="font-weight:500;color:var(--ink)"><input type="checkbox" data-bbis="${k}" ${(b.bisnis || ["HG"]).includes(k) ? "checked" : ""}> ${esc(l)}</label>`).join(""))}
  </div>${used ? `<p class="hint keep">Dipakai di ${used} data/akun, jadi nama tidak bisa diganti dan tidak bisa dihapus. Nonaktifkan saja bila tidak dipakai lagi.</p>` : ""}
  ${foot(id && !used ? `<button class="btn danger" id="bDel" data-id="${esc(id)}">Hapus</button>` : "", "bSave", `data-id="${esc(id || "")}"`)}`);
}
async function saveBranchDoc(btn) {
  const id = btn.dataset.id, name = $("#b_name").value.trim().replace(/\s+/g, " "), order = $("#b_order").value === "" ? 999 : parseInt($("#b_order").value, 10), active = $("#b_active").checked;
  const bisnis = [...document.querySelectorAll("[data-bbis]")].filter(i => i.checked).map(i => i.dataset.bbis);
  if (!bisnis.length) return err("Centang minimal satu brand.");
  if (!name) return err("Isi nama branch.");
  if (name === "*") return err("Nama tidak valid.");
  if (S.branchDocs.some(b => b.id !== id && normKey(b.name) === normKey(name))) return err("Nama branch sudah ada.");
  btn.disabled = true;
  try { await S.db.doc("branches/" + (id || slug(name))).set({ name, active, order, bisnis }); closeModal(); toast("Branch " + name + " tersimpan."); }
  catch (e) { btn.disabled = false; err(fsErr(e)); }
}
async function deleteBranchDoc(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  try { await S.db.doc("branches/" + btn.dataset.id).delete(); closeModal(); toast("Branch dihapus."); } catch (e) { err(fsErr(e)); }
}

/* --- bypass GR: jenis pembayaran otomatis per supplier PO --- */
function setBypass() {
  if (!S.bpr) { S.bpr = { loading: true, rules: [], suppliers: [] }; S.db.supplierRules().then(d => { S.bpr = d || { rules: [], suppliers: [] }; render(); }).catch(e => { S.bpr = { err: e.message || String(e), rules: [], suppliers: [] }; render(); }); }
  const b = S.bpr, adm = isAdmin(), opts = cur => ["Advance", "Petty Cash Advance", "Marketplace"].map(k => `<option ${k === cur ? "selected" : ""}>${k}</option>`).join("");
  return `<section class="panel"><header><h2>Bypass GR</h2><span class="hint" hidden>PO approved dengan jenis pembayaran Advance, Petty Cash Advance, atau Marketplace dianggap sudah datang di tanggal PO (qty & harga PO), tanpa No GR. GR dari Warehouse untuk PO itu diabaikan.</span></header>
    ${b.loading ? '<div class="empty">Memuat…</div>' : b.err ? `<div class="banner" style="margin:0 18px 18px">${esc(b.err)}</div>` : `<div class="body">
      <p class="hint" style="margin-top:0">Jenis pembayaran PO diambil dari aturan supplier di bawah. Purchasing tetap bisa mengubahnya per PO (buka PO di menu Purchase). PO yang GR aslinya sudah dibayar tidak di-bypass. Saat ini <b>${fmt(b.bypass_po || 0)} PO</b> di-bypass.</p>
      ${b.rules.length ? `<div class="tw"><table><thead><tr><th>Supplier PO</th><th>Jenis pembayaran</th><th class="n">PO approved</th><th>Diubah</th>${adm ? "<th></th>" : ""}</tr></thead><tbody>${b.rules.map(r => `<tr><td><b>${esc(r.name || r.supplier)}</b></td>
        <td>${adm ? `<select data-bprpt="${esc(r.supplier)}">${opts(r.pay_type)}</select>` : esc(r.pay_type)}</td><td class="n">${fmt(r.po || 0)}</td><td class="muted">${esc(r.by || "")}${r.at ? " · " + fmtDate(String(r.at).slice(0, 10)) : ""}</td>
        ${adm ? `<td class="n"><button class="btn sm danger" data-bprdel="${esc(r.supplier)}">Hapus</button></td>` : ""}</tr>`).join("")}</tbody></table></div>` : '<div class="empty">Belum ada aturan supplier.</div>'}
      ${adm ? `<div class="formfoot" style="margin-top:10px"><input id="bprSup" list="bprSupList" placeholder="Nama supplier PO (mis. pasar)" style="min-width:260px" autocomplete="off"><datalist id="bprSupList">${(b.suppliers || []).map(x => `<option value="${esc(x)}"></option>`).join("")}</datalist>
        <select id="bprPt">${opts("Advance")}</select><button class="btn pri" id="bprAdd">+ Tambah aturan</button></div>` : ""}
      <p class="hint">Perubahan berlaku dalam ±1 menit. Menghapus aturan mengembalikan PO supplier itu ke alur GR biasa (kecuali yang diatur manual per PO).</p></div>`}
  </section>`;
}
async function bprSave(supplier, payType, msg) {
  try { await S.db.supplierRuleSet(supplier, payType); toast(msg); S.bpr = null; render(); }
  catch (e) { toast(e.message || String(e)); }
}
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("#bprAdd,[data-bprdel]"); if (!el) return;
  if (el.id === "bprAdd") { const sup = ($("#bprSup").value || "").trim(); if (!sup) return toast("Isi nama supplier."); return bprSave(sup, $("#bprPt").value, "Aturan " + sup + " tersimpan."); }
  if (!el.classList.contains("arm")) { el.classList.add("arm"); el.textContent = "Klik lagi"; return; }
  bprSave(el.dataset.bprdel, "", "Aturan dihapus.");
});
document.addEventListener("change", e => { const el = e.target; if (el.dataset && el.dataset.bprpt !== undefined) bprSave(el.dataset.bprpt, el.value, "Aturan tersimpan."); });

/* --- sesi login: auto logout 15 menit, pengecualian per username --- */
function setSesi() {
  if (!S.idleEx) { S.idleEx = { loading: true, list: [] }; S.db.settingGet("idle_exempt").then(v => { S.idleEx = { list: String(v || "").split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean) }; render(); }).catch(() => { S.idleEx = { list: [] }; render(); }); }
  const ex = new Set(S.idleEx.list || []), q = (S.sesQ || "").toLowerCase();
  const all = (S.users || []).slice().sort((a, b) => (a.username || "").localeCompare(b.username || ""));
  const users = all.filter(u => !q || [u.username, u.name, roleName(u.role), u.branch].join(" ").toLowerCase().includes(q) || (q === "dikecualikan" && ex.has(String(u.username).toLowerCase())));
  return `<section class="panel"><header><h2>Sesi login</h2><span class="hint" hidden>Akun otomatis keluar setelah 15 menit tanpa aktivitas (peringatan muncul 2 menit sebelumnya). Mode TV tidak ikut keluar.</span>
      ${isAdmin() ? '<button class="btn pri" id="sesSave">Simpan</button>' : ""}</header>
    ${S.idleEx.loading ? '<div class="empty">Memuat…</div>' : `<div class="body"><p class="hint" style="margin-top:0">Centang username yang <b>tidak</b> ikut auto logout (mis. akun layar TV kantor). Berlaku saat akun itu login berikutnya. ${ex.size} dari ${all.length} akun dikecualikan.</p>
      <div class="row" style="gap:8px;margin-bottom:10px"><input type="search" id="sesQ" value="${esc(S.sesQ || "")}" placeholder="Cari username, nama, role, branch" style="min-width:260px">
        <button class="btn sm" id="sesOnly">Tampilkan yang dikecualikan</button><button class="btn sm" id="sesReset">Reset filter</button><span class="muted">${users.length} akun ditampilkan</span></div>
      <div class="ses-grid" style="grid-template-rows:repeat(${Math.max(1, Math.min(25, users.length))}, auto)">${users.map(u => `<label class="row" style="gap:8px;font-weight:500"><input type="checkbox" data-sesu="${esc(u.username)}" ${ex.has(String(u.username).toLowerCase()) ? "checked" : ""} ${isAdmin() ? "" : "disabled"}> <span><b>${esc(u.username)}</b> <span class="muted">${esc(u.name || "")} · ${esc(roleName(u.role))}</span></span></label>`).join("")}</div></div>`}
  </section>`;
}
document.addEventListener("input", e => { if (e.target.id !== "sesQ") return; S.sesQ = e.target.value; clearTimeout(S.sesQT);
  S.sesQT = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $("#sesQ"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 300); });
// centang disimpan sementara supaya tidak hilang saat filter berubah
document.addEventListener("change", e => { const u = e.target.dataset && e.target.dataset.sesu; if (!u || !S.idleEx) return; const l = new Set(S.idleEx.list || []); if (e.target.checked) l.add(u.toLowerCase()); else l.delete(u.toLowerCase()); S.idleEx.list = [...l]; });
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#sesReset,#sesOnly"); if (!b) return; S.sesQ = b.id === "sesOnly" ? "dikecualikan" : ""; render(); });
document.addEventListener("click", async e => { const b = e.target.closest && e.target.closest("#sesSave"); if (!b) return;
  const list = [...(S.idleEx.list || [])];
  b.disabled = true; try { await S.db.settingSet("idle_exempt", list.join(",")); S.idleEx = { list }; toast(list.length ? list.length + " username dikecualikan dari auto logout." : "Semua akun ikut auto logout."); } catch (er) { toast(er.message || String(er)); } b.disabled = false; });

/* --- vendor (koleksi contacts, jenis Supplier) --- */
const vendorList = () => S.contacts.filter(c => c.kind !== "Pelanggan").sort((a, b) => a.name.localeCompare(b.name));
function setVendor() {
  const list = vendorList(), have = new Set(list.map(c => normKey(c.name)));
  const missing = S.master.vendors.filter(v => !have.has(normKey(v)));
  const pg = paged("vendor", list);
  return `${missing.length ? `<div class="banner">${missing.length} vendor di Master Item belum ada di Master Vendor. <button class="btn sm" id="vImport">Tambahkan semua</button></div>` : ""}
  <section class="panel"><header><h2>Master vendor</h2><button class="btn pri" data-vedit="">+ Vendor baru</button></header>
    ${list.length ? `<div class="tw"><table><thead><tr><th>Nama vendor</th><th>Telepon/WA</th><th>Catatan</th><th class="n">PO</th><th></th></tr></thead><tbody>${pg.rows.map(c => `
      <tr><td><b>${esc(c.name)}</b></td><td>${esc(c.phone || "")}</td><td class="muted">${esc(c.note || "")}</td><td class="n">${S.txns.filter(t => t.contactId === c.id).length}</td>
      <td class="n"><button class="btn sm" data-vedit="${esc(c.id)}">Ubah</button></td></tr>`).join("")}</tbody></table></div>${pg.pager}` : '<div class="empty">Belum ada vendor.</div>'}</section>`;
}
function openVendorForm(id) {
  const c = id ? S.contacts.find(x => x.id === id) : { name: "", phone: "", note: "" };
  const used = id ? S.txns.some(t => t.contactId === id) : false;
  openModal(id ? "Ubah vendor" : "Vendor baru", `<div class="fgrid">
    ${fld("Nama vendor", `<input id="v_name" value="${esc(c.name)}">`)}
    ${fld("Telepon/WA", `<input id="v_phone" value="${esc(c.phone || "")}" inputmode="tel">`)}
    ${fld("Catatan", `<input id="v_note" value="${esc(c.note || "")}" placeholder="Alamat, termin, rekening">`, true)}
  </div>${used ? '<p class="hint keep">Vendor ini sudah dipakai di PO, jadi tidak bisa dihapus.</p>' : ""}
  ${foot(id && !used ? `<button class="btn danger" id="vDel" data-id="${esc(id)}">Hapus</button>` : "", "vSave", `data-id="${esc(id || "")}"`)}`);
}
async function saveVendor(btn) {
  const id = btn.dataset.id, name = $("#v_name").value.trim();
  if (!name) return err("Isi nama vendor.");
  if (S.contacts.some(c => c.id !== id && normKey(c.name) === normKey(name))) return err("Nama vendor sudah ada.");
  const prev = id ? S.contacts.find(c => c.id === id) : null;
  btn.disabled = true;
  try { const ref = id ? S.db.doc("contacts/" + id) : S.db.collection("contacts").doc(); await ref.set({ name, kind: prev && prev.kind === "Pelanggan & Supplier" ? prev.kind : "Supplier", phone: $("#v_phone").value.trim(), note: $("#v_note").value.trim() }); closeModal(); toast("Vendor tersimpan."); }
  catch (e) { btn.disabled = false; err(fsErr(e)); }
}
async function deleteVendor(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  try { await S.db.doc("contacts/" + btn.dataset.id).delete(); closeModal(); toast("Vendor dihapus."); } catch (e) { err(fsErr(e)); }
}
async function importVendors(btn) {
  const have = new Set(vendorList().map(c => normKey(c.name)));
  const missing = S.master.vendors.filter(v => !have.has(normKey(v)));
  btn.disabled = true;
  try {
    for (let i = 0; i < missing.length; i += 400) {
      const batch = S.db.batch();
      missing.slice(i, i + 400).forEach(name => batch.set(S.db.collection("contacts").doc(), { name, kind: "Supplier", phone: "", note: "Dari master item" }));
      await batch.commit();
    }
    toast(missing.length + " vendor ditambahkan.");
  } catch (e) { btn.disabled = false; toast(fsErr(e)); }
}

/* --- item (master/vendor_N, sama dengan sheet Final Draft Vendor) --- */
function setItem() {
  const m = S.master.meta;
  return `<section class="panel"><header><h2>Master item</h2><span class="hint">${m ? fmt(S.master.rows.length) + " baris · " + fmt(Object.keys(S.master.byKey).length) + " item · sumber " + esc(m.source || "") : "Belum ada data"}</span>
      <button class="btn" id="syncBtn">Ambil ulang dari Google Sheet</button><button class="btn pri" data-iedit="">+ Item baru</button></header>
    <div class="body row"><label for="miQ" class="muted">Cari</label><input id="miQ" type="search" value="${esc(S.miQ)}" placeholder="Kategori, SKU, item, vendor" style="flex:1;max-width:340px"><span id="syncMsg" class="hint" role="status"></span></div>
    <div id="miTbl"></div></section>
    <p class="hint">Satu baris = satu item dari satu vendor dengan harganya. Item yang sama dari vendor berbeda ditulis di baris terpisah. "Ambil ulang dari Google Sheet" menimpa seluruh master item dengan isi sheet Final Draft Vendor.</p>`;
}
function renderItemTable() {
  const el = $("#miTbl"); if (!el) return;
  const q = normKey(S.miQ);
  const all = S.master.rows.map((r, i) => ({ r, i })).filter(({ r }) => !q || normKey(r.join(" ")).includes(q));
  const pg = paged("item", all), show = pg.rows;
  el.innerHTML = show.length ? `<div class="tw"><table><thead><tr><th>Kategori</th><th>SKU</th><th>Item name</th><th>Vendor</th><th class="n">Harga</th><th>UOM</th><th></th></tr></thead><tbody>${show.map(({ r, i }) => `
    <tr><td>${esc(r[0])}</td><td class="muted">${esc(r[1])}</td><td><b>${esc(r[2])}</b></td><td>${esc(r[3])}</td><td class="n">${fmt(r[4])}</td><td>${esc(r[5])}</td><td class="n"><button class="btn sm" data-iedit="${i}">Ubah</button></td></tr>`).join("")}</tbody></table></div>
    ${pg.pager}` : '<div class="empty">Tidak ada item yang cocok.</div>';
}
function openItemForm(idx) {
  const r = idx === "" ? ["", "", "", "", "", ""] : S.master.rows[+idx];
  const vendors = [...new Set([...S.master.vendors, ...vendorList().map(c => c.name)])].sort((a, b) => a.localeCompare(b));
  openModal(idx === "" ? "Item baru" : "Ubah item", `<datalist id="miCats">${S.master.cats.map(c => `<option value="${esc(c)}">`).join("")}</datalist><datalist id="miVendors">${vendors.map(v => `<option value="${esc(v)}">`).join("")}</datalist>
    <div class="fgrid">
    ${fld("Kategori", `<input id="i_cat" list="miCats" value="${esc(r[0])}" autocomplete="off">`)}
    ${fld("Kode SKU", `<input id="i_sku" value="${esc(r[1])}">`)}
    ${fld("Item name", `<input id="i_name" value="${esc(r[2])}">`)}
    ${fld("Vendor", `<input id="i_vendor" list="miVendors" value="${esc(r[3])}" autocomplete="off">`)}
    ${fld("Harga per UOM (Rp)", `<input id="i_price" type="number" min="0" step="1" value="${esc(r[4])}">`)}
    ${fld("UOM", `<input id="i_uom" value="${esc(r[5])}" placeholder="KG, PACK, L">`)}
  </div>${foot(idx !== "" ? `<button class="btn danger" id="iDel" data-idx="${idx}">Hapus</button>` : "", "iSave", `data-idx="${idx}"`)}`);
}
async function saveMasterRows(rows, source) {
  if (S.db.replaceItems) return S.db.replaceItems(rows, source);
  const CH = 700, chunks = Math.max(1, Math.ceil(rows.length / CH)), prev = (S.master.meta && S.master.meta.chunks) || 0;
  const batch = S.db.batch();
  for (let i = 0; i < chunks; i++) batch.set(S.db.doc("master/vendor_" + i), { rows: rows.slice(i * CH, (i + 1) * CH).map(r => ({ c: r[0], s: r[1], n: r[2], v: r[3], p: num(r[4]), u: r[5] })) });
  for (let i = chunks; i < prev; i++) batch.delete(S.db.doc("master/vendor_" + i));
  batch.set(S.db.doc("master/meta"), { chunks, count: rows.length, syncedAt: new Date().toISOString(), source });
  await batch.commit();
}
async function saveItem(btn) {
  const idx = btn.dataset.idx;
  const row = [$("#i_cat").value.trim(), $("#i_sku").value.trim(), $("#i_name").value.trim(), $("#i_vendor").value.trim(), round(num($("#i_price").value)), $("#i_uom").value.trim().toUpperCase()];
  if (!row[0]) return err("Isi kategori.");
  if (!row[2]) return err("Isi item name.");
  const rows = S.master.rows.map(r => [...r]);
  if (rows.some((r, i) => String(i) !== idx && normKey(r[2]) === normKey(row[2]) && normKey(r[3]) === normKey(row[3]) && normKey(r[5]) === normKey(row[5]))) return err("Item dengan vendor dan UOM yang sama sudah ada.");
  if (idx === "") rows.push(row); else rows[+idx] = row;
  btn.disabled = true;
  try { await saveMasterRows(rows, "Diubah di Setting › Master Item"); closeModal(); toast("Item " + row[2] + " tersimpan."); }
  catch (e) { btn.disabled = false; err(fsErr(e)); }
}
async function deleteItem(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  const rows = S.master.rows.filter((_, i) => i !== +btn.dataset.idx);
  try { await saveMasterRows(rows, "Diubah di Setting › Master Item"); closeModal(); toast("Item dihapus."); } catch (e) { err(fsErr(e)); }
}

/* --- role --- */
function setRole() {
  const all = Object.keys(S.roles).sort((a, b) => (a === ADMIN_ROLE ? -1 : b === ADMIN_ROLE ? 1 : roleName(a).localeCompare(roleName(b))));
  const pg = paged("role", all), ids = pg.rows;
  return `<section class="panel"><header><h2>Master role</h2><button class="btn pri" data-redit="">+ Role baru</button></header>
    <div class="tw"><table><thead><tr><th>Role</th><th>ID</th><th>Keterangan</th><th class="n">Akun</th><th></th></tr></thead><tbody>${ids.map(id => `
      <tr><td><b>${esc(roleName(id))}</b>${S.roles[id].system ? ' <span class="pill type">Bawaan</span>' : ""}</td><td class="muted">${esc(id)}</td><td>${esc(S.roles[id].desc || "")}</td><td class="n">${S.users.filter(u => u.role === id).length}</td>
      <td class="n">${id === ADMIN_ROLE ? '<span class="muted">Terkunci</span>' : `<button class="btn sm" data-redit="${esc(id)}">Ubah</button>`}</td></tr>`).join("")}</tbody></table></div>${pg.pager}</section>
    <p class="hint">Hak tiap role diatur di tab Akses per Role. Role yang masih dipakai akun tidak bisa dihapus.</p>`;
}
function openRoleForm(id) {
  const r = id ? S.roles[id] : { name: "", desc: "" };
  const used = id ? S.users.filter(u => u.role === id).length : 0;
  openModal(id ? "Ubah role" : "Role baru", `<div class="fgrid">
    ${fld("Nama role", `<input id="r_name" value="${esc(r.name)}" placeholder="Misal Kepala Dapur">`)}
    ${fld("Keterangan", `<input id="r_desc" value="${esc(r.desc || "")}">`, true)}
  </div>${!id ? '<p class="hint keep">Role baru dibuat tanpa akses. Atur aksesnya di tab Akses per Role.</p>' : used ? `<p class="hint keep">Dipakai ${used} akun, jadi tidak bisa dihapus.</p>` : ""}
  ${foot(id && !used && !r.system ? `<button class="btn danger" id="rDel" data-id="${esc(id)}">Hapus</button>` : "", "rSave", `data-id="${esc(id || "")}"`)}`);
}
async function saveRole(btn) {
  const id = btn.dataset.id || slug($("#r_name").value).replace(/-/g, "_"), name = $("#r_name").value.trim();
  if (!name) return err("Isi nama role.");
  if (!btn.dataset.id && S.roles[id]) return err("Role dengan nama ini sudah ada.");
  if (id === ADMIN_ROLE) return err("Nama ini dipakai role bawaan.");
  const prev = S.roles[id] || {};
  btn.disabled = true;
  try { await S.db.doc("roles/" + id).set({ name, desc: $("#r_desc").value.trim(), system: !!prev.system, perms: prev.perms || Object.fromEntries(MENUS.map(m => [m.key, "none"])) }); closeModal(); toast("Role " + name + " tersimpan."); }
  catch (e) { btn.disabled = false; err(fsErr(e)); }
}
async function deleteRole(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  try { await S.db.doc("roles/" + btn.dataset.id).delete(); closeModal(); toast("Role dihapus."); } catch (e) { err(fsErr(e)); }
}

/* --- akses per role (matriks) --- */
function setAkses() {
  const ids = Object.keys(S.roles).filter(id => id !== ADMIN_ROLE).sort((a, b) => roleName(a).localeCompare(roleName(b)));
  if (!S.accDraft) { S.accDraft = Object.fromEntries(ids.map(id => [id, { ...(S.roles[id].perms || {}) }])); S.repDraft = Object.fromEntries(ids.map(id => [id, [...(S.roles[id].reports || [])]])); }
  const d = S.accDraft, rd = S.repDraft, sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const dirty = ids.some(id => MENUS.some(m => (d[id]?.[m.key] || "none") !== (S.roles[id].perms?.[m.key] || "none")) || !sameSet(rd[id] || [], S.roles[id].reports || []));
  return `<section class="panel"><header><h2>Akses menu per role</h2><span class="hint">${dirty ? "Ada perubahan yang belum disimpan." : "Tersimpan."}</span>
      <button class="btn" id="accReset" ${dirty ? "" : "disabled"}>Batalkan</button><button class="btn pri" id="accSave" ${dirty ? "" : "disabled"}>Simpan akses</button></header>
    <div class="tw"><table><thead><tr><th>Menu</th><th>Administrator</th>${ids.map(id => `<th>${esc(roleName(id))}</th>`).join("")}</tr></thead><tbody>
      ${MENUS.map((m, i) => `${m.group && m.group !== (MENUS[i - 1] || {}).group ? `<tr class="sec"><td colspan="${ids.length + 2}"><b>${esc(m.group)}</b></td></tr>` : ""}<tr><td style="padding-left:${m.group ? 24 : 12}px">${m.group ? esc(m.label) : "<b>" + esc(m.label) + "</b>"}</td><td class="muted">Editor</td>${ids.map(id => `<td><select data-acc="${esc(id)}|${m.key}">${m.levels.map(l => `<option value="${l}" ${(d[id]?.[m.key] || "none") === l ? "selected" : ""}>${LEVEL_LABEL[l]}</option>`).join("")}</select></td>`).join("")}</tr>`).join("")}
      <tr class="sec"><td colspan="${ids.length + 2}"><b>Administrator</b></td></tr>
      <tr><td style="padding-left:24px">Laporan</td><td class="muted">Semua</td>${ids.map(id => `<td class="muted">${(rd[id] || []).length ? "Sesuai akses laporan" : "None"}</td>`).join("")}</tr>
      <tr><td style="padding-left:24px">Users</td><td class="muted">Editor</td>${ids.map(() => '<td class="muted">None</td>').join("")}</tr>
      <tr><td style="padding-left:24px">Settings</td><td class="muted">Editor</td>${ids.map(() => '<td class="muted">None</td>').join("")}</tr>
    </tbody></table></div>
    <header style="border-top:1px solid var(--line)"><h2>Akses laporan</h2><span class="hint" hidden>Centang menu laporan yang boleh ditarik. Menu Laporan tampil bila ada minimal satu yang dicentang.</span></header>
    <div class="tw"><table><thead><tr><th>Menu</th><th>Sub menu</th><th>Administrator</th>${ids.map(id => `<th>${esc(roleName(id))}</th>`).join("")}</tr></thead><tbody>
      ${REPORT_KEYS.map(([k, menu, sub], i) => `<tr><td>${menu !== (REPORT_KEYS[i - 1] || [])[1] ? "<b>" + esc(menu) + "</b>" : ""}</td><td>${esc(sub)}</td><td><input type="checkbox" checked disabled aria-label="Administrator ${esc(menu + " " + sub)}"></td>${ids.map(id => `<td><input type="checkbox" data-racc="${esc(id)}|${k}" ${(rd[id] || []).includes(k) ? "checked" : ""} aria-label="${esc(roleName(id) + " " + menu + " " + sub)}"></td>`).join("")}</tr>`).join("")}
    </tbody></table></div></section>
    <p class="hint"><b>None</b>: menu tidak tampil. <b>Viewer</b>: menu tampil, hanya bisa melihat. <b>Editor</b>: bisa mencatat. Untuk Purchase, Editor boleh membuat dan menghapus PO; untuk Payment, boleh membayar PO; untuk Update Stock, boleh mengisi stok Bulk Order; Akses laporan diatur per menu dan sub menu di tabel Akses laporan. Hak Regular Order dan Bulk Order diatur terpisah. Menu Users dan Settings hanya untuk Administrator. Batasan branch diatur per akun di menu Users.</p>`;
}
async function saveAkses(btn) {
  btn.disabled = true;
  try {
    const batch = S.db.batch();
    for (const [id, perms] of Object.entries(S.accDraft)) if (S.roles[id]) batch.update(S.db.doc("roles/" + id), { perms, reports: (S.repDraft || {})[id] || S.roles[id].reports || [] });
    await batch.commit(); S.accDraft = null; toast("Akses per role tersimpan."); render();
  } catch (e) { btn.disabled = false; toast(fsErr(e)); }
}

/* ---------- events ---------- */
document.addEventListener("click", e => {
  const pgEl = e.target.closest("[data-pg]");
  if (pgEl) { const [k, n] = pgEl.dataset.pg.split("|"); S.pg[k] = +n; if (k === "item") renderItemTable(); else { const y = window.scrollY; render(); window.scrollTo(0, y); } return; }
  const el = e.target.closest("[data-uedit],[data-settab],[data-bedit],[data-vedit],[data-iedit],[data-redit],#uSave,#uDel,#bSave,#bDel,#vSave,#vDel,#vImport,#iSave,#iDel,#rSave,#rDel,#accSave,#accReset");
  if (!el) return;
  if (!isAdmin()) return toast("Hanya administrator.");
  if (el.dataset.uedit !== undefined) return openUserForm(el.dataset.uedit);
  if (el.dataset.settab) { S.setTab = el.dataset.settab; S.accDraft = null; return render(); }
  if (el.dataset.bedit !== undefined) return openBranchForm(el.dataset.bedit);
  if (el.dataset.vedit !== undefined) return openVendorForm(el.dataset.vedit);
  if (el.dataset.iedit !== undefined) return openItemForm(el.dataset.iedit);
  if (el.dataset.redit !== undefined) return openRoleForm(el.dataset.redit);
  switch (el.id) {
    case "uSave": return saveUser(el);
    case "uDel": return deleteUser(el);
    case "bSave": return saveBranchDoc(el);
    case "bDel": return deleteBranchDoc(el);
    case "vSave": return saveVendor(el);
    case "vDel": return deleteVendor(el);
    case "vImport": return importVendors(el);
    case "iSave": return saveItem(el);
    case "iDel": return deleteItem(el);
    case "rSave": return saveRole(el);
    case "rDel": return deleteRole(el);
    case "accSave": return saveAkses(el);
    case "accReset": S.accDraft = null; return render();
  }
});
document.addEventListener("input", e => {
  if (/^(u|b|v|i|r)_/.test(e.target.id || "")) { const fe = $("#fErr"); if (fe) fe.textContent = ""; }
  if (e.target.id === "uQ") { S.uQ = e.target.value; S.pg.akun = 1; const pos = e.target.selectionStart; render(); const n = $("#uQ"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
  if (e.target.id === "miQ") { S.miQ = e.target.value; S.pg.item = 1; renderItemTable(); }
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.id === "u_role") return userHint();
  if (el.dataset.acc) { const [id, m] = el.dataset.acc.split("|"); S.accDraft[id][m] = el.value; const y = window.scrollY; render(); window.scrollTo(0, y); }
  if (el.dataset.racc) { const [id, k] = el.dataset.racc.split("|"); const l = S.repDraft[id] || (S.repDraft[id] = []); if (el.checked) { if (!l.includes(k)) l.push(k); } else l.splice(l.indexOf(k), 1); const y = window.scrollY; render(); window.scrollTo(0, y); }
});

/* =================== Setting › Rekening Supplier =================== */
// dipakai Finance saat approve pembayaran (pilih rekening). Kelola: admin / role yang bisa edit Payment.
const canBank = () => isAdmin() || canEditType("billpay", "single") || canEditType("billpay", "bulk");
function bankState() { return S.bk || (S.bk = { q: "", st: "aktif" }); }
function setBankTab() {
  banksLoad();
  const st = bankState(), q = st.q.toLowerCase();
  const list = (S.banks || []).filter(b => (st.st === "semua" || (st.st === "aktif") === !!b.active)
    && (!q || [b.kode, b.kategori, b.supplier, b.account_name, b.account_no, b.bank].join(" ").toLowerCase().includes(q)));
  const pg = paged("bank", list), ed = canBank();
  const o = (v, l) => `<option value="${v}" ${st.st === v ? "selected" : ""}>${l}</option>`;
  return bankMissingPanel(ed) + `<section class="panel"><header><h2>Rekening supplier</h2><span class="hint">${S.banks ? fmt(S.banks.filter(b => b.active).length) + " aktif dari " + fmt(S.banks.length) + " rekening" : "memuat…"} · dipilih Finance saat approve pembayaran</span>
      ${ed ? `<button class="btn" id="bkImport">Import CSV</button><input type="file" id="bkFile" accept=".csv,text/csv" hidden>` : ""}<button class="btn" id="bkExport">Download CSV</button>${ed ? '<button class="btn pri" data-bkedit="">+ Rekening baru</button>' : ""}</header>
    <div class="body row" style="gap:12px;flex-wrap:wrap"><span class="row" style="gap:6px;flex:1"><label for="bkQ" class="muted">Cari</label><input type="search" id="bkQ" value="${esc(st.q)}" placeholder="Supplier, nama / no rekening, kode" style="flex:1;min-width:200px"></span>
      <span class="row" style="gap:6px"><label for="bkSt" class="muted">Status</label><select id="bkSt">${o("aktif", "Aktif")}${o("nonaktif", "Tidak aktif")}${o("semua", "Semua")}</select></span></div>
    ${list.length ? `<div class="tw"><table><thead><tr><th>Kode</th><th>Kategori</th><th>Supplier</th><th>Nama rekening</th><th>No rekening</th><th>Bank</th><th>Status</th><th></th></tr></thead><tbody>${pg.rows.map(b => `
      <tr><td>${esc(b.kode)}</td><td class="muted">${esc(b.kategori)}</td><td><b>${esc(b.supplier)}</b></td><td>${esc(b.account_name)}</td><td style="white-space:nowrap">${esc(b.account_no)}</td><td>${esc(b.bank)}</td>
      <td>${b.active ? '<span class="pill ok">Aktif</span>' : '<span class="pill late">Tidak aktif</span>'}</td><td class="n">${ed ? `<button class="btn sm" data-bkedit="${b.id}">Ubah</button>` : ""}</td></tr>`).join("")}</tbody></table></div>${pg.pager}`
      : `<div class="empty">${S.banks ? "Tidak ada rekening yang cocok." : "Memuat…"}</div>`}
    <p class="hint" style="padding:0 18px 14px">Format CSV (baris judul): Kode, Kategori, Nama Supplier, Nama Rekening, Nomor Rekening, Bank, Status. Status diisi Aktif / Tidak Aktif. Rekening yang sama (supplier + nomor) akan diperbarui, bukan ditambah dobel.</p></section>`;
}
function openBankForm(id) {
  const b = id ? (S.banks || []).find(x => String(x.id) === String(id)) : { kode: "", kategori: "", supplier: "", account_name: "", account_no: "", bank: "", active: true };
  if (!b) return;
  openModal(id ? "Ubah rekening supplier" : "Rekening supplier baru", `<div class="fgrid">
    ${fld("Nama supplier *", `<input id="bk_sup" value="${esc(b.supplier)}">`)}
    ${fld("Kategori", `<input id="bk_kat" value="${esc(b.kategori)}" placeholder="mis. Sayur Bahan baku">`)}
    ${fld("Nama rekening", `<input id="bk_an" value="${esc(b.account_name)}">`)}
    ${fld("Nomor rekening *", `<input id="bk_no" value="${esc(b.account_no)}" inputmode="numeric">`)}
    ${fld("Bank", `<input id="bk_bank" value="${esc(b.bank)}" placeholder="mis. BCA">`)}
    ${fld("Kode", `<input id="bk_kode" value="${esc(b.kode)}">`)}
    ${fld("Status", `<label class="row" style="gap:6px"><input type="checkbox" id="bk_act" ${b.active ? "checked" : ""}> Aktif</label>`)}
  </div>${foot(id ? `<button class="btn danger" id="bkDel" data-id="${esc(id)}">Hapus</button>` : "", "bkSave", `data-id="${esc(id || "")}"`)}`);
}
async function saveBank(btn) {
  const row = { id: btn.dataset.id || null, supplier: $("#bk_sup").value.trim(), kategori: $("#bk_kat").value.trim(), account_name: $("#bk_an").value.trim(),
    account_no: $("#bk_no").value.trim(), bank: $("#bk_bank").value.trim(), kode: $("#bk_kode").value.trim(), active: $("#bk_act").checked };
  if (!row.supplier) return err("Isi nama supplier.");
  if (!row.account_no) return err("Isi nomor rekening.");
  btn.disabled = true;
  try { await S.db.bankSave([row]); closeModal(); toast("Rekening tersimpan."); banksLoad(true); }
  catch (e) { btn.disabled = false; err(e.message || writeMsg(e)); }
}
async function deleteBank(btn) {
  if (!btn.classList.contains("arm")) { btn.classList.add("arm"); btn.textContent = "Klik lagi untuk menghapus"; return; }
  try { await S.db.bankDelete(Number(btn.dataset.id)); closeModal(); toast("Rekening dihapus (dinonaktifkan bila sudah pernah dipakai)."); banksLoad(true); }
  catch (e) { err(e.message || writeMsg(e)); }
}
// CSV sederhana: dukung koma / titik koma, tanda kutip, baris judul di mana pun (baris yang memuat kolom "Nomor Rekening")
function parseCsv(text) {
  const firstLine = text.split(/\r?\n/).find(l => /(nomer|nomor|no\.?) ?rekening/i.test(l)) || text.split(/\r?\n/)[0] || "";
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ""));
}
function bankRowsFromCsv(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, "")), hi = rows.findIndex(r => r.some(c => /^\s*(nomer|nomor|no\.?) ?rekening\s*$/i.test(c)));
  if (hi < 0) throw new Error("Baris judul tidak ditemukan (harus ada kolom Nomor Rekening).");
  const H = rows[hi].map(c => String(c).trim().toLowerCase()), col = re => H.findIndex(h => re.test(h));
  const cSup = col(/^nama supplier$/) >= 0 ? col(/^nama supplier$/) : col(/^supplier$/), cKat = col(/^nama supplier$/) >= 0 ? col(/^(supplier|kategori)$/) : col(/^kategori$/);
  const cNo = col(/^(nomer|nomor|no\.?) ?rekening$/), cAn = col(/^nama rekening$/), cBank = col(/^bank$/), cSt = col(/^status/), cKode = col(/^kode$/);
  if (cSup < 0 || cNo < 0) throw new Error("Kolom Nama Supplier dan Nomor Rekening wajib ada.");
  const v = (r, c) => c >= 0 ? String(r[c] ?? "").trim() : "";
  const sci = rows.slice(hi + 1).filter(r => /^\d+([.,]\d+)?E\+?\d+$/i.test(v(r, cNo))).map(r => v(r, cSup));
  if (sci.length) throw new Error("Nomor rekening terbaca format angka Excel (mis. 1,21E+12) untuk: " + sci.slice(0, 5).join(", ") + (sci.length > 5 ? " dll" : "") + ". Ubah kolom Nomor Rekening ke format Text, ketik ulang nomornya, lalu simpan CSV lagi.");
  return rows.slice(hi + 1).map(r => ({ supplier: v(r, cSup), kategori: v(r, cKat), account_name: v(r, cAn), account_no: v(r, cNo).replace(/[^0-9A-Za-z]/g, ""), bank: v(r, cBank), kode: v(r, cKode),
    active: cSt < 0 ? true : !/tidak|non/i.test(v(r, cSt)) })).filter(r => r.supplier && r.account_no);
}
async function importBankCsv(file) {
  let rows;
  try { rows = bankRowsFromCsv(await file.text()); } catch (e) { return toast(e.message); }
  if (!rows.length) return toast("Tidak ada baris rekening yang valid di file.");
  openModal("Import rekening supplier", `<p>${fmt(rows.length)} rekening siap di-import dari <b>${esc(file.name)}</b>. Rekening yang sudah ada (supplier + nomor sama) akan diperbarui.</p>
    <div class="tw" style="max-height:260px"><table><thead><tr><th>Supplier</th><th>Nama rekening</th><th>No rekening</th><th>Status</th></tr></thead><tbody>${rows.slice(0, 50).map(r => `<tr><td>${esc(r.supplier)}</td><td>${esc(r.account_name)}</td><td>${esc(r.account_no)}</td><td>${r.active ? "Aktif" : "Tidak aktif"}</td></tr>`).join("")}</tbody></table></div>
    ${rows.length > 50 ? `<p class="hint keep">…dan ${fmt(rows.length - 50)} baris lagi.</p>` : ""}${foot("", "bkImportGo", "")}`);
  S.bkImport = rows;
}
async function importBankGo(btn) {
  const rows = S.bkImport || []; btn.disabled = true; let n = 0;
  try { for (let i = 0; i < rows.length; i += 200) { n += await S.db.bankSave(rows.slice(i, i + 200)) || 0; btn.textContent = "Mengimport… " + Math.min(i + 200, rows.length) + "/" + rows.length; }
    closeModal(); toast(fmt(rows.length) + " rekening di-import."); S.bkImport = null; banksLoad(true); }
  catch (e) { btn.disabled = false; btn.textContent = "Simpan"; err(e.message || writeMsg(e)); }
}
function exportBankCsv() {
  const q = c => '"' + String(c ?? "").replace(/"/g, '""') + '"';
  const lines = [["Kode", "Kategori", "Nama Supplier", "Nama Rekening", "Nomor Rekening", "Bank", "Status"].map(q).join(",")]
    .concat((S.banks || []).map(b => [b.kode, b.kategori, b.supplier, b.account_name, "'" + b.account_no, b.bank, b.active ? "Aktif" : "Tidak Aktif"].map(q).join(",")));
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv" })); a.download = "rekening_supplier.csv";
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-bkedit],#bkSave,#bkDel,#bkImport,#bkExport,#bkImportGo"); if (!el) return;
  if (el.dataset.bkedit !== undefined) return openBankForm(el.dataset.bkedit);
  if (el.id === "bkSave") return saveBank(el);
  if (el.id === "bkDel") return deleteBank(el);
  if (el.id === "bkImport") return $("#bkFile") && $("#bkFile").click();
  if (el.id === "bkExport") return exportBankCsv();
  if (el.id === "bkImportGo") return importBankGo(el);
});
document.addEventListener("change", e => {
  if (e.target.id === "bkFile" && e.target.files[0]) { importBankCsv(e.target.files[0]); e.target.value = ""; }
  if (e.target.id === "bkSt") { bankState().st = e.target.value; render(); }
});
document.addEventListener("input", e => {
  if (e.target.id !== "bkQ") return; bankState().q = e.target.value; clearTimeout(S.bkT);
  S.bkT = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $("#bkQ"); if (n) { n.focus(); if (pos != null) n.setSelectionRange(pos, pos); } }, 300);
});

// supplier yang ada di data PO/GR (180 hari terakhir) tetapi belum punya rekening aktif: bisa langsung diisi di sini
function bankMissingPanel(ed) {
  if (S.supNames === undefined && S.db && S.db.supplierNames) { S.supNames = null; S.db.supplierNames().then(r => { S.supNames = r; render(); }).catch(() => { S.supNames = []; render(); }); }
  if (!S.supNames || !S.banks) return `<section class="panel"><header><h2>Supplier belum punya rekening</h2><span class="hint">memuat…</span></header></section>`;
  const act = S.banks.filter(b => b.active), miss = S.supNames.filter(([n]) => !act.some(b => bankMatch(n, b)));
  const st = bankState(), q = (st.mq || "").toLowerCase(), list = miss.filter(([n]) => !q || n.toLowerCase().includes(q)), pg = paged("bankmiss", list), dr = S.bkMiss || (S.bkMiss = {});
  const inp = (n, f, ph, w) => `<input data-bkm="${esc(n)}" data-f="${f}" value="${esc((dr[n] || {})[f] || "")}" placeholder="${ph}" style="width:${w}px"${ed ? "" : " disabled"}>`;
  return `<section class="panel"><header><h2>Supplier belum punya rekening</h2><span class="hint">${fmt(miss.length)} supplier</span>${miss.length ? '<button class="btn" id="bkMissCsv">Download CSV</button>' : ""}${ed ? '<button class="btn" id="bkMissUp">Upload CSV</button>' : ""}</header>
    ${miss.length ? `<div class="body row" style="gap:6px"><label for="bkMq" class="muted">Cari</label><input type="search" id="bkMq" value="${esc(st.mq || "")}" placeholder="Nama supplier" style="flex:1;max-width:320px"></div>
    <div class="tw"><table><thead><tr><th>Supplier</th><th>PO terakhir</th><th>Nama rekening</th><th>No rekening *</th><th>Bank</th><th></th></tr></thead><tbody>${pg.rows.map(([n, c, d]) => `<tr>
      <td><b>${esc(n)}</b><div class="hint">${fmt(c)} baris PO/GR</div></td><td style="white-space:nowrap">${d ? fmtDate(d) : "—"}</td>
      <td>${inp(n, "an", "Nama pemilik", 170)}</td><td>${inp(n, "no", "Nomor rekening", 150)}</td><td>${inp(n, "bank", "mis. BCA", 90)}</td>
      <td class="n">${ed ? `<button class="btn sm pri" data-bkmsave="${esc(n)}">Simpan</button>` : ""}</td></tr>`).join("")}</tbody></table></div>${pg.pager}`
      : '<div class="empty">Semua supplier di data PO/GR sudah punya rekening.</div>'}</section>`;
}
async function bankMissSave(btn) {
  const n = btn.dataset.bkmsave, d = (S.bkMiss || {})[n] || {};
  if (!String(d.no || "").trim()) return toast("Isi nomor rekening " + n + ".");
  btn.disabled = true;
  try { await S.db.bankSave([{ supplier: n, account_name: (d.an || "").trim() || n, account_no: d.no.trim(), bank: (d.bank || "").trim(), active: true }]);
    delete S.bkMiss[n]; toast("Rekening " + n + " tersimpan."); banksLoad(true); }
  catch (e) { btn.disabled = false; toast(e.message || writeMsg(e)); }
}
document.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset && el.dataset.bkm !== undefined) { const m = S.bkMiss || (S.bkMiss = {}); (m[el.dataset.bkm] = m[el.dataset.bkm] || {})[el.dataset.f] = el.value; return; }
  if (el.id === "bkMq") { bankState().mq = el.value; clearTimeout(S.bkT2); S.bkT2 = setTimeout(() => { const pos = el.selectionStart; render(); const x = $("#bkMq"); if (x) { x.focus(); if (pos != null) x.setSelectionRange(pos, pos); } }, 300); }
});
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-bkmsave],#bkMissCsv,#bkMissUp"); if (!b) return;
  if (b.id === "bkMissCsv") return exportBankMissCsv();
  if (b.id === "bkMissUp") return $("#bkFile") && $("#bkFile").click();
  bankMissSave(b);
});
// CSV siap isi: format sama dengan Import CSV; nomor rekening dikosongkan untuk diisi
function exportBankMissCsv() {
  const act = (S.banks || []).filter(b => b.active), miss = (S.supNames || []).filter(([n]) => !act.some(b => bankMatch(n, b)));
  const q = c => '"' + String(c ?? "").replace(/"/g, '""') + '"';
  const lines = [["Kode", "Kategori", "Nama Supplier", "Nama Rekening", "Nomor Rekening", "Bank", "Status"].map(q).join(",")]
    .concat(miss.map(([n]) => ["", "", n, "", "", "", "Aktif"].map(q).join(",")));
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv" })); a.download = "supplier_belum_ada_rekening.csv";
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
