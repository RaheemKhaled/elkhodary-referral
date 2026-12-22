// الباركود: رسمه مطابق للمعيار، وقارئ الكاميرا بيقراه في ظروف شبه الحقيقة
// (خلفية غامقة، ميل، زغللة، إضاءة مش متساوية، تشويش)
const assert = require('assert');
const Z = require('@zxing/library'); // قارئ مستقل، للمراجعة بس
const B = require('../docs/js/barcode.js');

let seed = 42;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const newCode = () => { for (;;) { const c = String(10000000 + Math.floor(rnd() * 89999999)); if (B.isValidCode(c)) return c; } };

// بيشغّل الأجزاء مع بعض عشان يخلص بسرعة
const part = process.argv[2];
if (!part) {
  const { spawn } = require('child_process');
  Promise.all(['0', '1', '2', '3', 'draw', 'noise'].map(p => new Promise(r => spawn(process.execPath, [__filename, p], { stdio: 'inherit' }).on('exit', r))))
    .then(codes => process.exit(codes.some(Boolean) ? 1 : 0));
}

if (part === 'draw') {
for (let i = 0; i < 300; i++) {
  const c = i < 100 ? '10' + String(i).padStart(2, '0').repeat(2) + '42' : newCode();
  const b = B.bars(c), m = 3, w = b.total * m, h = 40, px = new Uint8ClampedArray(w * h).fill(255);
  for (const [x, bw] of b.bars) for (let y = 0; y < h; y++) px.fill(0, y * w + x * m, y * w + (x + bw) * m);
  assert.strictEqual(new Z.Code128Reader().decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(px, w, h)))).getText(), c);
}
console.log('✓ الرسم مطابق لمعيار Code 128 (300 رقم، بقارئ مستقل)');
}

function photo(code, { m, deg, blur, noise, shade, bg }) {
  const W = 1280, H = 720, b = B.bars(code), dark = new Uint8Array(b.total);
  for (const [x, w] of b.bars) dark.fill(1, x, x + w);
  const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), hw = b.total * m / 2, hh = 110;
  let img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - W / 2) * cos + (y - H / 2) * sin, v = -(x - W / 2) * sin + (y - H / 2) * cos;
    let g = bg + ((x >> 5) + (y >> 5)) % 2 * 25;
    if (Math.abs(u) < hw && Math.abs(v) < hh + 40) g = Math.abs(v) < hh && dark[Math.floor((u + hw) / m)] ? 25 : 235;
    img[y * W + x] = g * (1 - shade * x / W);
  }
  for (let p = 0; p < blur; p++) {
    const o = new Float32Array(img);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; o[i] = (img[i] * 2 + img[i - 1] + img[i + 1] + img[i - W] + img[i + W]) / 6; }
    img = o;
  }
  return Uint8ClampedArray.from(img, v => v + (rnd() - 0.5) * noise);
}
const cases = {
  'خلفية غامقة': { m: 6, deg: 0, blur: 0, noise: 0, shade: 0, bg: 90 },
  'ميل بسيط': { m: 6, deg: 5, blur: 1, noise: 20, shade: 0.2, bg: 120 },
  'ميل كبير': { m: 6, deg: 30, blur: 1, noise: 20, shade: 0.2, bg: 60 },
  'مقلوب': { m: 6, deg: 180, blur: 1, noise: 20, shade: 0.2, bg: 120 },
  'بالطول': { m: 5, deg: 90, blur: 1, noise: 20, shade: 0.2, bg: 120 },
  'إضاءة ضعيفة ومتدرجة': { m: 6, deg: -7, blur: 1, noise: 25, shade: 0.7, bg: 100 },
  'بعيد شوية': { m: 3.5, deg: 3, blur: 1, noise: 15, shade: 0.2, bg: 120 },
  'مزغلل': { m: 6, deg: 4, blur: 5, noise: 15, shade: 0.2, bg: 120 }
};
let bad = 0;
for (const [name, opt] of Object.entries(cases).filter((_, i) => String(i % 4) === part)) {
  let hit = 0; const N = 10;
  for (let i = 0; i < N; i++) {
    const c = newCode(), got = B.decodeGray(photo(c, opt), 1280, 720);
    assert.ok(got === c || got === '', `قراءة غلط: ${c} -> ${got}`);
    if (got === c) hit++;
  }
  if (hit < N * 0.8) bad++;
  console.log(hit >= N * 0.8 ? '✓' : '✗', `${name}: ${hit}/${N}`);
}
if (part === 'noise') {
const t = Date.now(), N = 60;
for (let i = 0; i < N; i++) assert.strictEqual(B.decodeGray(Uint8ClampedArray.from({ length: 1280 * 720 }, () => rnd() * 255), 1280, 720), '');
console.log(`✓ صور من غير باركود: مفيش قراءة وهمية (${Math.round((Date.now() - t) / N)}ms للصورة)`);
}
assert.strictEqual(bad, 0);
