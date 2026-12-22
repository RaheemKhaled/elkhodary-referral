// سيرفر تجربة على الجهاز: بيعرض الصفحات وبيشغّل Code.gs على بيانات وهمية
// التشغيل: node dev/server.js   (باسورد اللوحة في التجربة: demo1234)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createRuntime } = require('./gas');
const { seed, addCenterInvoice } = require('./seed');

const PORT = Number(process.env.PORT || 8765);
const ROOT = path.join(__dirname, '..', 'docs');
const DATA = path.join(__dirname, 'data');

if (!fs.existsSync(path.join(DATA, 'center.json')) || process.argv.includes('--reset')) {
  seed(DATA);
  const rt = createRuntime(DATA);
  rt.setPassword('demo1234');
  const session = rt.call({ action: 'login', password: 'demo1234' }).session;
  const day = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  rt.call({ action: 'saveOffer', session, offer: { name: 'عرض الشتا', discountType: 'percent', discountValue: 10, maxDiscount: 200, from: day(-10), to: day(40), pointsFrom: day(-10), pointsTo: day(20), pointsPerFriend: 50, minInvoice: 300 } });
  rt.call({ action: 'saveOffer', session, offer: { name: 'عرض رمضان', discountType: 'percent', discountValue: 15, maxDiscount: 250, from: day(55), to: day(85), pointsFrom: day(55), pointsTo: day(95), pointsPerFriend: 75, minInvoice: 300 } });
  [['خصم 100 جنيه على الفاتورة', 100], ['غسيل مجاني', 250], ['ضبط زوايا مجاني', 400]].forEach(([name, points]) => rt.call({ action: 'saveReward', session, reward: { name, points } }));
  const a = rt.call({ action: 'memberLink', session, phone: '01001234821' });
  [['محمد علي', '01220007305', 900], ['كريم سامي', '01011112222', 450], ['يوسف حسن', '01522223333', 0]].forEach(([name, phone, total]) => {
    rt.call({ action: 'register', r: a.code, name, phone });
    if (total) addCenterInvoice(DATA, { phone, name, total, date: new Date().toISOString() });
  });
  rt.call({ action: 'syncNow', session });
  // عملاء جداد لسه من غير باركود، لتجربة زرار "اعمل باركود لكل العملاء"
  [['محمود فتحي', '01033334444'], ['وليد حسين', '01144445555'], ['طارق نبيل', '01255556666']].forEach(([name, phone]) => addCenterInvoice(DATA, { phone, name, total: 400, date: new Date().toISOString() }));
  fs.writeFileSync(path.join(DATA, 'demo.txt'), `أحمد: http://localhost:${PORT}/?c=${a.code}&t=${a.token}\nدعوة: http://localhost:${PORT}/?r=${a.code}\n`);
  console.log('بيانات تجريبية جاهزة');
}

const rt = createRuntime(DATA);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      let out;
      try { out = rt.call(JSON.parse(body || '{}')); } catch (e) { out = { ok: false, message: String(e) }; }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  // للتجربة: محاكاة إن حد عمل فاتورة في برنامج المركز
  if (url.pathname === '/dev/invoice') {
    const id = addCenterInvoice(DATA, { phone: url.searchParams.get('phone'), name: url.searchParams.get('name') || 'عميل', total: Number(url.searchParams.get('total') || 500), date: new Date().toISOString() });
    res.end(id);
    return;
  }
  let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}/admin.html`));
