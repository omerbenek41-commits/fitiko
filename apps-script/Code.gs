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
  // ===== YÖNETİCİ GİRİŞİ =====
  // Yönetici kullanıcı adını ve şifresini buraya KENDİN yaz, sonra Kaydet ve yeni sürüm olarak dağıt.
  // Bu dosya yalnızca senin Google hesabında durur; şifre uygulamada hiçbir yerde gösterilmez.
  // Yönetici: hoca ekler/siler, şifre sıfırlar, tüm hocaları ve öğrencileri görür; ayrıca kendi öğrencileri de olabilir.
  YONETICI_KULLANICI: 'admin',
  YONETICI_SIFRE: '',        // ← ör. 'GizliSifrem2026'. Bir kez yazıp dağıttıktan sonra, kodun yeni sürümünü
                             //   yapıştırırken boş kalsa da son şifren geçerli kalır. Değiştirmek için yenisini yaz.
  TOKEN_DAYS: 30,            // Antrenör oturumunun geçerlilik süresi
  BOOKING_DAYS: 14,          // Öğrencinin kaç gün ilerisi için randevu alabileceği
  MAX_LOGIN_FAILS: 5,        // Bu kadar hatalı girişten sonra 5 dk kilit
};

const SCHEMA_VERSION = '4';

/** Sekmeler ve sütunlar. Var olan bir sekmede eksik sütunlar sağa eklenir, mevcut veri korunur. */
const SCHEMA = {
  Ogrenciler: ['ID', 'AdSoyad', 'ErisimKodu', 'Hedef', 'BaslangicKilo', 'GuncelKilo', 'KalanDers', 'HedefKalori', 'HedefProtein',
    'HedefKarbonhidrat', 'HedefYag', 'Yas', 'Boy', 'ToplamDers', 'OgunPlani', 'KayitTarihi', 'HocaID'],
  AntrenmanProgramlari: ['OgrenciID', 'Gun', 'HareketAdi', 'SetTekrar', 'Not', 'ID', 'Sira', 'Set', 'Tekrar', 'Dinlenme'],
  OgunKayitlari: ['Tarih', 'OgrenciID', 'OgunTipi', 'Aciklama', 'Kalori', 'Protein', 'SuLitre', 'KayitID', 'Zaman', 'Foto'],
  Randevular: ['RandevuID', 'OgrenciID', 'Tarih', 'Saat', 'Durum', 'Not', 'DersDusuldu', 'OlusturmaZamani'],
  GelisimLog: ['Tarih', 'OgrenciID', 'Kilo', 'BelOlcusu', 'EnerjiPuani', 'Not', 'ID', 'UykuPuani', 'GogusOlcusu', 'KolOlcusu', 'KalcaOlcusu'],
  AntrenmanKayitlari: ['Tarih', 'OgrenciID', 'HareketID', 'HareketAdi', 'Tamamlandi', 'Agirlik', 'Zaman', 'KayitID'],
  Musaitlik: ['Gun', 'Baslangic', 'Bitis', 'SlotDakika', 'HocaID'],
  Hocalar: ['ID', 'AdSoyad', 'KullaniciAdi', 'Telefon', 'Aktif', 'Salt', 'Hash', 'KayitTarihi'],
};

/** Yöneticinin kendi öğrencileri bu hoca kimliğiyle tutulur (HocaID boş olan eski kayıtlar da yöneticinindir) */
const ADMIN_ID = 'ADMIN';

const NUMERIC = ['BaslangicKilo', 'GuncelKilo', 'KalanDers', 'HedefKalori', 'HedefProtein', 'HedefKarbonhidrat', 'HedefYag', 'Yas', 'Boy',
  'ToplamDers', 'Sira', 'Set', 'Dinlenme', 'Kalori', 'Protein', 'SuLitre', 'DersDusuldu', 'Kilo', 'BelOlcusu', 'EnerjiPuani', 'UykuPuani',
  'GogusOlcusu', 'KolOlcusu', 'KalcaOlcusu', 'Tamamlandi', 'SlotDakika', 'Aktif'];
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
  if (CONFIG.YONETICI_SIFRE) setProp_('YS_HASH', sha256_('fitiko-yonetici|' + CONFIG.YONETICI_SIFRE));
  try { photoFolder_(); } catch (e) { /* Drive izni verilmediyse fotoğraf yükleme kapalı kalır */ }
  return 'Kurulum tamam. Yönetici kullanıcı adı: ' + CONFIG.YONETICI_KULLANICI + (CONFIG.YONETICI_SIFRE || prop_('YS_HASH') ? '' : ' — UYARI: YONETICI_SIFRE boş, önce şifreni yaz.');
}

/** Giriş kilitlendiyse (çok fazla hatalı deneme) düzenleyiciden çalıştır: tüm giriş kilitleri açılır.
 *  Yönetici şifresi her zaman yukarıdaki CONFIG.YONETICI_SIFRE satırıdır. */
function resetAdminLogin() {
  const p = props_();
  const all = p.getProperties();
  Object.keys(all).forEach((k) => {
    if (/^(LF_|LL_|LOGIN_FAILS|LOGIN_LOCK_UNTIL|ADMIN_USER|ADMIN_HASH|ADMIN_SALT|ADMIN_PIN)/.test(k)) p.deleteProperty(k);
  });
  const msg = 'Giriş kilitleri açıldı. Yönetici kullanıcı adı: ' + CONFIG.YONETICI_KULLANICI + (CONFIG.YONETICI_SIFRE ? '' : ' — UYARI: YONETICI_SIFRE boş!');
  Logger.log(msg);
  return msg;
}

/** DİKKAT — geri alınamaz: tüm öğrencileri, hocaları ve öğrencilere ait tüm kayıtları (program, öğün, antrenman,
 *  randevu, gelişim) siler. Yöneticinin müsaitlik saatleri ve yönetici girişi kalır. Düzenleyicide fonksiyon
 *  listesinden seçip ▶ Çalıştır ile çalıştırılır. (Gerekirse E-Tablo > Dosya > Sürüm geçmişi ile geri dönülebilir.) */
function tumOgrencileriVeHocalariSil() {
  ensureSetup_(false);
  return withLock_(() => {
    MEMO_ = {};
    PSNAP_ = null;
    const counts = {};
    ['Ogrenciler', 'Hocalar', 'AntrenmanProgramlari', 'OgunKayitlari', 'Randevular', 'GelisimLog', 'AntrenmanKayitlari'].forEach((name) => {
      const rows = table_(name).rows;
      counts[name] = rows.length;
      if (rows.length) delete_(name, rows);
    });
    const hocaSaatleri = table_('Musaitlik').rows.filter((r) => r.HocaID && r.HocaID !== ADMIN_ID);
    if (hocaSaatleri.length) delete_('Musaitlik', hocaSaatleri);
    // Hoca oturumlarını kapat (yöneticininki açık kalır)
    const p = props_();
    const all = p.getProperties();
    Object.keys(all).forEach((k) => { if (k.indexOf('TOK_') === 0 && String(all[k]).split('|')[1] !== ADMIN_ID) p.deleteProperty(k); });
    bumpVersions_();
    const msg = 'Silindi: ' + counts.Ogrenciler + ' öğrenci, ' + counts.Hocalar + ' hoca ve öğrencilere ait tüm kayıtlar.';
    Logger.log(msg);
    return msg;
  });
}

/* ============================================================
 * İstek yönlendirme
 * ============================================================ */

let MEMO_ = {};
let COACH_ = null; // { id, name, admin } — istek boyunca giriş yapmış hoca
let PHOTO_ = null; // kilit dışında Drive'a yüklenmiş öğün fotoğrafının adresi (yalnızca sunucu doldurur)
let PSNAP_ = null; // istek boyunca betik özelliklerinin anlık kopyası (her okuma ayrı bir ağ çağrısı olmasın)
let REQ_ = {};
let TOUCH_ = {}; // bu istekte değişen veri kapsamları (önbellek sürümleri bunlara göre yenilenir)
let WHO_ = null; // öğrenci isteğinde { id, coach } (önbellek anahtarı için)

/** Önbellek anahtarına giren API sürümü: yanıt biçimi değişen bir dağıtımdan sonra eski kayıtlar kullanılmaz */
const API_VER = '5';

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
  'admin.overview': adminOverview_,
  'admin.saveCoach': adminSaveCoach_,
  'admin.deleteCoach': adminDeleteCoach_,
  'admin.moveStudent': adminMoveStudent_,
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
  // Programdaki hareketi doğrulamak yalnızca okumadır: kilit dışında yapılır
  'student.logExercise': (d) => { PRE_ITEM_ = findRow_('AntrenmanProgramlari', 'ID', String(d.HareketID || '')); },
};
let PRE_ITEM_ = null;
/** Öğrenci yazmaları kimlik doğrulamasını (Öğrenciler sekmesi okuması) kilit dışında yapar. Öğrencinin kendi satırını
 *  değiştiren ya da kalan dersine göre karar veren işlemler bu satırı kilit içinde yeniden okur. */
const STUDENT_ROW_FRESH = { 'student.checkin': 1, 'student.cancelAppointment': 1, 'student.requestAppointment': 1 };
/** Kilit almadan çalışan işlemler. Giriş de buradadır: öğrenci girişi yalnızca okur, antrenör girişi tek bir
 *  atomik özellik yazmasıyla oturum açar (önceden giriş, tüm panel verisini kilit altında hazırlayıp diğer
 *  kullanıcıların kayıtlarını bekletiyordu). */
const READ_ONLY = { 'ping': 1, 'login': 1, 'coach.dashboard': 1, 'coach.studentDetail': 1, 'coach.details': 1, 'student.dashboard': 1, 'admin.overview': 1 };

/** Ekranların okuduğu sekmeler: "Google Sheets API" gelişmiş hizmeti açıksa hepsi TEK istekte okunur (batchGet).
 *  Kapalıysa her sekme ayrı okunur (eski davranış). Açmak için: Apps Script > Hizmetler (+) > Google Sheets API > Ekle. */
const ALL_DATA = ['Ogrenciler', 'AntrenmanProgramlari', 'OgunKayitlari', 'AntrenmanKayitlari', 'GelisimLog', 'Randevular', 'Musaitlik'];
const NEEDS = {
  'student.dashboard': ALL_DATA,
  'coach.dashboard': ALL_DATA,
  'coach.studentDetail': ALL_DATA.slice(0, 6),
  'coach.details': ALL_DATA.slice(0, 6),
  'admin.overview': ['Ogrenciler', 'Hocalar', 'AntrenmanProgramlari', 'OgunKayitlari', 'AntrenmanKayitlari', 'GelisimLog'],
  'login': ALL_DATA.concat(['Hocalar']),
};

/** Okuma sonuçları CacheService'te 10 dk tutulur; herhangi bir yazma işlemi DATA_VER'i değiştirip önbelleği geçersiz kılar. */
const CACHEABLE = { 'coach.dashboard': 1, 'coach.studentDetail': 1, 'coach.details': 1, 'student.dashboard': 1, 'admin.overview': 1 };
const NO_BUMP = { 'ping': 1, 'login': 1 };

function handle_(req) {
  MEMO_ = {};
  COACH_ = null;
  PHOTO_ = null;
  PSNAP_ = null;
  TOUCH_ = {};
  WHO_ = null;
  REQ_ = req || {};
  try {
    const action = String(REQ_.action || '');
    const fn = ACTIONS[action];
    if (!fn) fail_('Bilinmeyen işlem: ' + action);
    ensureSetup_(false);
    const auth = () => {
      if (action.indexOf('coach.') === 0) return requireCoach_(REQ_.token);
      if (action.indexOf('admin.') === 0) return requireAdmin_(REQ_.token);
      if (action.indexOf('student.') === 0) return requireStudent_(REQ_.code);
      return {};
    };

    if (CACHEABLE[action]) {
      // Antrenör ve yönetici jetonu her istekte, önbelleğe bakmadan ÖNCE doğrulanır (ucuz: yalnızca özellik okuması).
      // Önceden yönetici ekranı (admin.overview) jetonsuz bir istekle önbellekten okunabiliyordu.
      const isStudent = action.indexOf('student.') === 0;
      let ctx = isStudent ? null : auth();
      const cache = cache_();
      const code = isStudent ? String(REQ_.code || '').trim().toUpperCase() : '';
      // Öğrenci: kod -> (öğrenci, hoca) eşlemesi önbellekte; isabette E-Tablo hiç okunmaz.
      // Anahtar erişim kodunu ve öğrencinin veri sürümünü içerir; kayıt yalnızca doğrulanmış bir istekle oluşur.
      if (isStudent && cache && code) {
        const w = cache.get('who_' + code);
        if (w) WHO_ = { id: w.split('|')[0], coach: w.split('|')[1] };
      }
      let key = cache && (!isStudent || WHO_) ? cacheKey_(action, REQ_.data) : '';
      if (key) {
        const hit = cache.get(key);
        if (hit) return text_('{"ok":true,"data":' + hit + '}');
      }
      prefetch_(NEEDS[action]);
      if (!ctx) ctx = auth();
      if (isStudent && cache) {
        const real = ctx.student.ID + '|' + coachOf_(ctx.student);
        if (!WHO_ || WHO_.id + '|' + WHO_.coach !== real) {
          WHO_ = { id: ctx.student.ID, coach: coachOf_(ctx.student) };
          try { cache.put('who_' + code, real, 21600); } catch (e) { /* önemsiz */ }
          key = cacheKey_(action, REQ_.data);
        }
      }
      const str = JSON.stringify(fn(REQ_.data || {}, ctx));
      if (key && str.length < 95000) {
        try { cache.put(key, str, 600); } catch (e) { /* önbellek dolu: önemsiz */ }
      }
      return text_('{"ok":true,"data":' + str + '}');
    }

    const input = REQ_.data || {};
    // Yavaş, kilit gerektirmeyen hazırlık (ör. öğün fotoğrafını Drive'a yüklemek) kilit alınmadan yapılır:
    // birkaç saniyelik yükleme sırasında diğer öğrencilerin ve antrenörün kayıtları beklemez.
    PRE_ITEM_ = null;
    if (action === 'login') prefetch_(NEEDS.login);
    if (action.indexOf('student.') === 0 || PRE_LOCK[action]) {
      const pre = auth();
      if (PRE_LOCK[action]) PRE_LOCK[action](input, pre);
    }
    const run = () => {
      if (STUDENT_ROW_FRESH[action]) invalidate_('Ogrenciler');
      return fn(input, auth());
    };
    let fresh;
    const data = READ_ONLY[action] ? run() : withLock_(() => {
      const r = run();
      if (!NO_BUMP[action]) bumpVersions_();
      return r;
    });
    // Ön yüz isterse, yazmadan hemen sonra ekranın güncel verisi aynı yanıtta döner (ikinci istek beklenmez).
    // Kilit bırakıldıktan SONRA hesaplanır: diğer kullanıcıların kayıtları bu okumayı beklemez. Sonuç önbelleğe de
    // yazılır; ekranın bir sonraki okuması sunucuda hazır bulur.
    const rf = REQ_.refresh;
    if (!READ_ONLY[action] && rf && CACHEABLE[rf.action] && rf.action.split('.')[0] === action.split('.')[0]) {
      try {
        prefetch_(NEEDS[rf.action]);
        const c2 = auth();
        if (c2.student) WHO_ = { id: c2.student.ID, coach: coachOf_(c2.student) };
        const obj = ACTIONS[rf.action](rf.data || {}, c2);
        const str = JSON.stringify(obj);
        fresh = { action: rf.action, data: obj };
        const cache = cache_();
        if (cache && str.length < 95000) cache.put(cacheKey_(rf.action, rf.data), str, 600);
      } catch (e) { /* yoksay: ekran kendi isteğiyle tazelenir */ }
    }
    return json_(fresh ? { ok: true, data: data === undefined ? null : data, fresh: fresh } : { ok: true, data: data === undefined ? null : data });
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

/** Önbellek anahtarı. Her ekran yalnızca kendi verisinin sürümüne bağlıdır: bir öğrencinin su/öğün kaydı başka
 *  öğrencilerin ve diğer hocaların önbelleğini geçersiz kılmaz (10 kişi aynı anda kullanırken isabet oranı yüksek kalır).
 *   VS_<öğrenci>: öğrencinin kendi kayıtları · VC_<hoca>: hocanın paneli · VK_<hoca>: hocanın boş randevu saatleri
 *   DATA_VER: her yazmada değişir (yönetici ekranı) */
function cacheKey_(action, data) {
  const v = (k) => prop_(k) || '0';
  const parts = [API_VER, action, today_(), REQ_.code ? String(REQ_.code).trim().toUpperCase() : '', COACH_ ? COACH_.id : '', JSON.stringify(data || {})];
  if (action === 'student.dashboard') {
    // Boş randevu saatleri o anki saate bağlı: 10 dakikalık dilimler
    parts.push(now_().slice(0, 4), v('VS_' + WHO_.id), v('VK_' + WHO_.coach));
  } else if (action === 'coach.studentDetail') parts.push(v('VS_' + (data && data.id)));
  else if (action === 'coach.dashboard' || action === 'coach.details') parts.push(v('VC_' + COACH_.id));
  else parts.push(v('DATA_VER'));
  return 'c_' + sha256_(parts.join('|'));
}

/** Yazılan satırlardan hangi önbellek kapsamlarının değiştiğini kaydeder */
function touch_(name, objs) {
  objs.forEach((o) => {
    if (name === 'Ogrenciler') {
      const c = coachOf_(o);
      TOUCH_['VS_' + o.ID] = 1; TOUCH_['VC_' + c] = 1; TOUCH_['VK_' + c] = 1;
    } else if (name === 'Musaitlik') {
      const c = o.HocaID || ADMIN_ID;
      TOUCH_['VC_' + c] = 1; TOUCH_['VK_' + c] = 1;
    } else if (name === 'Hocalar') {
      TOUCH_['VC_' + o.ID] = 1;
    } else if (o.OgrenciID) {
      TOUCH_['S:' + o.OgrenciID] = Math.max(TOUCH_['S:' + o.OgrenciID] || 0, name === 'Randevular' ? 2 : 1);
    }
  });
}

/** Yazmanın sonunda (kilit içinde) değişen kapsamların sürümlerini tek özellik yazmasıyla yeniler */
function bumpVersions_() {
  const v = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const set = { DATA_VER: v };
  const keys = Object.keys(TOUCH_);
  const byId = {};
  if (keys.some((k) => k.indexOf('S:') === 0)) table_('Ogrenciler').rows.forEach((r) => { byId[r.ID] = r; });
  keys.forEach((k) => {
    if (k.indexOf('S:') !== 0) { set[k] = v; return; }
    const id = k.slice(2), st = byId[id];
    set['VS_' + id] = v;
    if (st) {
      set['VC_' + coachOf_(st)] = v;
      if (TOUCH_[k] === 2) set['VK_' + coachOf_(st)] = v; // randevu: hocanın boş saatleri değişti
    }
  });
  props_().setProperties(set);
  if (PSNAP_) Object.keys(set).forEach((k) => { PSNAP_[k] = set[k]; });
  TOUCH_ = {};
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
const SH_ = {};
function sheet_(name) { return SH_[name] || (SH_[name] = ss_().getSheetByName(name)); }

/** Bir sekmenin başlık satırı. Her kayıt eklemede tüm sekmeyi okumamak için betik özelliklerinde tutulur
 *  (kurulumda ve sekme her okunduğunda kendini günceller). */
function headers_(name) {
  if (MEMO_[name]) return MEMO_[name].headers;
  const v = prop_('HDR_' + name);
  if (v) { try { return JSON.parse(v); } catch (e) { /* bozuk: yeniden okunur */ } }
  const sh = sheet_(name);
  const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
  setProp_('HDR_' + name, JSON.stringify(h));
  return h;
}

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
    // Antrenman kayıtlarına kimlik sütunu eklendiği gün: o güne kadarki kayıtların kimliği yoktur (bir kez tam okumayla bulunur)
    if (name === 'AntrenmanKayitlari' && !prop_('XID_SINCE')) setProp_('XID_SINCE', sh.getLastRow() > 1 ? today_() : '0000-00-00');
    // Sayı olmayan tüm sütunlar düz metin: Sheets tarih/saat/kod ("8-10", "09:00", "KAYA42") değerlerini
    // otomatik dönüştürmez ve "=" ile başlayan girişler formül olarak çalışmaz.
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    headers.forEach((h, i) => {
      if (h && NUMERIC.indexOf(h) === -1) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
    setProp_('HDR_' + name, JSON.stringify(headers));
    SH_[name] = sh;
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
  const sh = sheet_(name);
  const values = sh.getDataRange().getValues();
  const headers = (values[0] || []).map(String);
  const cols = colTypes_(headers);
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const o = rowObj_(cols, values[i], i + 1);
    if (o) rows.push(o);
  }
  const hj = JSON.stringify(headers);
  if (prop_('HDR_' + name) !== hj) setProp_('HDR_' + name, hj); // sütunlar elle değiştiyse kayıtlı başlığı düzelt
  MEMO_[name] = { sh: sh, headers: headers, rows: rows };
  return MEMO_[name];
}

/** Birden çok sekmeyi Sheets API ile tek istekte okuyup istek içi önbelleğe koyar. Hizmet kapalıysa, hata olursa
 *  veya bir sekmede beklenmeyen biçimde tarih/saat hücresi varsa o sekme normal yoldan okunur. */
function prefetch_(names) {
  if (!names || typeof Sheets === 'undefined' || !Sheets.Spreadsheets || prop_('NO_BATCH')) return;
  const todo = names.filter((n) => !MEMO_[n]);
  if (todo.length < 2) return;
  let res;
  try {
    res = Sheets.Spreadsheets.Values.batchGet(ssId_(), { ranges: todo.map((n) => "'" + n + "'"), valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' });
  } catch (e) {
    return; // API yetkisi yok / kota: normal okuma
  }
  (res.valueRanges || []).forEach((vr, i) => {
    const name = todo[i];
    const values = vr.values || [];
    const headers = (values[0] || []).map(String);
    if (!headers.length) return;
    const cols = colTypes_(headers);
    const rows = [];
    for (let r = 1; r < values.length; r++) {
      const line = values[r];
      for (let c = 0; c < cols.length; c++) {
        const h = cols[c][1], v = line[cols[c][0]];
        if (v === undefined || v === '') continue;
        if (DATE_COLS.indexOf(h) > -1 && !/^\d{4}-\d{2}-\d{2}/.test(String(v))) return; // hücre tarih biçiminde: güvenli yol
        if (TIME_COLS.indexOf(h) > -1 && !/^\d{1,2}:\d{2}$/.test(String(v))) return;
      }
      const o = rowObj_(cols, line, r + 1);
      if (o) rows.push(o);
    }
    MEMO_[name] = { headers: headers, rows: rows };
  });
}
function ssId_() {
  let id = prop_('SS_ID');
  if (!id) { id = ss_().getId(); setProp_('SS_ID', id); }
  return id;
}

/** Sütun türü bir kez belirlenir (her hücrede NUMERIC/TIME_COLS listesinde arama yapılmasın; büyük sekmelerde belirgin hız) */
function colTypes_(headers) {
  const cols = [];
  headers.forEach((h, j) => { if (h) cols.push([j, h, NUMERIC.indexOf(h) > -1 ? 1 : TIME_COLS.indexOf(h) > -1 ? 2 : 0]); });
  return cols;
}
function rowObj_(cols, r, rowNum) {
  let empty = true;
  for (let j = 0; j < r.length; j++) { if (r[j] !== '' && r[j] !== null) { empty = false; break; } }
  if (empty) return null;
  const o = { _row: rowNum };
  for (let c = 0; c < cols.length; c++) {
    const j = cols[c][0], h = cols[c][1], kind = cols[c][2], v = r[j];
    if (kind === 0 && typeof v === 'string') o[h] = v; // en sık durum: düz metin
    else if (kind === 1 && typeof v === 'number') o[h] = isFinite(v) ? v : 0;
    else o[h] = norm_(h, v);
  }
  return o;
}

/** Tek bir kaydı, tüm sekmeyi okumadan kimliğiyle bulur (E-Tablo içinde arama: sekme büyüdükçe yavaşlamaz).
 *  Bulunan satır { _row, ...alanlar } olarak döner; yoksa null. */
function findRow_(name, idCol, id) {
  if (MEMO_[name]) return MEMO_[name].rows.find((r) => r[idCol] === id) || null;
  const headers = headers_(name);
  const col = headers.indexOf(idCol) + 1;
  if (!col || !id) return null;
  const sh = sheet_(name);
  const hit = sh.createTextFinder(String(id)).matchEntireCell(true).findAll().filter((c) => c.getColumn() === col && c.getRow() > 1)[0];
  if (!hit) return null;
  const o = rowObj_(colTypes_(headers), sh.getRange(hit.getRow(), 1, 1, headers.length).getValues()[0], hit.getRow());
  return o && o[idCol] === id ? o : null;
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

function rowOf_(headers, obj) { return headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h])); }

/** Sekmede yeterli satır yoksa ekler (yeni E-Tablo sekmeleri 1000 satırla başlar). */
function ensureRows_(sh, headers, lastRow) {
  const max = sh.getMaxRows();
  if (lastRow <= max) return;
  const add = lastRow - max + 1000;
  sh.insertRowsAfter(max, add);
  headers.forEach((h, i) => {
    if (h && NUMERIC.indexOf(h) === -1) sh.getRange(max + 1, i + 1, add, 1).setNumberFormat('@');
  });
}

/** Kayıt ekler. Sekmenin tamamı okunmaz: başlıklar kayıtlı, son satır tek çağrıyla bulunur. Satır yetmezse
 *  (nadir) sekme büyütülüp yeniden denenir. */
function insert_(name, objs) {
  if (!objs.length) return;
  const headers = headers_(name);
  const sh = sheet_(name);
  const start = sh.getLastRow() + 1;
  const values = objs.map((o) => rowOf_(headers, o));
  try {
    sh.getRange(start, 1, objs.length, headers.length).setValues(values);
  } catch (e) {
    ensureRows_(sh, headers, start + objs.length - 1);
    sh.getRange(start, 1, objs.length, headers.length).setValues(values);
  }
  touch_(name, objs);
  invalidate_(name);
}

function update_(name, obj) {
  const headers = headers_(name);
  sheet_(name).getRange(obj._row, 1, 1, headers.length).setValues([rowOf_(headers, obj)]);
  touch_(name, [obj]);
  MEMO_.__free = null; // nesne yerinde güncellendi; gruplanmış satırlar aynı nesneleri gösterir
}

function delete_(name, objs) {
  if (!objs.length) return;
  touch_(name, objs);
  if (objs.length <= 2) {
    const sh = sheet_(name);
    objs.map((o) => o._row).sort((a, b) => b - a).forEach((r) => sh.deleteRow(r));
    invalidate_(name);
    return;
  }
  // Çok satır silinirken her satır ayrı bir E-Tablo çağrısı olmasın: kalan satırlar tek seferde yeniden yazılır
  const sh = sheet_(name);
  const del = {};
  objs.forEach((o) => { del[o._row] = 1; });
  const last = sh.getLastRow();
  if (last >= 2) {
    const width = Math.max(headers_(name).length, sh.getLastColumn());
    const range = sh.getRange(2, 1, last - 1, width);
    const keep = range.getValues().filter((_, i) => !del[i + 2]);
    range.clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, width).setValues(keep);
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

function checkPassword_(c, password) { return sha256_(c.salt + '|' + String(password || '')) === c.hash; }

/** Hesap kilidi (kullanıcı adına göre): 5 hatalı denemede 5 dk */
function failLogin_(user) {
  const fails = Number(prop_('LF_' + user) || 0) + 1;
  if (fails >= CONFIG.MAX_LOGIN_FAILS) {
    const set = {};
    set['LL_' + user] = String(Date.now() + 5 * 60000);
    set['LF_' + user] = '0';
    props_().setProperties(set);
  } else {
    setProp_('LF_' + user, fails);
  }
  fail_('Kullanıcı adı veya şifre hatalı.');
}

function coachByUser_(user) {
  return table_('Hocalar').rows.find((r) => normUser_(r.KullaniciAdi) === user) || null;
}

/** Giriş. Hız için yanıtta ilk ekranın verisi de (dashboard) döner: uygulama girişten sonra ikinci bir istek beklemez. */
function login_(d) {
  if (d.role === 'coach') {
    const user = normUser_(d.username === undefined ? CONFIG.YONETICI_KULLANICI : d.username);
    const pass = String((d.password === undefined ? d.pin : d.password) || '');
    const isAdminUser = user === normUser_(CONFIG.YONETICI_KULLANICI);
    const h = isAdminUser ? null : coachByUser_(user);
    if (!isAdminUser && !h) fail_('Kullanıcı adı veya şifre hatalı.');
    const lockUntil = Number(prop_('LL_' + user) || 0);
    if (Date.now() < lockUntil) fail_('Çok fazla hatalı deneme. ' + Math.ceil((lockUntil - Date.now()) / 60000) + ' dakika sonra tekrar deneyin.');
    let who;
    if (isAdminUser) {
      // Şifre Code.gs'deki satırdan gelir; özeti betik özelliklerinde de tutulur. Böylece Code.gs'nin yeni sürümü
      // yapıştırılıp satır boş kalsa bile yönetici girişi bozulmaz (yeni şifre yazılırsa o geçerli olur).
      const adminHash = (p) => sha256_('fitiko-yonetici|' + p);
      if (CONFIG.YONETICI_SIFRE && prop_('YS_HASH') !== adminHash(String(CONFIG.YONETICI_SIFRE))) setProp_('YS_HASH', adminHash(String(CONFIG.YONETICI_SIFRE)));
      if (!CONFIG.YONETICI_SIFRE && !prop_('YS_HASH')) fail_('Yönetici şifresi henüz ayarlanmamış. Code.gs içindeki YONETICI_SIFRE satırına şifreni yazıp yeni sürüm olarak dağıt.');
      if (CONFIG.YONETICI_SIFRE ? pass !== String(CONFIG.YONETICI_SIFRE) : adminHash(pass) !== prop_('YS_HASH')) failLogin_(user);
      who = { id: ADMIN_ID, name: CONFIG.YONETICI_KULLANICI, admin: true };
    } else {
      if (!checkPassword_({ salt: h.Salt, hash: h.Hash }, pass)) failLogin_(user);
      if (!h.Aktif) fail_('Bu hoca hesabı pasif. Yöneticiyle iletişime geç.');
      who = { id: h.ID, name: h.AdSoyad, admin: false };
    }
    const token = id_('t') + id_('') + id_('');
    const set = {};
    set['TOK_' + token] = [Date.now() + CONFIG.TOKEN_DAYS * 86400000, who.id, who.admin ? 1 : 0, encodeURIComponent(who.name || '')].join('|');
    if (prop_('LF_' + user) && prop_('LF_' + user) !== '0') set['LF_' + user] = '0';
    props_().setProperties(set); // tek yazma çağrısı
    cleanupTokens_();
    COACH_ = who;
    let dashboard = null;
    try { dashboard = coachDashboard_(); } catch (e) { /* panel ayrıca yüklenir */ }
    return { role: 'coach', token: token, name: who.name, admin: who.admin, mustChange: false, dashboard: dashboard };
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
  const dead = Object.keys(PSNAP_).filter((k) => k.indexOf('TOK_') === 0 && Number(String(PSNAP_[k]).split('|')[0]) < now);
  if (!dead.length) return;
  const p = props_();
  dead.forEach((k) => { p.deleteProperty(k); delete PSNAP_[k]; });
}

/** Bir hocanın (veya herkesin) oturumlarını kapat */
function dropTokens_(coachId, keepToken) {
  const p = props_();
  const all = p.getProperties();
  Object.keys(all).forEach((k) => {
    if (k.indexOf('TOK_') !== 0 || k === 'TOK_' + keepToken) return;
    if (!coachId || String(all[k]).split('|')[1] === coachId) p.deleteProperty(k);
  });
}

/** Oturum: "bitiş|hocaID|yönetici" (eski biçimdeki oturumlar geçersizdir, yeniden giriş istenir) */
function requireCoach_(token) {
  const v = token ? String(prop_('TOK_' + token) || '') : '';
  const parts = v.split('|');
  if (parts.length < 3 || Number(parts[0]) < Date.now()) fail_('AUTH: Oturum süresi doldu, tekrar giriş yapın.');
  let name = parts[1] === ADMIN_ID ? CONFIG.YONETICI_KULLANICI : '';
  if (!name && parts[3]) { try { name = decodeURIComponent(parts[3]); } catch (e) { /* eski oturum: adı sekmeden okunur */ } }
  COACH_ = { id: parts[1], admin: parts[2] === '1', name: name };
  return { coach: true };
}

function requireAdmin_(token) {
  requireCoach_(token);
  if (!COACH_.admin) fail_('Bu işlem için yönetici girişi gerekli.');
  return { coach: true, admin: true };
}

const coachOf_ = (st) => st.HocaID || ADMIN_ID;

/** Giriş yapmış hocanın öğrencileri */
function myStudents_() {
  return table_('Ogrenciler').rows.filter((r) => coachOf_(r) === COACH_.id);
}

/** Öğrenci bu hocanın değilse "bulunamadı" (başka hocanın öğrencisine erişilemez) */
function myStudent_(id) {
  const st = table_('Ogrenciler').rows.find((r) => r.ID === id);
  if (!st || coachOf_(st) !== COACH_.id) fail_('Öğrenci bulunamadı.');
  return st;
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

/** Hoca kendi şifresini değiştirir. Yönetici şifresi yalnızca Code.gs'den değişir. */
function coachChangeCredentials_(d) {
  if (COACH_.id === ADMIN_ID) fail_('Yönetici şifresi Code.gs içindeki YONETICI_SIFRE satırından değiştirilir.');
  const h = table_('Hocalar').rows.find((r) => r.ID === COACH_.id);
  if (!h) fail_('Hesap bulunamadı.');
  if (!checkPassword_({ salt: h.Salt, hash: h.Hash }, d.currentPassword)) fail_('Mevcut şifre hatalı.');
  const pass = String(d.newPassword || '');
  if (pass.length < 6) fail_('Yeni şifre en az 6 karakter olmalı.');
  h.Salt = id_('s') + id_('');
  h.Hash = sha256_(h.Salt + '|' + pass);
  update_('Hocalar', h);
  dropTokens_(h.ID, REQ_.token);
  return { username: h.KullaniciAdi };
}

/* ============================================================
 * Yönetici işlemleri
 * ============================================================ */

function publicCoach_(h) {
  return { ID: h.ID, AdSoyad: h.AdSoyad, KullaniciAdi: h.KullaniciAdi, Telefon: h.Telefon, Aktif: !!h.Aktif, KayitTarihi: h.KayitTarihi };
}

/** Tüm hocalar ve her hocanın öğrencileri (yönetici kontrol ekranı) */
function adminOverview_() {
  const today = today_();
  const byCoach = {};
  table_('Ogrenciler').rows.forEach((st) => {
    const o = { ID: st.ID, AdSoyad: st.AdSoyad, ErisimKodu: st.ErisimKodu, Hedef: st.Hedef, KalanDers: st.KalanDers, ToplamDers: st.ToplamDers,
      KayitTarihi: st.KayitTarihi, lastActivity: studentStatus_(st, today).lastActivity };
    (byCoach[coachOf_(st)] = byCoach[coachOf_(st)] || []).push(o);
  });
  const sortS = (a) => (a || []).sort((x, y) => String(x.AdSoyad).localeCompare(String(y.AdSoyad), 'tr'));
  const coaches = table_('Hocalar').rows.map((h) => { const o = publicCoach_(h); o.students = sortS(byCoach[h.ID]); return o; })
    .sort((a, b) => String(a.AdSoyad).localeCompare(String(b.AdSoyad), 'tr'));
  const known = {};
  coaches.forEach((c) => { known[c.ID] = 1; });
  // Hocası silinmiş öğrenciler yöneticide görünür
  const mine = sortS([].concat(byCoach[ADMIN_ID] || [], ...Object.keys(byCoach).filter((k) => k !== ADMIN_ID && !known[k]).map((k) => byCoach[k])));
  return { admin: { ID: ADMIN_ID, AdSoyad: CONFIG.YONETICI_KULLANICI, students: mine }, coaches: coaches };
}

/** Hoca ekle / düzenle. Yeni hocada şifre zorunlu; düzenlemede şifre yazılırsa sıfırlanır. */
function adminSaveCoach_(d) {
  const c = d.coach || {};
  const name = String(c.AdSoyad || '').trim().slice(0, 60);
  if (!name) fail_('Hocanın adını yaz.');
  const user = normUser_(c.KullaniciAdi);
  if (!/^[a-z0-9çğıöşü._-]{3,30}$/.test(user)) fail_('Kullanıcı adı 3-30 karakter olmalı (harf, rakam, . _ -). Boşluk kullanma.');
  if (user === normUser_(CONFIG.YONETICI_KULLANICI)) fail_('Bu kullanıcı adı yöneticiye ait.');
  const t = table_('Hocalar');
  const existing = c.ID ? t.rows.find((r) => r.ID === c.ID) : null;
  if (c.ID && !existing) fail_('Hoca bulunamadı.');
  if (t.rows.some((r) => normUser_(r.KullaniciAdi) === user && (!existing || r.ID !== existing.ID))) fail_('Bu kullanıcı adı başka bir hocada kullanılıyor.');
  const pass = String(c.Sifre || '');
  if (!existing && pass.length < 6) fail_('Şifre en az 6 karakter olmalı.');
  if (existing && pass && pass.length < 6) fail_('Yeni şifre en az 6 karakter olmalı.');
  const o = existing || { ID: id_('k'), KayitTarihi: today_(), Aktif: 1 };
  o.AdSoyad = name;
  o.KullaniciAdi = user;
  o.Telefon = String(c.Telefon || '').trim().slice(0, 30);
  if (c.Aktif !== undefined) o.Aktif = c.Aktif ? 1 : 0;
  if (pass) {
    o.Salt = id_('s') + id_('');
    o.Hash = sha256_(o.Salt + '|' + pass);
  }
  if (existing) update_('Hocalar', o); else insert_('Hocalar', [o]);
  if (existing && (pass || !o.Aktif)) dropTokens_(o.ID); // şifre değişti / pasif: açık oturumları kapat
  return publicCoach_(o);
}

/** Hocayı sil: öğrencileri yöneticiye geçer (veri kaybolmaz), müsaitlik saatleri ve oturumları silinir */
function adminDeleteCoach_(d) {
  const h = table_('Hocalar').rows.find((r) => r.ID === d.id);
  if (!h) fail_('Hoca bulunamadı.');
  const moved = table_('Ogrenciler').rows.filter((r) => r.HocaID === h.ID);
  touch_('Ogrenciler', moved);
  moved.forEach((r) => { r.HocaID = ''; update_('Ogrenciler', r); });
  const slots = table_('Musaitlik').rows.filter((r) => r.HocaID === h.ID);
  if (slots.length) delete_('Musaitlik', slots);
  delete_('Hocalar', [h]);
  dropTokens_(h.ID);
  return { moved: moved.length };
}

/** Öğrenciyi başka bir hocaya (veya yöneticiye) taşı */
function adminMoveStudent_(d) {
  const st = table_('Ogrenciler').rows.find((r) => r.ID === d.studentId);
  if (!st) fail_('Öğrenci bulunamadı.');
  const to = d.coachId || ADMIN_ID;
  if (to !== ADMIN_ID && !table_('Hocalar').rows.some((r) => r.ID === to)) fail_('Hoca bulunamadı.');
  touch_('Ogrenciler', [st]); // eski hocanın paneli ve boş saatleri de değişir
  st.HocaID = to === ADMIN_ID ? '' : to;
  update_('Ogrenciler', st);
  return { ok: true };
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

/** Bir hocanın haftalık müsaitliği */
function availability_(coachId) {
  return table_('Musaitlik').rows
    .filter((r) => (r.HocaID || ADMIN_ID) === coachId && DAYS.indexOf(r.Gun) > -1 && isHm_(r.Baslangic) && isHm_(r.Bitis))
    .map((r) => ({ Gun: r.Gun, Baslangic: r.Baslangic, Bitis: r.Bitis, SlotDakika: r.SlotDakika || 60 }));
}

/** Bir hocanın önümüzdeki günlerdeki boş randevu saatleri: { "2026-12-07": ["09:00","10:00"], ... }
 *  (istek içinde hoca başına bir kez hesaplanır) */
function freeSlots_(coachId) {
  if (!MEMO_.__free) MEMO_.__free = {};
  if (!MEMO_.__free[coachId]) MEMO_.__free[coachId] = computeFreeSlots_(coachId);
  return MEMO_.__free[coachId];
}
function computeFreeSlots_(coachId) {
  const today = today_(), now = now_(), last = addDays_(today, CONFIG.BOOKING_DAYS);
  const alive = {};
  table_('Ogrenciler').rows.forEach((s) => { if (coachOf_(s) === coachId) alive[s.ID] = 1; });
  // Gün -> o gündeki aktif randevuların başlangıç dakikaları (silinmiş öğrencilerin kayıtları saati kapatmaz)
  const taken = {};
  table_('Randevular').rows.forEach((r) => {
    if ((r.Durum === 'Bekliyor' || r.Durum === 'Onayli') && alive[r.OgrenciID] && r.Tarih >= today && r.Tarih <= last && isHm_(r.Saat)) {
      (taken[r.Tarih] = taken[r.Tarih] || []).push(toMin_(r.Saat));
    }
  });
  const avail = availability_(coachId);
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

function isFreeSlot_(date, time, coachId) {
  const s = freeSlots_(coachId);
  return !!(s[date] && s[date].indexOf(time) > -1);
}

/* ============================================================
 * Antrenör işlemleri
 * ============================================================ */

function coachDashboard_() {
  const today = today_();
  const mine = myStudents_();
  const ids = {};
  mine.forEach((s) => { ids[s.ID] = 1; });
  const students = mine
    .map((s) => { const o = publicStudent_(s); o.durum = studentStatus_(s, today); return o; })
    .sort((a, b) => String(a.AdSoyad).localeCompare(String(b.AdSoyad), 'tr'));
  const from = addDays_(today, -14);
  const appts = table_('Randevular').rows.filter((r) => ids[r.OgrenciID] && (r.Tarih >= from || r.Durum === 'Bekliyor'));
  let name = COACH_.name;
  if (!name) { const h = table_('Hocalar').rows.find((r) => r.ID === COACH_.id); name = h ? h.AdSoyad : ''; }
  return { students: students, appointments: appointmentsView_(appts), availability: availability_(COACH_.id), credsDefault: false,
    username: name, isAdmin: !!COACH_.admin };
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
  const existing = s.ID ? myStudent_(s.ID) : null;
  if (!code) code = existing ? existing.ErisimKodu : generateCode_(name);
  if (t.rows.some((r) => String(r.ErisimKodu).toUpperCase() === code && (!existing || r.ID !== existing.ID))) fail_('Bu erişim kodu başka bir öğrencide kullanılıyor.');

  const kilo = num_(s.BaslangicKilo, 0, 400, 0);
  const o = existing || { ID: id_('o'), KayitTarihi: today_(), GuncelKilo: kilo, HocaID: COACH_.id === ADMIN_ID ? '' : COACH_.id };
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
  const st = myStudent_(d.id);
  delete_('AntrenmanProgramlari', table_('AntrenmanProgramlari').rows.filter((r) => r.OgrenciID === st.ID));
  table_('Randevular').rows
    .filter((r) => r.OgrenciID === st.ID && (r.Durum === 'Bekliyor' || r.Durum === 'Onayli'))
    .forEach((r) => { r.Durum = 'Iptal'; update_('Randevular', r); });
  delete_('Ogrenciler', [st]);
  return true;
}

function coachStudentDetail_(d) {
  return studentDetail_(myStudent_(d.id));
}

/** Birden çok öğrencinin detayı tek istekte (antrenör panelinde arka planda ön yükleme için) */
function coachDetails_(d) {
  const want = {};
  (d.ids || []).slice(0, 30).forEach((id) => { want[id] = 1; });
  const out = {};
  myStudents_().forEach((st) => { if (want[st.ID]) out[st.ID] = studentDetail_(st); });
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
  const st = myStudent_(d.studentId);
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
  const st = myStudent_(d.studentId);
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
    return { Gun: s.Gun, Baslangic: s.Baslangic, Bitis: s.Bitis, SlotDakika: Math.round(num_(s.SlotDakika, 15, 240, 60)), HocaID: COACH_.id };
  });
  const old = table_('Musaitlik').rows.filter((r) => (r.HocaID || ADMIN_ID) === COACH_.id);
  if (old.length) delete_('Musaitlik', old);
  if (rows.length) insert_('Musaitlik', rows);
  return availability_(COACH_.id);
}

/** Durum değişikliği; "Tamamlandi" olunca paketten 1 ders düşer, geri alınırsa iade edilir. */
function setStatus_(appt, status) {
  if (STATUSES.indexOf(status) === -1) fail_('Geçersiz durum.');
  const st = table_('Ogrenciler').rows.find((r) => r.ID === appt.OgrenciID);
  if (status === 'Onayli' || status === 'Bekliyor') {
    const clash = st && sameCoachClash_(coachOf_(st), appt.Tarih, appt.Saat, appt.RandevuID);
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

/** Aynı hocanın öğrencilerinde o tarih/saatte aktif randevu var mı */
function sameCoachClash_(coachId, tarih, saat, exceptId) {
  const of = {};
  table_('Ogrenciler').rows.forEach((s) => { of[s.ID] = coachOf_(s); });
  return table_('Randevular').rows.some((r) => r.RandevuID !== exceptId && r.Tarih === tarih && r.Saat === saat &&
    (r.Durum === 'Onayli' || r.Durum === 'Bekliyor') && of[r.OgrenciID] === coachId);
}

function coachSetAppointment_(d) {
  const appt = table_('Randevular').rows.find((r) => r.RandevuID === d.id);
  if (!appt) fail_('Randevu bulunamadı.');
  myStudent_(appt.OgrenciID);
  const kalan = setStatus_(appt, d.status);
  return { appointment: clean_(appt), KalanDers: kalan };
}

function coachCreateAppointment_(d) {
  const st = myStudent_(d.studentId);
  if (!isYmd_(d.Tarih) || !isHm_(d.Saat)) fail_('Tarih ve saat seçin.');
  if (d.Tarih < addDays_(today_(), -30)) fail_('Bu kadar eski bir tarihe randevu eklenemez.');
  if (sameCoachClash_(coachOf_(st), d.Tarih, d.Saat, '')) fail_('Bu saatte başka bir aktif randevu var.');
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
    freeSlots: freeSlots_(coachOf_(st)),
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

/** Su: +ml ekler; -ml geri alır. Su, öğrenci başına günde tek satırdır ve satırın kimliği öğrenci + tarihten
 *  türetilir: satır, sekmenin tamamı okunmadan doğrudan bulunur (sekme büyüdükçe her bardak yavaşlamaz).
 *  O günün su toplamını (litre) döner. */
function studentWater_(d, ctx) {
  const st = ctx.student;
  const date = isYmd_(d.Tarih) ? d.Tarih : today_();
  const ml = Math.round(num_(d.ml, -2000, 2000, 250));
  const wid = 'w_' + st.ID + '_' + date;
  let row = findRow_('OgunKayitlari', 'KayitID', wid);
  // Eski sürümden kalan (rastgele kimlikli) su satırları: yalnızca geri almada ve o gün için yeni satır yoksa aranır
  let legacy = [];
  if (!row && ml < 0) {
    legacy = table_('OgunKayitlari').rows.filter((m) => m.OgrenciID === st.ID && m.Tarih === date && m.OgunTipi === 'Su')
      .sort((a, b) => String(a.Zaman).localeCompare(String(b.Zaman)));
    row = legacy.pop() || null;
  }
  const setWater = (r, litre) => {
    r.SuLitre = Math.round(litre * 1000) / 1000;
    r.Aciklama = Math.round(r.SuLitre * 1000) + ' ml su';
    r.Zaman = stamp_();
    update_('OgunKayitlari', r);
  };
  let total = 0;
  if (ml > 0) {
    if (row) { setWater(row, row.SuLitre + ml / 1000); total = row.SuLitre; }
    else {
      insert_('OgunKayitlari', [{ KayitID: wid, Tarih: date, OgrenciID: st.ID, OgunTipi: 'Su', Aciklama: ml + ' ml su', Kalori: 0, Protein: 0, SuLitre: ml / 1000, Zaman: stamp_() }]);
      total = ml / 1000;
    }
  } else if (ml < 0 && row) {
    const left = row.SuLitre + ml / 1000;
    if (left > 0.0005) { setWater(row, left); total = row.SuLitre; }
    else delete_('OgunKayitlari', [row]);
  } else if (row) total = row.SuLitre;
  total += legacy.reduce((a, m) => a + m.SuLitre, 0);
  return Math.round(total * 1000) / 1000;
}

/** Antrenman kaydı: öğrenci + gün + hareket başına tek satır, kimliği bunlardan türetilir (tam okuma gerekmez).
 *  Kimlik sütunundan önceki günlere ait eski kayıtlar bir kez tam okumayla bulunur. */
function studentLogExercise_(d, ctx) {
  const st = ctx.student;
  const item = PRE_ITEM_ || findRow_('AntrenmanProgramlari', 'ID', String(d.HareketID || ''));
  if (!item || item.OgrenciID !== st.ID) fail_('Hareket programda bulunamadı.');
  const date = isYmd_(d.Tarih) ? d.Tarih : today_();
  const xid = 'x_' + st.ID + '_' + date + '_' + item.ID;
  let existing = findRow_('AntrenmanKayitlari', 'KayitID', xid);
  if (!existing && date <= (prop_('XID_SINCE') || '0000')) {
    existing = table_('AntrenmanKayitlari').rows.find((r) => r.OgrenciID === st.ID && r.Tarih === date && r.HareketID === item.ID) || null;
  }
  const o = existing || { Tarih: date, OgrenciID: st.ID, HareketID: item.ID };
  o.KayitID = xid;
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
  if (!isFreeSlot_(d.Tarih, d.Saat, coachOf_(st))) fail_('Bu saat artık müsait değil. Başka bir saat seç.');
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
    freeSlots: freeSlots_(coachOf_(st)),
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
