// Günlük test: Google servis çağrılarını sayar ve gerçek Apps Script'te ne kadar süreceğini TAHMİN eder.
// Canlı tabloya/dağıtıma hiçbir şey yazılmaz: Code.gs yerel sahte Google katmanında çalışır.
//
// Süre modeli: Apps Script'te bir servis çağrısının tipik süresi (sıcak sunucu, ms). Gerçek değerler
// Google'ın o anki yüküne göre değişir; amaç günden güne karşılaştırma ve yavaş işlemleri yakalamak.
export const COST = {
  base: 150, // doPost'un kendisi (web uygulaması, sıcak)
  Sheets: {
    getActiveSpreadsheet: 50, getActive: 50, getSheetByName: 20, getValues: 120, getValue: 100, setValues: 150, setValue: 120,
    appendRow: 150, deleteRow: 200, insertRowsAfter: 150, setNumberFormat: 80, insertSheet: 300, setFrozenRows: 60,
    getLastRow: 40, getLastColumn: 40, getMaxRows: 40, clearContent: 120, findNext: 150, setFontWeight: 60, flush: 50,
  },
  perCellRead: 0.02,
  perCellWrite: 0.03,
  Properties: { getProperty: 25, getProperties: 30, setProperty: 60, setProperties: 60, deleteProperty: 50 },
  Cache: { get: 15, getAll: 20, put: 25, putAll: 30, remove: 15, removeAll: 20 },
  Lock: { waitLock: 15, tryLock: 15, releaseLock: 5 },
  UrlFetch: { fetch: 250 },
};

const SERVICES = { SpreadsheetApp: "Sheets", PropertiesService: "Properties", CacheService: "Cache", LockService: "Lock", UrlFetchApp: "UrlFetch" };
// Yalnızca nesne döndüren "erişim" çağrıları ücretsiz sayılır (getRange, getScriptCache gibi)
const FREE = new Set(["getRange", "getDataRange", "getScriptCache", "getScriptProperties", "getScriptLock", "getDocumentLock", "createTextFinder", "matchEntireCell", "getContentText", "getResponseCode"]);

export function createMeter() {
  const m = {
    cur: null,
    begin() { this.cur = { ms: COST.base, ops: {}, cells: 0, lockHeld: 0, inLock: 0 }; },
    end() { const c = this.cur; this.cur = null; return c; },
    rec(svc, method, cells, write) {
      const c = this.cur;
      if (!c || FREE.has(method)) return;
      const table = COST[svc] || {};
      let ms = table[method] ?? 30;
      if (cells) { ms += cells * (write ? COST.perCellWrite : COST.perCellRead); c.cells += cells; }
      const k = svc + "." + method;
      c.ops[k] = (c.ops[k] || 0) + 1;
      c.ms += ms;
      if (svc === "Lock" && (method === "waitLock" || method === "tryLock")) c.inLock++;
      if (c.inLock > 0) c.lockHeld += ms;
      if (svc === "Lock" && method === "releaseLock") c.inLock = Math.max(0, c.inLock - 1);
    },
    wrap(obj, svc) {
      const meter = this;
      const seen = new WeakMap();
      const w = (o) => {
        if (!o || (typeof o !== "object" && typeof o !== "function")) return o;
        if (Array.isArray(o)) return o;
        if (seen.has(o)) return seen.get(o);
        const p = new Proxy(o, {
          get(t, key) {
            const v = Reflect.get(t, key);
            if (typeof v !== "function" || typeof key !== "string") return v;
            return function (...args) {
              const out = v.apply(t, args);
              let cells = 0, write = false;
              if (key === "getValues" && Array.isArray(out)) cells = out.reduce((a, r) => a + (r ? r.length : 0), 0);
              if (key === "setValues" && Array.isArray(args[0])) { cells = args[0].reduce((a, r) => a + r.length, 0); write = true; }
              if (key === "appendRow" && Array.isArray(args[0])) { cells = args[0].length; write = true; }
              meter.rec(svc, key, cells, write);
              return w(out);
            };
          },
        });
        seen.set(o, p);
        return p;
      };
      return w(obj);
    },
  };
  return m;
}

/** Kaynak kodun başına eklenir: Google servis değişkenlerini sayan sarmalayıcılarla değiştirir. */
export function instrumentPrefix(names, globalName) {
  return names.filter((n) => SERVICES[n]).map((n) => `${n} = ${globalName}.wrap(${n}, ${JSON.stringify(SERVICES[n])});`).join("\n") + "\n";
}

export const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

/** İşlem başına özet: çağrı sayısı, ortalama/p95/en çok tahmini süre, hata sayısı */
export function summarize(records) {
  const by = {};
  for (const r of records) (by[r.action] = by[r.action] || []).push(r);
  return Object.entries(by).map(([action, rs]) => {
    const ms = rs.map((r) => r.ms);
    return {
      action, n: rs.length, errors: rs.filter((r) => !r.ok && !r.expectFail).length,
      avg: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length), p95: Math.round(pct(ms, 95)), max: Math.round(Math.max(...ms)),
      lock: Math.round(Math.max(...rs.map((r) => r.lockHeld))), cells: Math.max(...rs.map((r) => r.cells)),
    };
  }).sort((a, b) => b.p95 - a.p95);
}

export function table(rows) {
  const head = "| İşlem | Adet | Ort. ms | p95 ms | En çok ms | Kilit ms | Okunan hücre | Hata |\n|---|---|---|---|---|---|---|---|";
  return head + "\n" + rows.map((r) => `| ${r.action} | ${r.n} | ${r.avg} | ${r.p95} | ${r.max} | ${r.lock} | ${r.cells} | ${r.errors} |`).join("\n");
}
