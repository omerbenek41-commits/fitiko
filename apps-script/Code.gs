/**
 * PT-Flow — Google Apps Script backend (Code.gs)
 * ------------------------------------------------------------
 * Tüm veri, bu betiğin bağlı olduğu Google E-Tablosunda tutulur.
 * Ön yüz bu Web App'e  POST (Content-Type: text/plain) ile JSON gönderir:
 *   { action: "coach.dashboard", token: "...", code: "KAYA42", today: "2026-12-06", now: "14:30", data: {...} }
 * Yanıt her zaman: { ok: true, data: ... }  veya  { ok: false, error: "mesaj" }
 *
 * Kurulum: E-Tablo > Uzantılar > Apps Script > bu dosyayı yapıştır > Dağıt > Yeni dağıtım > Web uygulaması
 *   (Çalıştıran: Ben, Erişim: Herkes). Sekmeler ilk istekte otomatik oluşturulur.
 */

const CONFIG = {
  DEFAULT_ADMIN_USER: 'admin', // Varsayılan antrenör girişi: admin / admin123 (Ayarlar → Hesap bilgileri'nden değiştirilebilir)
  DEFAULT_ADMIN_PASSWORD: 'admin123',
  TOKEN_DAYS: 30,            // Antrenör oturumunun geçerlilik süresi
  BOOKING_DAYS: 14,          // Öğrencinin kaç gün ilerisi için randevu alabileceği
  MAX_LOGIN_FAILS: 5,        // Bu kadar hatalı girişten sonra 5 dk kilit
};

const SCHEMA_VERSION = '2';

/** Sekmeler ve sütunlar. Var olan bir sekmede eksik sütunlar sağa eklenir, mevcut veri korunur. */
const SCHEMA = {
  Ogrenciler: ['ID', 'AdSoyad', 'ErisimKodu', 'Hedef', 'BaslangicKilo', 'GuncelKilo', 'KalanDers', 'HedefKalori', 'HedefProtein',
    'HedefKarbonhidrat', 'HedefYag', 'Yas', 'Boy', 'ToplamDers', 'OgunPlani', 'KayitTarihi'],
  AntrenmanProgramlari: ['OgrenciID', 'Gun', 'HareketAdi', 'SetTekrar', 'Not', 'ID', 'Sira', 'Set', 'Tekrar', 'Dinlenme'],
  OgunKayitlari: ['Tarih', 'OgrenciID', 'OgunTipi', 'Aciklama', 'Kalori', 'Protein', 'SuLitre', 'KayitID', 'Zaman', 'Foto'],
  Randevular: ['RandevuID', 'OgrenciID', 'Tarih', 'Saat', 'Durum', 'Not', 'DersDusuldu', 'OlusturmaZamani'],
  GelisimLog: ['Tarih', 'OgrenciID', 'Kilo', 'BelOlcusu', 'EnerjiPuani', 'Not', 'ID', 'UykuPuani', 'GogusOlcusu', 'KolOlcusu', 'KalcaOlcusu'],
  AntrenmanKayitlari: ['Tarih', 'OgrenciID', 'HareketID', 'HareketAdi', 'Tamamlandi', 'Agirlik', 'Zaman'],
  Musaitlik: ['Gun', 'Baslangic', 'Bitis', 'SlotDakika'],
};

const NUMERIC = ['BaslangicKilo', 'GuncelKilo', 'KalanDers', 'HedefKalori', 'HedefProtein', 'HedefKarbonhidrat', 'HedefYag', 'Yas', 'Boy',
  'ToplamDers', 'Sira', 'Set', 'Dinlenme', 'Kalori', 'Protein', 'SuLitre', 'DersDusuldu', 'Kilo', 'BelOlcusu', 'EnerjiPuani', 'UykuPuani',
  'GogusOlcusu', 'KolOlcusu', 'KalcaOlcusu', 'Tamamlandi', 'SlotDakika'];
const DATE_COLS = ['Tarih', 'KayitTarihi'];
const TIME_COLS = ['Saat', 'Baslangic', 'Bitis'];

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const GOALS = ['Kilo Verme', 'Kas Kazanımı', 'Kondisyon'];
const MEALS = ['Kahvaltı', 'Öğle', 'Akşam', 'Ara Öğün'];
const STATUSES = ['Bekliyor', 'Onayli', 'Tamamlandi', 'Iptal'];

/* ============================================================
 * Giriş noktaları
 * ============================================================ */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.payload) {
    try { return handle_(JSON.parse(p.payload)); } catch (err) { return json_({ ok: false, error: 'Geçersiz payload' }); }
  }
  return json_({ ok: true, data: { app: 'PT-Flow', status: 'çalışıyor', time: new Date().toISOString() } });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Geçersiz istek gövdesi' });
  }
  return handle_(req);
}

/** Apps Script düzenleyicisinden elle çalıştırılabilir: sekmeleri oluşturur. */
function setup() {
  ensureSetup_(true);
  try { photoFolder_(); } catch (e) { /* Drive izni verilmediyse fotoğraf yükleme kapalı kalır */ }
  const c = adminCreds_();
  return 'Kurulum tamam. Antrenör kullanıcı adı: ' + c.user + (c.isDefault ? ' / şifre: ' + CONFIG.DEFAULT_ADMIN_PASSWORD : '');
}

/** Şifreni unutursan düzenleyiciden çalıştır: giriş admin / admin123 olur. */
function resetAdminLogin() {
  const p = props_();
  ['ADMIN_USER', 'ADMIN_HASH', 'ADMIN_SALT', 'ADMIN_PIN', 'LOGIN_FAILS', 'LOGIN_LOCK_UNTIL'].forEach((k) => p.deleteProperty(k));
  return 'Antrenör girişi sıfırlandı: ' + CONFIG.DEFAULT_ADMIN_USER + ' / ' + CONFIG.DEFAULT_ADMIN_PASSWORD;
}

/* ============================================================
 * İstek yönlendirme
 * ============================================================ */

let MEMO_ = {};
let PHOTO_ = null; // kilit dışında Drive'a yüklenmiş öğün fotoğrafının adresi (yalnızca sunucu doldurur)
let PSNAP_ = null; // istek boyunca betik özelliklerinin anlık kopyası (her okuma ayrı bir ağ çağrısı olmasın)
let REQ_ = {};

function AppError(msg) { this.userMessage = msg; this.message = msg; }
function fail_(msg) { throw new AppError(msg); }

const ACTIONS = {
  'ping': () => ({ app: 'PT-Flow', time: new Date().toISOString() }),
  'login': login_,
  'coach.dashboard': coachDashboard_,
  'coach.saveStudent': coachSaveStudent_,
  'coach.deleteStudent': coachDeleteStudent_,
  'coach.studentDetail': coachStudentDetail_,
  'coach.details': coachDetails_,
  'coach.saveProgram': coachSaveProgram_,
  'coach.saveNutrition': coachSaveNutrition_,
  'coach.saveAvailability': coachSaveAvailability_,
  'coach.setAppointment': coachSetAppointment_,
  'coach.createAppointment': coachCreateAppointment_,
  'coach.changeCredentials': coachChangeCredentials_,
  'student.dashboard': studentDashboard_,
  'student.addMeal': studentAddMeal_,
  'student.deleteMeal': studentDeleteMeal_,
  'student.water': studentWater_,
  'student.logExercise': studentLogExercise_,
  'student.requestAppointment': studentRequestAppointment_,
  'student.cancelAppointment': studentCancelAppointment_,
  'student.checkin': studentCheckin_,
};
/** Kilit alınmadan önce çalışan hazırlık adımları */
const PRE_LOCK = {
  'student.addMeal': (d, ctx) => {
    mealCheck_(d);
    if (d.Foto) PHOTO_ = savePhoto_(d.Foto, ctx.student);
  },
};
const READ_ONLY = { 'ping': 1, 'coach.dashboard': 1, 'coach.studentDetail': 1, 'coach.details': 1, 'student.dashboard': 1 };

/** Okuma sonuçları CacheService'te 10 dk tutulur; herhangi bir yazma işlemi DATA_VER'i değiştirip önbelleği geçersiz kılar. */
const CACHEABLE = { 'coach.dashboard': 1, 'coach.studentDetail': 1, 'coach.details': 1, 'student.dashboard': 1 };
const NO_BUMP = { 'ping': 1, 'login': 1 };

function handle_(req) {
  MEMO_ = {};
  PHOTO_ = null;
  PSNAP_ = null;
  REQ_ = req || {};
  try {
    const action = String(REQ_.action || '');
    const fn = ACTIONS[action];
    if (!fn) fail_('Bilinmeyen işlem: ' + action);
    ensureSetup_(false);
    const auth = () => {
      if (action.indexOf('coach.') === 0) return requireCoach_(REQ_.token);
      if (action.indexOf('student.') === 0) return requireStudent_(REQ_.code);
      return {};
    };

    if (CACHEABLE[action]) {
      if (action.indexOf('coach.') === 0) auth(); // antrenör jetonu her istekte doğrulanır (ucuz)
      const cache = cache_();
      const key = cache ? cacheKey_(action) : '';
      if (key) {
        // Öğrenci anahtarı erişim kodunu içerir; kayıt yalnızca doğrulanmış bir istekle ve aynı veri sürümünde oluşur
        const hit = cache.get(key);
        if (hit) return text_('{"ok":true,"data":' + hit + '}');
      }
      const str = JSON.stringify(fn(REQ_.data || {}, auth()));
      if (key && str.length < 95000) {
        try { cache.put(key, str, 600); } catch (e) { /* önbellek dolu: önemsiz */ }
      }
      return text_('{"ok":true,"data":' + str + '}');
    }

    const input = REQ_.data || {};
    // Yavaş, kilit gerektirmeyen hazırlık (ör. öğün fotoğrafını Drive'a yüklemek) kilit alınmadan yapılır:
    // birkaç saniyelik yükleme sırasında diğer öğrencilerin ve antrenörün kayıtları beklemez.
    if (PRE_LOCK[action]) PRE_LOCK[action](input, auth());
    const run = () => fn(input, auth());
    const data = READ_ONLY[action] ? run() : withLock_(() => {
      const r = run();
      if (!NO_BUMP[action]) setProp_('DATA_VER', Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      return r;
    });
    return json_({ ok: true, data: data === undefined ? null : data });
  } catch (err) {
    // Kilit dışında yüklenen fotoğraf bir kayda bağlanamadıysa (kilit zaman aşımı, yazma hatası) Drive'da sahipsiz kalmasın
    if (PHOTO_) trashPhoto_(PHOTO_);
    const msg = err && err.userMessage ? err.userMessage : 'Sunucu hatası: ' + (err && err.message ? err.message : String(err));
    return json_({ ok: false, error: msg });
  }
}

function cache_() {
  try { return typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null; } catch (e) { return null; }
}

function cacheKey_(action) {
  const now = now_();
  const parts = [action, prop_('DATA_VER') || '0', today_(), REQ_.code ? String(REQ_.code).toUpperCase() : '', JSON.stringify(REQ_.data || {})];
  // Boş randevu saatleri o anki saate bağlı: 10 dakikalık dilimler
  if (action === 'student.dashboard') parts.push(now.slice(0, 4));
  return 'c_' + sha256_(parts.join('|'));
}

function text_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) {
  if (!PSNAP_) PSNAP_ = props_().getProperties();
  return PSNAP_[k] === undefined ? null : PSNAP_[k];
}
function setProp_(k, v) {
  props_().setProperty(k, String(v));
  if (PSNAP_) PSNAP_[k] = String(v);
}

/** İstemcinin yerel tarihi/saati (sunucu saat dilimi farkından etkilenmemek için) */
function today_() {
  const t = String(REQ_.today || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : new Date().toISOString().slice(0, 10);
}
function now_() {
  const t = String(REQ_.now || '');
  return /^\d{2}:\d{2}$/.test(t) ? t : new Date().toISOString().slice(11, 16);
}

/* ============================================================
 * E-Tablo erişim katmanı
 * ============================================================ */

let SS_ = null;
function ss_() { return SS_ || (SS_ = SpreadsheetApp.getActiveSpreadsheet()); }

function ensureSetup_(force) {
  if (!force && prop_('SCHEMA_V') === SCHEMA_VERSION) return;
  const p = props_();
  const ss = ss_();
  Object.keys(SCHEMA).forEach((name) => {
    let sh = ss.getSheetByName(name);
    const cols = SCHEMA[name];
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    } else {
      const lastCol = Math.max(sh.getLastColumn(), 1);
      const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String).filter((h) => h !== '');
      const missing = cols.filter((c) => existing.indexOf(c) === -1);
      if (existing.length === 0) sh.getRange(1, 1, 1, cols.length).setValues([cols]);
      else if (missing.length) sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    }
    sh.setFrozenRows(1);
    // Sayı olmayan tüm sütunlar düz metin: Sheets tarih/saat/kod ("8-10", "09:00", "KAYA42") değerlerini
    // otomatik dönüştürmez ve "=" ile başlayan girişler formül olarak çalışmaz.
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    headers.forEach((h, i) => {
      if (h && NUMERIC.indexOf(h) === -1) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
  });
  setProp_('SCHEMA_V', SCHEMA_VERSION);
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function norm_(h, v) {
  if (v instanceof Date) {
    if (TIME_COLS.indexOf(h) > -1 || v.getFullYear() < 1901) return pad2_(v.getHours()) + ':' + pad2_(v.getMinutes());
    return v.getFullYear() + '-' + pad2_(v.getMonth() + 1) + '-' + pad2_(v.getDate());
  }
  if (NUMERIC.indexOf(h) > -1) {
    if (v === '' || v === null || v === undefined) return 0;
    const n = Number(String(v).replace(',', '.'));
    return isFinite(n) ? n : 0;
  }
  if (TIME_COLS.indexOf(h) > -1 && /^\d:\d{2}$/.test(String(v))) return '0' + v;
  return v === null || v === undefined ? '' : String(v);
}

/** Bir sekmeyi nesne dizisi olarak okur (istek boyunca önbelleğe alınır). */
function table_(name) {
  if (MEMO_[name]) return MEMO_[name];
  const sh = ss_().getSheetByName(name);
  const values = sh.getDataRange().getValues();
  const headers = (values[0] || []).map(String);
  // Sütun türü bir kez belirlenir (her hücrede NUMERIC/TIME_COLS listesinde arama yapılmasın; büyük sekmelerde belirgin hız)
  const cols = [];
  headers.forEach((h, j) => { if (h) cols.push([j, h, NUMERIC.indexOf(h) > -1 ? 1 : TIME_COLS.indexOf(h) > -1 ? 2 : 0]); });
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    let empty = true;
    for (let j = 0; j < r.length; j++) { if (r[j] !== '' && r[j] !== null) { empty = false; break; } }
    if (empty) continue;
    const o = { _row: i + 1 };
    for (let c = 0; c < cols.length; c++) {
      const j = cols[c][0], h = cols[c][1], kind = cols[c][2], v = r[j];
      if (kind === 0 && typeof v === 'string') o[h] = v; // en sık durum: düz metin
      else if (kind === 1 && typeof v === 'number') o[h] = isFinite(v) ? v : 0;
      else o[h] = norm_(h, v);
    }
    rows.push(o);
  }
  MEMO_[name] = { sh: sh, headers: headers, rows: rows };
  return MEMO_[name];
}

/** Bir sekmenin satırlarını öğrenciye göre gruplar (istek boyunca bir kez). Her öğrenci için tüm tabloyu
 *  tekrar tekrar taramak yerine (öğrenci × satır) tek geçişte çalışır; veri büyüdükçe panel hızlı kalır. */
function byStudent_(name) {
  const k = '#' + name;
  if (MEMO_[k]) return MEMO_[k];
  const idx = {};
  table_(name).rows.forEach((r) => { (idx[r.OgrenciID] = idx[r.OgrenciID] || []).push(r); });
  MEMO_[k] = idx;
  return idx;
}
function rowsOf_(name, studentId) { return byStudent_(name)[studentId] || []; }

/** Bir yazmadan sonra istek içi türetilmiş önbellekleri temizle */
function invalidate_(name) {
  MEMO_[name] = null;
  MEMO_['#' + name] = null;
  MEMO_.__free = null;
}

function rowOf_(t, obj) { return t.headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h])); }

/** Sekmede yeterli satır yoksa ekler (yeni E-Tablo sekmeleri 1000 satırla başlar). */
function ensureRows_(t, lastRow) {
  const max = t.sh.getMaxRows();
  if (lastRow <= max) return;
  const add = lastRow - max + 1000;
  t.sh.insertRowsAfter(max, add);
  t.headers.forEach((h, i) => {
    if (h && NUMERIC.indexOf(h) === -1) t.sh.getRange(max + 1, i + 1, add, 1).setNumberFormat('@');
  });
}

function insert_(name, objs) {
  if (!objs.length) return;
  const t = table_(name);
  const start = t.sh.getLastRow() + 1;
  ensureRows_(t, start + objs.length - 1);
  t.sh.getRange(start, 1, objs.length, t.headers.length).setValues(objs.map((o) => rowOf_(t, o)));
  invalidate_(name);
}

function update_(name, obj) {
  const t = table_(name);
  t.sh.getRange(obj._row, 1, 1, t.headers.length).setValues([rowOf_(t, obj)]);
  MEMO_.__free = null; // nesne yerinde güncellendi; gruplanmış satırlar aynı nesneleri gösterir
}

function delete_(name, objs) {
  if (!objs.length) return;
  const t = table_(name);
  if (objs.length <= 2) {
    objs.map((o) => o._row).sort((a, b) => b - a).forEach((r) => t.sh.deleteRow(r));
  } else {
    // Çok satır silinirken her satır ayrı bir E-Tablo çağrısı olmasın: kalan satırlar tek seferde yeniden yazılır
    const del = {};
    objs.forEach((o) => { del[o._row] = 1; });
    const last = t.sh.getLastRow();
    if (last >= 2) {
      const width = Math.max(t.headers.length, t.sh.getLastColumn());
      const range = t.sh.getRange(2, 1, last - 1, width);
      const keep = range.getValues().filter((_, i) => !del[i + 2]);
      range.clearContent();
      if (keep.length) t.sh.getRange(2, 1, keep.length, width).setValues(keep);
    }
  }
  invalidate_(name);
}

function clean_(o) {
  const c = {};
  Object.keys(o).forEach((k) => { if (k !== '_row') c[k] = o[k]; });
  return c;
}

function id_(prefix) { return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function stamp_() { return new Date().toISOString(); }

/* ============================================================
 * Tarih yardımcıları (YYYY-AA-GG, saat dilimi bağımsız)
 * ============================================================ */

function parseYmd_(s) { const p = String(s).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function fmtYmd_(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate()); }
function addDays_(s, n) { return fmtYmd_(parseYmd_(s) + n * 86400000); }
function dayName_(s) { return DAYS[new Date(parseYmd_(s)).getUTCDay()]; }
function weekStart_(s) { const wd = (new Date(parseYmd_(s)).getUTCDay() + 6) % 7; return addDays_(s, -wd); }
function toMin_(hhmm) { const p = String(hhmm).split(':').map(Number); return p[0] * 60 + (p[1] || 0); }
function fromMin_(m) { return pad2_(Math.floor(m / 60)) + ':' + pad2_(m % 60); }
function isYmd_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)); }
function isHm_(s) { return /^\d{2}:\d{2}$/.test(String(s)); }

/* ============================================================
 * Kimlik doğrulama
 * ============================================================ */

/** SHA-256 (saf JS; şifreler E-Tabloda/özelliklerde düz metin olarak tutulmaz) */
function sha256_(str) {
  const bytes = [];
  const enc = unescape(encodeURIComponent(String(str)));
  for (let i = 0; i < enc.length; i++) bytes.push(enc.charCodeAt(i));
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
    0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70,
    0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const W = new Array(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let t = 0; t < 16; t++) W[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => ('00000000' + (x >>> 0).toString(16)).slice(-8)).join('');
}

function normUser_(u) { return String(u || '').trim().toLocaleLowerCase('tr'); }

/** Antrenör hesabı. Hiç ayarlanmadıysa varsayılan: kullanıcı adı "admin", şifre CONFIG.DEFAULT_ADMIN_PASSWORD
 *  (eski sürümden PIN kaldıysa şifre olarak o kullanılır). */
function adminCreds_() {
  const hash = prop_('ADMIN_HASH');
  if (hash) return { user: prop_('ADMIN_USER') || 'admin', hash: hash, salt: prop_('ADMIN_SALT') || '', isDefault: false };
  const pass = prop_('ADMIN_PIN') || CONFIG.DEFAULT_ADMIN_PASSWORD;
  return { user: CONFIG.DEFAULT_ADMIN_USER, hash: sha256_('|' + pass), salt: '', isDefault: true };
}

function checkPassword_(c, password) { return sha256_(c.salt + '|' + String(password || '')) === c.hash; }

/** Giriş. Hız için yanıtta ilk ekranın verisi de (dashboard) döner: uygulama girişten sonra ikinci bir istek beklemez. */
function login_(d) {
  if (d.role === 'coach') {
    const lockUntil = Number(prop_('LOGIN_LOCK_UNTIL') || 0);
    if (Date.now() < lockUntil) fail_('Çok fazla hatalı deneme. ' + Math.ceil((lockUntil - Date.now()) / 60000) + ' dakika sonra tekrar deneyin.');
    const c = adminCreds_();
    // Eski uygulama sürümleri yalnızca "pin" gönderir
    const user = d.username === undefined ? c.user : normUser_(d.username);
    const pass = d.password === undefined ? d.pin : d.password;
    if (user !== c.user || !checkPassword_(c, pass)) {
      const fails = Number(prop_('LOGIN_FAILS') || 0) + 1;
      if (fails >= CONFIG.MAX_LOGIN_FAILS) {
        props_().setProperties({ LOGIN_LOCK_UNTIL: String(Date.now() + 5 * 60000), LOGIN_FAILS: '0' });
      } else {
        setProp_('LOGIN_FAILS', fails);
      }
      fail_('Kullanıcı adı veya şifre hatalı.');
    }
    const token = id_('t') + id_('') + id_('');
    const set = {};
    set['TOK_' + token] = String(Date.now() + CONFIG.TOKEN_DAYS * 86400000);
    if (prop_('LOGIN_FAILS') && prop_('LOGIN_FAILS') !== '0') set.LOGIN_FAILS = '0';
    props_().setProperties(set); // tek yazma çağrısı
    cleanupTokens_();
    let dashboard = null;
    try { dashboard = coachDashboard_(); } catch (e) { /* panel ayrıca yüklenir */ }
    return { role: 'coach', token: token, name: c.user, mustChange: false, dashboard: dashboard };
  }
  const st = studentByCode_(d.code);
  if (!st) fail_('Erişim kodu bulunamadı. Kodunu antrenörüne sor.');
  let dashboard = null;
  try { dashboard = studentDashboard_({}, { student: st }); } catch (e) { /* panel ayrıca yüklenir */ }
  return { role: 'student', code: st.ErisimKodu, name: st.AdSoyad, id: st.ID, dashboard: dashboard };
}

/** Süresi dolmuş oturum anahtarlarını siler (istek başındaki özellik kopyasından; ek okuma yapmaz) */
function cleanupTokens_() {
  if (!PSNAP_) PSNAP_ = props_().getProperties();
  const now = Date.now();
  const dead = Object.keys(PSNAP_).filter((k) => k.indexOf('TOK_') === 0 && Number(PSNAP_[k]) < now);
  if (!dead.length) return;
  const p = props_();
  dead.forEach((k) => { p.deleteProperty(k); delete PSNAP_[k]; });
}

function requireCoach_(token) {
  const exp = token ? Number(prop_('TOK_' + token) || 0) : 0;
  if (exp < Date.now()) fail_('AUTH: Oturum süresi doldu, tekrar giriş yapın.');
  return { coach: true };
}

function studentByCode_(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  return table_('Ogrenciler').rows.find((r) => String(r.ErisimKodu).toUpperCase() === c) || null;
}

function requireStudent_(code) {
  const st = studentByCode_(code);
  if (!st) fail_('AUTH: Erişim kodu geçersiz. Tekrar giriş yapın.');
  return { student: st };
}

/** Kullanıcı adı / şifre değiştir. Diğer cihazlardaki antrenör oturumları kapatılır. */
function coachChangeCredentials_(d) {
  const c = adminCreds_();
  if (!checkPassword_(c, d.currentPassword)) fail_('Mevcut şifre hatalı.');
  const user = normUser_(d.newUsername || c.user);
  if (!/^[a-z0-9çğıöşü._-]{3,30}$/.test(user)) fail_('Kullanıcı adı 3-30 karakter olmalı (harf, rakam, . _ -). Boşluk kullanma.');
  const pass = String(d.newPassword || '');
  if (pass.length < 6) fail_('Yeni şifre en az 6 karakter olmalı.');
  const salt = id_('s') + id_('');
  const p = props_();
  setProp_('ADMIN_USER', user);
  setProp_('ADMIN_SALT', salt);
  setProp_('ADMIN_HASH', sha256_(salt + '|' + pass));
  p.deleteProperty('ADMIN_PIN');
  if (PSNAP_) delete PSNAP_.ADMIN_PIN;
  const all = p.getProperties();
  Object.keys(all).forEach((k) => { if (k.indexOf('TOK_') === 0 && k !== 'TOK_' + REQ_.token) p.deleteProperty(k); });
  return { username: user };
}

/* ============================================================
 * Ortak hesaplamalar
 * ============================================================ */

function publicStudent_(s) { return clean_(s); }

/** Öğrencinin bugünkü durumu + son 7 günün uyum özeti (antrenör paneli ve "Dikkat gerektirenler" için) */
function studentStatus_(st, today) {
  const dayName = dayName_(today);
  const program = rowsOf_('AntrenmanProgramlari', st.ID);
  const allLogs = rowsOf_('AntrenmanKayitlari', st.ID);
  const allMeals = rowsOf_('OgunKayitlari', st.ID);
  const plan = program.filter((r) => r.Gun === dayName);
  const logs = allLogs.filter((r) => r.Tarih === today && r.Tamamlandi);
  const meals = allMeals.filter((r) => r.Tarih === today);
  const food = meals.filter((m) => m.OgunTipi !== 'Su');
  let last = '';
  allMeals.forEach((r) => { if (r.Zaman > last) last = r.Zaman; });
  allLogs.forEach((r) => { if (r.Zaman > last) last = r.Zaman; });
  const checkins = rowsOf_('GelisimLog', st.ID);
  checkins.forEach((r) => { if (r.Tarih > last) last = r.Tarih; });

  // Son 7 gün (dünden geriye; bugün henüz bitmediği için uyumu düşürmesin): planlanan / tamamlanan hareket,
  // öğün girilen gün sayısı
  const from = addDays_(today, -7), to = addDays_(today, -1);
  const perDay = {};
  program.forEach((p) => { perDay[p.Gun] = (perDay[p.Gun] || 0) + 1; });
  const ids = {};
  program.forEach((p) => { ids[p.ID] = 1; });
  let plan7 = 0;
  for (let i = 0; i < 7; i++) plan7 += perDay[dayName_(addDays_(from, i))] || 0;
  const done7 = allLogs.filter((r) => r.Tamamlandi && ids[r.HareketID] && r.Tarih >= from && r.Tarih <= to).length;
  const mealDays = {};
  allMeals.forEach((r) => { if (r.OgunTipi !== 'Su' && r.Tarih >= from && r.Tarih <= to) mealDays[r.Tarih] = 1; });
  const ws = weekStart_(today);
  const lastCheckin = checkins.reduce((m, r) => (r.Tarih > m ? r.Tarih : m), '');
  return {
    planCount: plan.length,
    doneCount: logs.filter((l) => plan.some((p) => p.ID === l.HareketID)).length,
    mealCount: food.length,
    kcal: food.reduce((s, m) => s + m.Kalori, 0),
    protein: food.reduce((s, m) => s + m.Protein, 0),
    water: Math.max(0, meals.reduce((s, m) => s + m.SuLitre, 0)),
    lastActivity: last,
    plan7: plan7,
    done7: Math.min(done7, plan7),
    mealDays7: Object.keys(mealDays).length,
    checkinThisWeek: lastCheckin >= ws,
    lastCheckin: lastCheckin,
  };
}

function appointmentsView_(rows) {
  const st = {};
  table_('Ogrenciler').rows.forEach((s) => { st[s.ID] = s; });
  return rows
    .map((r) => { const o = clean_(r); o.AdSoyad = st[r.OgrenciID] ? st[r.OgrenciID].AdSoyad : '(silinmiş öğrenci)'; return o; })
    .sort((a, b) => (a.Tarih + a.Saat).localeCompare(b.Tarih + b.Saat));
}

function availability_() {
  return table_('Musaitlik').rows
    .filter((r) => DAYS.indexOf(r.Gun) > -1 && isHm_(r.Baslangic) && isHm_(r.Bitis))
    .map((r) => ({ Gun: r.Gun, Baslangic: r.Baslangic, Bitis: r.Bitis, SlotDakika: r.SlotDakika || 60 }));
}

/** Önümüzdeki günlerin boş randevu saatleri: { "2026-12-07": ["09:00","10:00"], ... } (istek içinde bir kez hesaplanır) */
function freeSlots_() {
  if (!MEMO_.__free) MEMO_.__free = computeFreeSlots_();
  return MEMO_.__free;
}
function computeFreeSlots_() {
  const today = today_(), now = now_(), last = addDays_(today, CONFIG.BOOKING_DAYS);
  const alive = {};
  table_('Ogrenciler').rows.forEach((s) => { alive[s.ID] = 1; });
  // Gün -> o gündeki aktif randevuların başlangıç dakikaları (silinmiş öğrencilerin kayıtları saati kapatmaz)
  const taken = {};
  table_('Randevular').rows.forEach((r) => {
    if ((r.Durum === 'Bekliyor' || r.Durum === 'Onayli') && alive[r.OgrenciID] && r.Tarih >= today && r.Tarih <= last && isHm_(r.Saat)) {
      (taken[r.Tarih] = taken[r.Tarih] || []).push(toMin_(r.Saat));
    }
  });
  const avail = availability_();
  const out = {};
  for (let i = 0; i < CONFIG.BOOKING_DAYS; i++) {
    const date = addDays_(today, i), gun = dayName_(date);
    const list = [];
    avail.filter((a) => a.Gun === gun).forEach((a) => {
      const step = Math.max(15, a.SlotDakika);
      for (let m = toMin_(a.Baslangic); m + step <= toMin_(a.Bitis); m += step) {
        const t = fromMin_(m);
        if (i === 0 && t <= now) continue;
        // Slot [m, m+step) ile bir randevu [a, a+step) çakışıyorsa dolu sayılır (09:30'daki ders 09:00 ve 10:00 slotlarını da kapatır)
        if ((taken[date] || []).some((a) => a < m + step && m < a + step) || list.indexOf(t) > -1) continue;
        list.push(t);
      }
    });
    if (list.length) out[date] = list.sort();
  }
  return out;
}

function isFreeSlot_(date, time) {
  const s = freeSlots_();
  return !!(s[date] && s[date].indexOf(time) > -1);
}

/* ============================================================
 * Antrenör işlemleri
 * ============================================================ */

function coachDashboard_() {
  const today = today_();
  const students = table_('Ogrenciler').rows
    .map((s) => { const o = publicStudent_(s); o.durum = studentStatus_(s, today); return o; })
    .sort((a, b) => String(a.AdSoyad).localeCompare(String(b.AdSoyad), 'tr'));
  const from = addDays_(today, -14);
  const appts = table_('Randevular').rows.filter((r) => r.Tarih >= from || r.Durum === 'Bekliyor');
  const creds = adminCreds_();
  return { students: students, appointments: appointmentsView_(appts), availability: availability_(), credsDefault: creds.isDefault, username: creds.user };
}

function asciiUpper_(s) {
  const map = { 'ç': 'C', 'Ç': 'C', 'ğ': 'G', 'Ğ': 'G', 'ı': 'I', 'İ': 'I', 'ö': 'O', 'Ö': 'O', 'ş': 'S', 'Ş': 'S', 'ü': 'U', 'Ü': 'U' };
  return String(s).replace(/[çÇğĞıİöÖşŞüÜ]/g, (c) => map[c]).toUpperCase().replace(/[^A-Z]/g, '');
}

function generateCode_(name) {
  const used = {};
  table_('Ogrenciler').rows.forEach((r) => { used[String(r.ErisimKodu).toUpperCase()] = 1; });
  const parts = String(name).trim().split(/\s+/);
  let base = asciiUpper_(parts[parts.length - 1] || '') || asciiUpper_(parts[0] || '');
  base = (base + 'PTFL').slice(0, 4);
  for (let i = 0; i < 60; i++) {
    const c = base + pad2_(10 + Math.floor(Math.random() * 90));
    if (!used[c]) return c;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = '';
    for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
    if (!used[c]) return c;
  }
}

function num_(v, min, max, def) {
  if (v === '' || v === null || v === undefined) return def;
  const n = Number(String(v).replace(',', '.'));
  if (!isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function coachSaveStudent_(d) {
  const s = d.student || {};
  const t = table_('Ogrenciler');
  const name = String(s.AdSoyad || '').trim();
  if (!name) fail_('Ad Soyad zorunlu.');
  if (GOALS.indexOf(s.Hedef) === -1) fail_('Geçerli bir hedef seçin.');
  let code = String(s.ErisimKodu || '').trim().toUpperCase();
  if (code && !/^[A-Z0-9]{6}$/.test(code)) fail_('Erişim kodu 6 karakter olmalı (harf/rakam).');
  const existing = s.ID ? t.rows.find((r) => r.ID === s.ID) : null;
  if (s.ID && !existing) fail_('Öğrenci bulunamadı.');
  if (!code) code = existing ? existing.ErisimKodu : generateCode_(name);
  if (t.rows.some((r) => String(r.ErisimKodu).toUpperCase() === code && (!existing || r.ID !== existing.ID))) fail_('Bu erişim kodu başka bir öğrencide kullanılıyor.');

  const kilo = num_(s.BaslangicKilo, 0, 400, 0);
  const o = existing || { ID: id_('o'), KayitTarihi: today_(), GuncelKilo: kilo };
  o.AdSoyad = name;
  o.ErisimKodu = code;
  o.Hedef = s.Hedef;
  o.Yas = num_(s.Yas, 0, 120, 0);
  o.Boy = num_(s.Boy, 0, 260, 0);
  o.BaslangicKilo = kilo;
  if (!o.GuncelKilo) o.GuncelKilo = kilo;
  o.KalanDers = Math.round(num_(s.KalanDers, 0, 999, o.KalanDers || 0));
  o.ToplamDers = Math.round(num_(s.ToplamDers, 0, 999, o.ToplamDers || o.KalanDers));
  if (o.ToplamDers < o.KalanDers) o.ToplamDers = o.KalanDers;
  if (!existing) {
    // Hedefe göre varsayılan makrolar (sonradan Beslenme sekmesinden değiştirilebilir)
    const kcalPerKg = s.Hedef === 'Kilo Verme' ? 26 : s.Hedef === 'Kas Kazanımı' ? 35 : 31;
    o.HedefKalori = kilo ? Math.round(kilo * kcalPerKg / 10) * 10 : 2000;
    o.HedefProtein = kilo ? Math.round(kilo * (s.Hedef === 'Kondisyon' ? 1.6 : 2)) : 120;
    o.HedefYag = Math.round(o.HedefKalori * 0.25 / 9);
    o.HedefKarbonhidrat = Math.max(0, Math.round((o.HedefKalori - o.HedefProtein * 4 - o.HedefYag * 9) / 4));
    o.OgunPlani = '';
    insert_('Ogrenciler', [o]);
  } else {
    update_('Ogrenciler', o);
  }
  return publicStudent_(o);
}

function coachDeleteStudent_(d) {
  const t = table_('Ogrenciler');
  const st = t.rows.find((r) => r.ID === d.id);
  if (!st) fail_('Öğrenci bulunamadı.');
  delete_('AntrenmanProgramlari', table_('AntrenmanProgramlari').rows.filter((r) => r.OgrenciID === st.ID));
  table_('Randevular').rows
    .filter((r) => r.OgrenciID === st.ID && (r.Durum === 'Bekliyor' || r.Durum === 'Onayli'))
    .forEach((r) => { r.Durum = 'Iptal'; update_('Randevular', r); });
  delete_('Ogrenciler', [st]);
  return true;
}

function coachStudentDetail_(d) {
  const st = table_('Ogrenciler').rows.find((r) => r.ID === d.id);
  if (!st) fail_('Öğrenci bulunamadı.');
  return studentDetail_(st);
}

/** Birden çok öğrencinin detayı tek istekte (antrenör panelinde arka planda ön yükleme için) */
function coachDetails_(d) {
  const want = {};
  (d.ids || []).slice(0, 30).forEach((id) => { want[id] = 1; });
  const out = {};
  table_('Ogrenciler').rows.forEach((st) => { if (want[st.ID]) out[st.ID] = studentDetail_(st); });
  return out;
}

function studentDetail_(st) {
  const today = today_(), from = addDays_(today, -13);
  const mine = (name) => rowsOf_(name, st.ID);
  return {
    student: publicStudent_(st),
    durum: studentStatus_(st, today),
    program: mine('AntrenmanProgramlari').map(clean_).sort((a, b) => DAYS.indexOf(a.Gun) - DAYS.indexOf(b.Gun) || a.Sira - b.Sira),
    progress: mine('GelisimLog').map(clean_).sort((a, b) => a.Tarih.localeCompare(b.Tarih)),
    meals: mine('OgunKayitlari').filter((r) => r.Tarih >= from).map(clean_),
    workoutLogs: mine('AntrenmanKayitlari').filter((r) => r.Tarih >= from).map(clean_),
    appointments: appointmentsView_(mine('Randevular')),
  };
}

function coachSaveProgram_(d) {
  const st = table_('Ogrenciler').rows.find((r) => r.ID === d.studentId);
  if (!st) fail_('Öğrenci bulunamadı.');
  const items = (d.items || []).filter((it) => String(it.HareketAdi || '').trim());
  if (items.length > 150) fail_('Program çok uzun (en fazla 150 hareket).');
  const counters = {};
  const old = table_('AntrenmanProgramlari').rows.filter((r) => r.OgrenciID === st.ID);
  const oldIds = {};
  old.forEach((r) => { oldIds[r.ID] = 1; });
  const rows = items.map((it) => {
    if (DAYS.indexOf(it.Gun) === -1) fail_('Geçersiz gün: ' + it.Gun);
    counters[it.Gun] = (counters[it.Gun] || 0) + 1;
    const set = Math.round(num_(it.Set, 0, 50, 3));
    const tekrar = String(it.Tekrar || '').trim().slice(0, 20) || '10';
    return {
      ID: it.ID && oldIds[it.ID] && !(oldIds[it.ID] = 0) ? it.ID : id_('h'), // ID korunursa öğrencinin geçmiş kayıtları eşleşmeye devam eder
      OgrenciID: st.ID,
      Gun: it.Gun,
      Sira: counters[it.Gun],
      HareketAdi: String(it.HareketAdi).trim().slice(0, 80),
      Set: set,
      Tekrar: tekrar,
      SetTekrar: set + 'x' + tekrar,
      Dinlenme: Math.round(num_(it.Dinlenme, 0, 900, 60)),
      Not: String(it.Not || '').trim().slice(0, 300),
    };
  });
  delete_('AntrenmanProgramlari', old);
  insert_('AntrenmanProgramlari', rows);
  return rows;
}

function coachSaveNutrition_(d) {
  const st = table_('Ogrenciler').rows.find((r) => r.ID === d.studentId);
  if (!st) fail_('Öğrenci bulunamadı.');
  st.HedefKalori = Math.round(num_(d.HedefKalori, 0, 10000, st.HedefKalori));
  st.HedefProtein = Math.round(num_(d.HedefProtein, 0, 1000, st.HedefProtein));
  st.HedefKarbonhidrat = Math.round(num_(d.HedefKarbonhidrat, 0, 2000, st.HedefKarbonhidrat));
  st.HedefYag = Math.round(num_(d.HedefYag, 0, 1000, st.HedefYag));
  st.OgunPlani = String(d.OgunPlani || '').slice(0, 5000);
  update_('Ogrenciler', st);
  return publicStudent_(st);
}

function coachSaveAvailability_(d) {
  const rows = (d.slots || []).map((s) => {
    if (DAYS.indexOf(s.Gun) === -1) fail_('Geçersiz gün.');
    if (!isHm_(s.Baslangic) || !isHm_(s.Bitis)) fail_('Saatler SS:DD biçiminde olmalı.');
    if (toMin_(s.Bitis) <= toMin_(s.Baslangic)) fail_(s.Gun + ': bitiş saati başlangıçtan sonra olmalı.');
    return { Gun: s.Gun, Baslangic: s.Baslangic, Bitis: s.Bitis, SlotDakika: Math.round(num_(s.SlotDakika, 15, 240, 60)) };
  });
  delete_('Musaitlik', table_('Musaitlik').rows);
  insert_('Musaitlik', rows);
  return availability_();
}

/** Durum değişikliği; "Tamamlandi" olunca paketten 1 ders düşer, geri alınırsa iade edilir. */
function setStatus_(appt, status) {
  if (STATUSES.indexOf(status) === -1) fail_('Geçersiz durum.');
  const st = table_('Ogrenciler').rows.find((r) => r.ID === appt.OgrenciID);
  if (status === 'Onayli' || status === 'Bekliyor') {
    const clash = table_('Randevular').rows.some((r) => r.RandevuID !== appt.RandevuID && r.Tarih === appt.Tarih && r.Saat === appt.Saat && (r.Durum === 'Onayli' || r.Durum === 'Bekliyor'));
    if (clash) fail_('Bu saatte başka bir aktif randevu var.');
  }
  if (st) {
    if (status === 'Tamamlandi' && !appt.DersDusuldu) {
      if (st.KalanDers <= 0) fail_(st.AdSoyad + ' için kalan ders yok. Önce paketi yenileyin.');
      st.KalanDers -= 1;
      appt.DersDusuldu = 1;
      update_('Ogrenciler', st);
    } else if (status !== 'Tamamlandi' && appt.DersDusuldu) {
      st.KalanDers += 1;
      appt.DersDusuldu = 0;
      update_('Ogrenciler', st);
    }
  }
  appt.Durum = status;
  update_('Randevular', appt);
  return st ? st.KalanDers : null;
}

function coachSetAppointment_(d) {
  const appt = table_('Randevular').rows.find((r) => r.RandevuID === d.id);
  if (!appt) fail_('Randevu bulunamadı.');
  const kalan = setStatus_(appt, d.status);
  return { appointment: clean_(appt), KalanDers: kalan };
}

function coachCreateAppointment_(d) {
  const st = table_('Ogrenciler').rows.find((r) => r.ID === d.studentId);
  if (!st) fail_('Öğrenci bulunamadı.');
  if (!isYmd_(d.Tarih) || !isHm_(d.Saat)) fail_('Tarih ve saat seçin.');
  if (d.Tarih < addDays_(today_(), -30)) fail_('Bu kadar eski bir tarihe randevu eklenemez.');
  const clash = table_('Randevular').rows.some((r) => r.Tarih === d.Tarih && r.Saat === d.Saat && (r.Durum === 'Onayli' || r.Durum === 'Bekliyor'));
  if (clash) fail_('Bu saatte başka bir aktif randevu var.');
  const o = { RandevuID: id_('r'), OgrenciID: st.ID, Tarih: d.Tarih, Saat: d.Saat, Durum: 'Onayli', Not: String(d.Not || '').slice(0, 200), DersDusuldu: 0, OlusturmaZamani: stamp_() };
  insert_('Randevular', [o]);
  return o;
}

/* ============================================================
 * Öğrenci işlemleri
 * ============================================================ */

function studentDashboard_(d, ctx) {
  const st = ctx.student, today = today_();
  const date = isYmd_(d.date) ? d.date : today;
  const mine = (name) => rowsOf_(name, st.ID);
  const progress = mine('GelisimLog').map(clean_).sort((a, b) => a.Tarih.localeCompare(b.Tarih));
  const ws = weekStart_(today);
  return {
    student: publicStudent_(st),
    date: date,
    program: mine('AntrenmanProgramlari').map(clean_).sort((a, b) => DAYS.indexOf(a.Gun) - DAYS.indexOf(b.Gun) || a.Sira - b.Sira),
    meals: mine('OgunKayitlari').filter((r) => r.Tarih === date).map(clean_),
    workoutLogs: mine('AntrenmanKayitlari').filter((r) => r.Tarih === date).map(clean_),
    appointments: mine('Randevular').map(clean_).sort((a, b) => (a.Tarih + a.Saat).localeCompare(b.Tarih + b.Saat)),
    freeSlots: freeSlots_(),
    progress: progress,
    lastLogs: lastLogs_(st.ID, date),
    recent: recentDays_(st.ID, today, 14),
    // Son 14 günün kayıtları: ön yüz gün şeridinde başka güne geçerken ekranı sunucuyu beklemeden doldurur
    history: {
      from: addDays_(today, -13),
      meals: mine('OgunKayitlari').filter((r) => r.Tarih >= addDays_(today, -13) && r.Tarih <= today).map(clean_),
      workoutLogs: mine('AntrenmanKayitlari').filter((r) => r.Tarih >= addDays_(today, -13) && r.Tarih <= today).map(clean_),
    },
    thisWeekCheckin: progress.filter((p) => p.Tarih >= ws && p.Tarih <= addDays_(ws, 6)).pop() || null,
  };
}

function mealCheck_(d) {
  if (MEALS.indexOf(d.OgunTipi) === -1) fail_('Öğün tipi seçin.');
  const desc = String(d.Aciklama || '').trim() || (d.Foto ? 'Fotoğraflı öğün' : '');
  if (!desc) fail_('Ne yediğini yaz veya fotoğraf ekle.');
  return desc;
}

function studentAddMeal_(d, ctx) {
  const desc = mealCheck_(d);
  const foto = PHOTO_ !== null ? PHOTO_ : d.Foto ? savePhoto_(d.Foto, ctx.student) : '';
  const o = {
    KayitID: id_('m'), Tarih: isYmd_(d.Tarih) ? d.Tarih : today_(), OgrenciID: ctx.student.ID, OgunTipi: d.OgunTipi,
    Aciklama: desc.slice(0, 200), Kalori: Math.round(num_(d.Kalori, 0, 5000, 0)), Protein: Math.round(num_(d.Protein, 0, 500, 0) * 10) / 10,
    SuLitre: 0, Zaman: stamp_(), Foto: foto,
  };
  insert_('OgunKayitlari', [o]);
  PHOTO_ = null; // fotoğraf artık bir kayda bağlı
  return o;
}

function studentDeleteMeal_(d, ctx) {
  const r = table_('OgunKayitlari').rows.find((m) => m.KayitID === d.id && m.OgrenciID === ctx.student.ID);
  if (!r) fail_('Kayıt bulunamadı.');
  if (r.Foto) trashPhoto_(r.Foto);
  delete_('OgunKayitlari', [r]);
  return true;
}

/** Su: +ml ekler; -ml en son eklenen su kaydını geri alır. Günlük toplamı (litre) döner. */
function studentWater_(d, ctx) {
  const date = isYmd_(d.Tarih) ? d.Tarih : today_();
  const ml = Math.round(num_(d.ml, -2000, 2000, 250));
  const mineToday = () => table_('OgunKayitlari').rows.filter((m) => m.OgrenciID === ctx.student.ID && m.Tarih === date && m.OgunTipi === 'Su');
  // Su, öğrenci başına günde tek satırda toplanır (her bardak ayrı satır olunca sekme hızla büyüyor ve her istek
  // yavaşlıyordu). Eski sürümden kalan çoklu su satırları da toplamda sayılmaya devam eder.
  const list = mineToday().sort((a, b) => String(a.Zaman).localeCompare(String(b.Zaman)));
  const last = list[list.length - 1];
  const setWater = (r, litre) => {
    r.SuLitre = Math.round(litre * 1000) / 1000;
    r.Aciklama = Math.round(r.SuLitre * 1000) + ' ml su';
    r.Zaman = stamp_();
    update_('OgunKayitlari', r);
  };
  if (ml > 0) {
    if (last) setWater(last, last.SuLitre + ml / 1000);
    else insert_('OgunKayitlari', [{ KayitID: id_('w'), Tarih: date, OgrenciID: ctx.student.ID, OgunTipi: 'Su', Aciklama: ml + ' ml su', Kalori: 0, Protein: 0, SuLitre: ml / 1000, Zaman: stamp_() }]);
  } else if (ml < 0 && last) {
    const left = last.SuLitre + ml / 1000;
    if (left > 0.0005) setWater(last, left);
    else delete_('OgunKayitlari', [last]);
  }
  return Math.round(mineToday().reduce((s, m) => s + m.SuLitre, 0) * 1000) / 1000;
}

function studentLogExercise_(d, ctx) {
  const st = ctx.student;
  const item = table_('AntrenmanProgramlari').rows.find((r) => r.ID === d.HareketID && r.OgrenciID === st.ID);
  if (!item) fail_('Hareket programda bulunamadı.');
  const date = isYmd_(d.Tarih) ? d.Tarih : today_();
  const existing = table_('AntrenmanKayitlari').rows.find((r) => r.OgrenciID === st.ID && r.Tarih === date && r.HareketID === item.ID);
  const o = existing || { Tarih: date, OgrenciID: st.ID, HareketID: item.ID };
  o.HareketAdi = item.HareketAdi;
  o.Tamamlandi = d.Tamamlandi ? 1 : 0;
  o.Agirlik = String(d.Agirlik || '').slice(0, 400);
  o.Zaman = stamp_();
  if (existing) update_('AntrenmanKayitlari', o); else insert_('AntrenmanKayitlari', [o]);
  return clean_(o);
}

function studentRequestAppointment_(d, ctx) {
  const st = ctx.student;
  if (!isYmd_(d.Tarih) || !isHm_(d.Saat)) fail_('Bir saat seçin.');
  // Yalnızca saati gelmemiş aktif randevular sayılır: geçmişte kalmış onay bekleyen/işaretlenmemiş
  // randevular öğrencinin yeni randevu almasını engellemez (ön yüzdeki hesapla aynı kural).
  const active = upcomingActive_(st.ID);
  if (st.KalanDers <= active.length) fail_(st.KalanDers <= 0 ? 'Paketinde kalan ders yok. Antrenörünle iletişime geç.' : 'Kalan ders sayın kadar aktif randevun zaten var.');
  if (!isFreeSlot_(d.Tarih, d.Saat)) fail_('Bu saat artık müsait değil. Başka bir saat seç.');
  const o = { RandevuID: id_('r'), OgrenciID: st.ID, Tarih: d.Tarih, Saat: d.Saat, Durum: 'Bekliyor', Not: String(d.Not || '').slice(0, 200), DersDusuldu: 0, OlusturmaZamani: stamp_() };
  insert_('Randevular', [o]);
  return bookingState_(st, o);
}

/** Saati gelmemiş, onay bekleyen veya onaylı randevular */
function upcomingActive_(studentId) {
  const today = today_(), now = now_();
  return rowsOf_('Randevular', studentId).filter((r) => (r.Durum === 'Bekliyor' || r.Durum === 'Onayli') &&
    (r.Tarih > today || (r.Tarih === today && r.Saat >= now)));
}

/** Randevu işleminden sonra ön yüzün ikinci bir istek atmadan ekranı güncelleyebilmesi için güncel durum */
function bookingState_(st, appt) {
  return {
    appointment: clean_(appt),
    appointments: rowsOf_('Randevular', st.ID).map(clean_).sort((a, b) => (a.Tarih + a.Saat).localeCompare(b.Tarih + b.Saat)),
    freeSlots: freeSlots_(),
    student: publicStudent_(st),
  };
}

function studentCancelAppointment_(d, ctx) {
  const appt = table_('Randevular').rows.find((r) => r.RandevuID === d.id && r.OgrenciID === ctx.student.ID);
  if (!appt) fail_('Randevu bulunamadı.');
  if (appt.Durum !== 'Bekliyor' && appt.Durum !== 'Onayli') fail_('Bu randevu iptal edilemez.');
  if (appt.Tarih < today_() || (appt.Tarih === today_() && appt.Saat <= now_())) fail_('Geçmiş randevu iptal edilemez.');
  setStatus_(appt, 'Iptal');
  return bookingState_(ctx.student, appt);
}

/** Haftalık check-in: aynı hafta içinde tekrar gönderilirse o haftanın kaydı güncellenir. */
function studentCheckin_(d, ctx) {
  const st = ctx.student, today = today_();
  const kilo = num_(d.Kilo, 0, 400, 0);
  if (!kilo) fail_('Güncel kilonu gir.');
  const uyku = Math.round(num_(d.UykuPuani, 1, 5, 3)), enerji = Math.round(num_(d.EnerjiPuani, 1, 5, 3));
  const ws = weekStart_(today);
  const existing = table_('GelisimLog').rows.find((r) => r.OgrenciID === st.ID && r.Tarih >= ws && r.Tarih <= addDays_(ws, 6));
  const o = existing || { ID: id_('g'), OgrenciID: st.ID };
  o.Tarih = today;
  o.Kilo = kilo;
  o.UykuPuani = uyku;
  o.EnerjiPuani = enerji;
  o.BelOlcusu = num_(d.BelOlcusu, 0, 300, 0);
  o.GogusOlcusu = num_(d.GogusOlcusu, 0, 300, 0);
  o.KolOlcusu = num_(d.KolOlcusu, 0, 150, 0);
  o.KalcaOlcusu = num_(d.KalcaOlcusu, 0, 300, 0);
  o.Not = String(d.Not || '').slice(0, 500);
  if (existing) update_('GelisimLog', o); else insert_('GelisimLog', [o]);
  // Güncel kilo = en son tarihli check-in
  const latest = table_('GelisimLog').rows.filter((r) => r.OgrenciID === st.ID).sort((a, b) => a.Tarih.localeCompare(b.Tarih)).pop();
  st.GuncelKilo = latest ? latest.Kilo : kilo;
  update_('Ogrenciler', st);
  return clean_(o);
}

/* ============================================================
 * Takip yardımcıları ve öğün fotoğrafları
 * ============================================================ */

/** Her hareketin, verilen günden önceki son kaydı (öğrenci "geçen sefer"i görsün) */
function lastLogs_(studentId, date) {
  const out = {};
  rowsOf_('AntrenmanKayitlari', studentId).forEach((r) => {
    if (r.Tarih >= date || !r.Agirlik) return;
    const cur = out[r.HareketID];
    if (!cur || r.Tarih > cur.Tarih) out[r.HareketID] = { Tarih: r.Tarih, Agirlik: r.Agirlik };
  });
  return out;
}

/** Son n günün özeti: kalori, su, tamamlanan hareket sayısı (haftalık şerit ve gün seçici için) */
function recentDays_(studentId, today, n) {
  const from = addDays_(today, -(n - 1));
  const out = {};
  for (let i = 0; i < n; i++) out[addDays_(from, i)] = { kcal: 0, meals: 0, water: 0, done: 0 };
  rowsOf_('OgunKayitlari', studentId).forEach((r) => {
    const o = out[r.Tarih];
    if (!o) return;
    if (r.OgunTipi === 'Su') o.water += r.SuLitre;
    else { o.kcal += r.Kalori; o.meals += 1; }
  });
  rowsOf_('AntrenmanKayitlari', studentId).forEach((r) => {
    const o = r.Tamamlandi && out[r.Tarih];
    if (o) o.done += 1;
  });
  Object.keys(out).forEach((k) => { out[k].water = Math.max(0, Math.round(out[k].water * 100) / 100); });
  return out;
}

function photoFolder_() {
  const id = prop_('PHOTO_FOLDER');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* silinmiş: yenisi oluşturulur */ }
  }
  const f = DriveApp.createFolder('Fitiko Öğün Fotoğrafları');
  setProp_('PHOTO_FOLDER', f.getId());
  return f;
}

/** data:image/...;base64 -> Drive'a kaydeder, herkese açık küçük resim adresini döner.
 *  Drive olmayan ortamda (demo/test) küçük resim doğrudan saklanır. */
function savePhoto_(dataUrl, st) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) fail_('Fotoğraf okunamadı. Tekrar dene.');
  if (m[2].length > 2000000) fail_('Fotoğraf çok büyük.');
  if (typeof DriveApp === 'undefined') {
    if (m[2].length > 120000) fail_('Fotoğraf çok büyük.');
    return dataUrl;
  }
  let file;
  try {
    const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), 'image/' + m[1], st.ID + '_' + today_() + '_' + id_('') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]));
    file = photoFolder_().createFile(blob);
  } catch (e) {
    fail_('Fotoğraf yüklenemedi. Antrenörün Apps Script\'te "setup" fonksiyonunu çalıştırıp Drive iznini vermeli.');
  }
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* alan adı kısıtlaması */ }
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200';
}

function trashPhoto_(url) {
  const m = /[?&]id=([\w-]+)/.exec(String(url));
  if (!m || typeof DriveApp === 'undefined') return;
  try { DriveApp.getFileById(m[1]).setTrashed(true); } catch (e) { /* önemsiz */ }
}
