// اختبار رحلة الإحالة كاملة على الخادم: node dev/test.js
const path = require('path');
const assert = require('assert');
const { createRuntime } = require('./gas');
const { seed, addCenterInvoice } = require('./seed');

const dir = path.join(__dirname, 'data-test');
seed(dir);
const rt = createRuntime(dir);
const call = rt.call;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const plus = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + d * 86400000));
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; console.log('✓', msg); };

// الدخول
ok(call({ action: 'login', password: 'x' }).error === 'no_password', 'مفيش باسورد لسه');
rt.setPassword('secret123');
ok(call({ action: 'login', password: 'bad' }).error === 'bad_password', 'باسورد غلط يترفض');
const session = call({ action: 'login', password: 'secret123' }).session;
ok(session && session.length > 20, 'تسجيل دخول');
ok(call({ action: 'dashboard' }).error === 'auth', 'اللوحة محمية');

// عرض + مكافآت
ok(call({ action: 'saveOffer', session, offer: { name: 'عرض الشتا', discountType: 'percent', discountValue: 10, maxDiscount: 200, from: plus(-5), to: plus(30), pointsPerFriend: 50, minInvoice: 300 } }).ok, 'حفظ عرض');
ok(call({ action: 'saveOffer', session, offer: { name: 'غلط', discountType: 'percent', discountValue: 150, from: today, to: today } }).ok === false, 'نسبة أكبر من 100% تترفض');
call({ action: 'saveReward', session, reward: { name: 'خصم 100 جنيه', points: 100 } });
call({ action: 'saveReward', session, reward: { name: 'غسيل مجاني', points: 500 } });
const rewards = call({ action: 'rewards', session }).rewards;
ok(rewards.length === 2 && rewards[0].points === 100, 'المكافآت مترتبة بالنقاط');

// العميل الأصلي ياخد لينك
ok(call({ action: 'memberLink', session, phone: '0100 123 4821' }).ok, 'لينك لعميل من المركز');
const ahmed = call({ action: 'memberLink', session, phone: '01001234821' });
ok(/^[1-9]\d{7}$/.test(ahmed.code), 'الكود شكله صح: ' + ahmed.code);
ok(call({ action: 'memberLink', session, phone: '01001234821' }).code === ahmed.code, 'نفس العميل = نفس الكود');
ok(call({ action: 'memberLink', session, phone: '01099999999' }).ok === false, 'رقم مش في المركز مياخدش لينك');

// صفحة الدعوة
const info = call({ action: 'inviteInfo', r: ahmed.code.slice(0, 4) + ' ' + ahmed.code.slice(4) });
ok(info.ok && info.referrerName === 'أحمد' && info.offer.discountValue === 10, 'صفحة الدعوة فيها اسم صاحب الكود والعرض');
ok(call({ action: 'inviteInfo', r: ahmed.code.slice(0, 7) + (+ahmed.code[7] + 1) % 10 }).error === 'bad_code', 'كود غلط');

// تسجيل الصاحب
ok(call({ action: 'register', r: ahmed.code, name: 'سامح', phone: '01120000937' }).error === 'existing_customer', 'عميل قديم ميخدش خصم الإحالة');
ok(call({ action: 'register', r: ahmed.code, name: 'أحمد', phone: '01001234821' }).error === 'self', 'ميستخدمش كوده لنفسه');
ok(call({ action: 'register', r: ahmed.code, name: 'محمد', phone: '123' }).error === 'bad_phone', 'رقم غلط');
const mo = call({ action: 'register', r: ahmed.code, name: 'محمد علي', phone: '+20 122 000 7305' });
ok(mo.ok && /^\d{8}$/.test(mo.code) && mo.token, 'الصاحب اتسجل وخد كود خاص بيه: ' + mo.code);
ok(call({ action: 'register', r: ahmed.code, name: 'محمد علي', phone: '01220007305' }).error === 'already', 'ميسجلش مرتين');

// صفحة العميل
let me = call({ action: 'me', c: ahmed.code, t: ahmed.token });
ok(me.ok && me.stats.registered === 1 && me.stats.visited === 0 && me.balance === 0, 'صفحة أحمد: صاحب سجل ولسه مجاش');
ok(me.friends[0].name === 'محمد ع***', 'اسم الصاحب مستخبي جزئياً');
ok(call({ action: 'me', c: ahmed.code, t: 'wrong' }).error === 'bad_link', 'صفحة العميل محتاجة المفتاح الصح');
const moPage = call({ action: 'me', c: mo.code, t: mo.token });
ok(moPage.myDiscount && moPage.myDiscount.discountValue === 10, 'صفحة الصاحب بتوريه خصمه');

// الكاشير يدور بالرقم
let lk = call({ action: 'lookup', session, q: '01220007305' });
ok(lk.found && lk.discount && lk.discount.discountValue === 10 && !lk.discount.expired, 'الكاشير يشوف خصم الصاحب');

// فاتورة صغيرة أقل من الحد = متتحسبش
addCenterInvoice(dir, { phone: '01220007305', name: 'محمد علي', total: 200, date: new Date().toISOString() });
ok(call({ action: 'syncNow', session }).matched === 0, 'فاتورة أقل من الحد الأدنى متتحسبش');
// فاتورة كويسة
addCenterInvoice(dir, { phone: '01220007305', name: 'محمد علي', total: 900, date: new Date().toISOString() });
const s = call({ action: 'syncNow', session });
ok(s.matched === 1 && s.awarded === 50, 'الصاحب جه المركز = 50 نقطة لأحمد');
ok(call({ action: 'syncNow', session }).matched === 0, 'المزامنة متحسبش مرتين');
me = call({ action: 'me', c: ahmed.code, t: ahmed.token });
ok(me.balance === 50 && me.stats.visited === 1 && me.friends[0].status === 'visited', 'رصيد أحمد بقى 50');
ok(me.nextReward && me.nextReward.points === 100, 'المكافأة الجاية 100 نقطة');

// الصاحب نفسه يجيب صاحب (مستوى واحد: النقاط لمحمد بس)
const yo = call({ action: 'register', r: mo.code, name: 'يوسف حسن', phone: '01011112222' });
ok(yo.ok, 'صاحب محمد اتسجل بكود محمد');
addCenterInvoice(dir, { phone: '01011112222', name: 'يوسف حسن', total: 500, date: new Date().toISOString() });
call({ action: 'syncNow', session });
ok(call({ action: 'me', c: mo.code, t: mo.token }).balance === 50, 'النقاط راحت لمحمد');
ok(call({ action: 'me', c: ahmed.code, t: ahmed.token }).balance === 50, 'أحمد مخدش حاجة من صاحب صاحبه (مش سلسلة)');

// صرف مكافأة
call({ action: 'adjustPoints', session, code: ahmed.code, delta: 60, note: 'تعويض' });
ok(call({ action: 'redeem', session, code: ahmed.code, rewardId: rewards[1].id }).error === 'not_enough', 'ميصرفش لو النقاط مش كفاية');
const rd = call({ action: 'redeem', session, code: ahmed.code, rewardId: rewards[0].id });
ok(rd.ok && rd.balance === 10, 'صرف مكافأة 100 نقطة، الباقي 10');

// الحد الأقصى في الشهر
call({ action: 'saveSettings', session, settings: { maxReferralsPerMonth: 1 } });
const k2 = call({ action: 'register', r: mo.code, name: 'كمال', phone: '01011113333' });
addCenterInvoice(dir, { phone: '01011113333', name: 'كمال', total: 500, date: new Date().toISOString() });
call({ action: 'syncNow', session });
ok(k2.ok && call({ action: 'me', c: mo.code, t: mo.token }).balance === 50, 'بعد الحد الشهري مفيش نقاط زيادة');

// لوحة التحكم
const d = call({ action: 'dashboard', session, period: 'month' });
ok(d.ok && d.kpis.registered === 3 && d.kpis.visited === 3 && d.kpis.pointsAwarded === 160, 'أرقام اللوحة: 3 سجلوا، 3 جم، 160 نقطة');
ok(d.top[0].code === mo.code, 'محمد في أول الترتيب');
const cs = call({ action: 'customers', session, q: 'أحمد' });
ok(cs.customers.length === 1 && cs.customers[0].code === ahmed.code, 'البحث في العملاء بالاسم');
ok(call({ action: 'customers', session, q: '7305' }).customers[0].code === mo.code, 'البحث بالرقم');

// مدة تجميع النقاط
call({ action: 'saveSettings', session, settings: { maxReferralsPerMonth: 0 } });
const base = call({ action: 'offers', session }).offers[0];
const visit = (phone, name) => { const r = call({ action: 'register', r: ahmed.code, name, phone }); addCenterInvoice(dir, { phone, name, total: 500, date: new Date().toISOString() }); call({ action: 'syncNow', session }); return r; };
const balA = () => call({ action: 'me', c: ahmed.code, t: ahmed.token }).balance;
ok(call({ action: 'saveOffer', session, offer: { ...base, pointsFrom: plus(5), pointsTo: plus(2) } }).ok === false, 'مدة نقاط مقلوبة تترفض');
call({ action: 'saveOffer', session, offer: { ...base, pointsFrom: plus(-5), pointsTo: plus(-1) } });
let before = balA();
ok(visit('01044440001', 'بعد المدة').discount.discountValue === 10 && balA() === before, 'بعد مدة التجميع: الصاحب ياخد خصم بس مفيش نقاط');
ok(call({ action: 'lookup', session, q: ahmed.code }).friends[0].note.includes('بعد انتهاء'), 'السبب بيظهر للكاشير');
call({ action: 'saveOffer', session, offer: { ...base, pointsFrom: plus(3), pointsTo: plus(20) } });
visit('01044440002', 'قبل المدة');
ok(balA() === before, 'قبل بداية مدة التجميع مفيش نقاط');
call({ action: 'saveOffer', session, offer: { ...base, pointsFrom: today, pointsTo: today } });
visit('01044440003', 'جوه المدة');
ok(balA() === before + 50, 'جوه مدة التجميع (أول وآخر يوم محسوبين) النقاط بتتحسب');

// الكاشير بالباركود
ok(call({ action: 'lookup', session, q: ahmed.code }).member.name === 'أحمد محمود', 'الكاشير يكتب رقم الباركود يلاقي صاحبه');
const wrong = ahmed.code.slice(0, 7) + (+ahmed.code[7] + 1) % 10;
ok(call({ action: 'lookup', session, q: wrong }).error === 'bad_code', 'رقم باركود مكتوب غلط بيتكشف');
call({ action: 'register', r: ahmed.code, name: '=IMPORTXML(1)', phone: '01044440004' });
ok(!call({ action: 'lookup', session, q: '01044440004' }).member.name.startsWith('='), 'اسم على شكل معادلة ميدخلش الشيت كمعادلة');

// باركود لكل العملاء مرة واحدة (3000 عميل)
{
  const fs = require('fs'), cf = path.join(dir, 'center.json'), cd = JSON.parse(fs.readFileSync(cf, 'utf8'));
  for (let i = 0; i < 3000; i++) cd.Customers.push(['BULK-' + i, 'عميل ' + i, '0155' + String(1000000 + i), '', '', '']);
  cd.Customers.push(['BAD', 'رقم ناقص', '12345', '', '', '']);
  fs.writeFileSync(cf, JSON.stringify(cd));
  const r1 = call({ action: 'syncNow', session });
  ok(r1.ok && r1.created >= 3000 && r1.skipped === 1, 'باركود لكل العملاء مرة واحدة: ' + r1.created);
  const ms = rt.own().getSheetByName('Members').rows.slice(1);
  ok(new Set(ms.map(r => r[0])).size === ms.length && new Set(ms.map(r => r[3])).size === ms.length, 'مفيش باركود أو عميل متكرر');
  ok(call({ action: 'memberLink', session, phone: '01001234821' }).code === ahmed.code, 'الباركود القديم متغيرش');
  ok(call({ action: 'syncNow', session }).created === 0, 'المرة التانية متعملش حاجة زيادة');
  const t0 = Date.now(); call({ action: 'customers', session, q: '' }); call({ action: 'dashboard', session, period: 'month' });
  console.log('  وقت العملاء + الرئيسية مع 3000 عميل:', Date.now() - t0, 'ms');
}

// اللوحة كلها في طلب واحد + رسايل الواتساب
{
  ok(call({ action: 'boot' }).error === 'auth' && call({ action: 'markSent', code: ahmed.code }).error === 'auth', 'بيانات اللوحة محمية');
  const t0 = Date.now(), b = call({ action: 'boot', session });
  console.log('  وقت بيانات اللوحة كلها مع 3000 عميل:', Date.now() - t0, 'ms ·', Math.round(JSON.stringify(b).length / 1024), 'KB');
  const old = call({ action: 'customers', session, q: '01001234821' }).customers[0], a = b.customers.find(c => c.code === ahmed.code);
  ok(a.token === ahmed.token && a.balance === old.balance && a.visited === old.visited && a.registered === old.registered, 'نفس أرقام شاشة العملاء القديمة');
  for (const p of ['week', 'month', 'quarter', 'all']) assert.deepStrictEqual(b.periods[p], call({ action: 'dashboard', session, period: p }).kpis);
  ok(b.offers.length && b.rewards.length === 2 && b.settings.msgMember.includes('{اللينك}'), 'العروض والمكافآت والرسايل جت مع الطلب');
  ok(a.sentAt === '' && call({ action: 'markSent', session, code: ahmed.code }).ok && call({ action: 'boot', session }).customers.find(c => c.code === ahmed.code).sentAt, 'محادثة العميل اتعلّمت إنها اتفتحت');
  ok(call({ action: 'me', c: ahmed.code, t: ahmed.token }).msgFriend.includes('{رقم الباركود}'), 'رسالة الصحاب الأصلية بتوصل لصفحة العميل');
  ok(!call({ action: 'saveSettings', session, settings: { msgFriend: 'من غير لينك', centerWhatsapp: '01000000000' } }).ok && call({ action: 'boot', session }).settings.centerWhatsapp === '', 'رسالة من غير لينك تترفض ومفيش حاجة تتحفظ');
  ok(!call({ action: 'saveSettings', session, settings: { centerWhatsapp: '123' } }).ok, 'رقم واتساب غلط يترفض');
  ok(call({ action: 'saveSettings', session, settings: { msgFriend: 'تعالى\n{اللينك}', centerWhatsapp: '0100 000 0000' } }).ok, 'حفظ الرسالة ورقم المركز');
  const me = call({ action: 'me', c: ahmed.code, t: ahmed.token });
  ok(me.msgFriend === 'تعالى\n{اللينك}' && me.centerWhatsapp === '01000000000', 'التعديل بيظهر للعميل على طول');
  ok(!('msgMember' in me) && !JSON.stringify(call({ action: 'inviteInfo', r: ahmed.code })).includes(ahmed.token), 'الصفحة العامة مفيهاش مفتاح العميل');
  const fs = require('fs'), cf = path.join(dir, 'center.json'), cj = JSON.parse(fs.readFileSync(cf, 'utf8'));
  cj.Customers.find(r => r[2] === '01001234821')[1] = 'أحمد الجديد'; fs.writeFileSync(cf, JSON.stringify(cj)); call({ action: 'syncNow', session });
  ok(call({ action: 'boot', session }).customers.find(c => c.code === ahmed.code).name === 'أحمد الجديد', 'الاسم بيتحدث لو اتغير في المركز');
}

// انتهاء صلاحية النقاط
const L = rt.own().getSheetByName('Ledger');
const fresh = createRuntime(dir); // يقرا من الملف
fresh.reload();
const sh = fresh.own().getSheetByName('Ledger');
sh.rows.slice(1).forEach(r => { if (r[1] === mo.code) r[5] = '2024-01-01T00:00:00.000Z'; });
fresh.own().dirty = true; fresh.own().save();
ok(call({ action: 'me', c: mo.code, t: mo.token }).balance === 0, 'نقاط أقدم من 12 شهر بتنتهي');

// عرض منتهي = مفيش تسجيل
const offers = call({ action: 'offers', session }).offers;
call({ action: 'saveOffer', session, offer: Object.assign({}, offers[0], { to: plus(-1), from: plus(-10), pointsFrom: plus(-10), pointsTo: plus(-1) }) });
ok(call({ action: 'register', r: ahmed.code, name: 'حد', phone: '01055556666' }).error === 'no_offer', 'مفيش عرض شغال = مفيش تسجيل');

console.log(`\nكل الاختبارات نجحت (${n})`);
