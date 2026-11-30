/* KONFIGURASI HealthyGo – wajib diisi (Langkah 4 di panduan).
 *
 * supabaseUrl: Supabase › Project Settings › Data API (atau tombol "Connect") › Project URL
 * supabaseKey: Supabase › Project Settings › API Keys › Publishable key (diawali sb_publishable_)
 *   Kunci publishable memang boleh terlihat publik; datanya dilindungi aturan akses (RLS) di database.
 *   Project lama yang belum punya publishable key boleh memakai kunci "anon".
 *   JANGAN PERNAH menaruh secret key (sb_secret_...) atau service_role di sini.
 *
 * sheetsProxyUrl: URL Web App Apps Script (Langkah 6), hanya untuk tombol "Ambil ulang dari Google Sheet"
 *   di Setting › Master Item. Kosongkan kalau master item diisi manual.
 */
window.HG_CONFIG = {
  supabaseUrl: "https://cejwlrcztugizfvmmwda.supabase.co",
  supabaseKey: "sb_publishable_gPCweNYiH8hl7uoCTR5StQ__EGdoP_g",
  sheetsProxyUrl: ""
};
