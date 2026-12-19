// Google Apps Script ortamının küçük bir taklidi.
// Demo modunda (ve testlerde) apps-script/Code.gs dosyasının KENDİSİ bu taklit ortamda çalıştırılır;
// böylece demo ile gerçek sunucu aynı iş kurallarını kullanır. Veri tarayıcıda tutulur.

class Range {
  constructor(sheet, row, col, nr, nc) {
    Object.assign(this, { sheet, row, col, nr, nc });
    this.check();
  }
  check() {
    if (this.row < 1 || this.col < 1 || this.row + this.nr - 1 > this.sheet.getMaxRows()) throw new Error("Aralığın koordinatları sayfanın boyutlarının dışında.");
    return this;
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const src = this.sheet.data[this.row - 1 + r] || [];
      const line = [];
      for (let c = 0; c < this.nc; c++) {
        const v = src[this.col - 1 + c];
        line.push(v === undefined || v === null ? "" : v);
      }
      out.push(line);
    }
    return out;
  }
  setValues(values) {
    if (values.length !== this.nr || values.some((l) => l.length !== this.nc)) throw new Error("setValues: boyut uyuşmuyor");
    values.forEach((line, r) => {
      const idx = this.row - 1 + r;
      while (this.sheet.data.length <= idx) this.sheet.data.push([]);
      line.forEach((v, c) => (this.sheet.data[idx][this.col - 1 + c] = v));
    });
    return this;
  }
  clearContent() {
    this.setValues(Array.from({ length: this.nr }, () => Array(this.nc).fill("")));
    return this;
  }
  setNumberFormat() {
    return this;
  }
  getRow() {
    return this.row;
  }
  getColumn() {
    return this.col;
  }
}

/** Gerçek TextFinder'ın kullanılan kısmı: tam hücre eşleşmesi, yukarıdan aşağı */
class TextFinder {
  constructor(sheet, text) {
    Object.assign(this, { sheet, text: String(text), whole: false });
  }
  matchEntireCell(v) {
    this.whole = !!v;
    return this;
  }
  findAll() {
    const out = [];
    this.sheet.data.forEach((line, r) =>
      (line || []).forEach((v, c) => {
        const s = v === undefined || v === null ? "" : String(v);
        if (this.whole ? s === this.text : s.includes(this.text)) out.push(new Range(this.sheet, r + 1, c + 1, 1, 1));
      })
    );
    return out;
  }
  findNext() {
    return this.findAll()[0] || null;
  }
}

// Gerçek Sheets gibi: sekme 1000 satırla başlar, sınır dışı aralık hata verir, deleteRow satır sayısını azaltır.
class Sheet {
  constructor(name, data, meta) {
    this.name = name;
    this.data = data;
    this.meta = meta;
  }
  getName() { return this.name; }
  getLastRow() {
    for (let i = this.data.length - 1; i >= 0; i--) if ((this.data[i] || []).some((v) => v !== "" && v !== null && v !== undefined)) return i + 1;
    return 0;
  }
  getLastColumn() {
    let m = 0;
    for (const r of this.data) for (let i = (r || []).length - 1; i >= 0; i--) if (r[i] !== "" && r[i] !== null && r[i] !== undefined) { m = Math.max(m, i + 1); break; }
    return m;
  }
  getMaxRows() { return this.meta.max[this.name] ?? (this.meta.max[this.name] = 1000); }
  insertRowsAfter(after, n) { this.meta.max[this.name] = this.getMaxRows() + n; }
  getRange(row, col, nr = 1, nc = 1) { return new Range(this, row, col, nr, nc); }
  getDataRange() { return new Range(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  appendRow(values) {
    if (this.getLastRow() + 1 > this.getMaxRows()) this.insertRowsAfter(this.getMaxRows(), 1);
    this.data[this.getLastRow()] = [...values];
    return this;
  }
  deleteRow(r) {
    if (r < 1 || r > this.getMaxRows()) throw new Error("deleteRow: geçersiz satır");
    if (this.getMaxRows() <= 2) throw new Error("Sabitlenmemiş tüm satırlar silinemez.");
    this.data.splice(r - 1, 1);
    this.meta.max[this.name] = this.getMaxRows() - 1;
  }
  setFrozenRows() {}
  createTextFinder(text) { return new TextFinder(this, text); }
}

/**
 * @param {string} source  Code.gs içeriği
 * @param {{load: () => any, save: (state: any) => void}} storage
 * @param {{ sheetsApi?: boolean }} [opts]  sheetsApi: "Google Sheets API" gelişmiş hizmeti açıkmış gibi davran
 */
export function createGasRuntime(source, storage, opts = {}) {
  const state = storage.load() || { sheets: {}, props: {} };
  if (!state.max) state.max = {};
  const save = () => storage.save(state);
  const cacheStore = new Map();

  const spreadsheet = {
    getId: () => "mock-spreadsheet",
    getSheetByName: (n) => (state.sheets[n] ? new Sheet(n, state.sheets[n], state) : null),
    insertSheet: (n) => {
      state.sheets[n] = [];
      state.max[n] = 1000;
      return new Sheet(n, state.sheets[n], state);
    },
  };
  const env = {
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in state.props ? state.props[k] : null),
        setProperty: (k, v) => { state.props[k] = String(v); },
        deleteProperty: (k) => { delete state.props[k]; },
        getProperties: () => ({ ...state.props }),
        setProperties: (o) => { Object.keys(o).forEach((k) => { state.props[k] = String(o[k]); }); },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const e = cacheStore.get(k);
          return e && e.exp > Date.now() ? e.v : null;
        },
        put: (k, v, sec = 600) => {
          if (String(v).length > 100000) throw new Error("Önbellek değeri çok büyük");
          cacheStore.set(k, { v: String(v), exp: Date.now() + sec * 1000 });
        },
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Logger: { log: () => {} },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (s) => ({ content: s, setMimeType() { return this; }, getContent() { return this.content; } }),
    },
  };
  // Sheets API (values.batchGet): gerçek API gibi sondaki boş hücreleri/satırları döndürmez
  env.Sheets = opts.sheetsApi
    ? {
        Spreadsheets: {
          Values: {
            batchGet: (id, { ranges }) => ({
              valueRanges: ranges.map((r) => {
                const name = r.replace(/^'|'$/g, "");
                const rows = (state.sheets[name] || []).map((line) => {
                  const l = (line || []).map((v) => (v === undefined || v === null ? "" : v));
                  while (l.length && l[l.length - 1] === "") l.pop();
                  return l;
                });
                while (rows.length && !rows[rows.length - 1].length) rows.pop();
                return { range: r, values: rows };
              }),
            }),
          },
        },
      }
    : undefined;
  const names = Object.keys(env);
  // eslint-disable-next-line no-new-func
  const mod = new Function(...names, `${source}\n;return { doGet, doPost, setup, fns: { resetAdminLogin: typeof resetAdminLogin === "function" ? resetAdminLogin : null, tumOgrencileriVeHocalariSil: typeof tumOgrencileriVeHocalariSil === "function" ? tumOgrencileriVeHocalariSil : null } };`)(...names.map((n) => env[n]));

  return {
    /** Ön yüzün göndereceği isteği doPost'a verir ve JSON yanıtı döner */
    call(req) {
      const out = mod.doPost({ postData: { contents: JSON.stringify(req) } });
      save();
      return JSON.parse(out.getContent());
    },
    setup() {
      const r = mod.setup();
      save();
      return r;
    },
    /** Düzenleyiciden elle çalıştırılan fonksiyonlar (ör. tumOgrencileriVeHocalariSil) */
    run(name) {
      const r = mod.fns[name]();
      save();
      return r;
    },
    state,
  };
}
