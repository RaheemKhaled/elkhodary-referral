// بيشغّل Code.gs على الجهاز بنسخة وهمية من خدمات Google (للتجربة بس)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = this.sheet.rows[this.r - 1 + i] || [];
      const vals = [];
      for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; vals.push(v === undefined ? '' : v); }
      out.push(vals);
    }
    return out;
  }
  setValues(v) {
    if (this.r + v.length - 1 > this.sheet.getMaxRows()) throw new Error('out of sheet bounds');
    for (let i = 0; i < v.length; i++) {
      const idx = this.r - 1 + i;
      while (this.sheet.rows.length <= idx) this.sheet.rows.push([]);
      for (let j = 0; j < v[i].length; j++) this.sheet.rows[idx][this.c - 1 + j] = v[i][j];
    }
    this.sheet.ss.dirty = true;
    return this;
  }
  setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; } setNumberFormat() { return this; }
}

class Sheet {
  constructor(ss, name, rows) { this.ss = ss; this.name = name; this.rows = rows || []; }
  getLastRow() { let n = this.rows.length; while (n > 0 && (this.rows[n - 1] || []).every(v => v === '' || v === undefined)) n--; return n; }
  getLastColumn() { return Math.max(0, ...this.rows.map(r => r.length)); }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  getDataRange() { return new Range(this, 1, 1, this.getLastRow(), this.getLastColumn()); }
  deleteRow(i) { this.rows.splice(i - 1, 1); this.ss.dirty = true; }
  setFrozenRows() {}
  getMaxRows() { return this.maxRows || (this.maxRows = Math.max(1000, this.rows.length)); }
  insertRowsAfter(at, n) { this.maxRows = this.getMaxRows() + n; }
}

class Spreadsheet {
  constructor(file, id) {
    this.file = file; this.id = id; this.sheets = {};
    if (fs.existsSync(file)) { const d = JSON.parse(fs.readFileSync(file, 'utf8')); for (const n in d) this.sheets[n] = new Sheet(this, n, d[n]); }
  }
  getId() { return this.id; }
  getSheetByName(n) { return this.sheets[n] || null; }
  insertSheet(n) { return (this.sheets[n] = new Sheet(this, n, [])); }
  save() { if (!this.dirty) return; const o = {}; for (const n in this.sheets) o[n] = this.sheets[n].rows; fs.writeFileSync(this.file, JSON.stringify(o, null, 1)); this.dirty = false; }
}

function createRuntime(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const propsFile = path.join(dataDir, 'props.json');
  const props = fs.existsSync(propsFile) ? JSON.parse(fs.readFileSync(propsFile, 'utf8')) : {};
  const cache = {};
  let own, center;
  const load = () => {
    own = new Spreadsheet(path.join(dataDir, 'referral.json'), 'REFERRAL');
    center = new Spreadsheet(path.join(dataDir, 'center.json'), 'CENTER');
  };
  load();

  const fmt = (d, tz, pattern) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    if (pattern !== 'yyyy-MM-dd') throw new Error('pattern not supported in shim: ' + pattern);
    return parts;
  };

  const ctx = {
    console, JSON, Math, Date, Object, String, Number, Array, isNaN, RegExp,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => own,
      openById: id => (id === 'REFERRAL' ? own : center),
      getUi: () => ({ alert: m => console.log('[alert]', m) })
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: t => ({ text: t, setMimeType() { return this; }, getContent() { return this.text; } })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); fs.writeFileSync(propsFile, JSON.stringify(props)); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => { const e = cache[k]; return e && e.exp > Date.now() ? e.v : null; },
        put: (k, v, s) => { if (s > 21600) throw new Error('CacheService: max 21600s'); cache[k] = { v: String(v), exp: Date.now() + s * 1000 }; },
        remove: k => { delete cache[k]; }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => [...crypto.createHash(alg).update(s, 'utf8').digest()],
      base64Encode: b => Buffer.from(b).toString('base64'),
      getUuid: () => crypto.randomUUID(),
      formatDate: fmt
    },
    ScriptApp: { getProjectTriggers: () => [] }
  };
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8')
    .replace(/var CENTER_SPREADSHEET_ID = '[^']*'/, "var CENTER_SPREADSHEET_ID = 'CENTER'");
  vm.runInContext(code, ctx, { filename: 'Code.gs' });

  return {
    ctx,
    reload: load,
    call(body) {
      load();
      const out = ctx.doPost({ postData: { contents: JSON.stringify(body) } });
      own.save();
      return JSON.parse(out.getContent());
    },
    run(fnName) { load(); const r = ctx[fnName](); own.save(); return r; },
    setPassword(pw) { ctx.setPassword(pw); },
    center: () => center, own: () => own
  };
}

module.exports = { createRuntime };
