/**
 * برنامج الإحالة (صحاب الخضري) - الخادم على Google Apps Script
 *
 * البرنامج ده مستقل عن برنامج المركز:
 * - بيحفظ بياناته (الأعضاء، الإحالات، النقاط، العروض، المكافآت) في شيت منفصل خاص بيه.
 * - بيقرا بس (من غير أي تعديل) شيت قاعدة بيانات المركز عشان:
 *     1) يتأكد إن الصاحب عميل جديد فعلاً.
 *     2) يعرف إن الصاحب جه المركز وعمل فاتورة، فيحسب النقاط لصاحب الكود أوتوماتيك.
 *
 * طريقة التركيب مكتوبة بالتفصيل في ملف README.md
 */

var CENTER_SPREADSHEET_ID = '1yWk_nSVMuj1e2FwvJkKAo-pb1UiTkg5HEdveq12myZc'; // شيت المركز (قراءة فقط)
var API_VERSION = 2;
var SESSION_HOURS = 6; // أقصى مدة بيسمح بيها CacheService

// ====== شكل الجداول في شيت الإحالة ======
var SCHEMA = {
  Members: {
    keys: ['code', 'token', 'name', 'phone', 'centerCustomerId', 'referredBy', 'createdAt', 'waSentAt'],
    titles: ['الكود', 'مفتاح الصفحة (سري)', 'الاسم', 'الموبايل', 'كود العميل في المركز', 'جه عن طريق', 'تاريخ التسجيل', 'آخر مرة اتفتحت محادثته']
  },
  Referrals: {
    keys: ['id', 'referrerCode', 'friendCode', 'friendName', 'friendPhone', 'offerId', 'offerName', 'discountType', 'discountValue', 'maxDiscount', 'validTo', 'points', 'pointsFrom', 'pointsTo', 'minInvoice', 'status', 'registeredAt', 'visitedAt', 'invoiceId', 'invoiceTotal', 'note'],
    titles: ['الكود', 'كود صاحب الدعوة', 'كود الصاحب', 'اسم الصاحب', 'موبايل الصاحب', 'كود العرض', 'العرض', 'نوع الخصم', 'قيمة الخصم', 'أقصى خصم', 'الخصم صالح لحد', 'النقاط', 'تجميع النقاط من', 'تجميع النقاط لحد', 'أقل فاتورة', 'الحالة', 'تاريخ التسجيل', 'تاريخ الزيارة', 'كود الفاتورة', 'قيمة الفاتورة', 'ملاحظة']
  },
  Offers: {
    keys: ['id', 'name', 'discountType', 'discountValue', 'maxDiscount', 'from', 'to', 'pointsPerFriend', 'pointsFrom', 'pointsTo', 'minInvoice', 'active', 'createdAt'],
    titles: ['الكود', 'اسم العرض', 'نوع الخصم', 'قيمة الخصم', 'أقصى خصم', 'الخصم من', 'الخصم لحد', 'نقاط لكل صاحب', 'تجميع النقاط من', 'تجميع النقاط لحد', 'أقل فاتورة', 'مفعّل', 'تاريخ الإنشاء']
  },
  Rewards: {
    keys: ['id', 'name', 'points', 'active', 'createdAt'],
    titles: ['الكود', 'المكافأة', 'النقاط', 'مفعّلة', 'تاريخ الإنشاء']
  },
  Ledger: {
    keys: ['id', 'code', 'delta', 'reason', 'refId', 'date', 'note'],
    titles: ['الكود', 'كود العضو', 'النقاط (+/-)', 'السبب', 'المرجع', 'التاريخ', 'ملاحظة']
  },
  Settings: {
    keys: ['key', 'value'],
    titles: ['الإعداد', 'القيمة']
  }
};

var DEFAULT_SETTINGS = {
  centerName: 'مركز خالد الخضري لصيانة السيارات',
  pointsExpiryMonths: '12',
  maxReferralsPerMonth: '10',
  lastSyncAt: '',
  centerWhatsapp: '',
  // الكلام اللي بين {} بيتبدل ببيانات العميل وقت الإرسال
  msgMember: 'أهلاً يا {الاسم} 👋\nمعاك هدية من مركز خالد الخضري:\nكل صاحب تبعته ياخد {الخصم}، وإنت تاخد {النقاط}.\n\nافتح صفحتك وابعت منها لصحابك:\n{اللينك}\n(اللينك ده ليك إنت بس)',
  msgFriend: 'تعالى مركز خالد الخضري لصيانة السيارات 🎁\nليك {الخصم} على أول زيارة.\n\nسجّل رقمك من هنا:\n{اللينك}\n\nأو قول للكاشير الرقم ده: {رقم الباركود}'
};

var STATUS = { registered: 'registered', visited: 'visited', rejected: 'rejected' };

// ====================================================================
//                         نقاط الدخول (HTTP)
// ====================================================================
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action) return jsonOut({ ok: true, app: 'elkhodary-referral', version: API_VERSION });
  return jsonOut(handle(p));
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { body = {}; }
  return jsonOut(handle(body));
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail(error, message) { return { ok: false, error: error, message: message }; }

var PUBLIC_ACTIONS = { ping: 1, inviteInfo: 1, register: 1, me: 1, login: 1 };
var WRITE_ACTIONS = { register: 1, login: 1, saveOffer: 1, deleteOffer: 1, saveReward: 1, deleteReward: 1, saveSettings: 1, changePassword: 1, memberLink: 1, redeem: 1, syncNow: 1, markSent: 1, rejectReferral: 1, adjustPoints: 1 };

function handle(req) {
  var action = String(req.action || '');
  var fn = ACTIONS[action];
  if (!fn) return fail('unknown_action', 'طلب غير معروف');
  if (!PUBLIC_ACTIONS[action] && !checkSession(req.session)) return fail('auth', 'لازم تسجل دخول تاني');

  var lock = null;
  if (WRITE_ACTIONS[action]) {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) return fail('busy', 'السيرفر مشغول، جرّب تاني بعد ثواني');
  }
  try {
    var db = new Db();
    var res = fn(req, db);
    return res;
  } catch (err) {
    return fail('server', 'حصل خطأ: ' + (err && err.message ? err.message : err));
  } finally {
    if (lock) lock.releaseLock();
  }
}

// ====================================================================
//                       الوصول للبيانات (شيت الإحالة)
// ====================================================================
function Db() {
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SELF_ID'));
  this.ss = ss;
  this.cache = {};
  this.groups = {};
}

// جداول صغيرة نادراً ما بتتغير: صفحات العملاء بتقراها من الذاكرة المؤقتة (دقيقة) بدل الشيت عشان السرعة
var FAST_TABLES = { Settings: 1, Offers: 1, Rewards: 1 };
Db.prototype.useFastReads = function () {
  var keys = Object.keys(FAST_TABLES), self = this;
  var hit = CacheService.getScriptCache();
  keys.forEach(function (n) {
    var v = hit.get('t_' + n);
    if (v) { self.cache[n] = JSON.parse(v); return; }
    var text = JSON.stringify(self.all(n));
    if (text.length < 30000) hit.put('t_' + n, text, 60); // الحد الأقصى 100KB والعربي بياخد أكتر من بايت
  });
};
Db.prototype.changed = function (name) {
  delete this.groups[name];
  if (FAST_TABLES[name]) CacheService.getScriptCache().remove('t_' + name);
};

// صفوف الجدول متجمعة حسب عمود (بدل ما نلف على الجدول كله لكل عميل)
Db.prototype.group = function (name, key) {
  var g = this.groups[name];
  if (!g) {
    g = this.groups[name] = {};
    this.all(name).forEach(function (r) { (g[r[key]] = g[r[key]] || []).push(r); });
  }
  return g;
};

Db.prototype.sheet = function (name) {
  var sh = this.ss.getSheetByName(name);
  var s = SCHEMA[name];
  if (!sh) {
    sh = this.ss.insertSheet(name);
    sh.getRange(1, 1, 1, s.titles.length).setValues([s.titles]);
    sh.getRange(1, 1, 1, s.titles.length).setFontWeight('bold').setBackground('#2563EB').setFontColor('#FFFFFF');
    sh.getRange(1, 1, 1000, s.titles.length).setNumberFormat('@');
    sh.setFrozenRows(1);
  }
  return sh;
};

Db.prototype.all = function (name) {
  if (this.cache[name]) return this.cache[name];
  var sh = this.sheet(name);
  var keys = SCHEMA[name].keys;
  var values = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, keys.length).getValues() : [];
  var rows = [];
  for (var i = 0; i < values.length; i++) {
    if (values[i][0] === '' || values[i][0] === null) continue;
    var o = { _row: i + 2 };
    for (var k = 0; k < keys.length; k++) o[keys[k]] = cellText(values[i][k]);
    rows.push(o);
  }
  this.cache[name] = rows;
  return rows;
};

Db.prototype.insert = function (name, obj) {
  var sh = this.sheet(name);
  var keys = SCHEMA[name].keys;
  var row = keys.map(function (k) { return safeCell(obj[k]); });
  var at = sh.getLastRow() + 1;
  if (at > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 500);
  sh.getRange(at, 1, 1, keys.length).setNumberFormat('@').setValues([row]);
  obj._row = at;
  this.changed(name);
  if (this.cache[name]) this.cache[name].push(obj);
  return obj;
};

// إضافة صفوف كتير مرة واحدة (أسرع بكتير من صف صف)
Db.prototype.insertMany = function (name, list) {
  if (!list.length) return;
  var sh = this.sheet(name);
  var keys = SCHEMA[name].keys;
  var at = sh.getLastRow() + 1;
  var missing = at + list.length - 1 - sh.getMaxRows();
  if (missing > 0) sh.insertRowsAfter(sh.getMaxRows(), missing + 500);
  sh.getRange(at, 1, list.length, keys.length).setNumberFormat('@').setValues(list.map(function (obj) {
    return keys.map(function (k) { return safeCell(obj[k]); });
  }));
  delete this.cache[name];
  this.changed(name);
};

Db.prototype.update = function (name, obj) {
  var sh = this.sheet(name);
  var keys = SCHEMA[name].keys;
  var row = keys.map(function (k) { return safeCell(obj[k]); });
  sh.getRange(obj._row, 1, 1, keys.length).setNumberFormat('@').setValues([row]);
  this.changed(name);
  return obj;
};

Db.prototype.remove = function (name, obj) {
  this.sheet(name).deleteRow(obj._row);
  delete this.cache[name];
  this.changed(name);
};

Db.prototype.find = function (name, key, value) {
  var rows = this.all(name);
  for (var i = 0; i < rows.length; i++) if (rows[i][key] === String(value)) return rows[i];
  return null;
};

Db.prototype.settings = function () {
  var out = {};
  for (var k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
  this.all('Settings').forEach(function (r) { out[r.key] = r.value; });
  return out;
};

Db.prototype.setSetting = function (key, value) {
  var row = this.find('Settings', 'key', key);
  if (row) { row.value = String(value); this.update('Settings', row); }
  else this.insert('Settings', { key: key, value: String(value) });
};

// أي نص بيبدأ بـ = الشيت بيعتبره معادلة، فبنشيلها (الأسماء بتيجي من صفحة عامة)
function safeCell(v) { return v === undefined || v === null ? '' : String(v).replace(/^[=\s]+/, ''); }

function cellText(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v);
}

// ====================================================================
//                    قراءة بيانات المركز (قراءة فقط)
// ====================================================================
function CenterData() {
  this.ss = SpreadsheetApp.openById(CENTER_SPREADSHEET_ID);
}

CenterData.prototype.read = function (sheetName) {
  var sh = this.ss.getSheetByName(sheetName);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var o = {};
    for (var c = 0; c < head.length; c++) o[head[c]] = values[i][c];
    out.push(o);
  }
  return out;
};

// كل العملاء: { phone -> {id, name, phone} }
CenterData.prototype.customers = function () {
  if (this._customers) return this._customers;
  var map = {};
  this.read('Customers').forEach(function (r) {
    var phone = normalizePhone(r['رقم التليفون']);
    if (!phone) return;
    map[phone] = { id: cellText(r['كود العميل']), name: cellText(r['اسم العميل']).trim(), phone: phone, createdAt: cellText(r['تاريخ التسجيل']) };
  });
  this._customers = map;
  return map;
};

// كل الفواتير مجمعة بالموبايل: { phone -> [{id, date, total}] }
CenterData.prototype.invoicesByPhone = function () {
  if (this._invoices) return this._invoices;
  var map = {};
  this.read('Maintenance').forEach(function (r) {
    var inv = null;
    try { inv = JSON.parse(r['بيانات الفاتورة (JSON)']); } catch (e) { inv = null; }
    var phone = normalizePhone((inv && inv.customerPhone) || r['رقم التليفون']);
    if (!phone) return;
    if (inv && (inv.isCancelled || inv.status === 'cancelled' || inv.isDeleted)) return;
    var item = {
      id: cellText((inv && inv.id) || r['كود الفاتورة']),
      date: cellText((inv && (inv.date || inv.createdAt)) || r['التاريخ']),
      total: Number((inv && inv.netTotal) || r['إجمالي الفاتورة']) || 0
    };
    (map[phone] = map[phone] || []).push(item);
  });
  for (var p in map) map[p].sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  this._invoices = map;
  return map;
};

CenterData.prototype.isExistingCustomer = function (phone) {
  return !!(this.customers()[phone] || this.invoicesByPhone()[phone]);
};

// ====================================================================
//                              أدوات
// ====================================================================
function normalizePhone(phone) {
  var digits = String(phone || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/\D/g, '');
  if (digits.length === 10 && digits.charAt(0) === '1') digits = '0' + digits;
  if (digits.indexOf('20') === 0 && digits.length === 12) digits = '0' + digits.substring(2);
  return digits;
}

function isValidMobile(phone) { return /^01[0125]\d{8}$/.test(phone); }

function nowIso() { return new Date().toISOString(); }
function todayStr() { return Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'); }
function dayOf(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).substring(0, 10);
  return Utilities.formatDate(d, 'Africa/Cairo', 'yyyy-MM-dd');
}
function newId(prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 10).toUpperCase(); }
function newToken() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

// رقم الباركود: 8 أرقام، آخر رقم للمراجعة (Luhn) عشان الغلط في الكتابة يبان
function checkDigit(body) {
  var sum = 0;
  for (var i = 0; i < body.length; i++) {
    var d = Number(body.charAt(body.length - 1 - i));
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return String((10 - sum % 10) % 10);
}
function cleanCode(v) {
  return String(v || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/\D/g, '');
}
function isValidCode(code) { return /^[1-9]\d{7}$/.test(code) && checkDigit(code.substring(0, 7)) === code.charAt(7); }
function newMemberCode(db) {
  for (;;) {
    var body = String(Math.floor(1000000 + Math.random() * 9000000));
    var code = body + checkDigit(body);
    if (!db.find('Members', 'code', code)) return code;
  }
}

function num(v, def) { var n = Number(v); return isNaN(n) ? (def || 0) : n; }
function bool(v) { return v === true || v === 'true' || v === 'نعم' || v === '1'; }

function maskName(name) {
  var parts = String(name || '').trim().split(/\s+/);
  if (!parts[0]) return 'صاحب';
  return parts[0] + (parts[1] ? ' ' + parts[1].charAt(0) + '***' : '');
}
function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }

// مدة تجميع النقاط (منفصلة عن مدة الخصم): بنقارن بيها يوم زيارة الصاحب
function pointsState(o, day) {
  if (o.pointsFrom && day < o.pointsFrom) return 'before';
  if (o.pointsTo && day > o.pointsTo) return 'after';
  return 'open';
}

function offerPublic(o) {
  if (!o) return null;
  return { id: o.id, name: o.name, discountType: o.discountType, discountValue: num(o.discountValue), maxDiscount: num(o.maxDiscount), from: o.from, to: o.to, pointsPerFriend: num(o.pointsPerFriend), minInvoice: num(o.minInvoice),
    pointsFrom: o.pointsFrom || o.from, pointsTo: o.pointsTo || o.to, pointsState: pointsState(o, todayStr()) };
}

// العرض الشغال النهارده (لو فيه أكتر من واحد: اللي بدأ آخر واحد)
function activeOffer(db) {
  var today = todayStr();
  var best = null;
  db.all('Offers').forEach(function (o) {
    if (!bool(o.active)) return;
    if (o.from && o.from > today) return;
    if (o.to && o.to < today) return;
    if (!best || String(o.from) > String(best.from)) best = o;
  });
  return best;
}

// رصيد النقاط بطريقة "الأقدم يتصرف الأول" مع انتهاء صلاحية النقاط
function pointsBalance(db, code) {
  var mine = db.group('Ledger', 'code')[code];
  if (!mine) return { balance: 0, expired: 0, nextExpiry: null };
  var months = num(db.settings().pointsExpiryMonths, 12);
  var entries = mine.slice()
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  var lots = []; // {amount, expires}
  var nowMs = Date.now();
  var expiredTotal = 0;
  function expireBefore(ms) {
    lots = lots.filter(function (lot) {
      if (months > 0 && lot.expires <= ms) { expiredTotal += lot.amount; return false; }
      return true;
    });
  }
  entries.forEach(function (l) {
    var t = new Date(l.date).getTime() || nowMs;
    expireBefore(t);
    var d = num(l.delta);
    if (d > 0) {
      var exp = new Date(t); exp.setMonth(exp.getMonth() + months);
      lots.push({ amount: d, expires: exp.getTime() });
    } else if (d < 0) {
      var need = -d;
      while (need > 0 && lots.length) {
        var take = Math.min(need, lots[0].amount);
        lots[0].amount -= take; need -= take;
        if (lots[0].amount <= 0) lots.shift();
      }
    }
  });
  expireBefore(nowMs);
  var balance = lots.reduce(function (s, lot) { return s + lot.amount; }, 0);
  var soon = null;
  if (lots.length && months > 0) soon = { amount: lots[0].amount, date: dayOf(new Date(lots[0].expires).toISOString()) };
  return { balance: balance, expired: expiredTotal, nextExpiry: soon };
}

function memberStats(db, code) {
  var refs = db.group('Referrals', 'referrerCode')[code] || [];
  return {
    registered: refs.length,
    visited: refs.filter(function (r) { return r.status === STATUS.visited; }).length
  };
}

function rewardsList(db, onlyActive) {
  return db.all('Rewards').filter(function (r) { return !onlyActive || bool(r.active); })
    .map(function (r) { return { id: r.id, name: r.name, points: num(r.points), active: bool(r.active) }; })
    .sort(function (a, b) { return a.points - b.points; });
}

// خصم الصاحب لو لسه مستخدمهوش
function pendingDiscount(db, phone) {
  var today = todayStr();
  var refs = db.all('Referrals').filter(function (r) { return r.friendPhone === phone && r.status === STATUS.registered; });
  if (!refs.length) return null;
  var r = refs[refs.length - 1];
  var referrer = db.find('Members', 'code', r.referrerCode);
  return {
    referralId: r.id, offerName: r.offerName, discountType: r.discountType, discountValue: num(r.discountValue),
    maxDiscount: num(r.maxDiscount), validTo: r.validTo, expired: !!(r.validTo && r.validTo < today),
    minInvoice: num(r.minInvoice), referrerName: referrer ? referrer.name : '', registeredAt: r.registeredAt
  };
}

// ====================================================================
//              مطابقة الزيارات: الصاحب جه وعمل فاتورة؟
// ====================================================================
function processVisits(db, center) {
  db = db || new Db();
  center = center || new CenterData();
  var settings = db.settings();
  var cap = num(settings.maxReferralsPerMonth, 0);
  var invoices = center.invoicesByPhone();
  var refs = db.all('Referrals');
  var awarded = 0, matched = 0;

  refs.forEach(function (r) {
    if (r.status !== STATUS.registered) return;
    var list = invoices[r.friendPhone];
    if (!list) return;
    var regDay = dayOf(r.registeredAt);
    var min = num(r.minInvoice);
    var inv = null;
    for (var i = 0; i < list.length; i++) {
      if (dayOf(list[i].date) >= regDay && list[i].total >= min) { inv = list[i]; break; }
    }
    if (!inv) return;
    matched++;
    r.status = STATUS.visited;
    r.visitedAt = inv.date;
    r.invoiceId = inv.id;
    r.invoiceTotal = String(inv.total);

    var month = dayOf(inv.date).substring(0, 7);
    var sameMonth = refs.filter(function (x) {
      return x !== r && x.referrerCode === r.referrerCode && x.status === STATUS.visited && num(x.points) > 0 && dayOf(x.visitedAt).substring(0, 7) === month;
    }).length;
    var pts = num(r.points);
    var state = pointsState(r, dayOf(inv.date));
    if (state !== 'open') {
      r.note = state === 'before' ? 'جه قبل بداية مدة تجميع النقاط' : 'جه بعد انتهاء مدة تجميع النقاط';
      r.points = '0';
    } else if (cap > 0 && sameMonth >= cap) {
      r.note = 'وصل للحد الأقصى للإحالات في الشهر، متحسبش نقاط';
      r.points = '0';
    } else if (pts > 0) {
      db.insert('Ledger', { id: newId('L'), code: r.referrerCode, delta: pts, reason: 'صاحب جديد: ' + r.friendName, refId: r.id, date: inv.date || nowIso(), note: 'فاتورة ' + inv.id });
      awarded += pts;
    }
    db.update('Referrals', r);

    // الصاحب بقى عميل في المركز: نربطه بكوده هناك
    var friend = db.find('Members', 'code', r.friendCode);
    var cust = center.customers()[r.friendPhone];
    if (friend && cust && !friend.centerCustomerId) { friend.centerCustomerId = cust.id; db.update('Members', friend); }
  });

  var made = createMissingMembers(db, center);
  db.setSetting('lastSyncAt', nowIso());
  return { matched: matched, awarded: awarded, created: made.created, skipped: made.skipped };
}

// باركود لكل عميل في المركز لسه ملوش (بيشتغل مع كل مزامنة، فالعميل الجديد بياخده لوحده)
function createMissingMembers(db, center) {
  var phones = {}, codes = {}, list = [], skipped = 0;
  var custs = center.customers();
  db.all('Members').forEach(function (m) {
    phones[m.phone] = 1; codes[m.code] = 1;
    // الاسم أو الكود اتغير في برنامج المركز: نحدثه هنا كمان
    var c = custs[m.phone];
    var name = c ? safeCell(c.name) : '';
    if (c && ((name && name !== m.name) || (c.id && c.id !== m.centerCustomerId))) {
      if (name) m.name = name;
      m.centerCustomerId = c.id;
      db.update('Members', m);
    }
  });
  for (var p in custs) {
    if (phones[p]) continue;
    if (!isValidMobile(p)) { skipped++; continue; } // رقم ناقص أو أرضي: مينفعش يتبعتله واتساب
    var code;
    do { var body = String(Math.floor(1000000 + Math.random() * 9000000)); code = body + checkDigit(body); } while (codes[code]);
    codes[code] = 1;
    list.push({ code: code, token: newToken(), name: custs[p].name, phone: p, centerCustomerId: custs[p].id, referredBy: '', createdAt: nowIso() });
  }
  db.insertMany('Members', list);
  return { created: list.length, skipped: skipped };
}

// بيشتغل أوتوماتيك كل 15 دقيقة (من قائمة: برنامج الإحالة > تشغيل المزامنة التلقائية)
function scheduledSync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { processVisits(); } finally { lock.releaseLock(); }
}

// ====================================================================
//                           تسجيل الدخول
// ====================================================================
function hashPassword(pw, salt) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function setPassword(pw) {
  var salt = Utilities.getUuid();
  var props = PropertiesService.getScriptProperties();
  props.setProperty('ADMIN_SALT', salt);
  props.setProperty('ADMIN_HASH', hashPassword(pw, salt));
}

function checkSession(session) {
  if (!session || String(session).length < 20) return false;
  return CacheService.getScriptCache().get('s_' + session) === '1';
}

// ====================================================================
//                           الطلبات (API)
// ====================================================================
var ACTIONS = {};

ACTIONS.ping = function () { return { ok: true, version: API_VERSION }; };

// ---------- صفحة الدعوة (اللي بيفتحها الصاحب لما يصور الكود) ----------
ACTIONS.inviteInfo = function (req, db) {
  db.useFastReads();
  var m = db.find('Members', 'code', cleanCode(req.r));
  if (!m) return fail('bad_code', 'رقم الباركود ده مش صحيح، راجع الـ 8 أرقام اللي تحت الباركود');
  return { ok: true, referrerName: firstName(m.name), centerName: db.settings().centerName, centerWhatsapp: db.settings().centerWhatsapp, offer: offerPublic(activeOffer(db)) };
};

ACTIONS.register = function (req, db) {
  var code = cleanCode(req.r);
  var referrer = db.find('Members', 'code', code);
  if (!referrer) return fail('bad_code', 'رقم الباركود ده مش صحيح، راجع الـ 8 أرقام اللي تحت الباركود');
  var name = String(req.name || '').trim().replace(/\s+/g, ' ');
  var phone = normalizePhone(req.phone);
  if (name.length < 2 || name.length > 60) return fail('bad_name', 'اكتب اسمك');
  if (!isValidMobile(phone)) return fail('bad_phone', 'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01');
  if (phone === referrer.phone) return fail('self', 'مينفعش تستخدم كودك لنفسك، ابعته لصحابك');

  var offer = activeOffer(db);
  if (!offer) return fail('no_offer', 'مفيش عرض شغال دلوقتي، تابعنا قريب');

  if (db.all('Referrals').some(function (r) { return r.friendPhone === phone && r.status !== STATUS.rejected; }))
    return fail('already', 'الرقم ده سجل قبل كده. لو ضيّعت صفحتك اطلبها من المركز.');
  var center = new CenterData();
  if (center.isExistingCustomer(phone) || db.find('Members', 'phone', phone))
    return fail('existing_customer', 'الرقم ده عميل عندنا قبل كده، الخصم ده للعملاء الجداد بس. تقدر تطلب كودك الخاص من المركز وتجمع نقاط.');

  var member = db.insert('Members', {
    code: newMemberCode(db), token: newToken(), name: name, phone: phone,
    centerCustomerId: '', referredBy: referrer.code, createdAt: nowIso()
  });
  var ref = db.insert('Referrals', {
    id: newId('R'), referrerCode: referrer.code, friendCode: member.code, friendName: name, friendPhone: phone,
    offerId: offer.id, offerName: offer.name, discountType: offer.discountType, discountValue: offer.discountValue,
    maxDiscount: offer.maxDiscount, validTo: offer.to, points: offer.pointsPerFriend,
    pointsFrom: offer.pointsFrom || offer.from, pointsTo: offer.pointsTo || offer.to, minInvoice: offer.minInvoice,
    status: STATUS.registered, registeredAt: nowIso(), visitedAt: '', invoiceId: '', invoiceTotal: '', note: ''
  });
  return {
    ok: true, code: member.code, token: member.token, name: firstName(name),
    discount: { discountType: ref.discountType, discountValue: num(ref.discountValue), maxDiscount: num(ref.maxDiscount), validTo: ref.validTo },
    offer: offerPublic(offer), msgFriend: db.settings().msgFriend
  };
};

// ---------- صفحة العميل ----------
ACTIONS.me = function (req, db) {
  db.useFastReads();
  var m = db.find('Members', 'code', cleanCode(req.c));
  if (!m || !req.t || m.token !== String(req.t)) return fail('bad_link', 'اللينك ده مش صحيح، اطلب لينك صفحتك من المركز');
  var bal = pointsBalance(db, m.code);
  var rewards = rewardsList(db, true);
  var friends = db.all('Referrals').filter(function (r) { return r.referrerCode === m.code && r.status !== STATUS.rejected; })
    .map(function (r) { return { name: maskName(r.friendName), status: r.status, points: num(r.points), date: dayOf(r.registeredAt) }; })
    .reverse();
  var next = null;
  for (var i = 0; i < rewards.length; i++) if (rewards[i].points > bal.balance) { next = rewards[i]; break; }
  return {
    ok: true, centerName: db.settings().centerName, centerWhatsapp: db.settings().centerWhatsapp, msgFriend: db.settings().msgFriend,
    member: { code: m.code, name: m.name, firstName: firstName(m.name) },
    balance: bal.balance, nextExpiry: bal.nextExpiry,
    stats: memberStats(db, m.code), friends: friends, rewards: rewards, nextReward: next,
    offer: offerPublic(activeOffer(db)), myDiscount: pendingDiscount(db, m.phone)
  };
};

// ---------- لوحة التحكم ----------
ACTIONS.login = function (req) {
  var props = PropertiesService.getScriptProperties();
  var hash = props.getProperty('ADMIN_HASH'), salt = props.getProperty('ADMIN_SALT');
  if (!hash) return fail('no_password', 'لسه مفيش باسورد للوحة. افتح شيت الإحالة واختار من القائمة: برنامج الإحالة > تعيين باسورد لوحة التحكم');
  var cache = CacheService.getScriptCache();
  var tries = num(cache.get('login_fail'), 0);
  if (tries >= 8) return fail('locked', 'محاولات كتير غلط، استنى 15 دقيقة وجرّب تاني');
  if (hashPassword(String(req.password || ''), salt) !== hash) {
    cache.put('login_fail', String(tries + 1), 900);
    return fail('bad_password', 'الباسورد غلط');
  }
  cache.remove('login_fail');
  var session = newToken();
  cache.put('s_' + session, '1', SESSION_HOURS * 3600);
  return { ok: true, session: session };
};

ACTIONS.changePassword = function (req) {
  var props = PropertiesService.getScriptProperties();
  if (hashPassword(String(req.current || ''), props.getProperty('ADMIN_SALT')) !== props.getProperty('ADMIN_HASH'))
    return fail('bad_password', 'الباسورد الحالي غلط');
  if (String(req.next || '').length < 6) return fail('weak', 'الباسورد الجديد لازم 6 حروف على الأقل');
  setPassword(String(req.next));
  return { ok: true };
};

function periodRange(period) {
  var now = new Date();
  var days = { week: 7, month: 30, quarter: 90 }[period];
  if (!days) return { from: '', prevFrom: '', prevTo: '' };
  var from = new Date(now.getTime() - days * 86400000);
  var prevFrom = new Date(now.getTime() - 2 * days * 86400000);
  return { from: from.toISOString(), prevFrom: prevFrom.toISOString(), prevTo: from.toISOString() };
}

ACTIONS.dashboard = function (req, db) {
  var pr = periodRange(req.period);
  var inP = function (d) { return !pr.from || String(d) >= pr.from; };
  var inPrev = function (d) { return pr.prevFrom && String(d) >= pr.prevFrom && String(d) < pr.prevTo; };
  var refs = db.all('Referrals').filter(function (r) { return r.status !== STATUS.rejected; });
  var ledger = db.all('Ledger');
  var registered = refs.filter(function (r) { return inP(r.registeredAt); }).length;
  var registeredPrev = pr.from ? refs.filter(function (r) { return inPrev(r.registeredAt); }).length : null;
  var visited = refs.filter(function (r) { return r.status === STATUS.visited && inP(r.visitedAt); }).length;
  var earned = ledger.filter(function (l) { return num(l.delta) > 0 && inP(l.date); });
  var redeemed = ledger.filter(function (l) { return num(l.delta) < 0 && String(l.reason).indexOf('مكافأة') === 0 && inP(l.date); });
  var members = db.all('Members');

  var top = members.map(function (m) {
    var st = memberStats(db, m.code);
    return { code: m.code, name: m.name, phone: m.phone, registered: st.registered, visited: st.visited, balance: pointsBalance(db, m.code).balance };
  }).filter(function (x) { return x.registered > 0; })
    .sort(function (a, b) { return b.visited - a.visited || b.registered - a.registered; }).slice(0, 10);

  var settings = db.settings();
  return {
    ok: true,
    kpis: {
      registered: registered, registeredPrev: registeredPrev, visited: visited,
      attendance: registered ? Math.round(visited / registered * 100) : 0,
      pointsAwarded: earned.reduce(function (s, l) { return s + num(l.delta); }, 0),
      pointsMembers: Object.keys(earned.reduce(function (s, l) { s[l.code] = 1; return s; }, {})).length,
      rewardsRedeemed: redeemed.length,
      membersTotal: members.length
    },
    activeOffer: offerPublic(activeOffer(db)),
    top: top,
    lastSyncAt: settings.lastSyncAt,
    pending: refs.filter(function (r) { return r.status === STATUS.registered; }).length
  };
};

ACTIONS.offers = function (req, db) {
  var act = activeOffer(db);
  var today = todayStr();
  var list = db.all('Offers').map(function (o) {
    var p = offerPublic(o); p.active = bool(o.active);
    p.state = !p.active ? 'off' : (o.to && o.to < today) ? 'ended' : (o.from && o.from > today) ? 'upcoming' : (act && act.id === o.id) ? 'running' : 'overlap';
    p.uses = db.all('Referrals').filter(function (r) { return r.offerId === o.id; }).length;
    return p;
  }).sort(function (a, b) { return String(b.from).localeCompare(String(a.from)); });
  return { ok: true, offers: list };
};

ACTIONS.saveOffer = function (req, db) {
  var o = req.offer || {};
  var name = String(o.name || '').trim();
  if (!name) return fail('bad', 'اكتب اسم العرض');
  var type = o.discountType === 'fixed' ? 'fixed' : 'percent';
  var value = num(o.discountValue);
  if (value <= 0 || (type === 'percent' && value > 100)) return fail('bad', 'قيمة الخصم مش مظبوطة');
  if (!o.from || !o.to || o.to < o.from) return fail('bad', 'اتأكد من تاريخ البداية والنهاية');
  var day = function (v, def) { return String(v || def).substring(0, 10); };
  var pFrom = day(o.pointsFrom, o.from), pTo = day(o.pointsTo, o.to);
  if (pTo < pFrom) return fail('bad', 'نهاية تجميع النقاط لازم تكون بعد بدايتها');
  if (pTo < day(o.from)) return fail('bad', 'مدة تجميع النقاط بتخلص قبل ما العرض يبدأ');
  var data = {
    pointsFrom: pFrom, pointsTo: pTo,
    name: name, discountType: type, discountValue: value, maxDiscount: Math.max(0, num(o.maxDiscount)),
    from: String(o.from).substring(0, 10), to: String(o.to).substring(0, 10),
    pointsPerFriend: Math.max(0, Math.round(num(o.pointsPerFriend))), minInvoice: Math.max(0, num(o.minInvoice)),
    active: o.active === false ? 'false' : 'true'
  };
  var row = o.id ? db.find('Offers', 'id', o.id) : null;
  if (row) { for (var k in data) row[k] = data[k]; db.update('Offers', row); }
  else { data.id = newId('O'); data.createdAt = nowIso(); row = db.insert('Offers', data); }
  return { ok: true, id: row.id };
};

ACTIONS.deleteOffer = function (req, db) {
  var row = db.find('Offers', 'id', req.id);
  if (!row) return fail('missing', 'العرض مش موجود');
  if (db.all('Referrals').some(function (r) { return r.offerId === row.id; })) {
    row.active = 'false'; db.update('Offers', row);
    return { ok: true, deactivated: true };
  }
  db.remove('Offers', row);
  return { ok: true };
};

ACTIONS.rewards = function (req, db) {
  var counts = {};
  db.all('Ledger').forEach(function (l) { if (num(l.delta) < 0 && l.refId) counts[l.refId] = (counts[l.refId] || 0) + 1; });
  var s = db.settings();
  return {
    ok: true,
    rewards: rewardsList(db, false).map(function (r) { r.used = counts[r.id] || 0; return r; }),
    settings: { pointsExpiryMonths: num(s.pointsExpiryMonths, 12), maxReferralsPerMonth: num(s.maxReferralsPerMonth, 10), centerName: s.centerName,
      centerWhatsapp: s.centerWhatsapp, msgMember: s.msgMember, msgFriend: s.msgFriend },
    defaultMessages: { msgMember: DEFAULT_SETTINGS.msgMember, msgFriend: DEFAULT_SETTINGS.msgFriend }
  };
};

ACTIONS.saveReward = function (req, db) {
  var r = req.reward || {};
  var name = String(r.name || '').trim();
  var pts = Math.round(num(r.points));
  if (!name || pts <= 0) return fail('bad', 'اكتب اسم المكافأة وعدد النقاط');
  var row = r.id ? db.find('Rewards', 'id', r.id) : null;
  var active = r.active === false ? 'false' : 'true';
  if (row) { row.name = name; row.points = pts; row.active = active; db.update('Rewards', row); }
  else row = db.insert('Rewards', { id: newId('W'), name: name, points: pts, active: active, createdAt: nowIso() });
  return { ok: true, id: row.id };
};

ACTIONS.deleteReward = function (req, db) {
  var row = db.find('Rewards', 'id', req.id);
  if (!row) return fail('missing', 'المكافأة مش موجودة');
  if (db.all('Ledger').some(function (l) { return l.refId === row.id; })) { row.active = 'false'; db.update('Rewards', row); return { ok: true, deactivated: true }; }
  db.remove('Rewards', row);
  return { ok: true };
};

ACTIONS.saveSettings = function (req, db) {
  var s = req.settings || {};
  var msgs = ['msgMember', 'msgFriend'], i, text;
  // نراجع كل حاجة الأول، عشان ميتحفظش نص التعديل
  for (i = 0; i < msgs.length; i++) {
    if (s[msgs[i]] === undefined) continue;
    text = String(s[msgs[i]]).trim();
    if (text.indexOf('{اللينك}') < 0) return fail('bad', 'لازم الرسالة يكون فيها {اللينك}، من غيره مش هيعرفوا يفتحوا الصفحة');
    if (text.length > 1000) return fail('bad', 'الرسالة طويلة، خليها أقل من 1000 حرف');
  }
  if (s.centerWhatsapp !== undefined) {
    var wa = normalizePhone(s.centerWhatsapp);
    if (wa && !isValidMobile(wa)) return fail('bad', 'رقم الواتساب لازم يكون موبايل مصري 11 رقم');
    db.setSetting('centerWhatsapp', wa);
  }
  for (i = 0; i < msgs.length; i++) if (s[msgs[i]] !== undefined) db.setSetting(msgs[i], String(s[msgs[i]]).trim());
  if (s.pointsExpiryMonths !== undefined) db.setSetting('pointsExpiryMonths', Math.max(0, Math.round(num(s.pointsExpiryMonths))));
  if (s.maxReferralsPerMonth !== undefined) db.setSetting('maxReferralsPerMonth', Math.max(0, Math.round(num(s.maxReferralsPerMonth))));
  if (s.centerName !== undefined && String(s.centerName).trim()) db.setSetting('centerName', String(s.centerName).trim());
  return { ok: true };
};

// كل بيانات اللوحة في طلب واحد. العملاء من شيت الإحالة نفسه (المزامنة بتجيبهم من المركز)، فمش بنستنى شيت المركز
ACTIONS.boot = function (req, db) {
  var periods = {}, d;
  ['week', 'month', 'quarter', 'all'].forEach(function (p) { d = ACTIONS.dashboard({ period: p }, db); periods[p] = d.kpis; });
  var rw = ACTIONS.rewards(req, db);
  return {
    ok: true, periods: periods, activeOffer: d.activeOffer, top: d.top, pending: d.pending, lastSyncAt: d.lastSyncAt,
    offers: ACTIONS.offers(req, db).offers, rewards: rw.rewards, settings: rw.settings, defaultMessages: rw.defaultMessages,
    customers: db.all('Members').map(function (m) {
      var st = memberStats(db, m.code);
      return { code: m.code, token: m.token, name: m.name, phone: m.phone, inCenter: !!m.centerCustomerId, sentAt: m.waSentAt,
        registered: st.registered, visited: st.visited, balance: pointsBalance(db, m.code).balance };
    }).reverse()
  };
};

// اتفتحت محادثة العميل من اللوحة (مش معناها إن الرسالة اتبعتت فعلاً، دي مبنعرفهاش)
ACTIONS.markSent = function (req, db) {
  var m = db.find('Members', 'code', cleanCode(req.code));
  if (!m) return fail('missing', 'العضو مش موجود');
  var col = SCHEMA.Members.keys.indexOf('waSentAt') + 1;
  var sh = db.sheet('Members');
  m.waSentAt = nowIso();
  sh.getRange(1, col, 1, 1).setValues([[SCHEMA.Members.titles[col - 1]]]);
  sh.getRange(m._row, col, 1, 1).setNumberFormat('@').setValues([[m.waSentAt]]);
  return { ok: true, sentAt: m.waSentAt };
};

// قايمة العملاء: عملاء المركز + أي حد سجل من لينك دعوة
ACTIONS.customers = function (req, db) {
  var q = String(req.q || '').trim();
  var qPhone = normalizePhone(q);
  var center = new CenterData();
  var byPhone = {};
  var custs = center.customers();
  for (var p in custs) byPhone[p] = { name: custs[p].name, phone: p, centerCustomerId: custs[p].id, inCenter: true, createdAt: custs[p].createdAt };
  db.all('Members').forEach(function (m) {
    var x = byPhone[m.phone] || (byPhone[m.phone] = { name: m.name, phone: m.phone, inCenter: false, createdAt: m.createdAt });
    x.code = m.code;
    x.referredBy = m.referredBy;
  });
  var list = [];
  for (var k in byPhone) {
    var x = byPhone[k];
    if (q && x.name.indexOf(q) < 0 && !(qPhone.length >= 3 && x.phone.indexOf(qPhone) >= 0) && !(qPhone.length >= 3 && String(x.code || '').indexOf(qPhone) >= 0)) continue;
    if (x.code) {
      var st = memberStats(db, x.code);
      x.registered = st.registered; x.visited = st.visited; x.balance = pointsBalance(db, x.code).balance;
    } else { x.registered = 0; x.visited = 0; x.balance = 0; }
    list.push(x);
  }
  list.sort(function (a, b) { return b.visited - a.visited || b.registered - a.registered || b.balance - a.balance || String(b.createdAt).localeCompare(String(a.createdAt)); });
  return { ok: true, total: list.length, customers: list.slice(0, num(req.limit, 100)) };
};

// يجيب (أو يعمل) كود ولينك صفحة العميل
ACTIONS.memberLink = function (req, db) {
  var phone = normalizePhone(req.phone);
  if (!phone) return fail('bad_phone', 'رقم غير صحيح');
  var m = db.find('Members', 'phone', phone);
  if (!m) {
    var cust = new CenterData().customers()[phone];
    if (!cust) return fail('missing', 'الرقم ده مش موجود في عملاء المركز');
    m = db.insert('Members', { code: newMemberCode(db), token: newToken(), name: cust.name, phone: phone, centerCustomerId: cust.id, referredBy: '', createdAt: nowIso() });
  }
  return { ok: true, code: m.code, token: m.token, name: m.name, phone: m.phone };
};

// الكاشير: يكتب الرقم أو الكود ويشوف الخصم والنقاط
ACTIONS.lookup = function (req, db) {
  var q = String(req.q || '').trim();
  var phone = normalizePhone(q);
  var code = cleanCode(q);
  var m = (code && db.find('Members', 'code', code)) || (phone ? db.find('Members', 'phone', phone) : null);
  if (!m && code.length === 8 && !isValidCode(code)) return fail('bad_code', 'رقم الباركود مكتوب غلط، راجع الـ 8 أرقام');
  if (m) phone = m.phone;
  if (!m && !isValidMobile(phone)) return fail('missing', 'مفيش عضو بالرقم أو الكود ده');
  var center = new CenterData();
  var cust = center.customers()[phone];
  var discount = pendingDiscount(db, phone);
  if (!m && !discount) {
    return { ok: true, found: false, phone: phone, inCenter: !!cust, name: cust ? cust.name : '' };
  }
  var bal = m ? pointsBalance(db, m.code) : { balance: 0 };
  var history = m ? db.all('Ledger').filter(function (l) { return l.code === m.code; }).map(function (l) {
    return { delta: num(l.delta), reason: l.reason, date: dayOf(l.date), note: l.note };
  }).reverse().slice(0, 20) : [];
  var friends = m ? db.all('Referrals').filter(function (r) { return r.referrerCode === m.code; }).map(function (r) {
    return { id: r.id, name: r.friendName, phone: r.friendPhone, status: r.status, points: num(r.points), registeredAt: dayOf(r.registeredAt), visitedAt: dayOf(r.visitedAt), invoiceTotal: num(r.invoiceTotal), note: r.note };
  }).reverse() : [];
  return {
    ok: true, found: true, phone: phone, inCenter: !!cust,
    member: m ? { code: m.code, token: m.token, name: m.name, referredBy: m.referredBy } : null,
    discount: discount, balance: bal.balance, nextExpiry: bal.nextExpiry || null,
    rewards: rewardsList(db, true), history: history, friends: friends
  };
};

ACTIONS.redeem = function (req, db) {
  var m = db.find('Members', 'code', cleanCode(req.code));
  if (!m) return fail('missing', 'العضو مش موجود');
  var reward = db.find('Rewards', 'id', req.rewardId);
  if (!reward || !bool(reward.active)) return fail('missing', 'المكافأة مش موجودة أو متوقفة');
  var bal = pointsBalance(db, m.code).balance;
  if (bal < num(reward.points)) return fail('not_enough', 'النقاط مش كفاية (الرصيد ' + bal + ')');
  db.insert('Ledger', { id: newId('L'), code: m.code, delta: -num(reward.points), reason: 'مكافأة: ' + reward.name, refId: reward.id, date: nowIso(), note: String(req.note || '') });
  return { ok: true, balance: bal - num(reward.points) };
};

ACTIONS.adjustPoints = function (req, db) {
  var m = db.find('Members', 'code', cleanCode(req.code));
  if (!m) return fail('missing', 'العضو مش موجود');
  var d = Math.round(num(req.delta));
  if (!d) return fail('bad', 'اكتب عدد النقاط');
  if (d < 0 && pointsBalance(db, m.code).balance + d < 0) return fail('bad', 'الرصيد مش هيكفي');
  db.insert('Ledger', { id: newId('L'), code: m.code, delta: d, reason: 'تعديل يدوي', refId: '', date: nowIso(), note: String(req.note || '') });
  return { ok: true, balance: pointsBalance(db, m.code).balance };
};

ACTIONS.rejectReferral = function (req, db) {
  var r = db.find('Referrals', 'id', req.id);
  if (!r) return fail('missing', 'الإحالة مش موجودة');
  if (r.status !== STATUS.registered) return fail('bad', 'الإحالة دي اتحسبت خلاص، استخدم تعديل النقاط لو محتاج');
  r.status = STATUS.rejected; r.note = String(req.note || 'اتلغت من لوحة التحكم');
  db.update('Referrals', r);
  return { ok: true };
};

ACTIONS.syncNow = function (req, db) {
  var res = processVisits(db);
  return { ok: true, matched: res.matched, awarded: res.awarded, created: res.created, skipped: res.skipped, lastSyncAt: db.settings().lastSyncAt };
};

// ====================================================================
//                    قائمة داخل شيت الإحالة (للإعداد)
// ====================================================================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('برنامج الإحالة')
    .addItem('1) تجهيز الشيت واختبار قراءة بيانات المركز', 'menuSetup')
    .addItem('2) تعيين باسورد لوحة التحكم', 'menuSetPassword')
    .addItem('3) تشغيل المزامنة التلقائية (كل 15 دقيقة)', 'menuInstallTrigger')
    .addSeparator()
    .addItem('مزامنة دلوقتي', 'menuSyncNow')
    .addToUi();
}

function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  PropertiesService.getScriptProperties().setProperty('SELF_ID', SpreadsheetApp.getActiveSpreadsheet().getId());
  var db = new Db();
  Object.keys(SCHEMA).forEach(function (n) { db.sheet(n); });
  if (!db.all('Rewards').length) {
    [['خصم 100 جنيه على الفاتورة', 250], ['غسيل مجاني', 500], ['ضبط زوايا مجاني', 800]].forEach(function (x) {
      db.insert('Rewards', { id: newId('W'), name: x[0], points: x[1], active: 'true', createdAt: nowIso() });
    });
  }
  try {
    var c = new CenterData();
    var n = Object.keys(c.customers()).length;
    var inv = c.invoicesByPhone(), k = 0;
    for (var p in inv) k += inv[p].length;
    ui.alert('تمام ✅\nالشيت جاهز.\nلقيت ' + n + ' عميل و ' + k + ' فاتورة في بيانات المركز.');
  } catch (e) {
    ui.alert('الشيت جاهز، بس مقدرتش أقرا بيانات المركز:\n' + e.message + '\n\nاتأكد إن CENTER_SPREADSHEET_ID صح وإن نفس الحساب عنده صلاحية على شيت المركز.');
  }
}

function menuSetPassword() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('باسورد لوحة التحكم', 'اكتب الباسورد الجديد (6 حروف على الأقل):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pw = r.getResponseText();
  if (String(pw).length < 6) { ui.alert('الباسورد قصير، لازم 6 حروف على الأقل'); return; }
  setPassword(pw);
  ui.alert('تم حفظ الباسورد ✅');
}

function menuInstallTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'scheduledSync') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('scheduledSync').timeBased().everyMinutes(15).create();
  SpreadsheetApp.getUi().alert('تمام ✅ المزامنة هتشتغل لوحدها كل 15 دقيقة');
}

function menuSyncNow() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var res;
  try { res = processVisits(); } finally { lock.releaseLock(); }
  SpreadsheetApp.getUi().alert('تمت المزامنة ✅\nزيارات جديدة: ' + res.matched + '\nنقاط اتحسبت: ' + res.awarded + '\nباركود جديد اتعمل لـ ' + res.created + ' عميل');
}
