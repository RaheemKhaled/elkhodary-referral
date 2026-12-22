// الباركود: رسم (Code 128) + قراءة بكاميرا الموبايل من جوه الصفحة
(function (root) {
  const P = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');

  const cleanCode = v => String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  // نفس مراجعة السيرفر: 8 أرقام وآخر رقم بيراجع الباقي (Luhn)
  function isValidCode(c) {
    if (!/^[1-9]\d{7}$/.test(c)) return false;
    let sum = 0;
    for (let i = 0; i < 8; i++) { let d = +c[7 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9; } sum += d; }
    return sum % 10 === 0;
  }
  const showCode = c => String(c).replace(/^(\d{4})(\d{4})$/, '$1\u00A0$2');

  // عرض الخطوط بالترتيب (أسود، أبيض، ...) - Code 128 C: كل رقمين في رمز واحد
  function widths(code) {
    const vals = [105];
    for (let i = 0; i < code.length; i += 2) vals.push(+code.substr(i, 2));
    vals.push(vals.reduce((s, v, i) => s + v * (i || 1), 0) % 103, 106);
    return vals.map(v => P[v]).join('').split('').map(Number);
  }
  const QUIET = 10; // مسافة بيضا لازمة على الجنبين
  function bars(code) {
    let x = QUIET; const out = [];
    widths(code).forEach((w, i) => { if (i % 2 === 0) out.push([x, w]); x += w; });
    return { bars: out, total: x + QUIET };
  }
  function svg(code, height) {
    const b = bars(code);
    return `<svg role="img" aria-label="باركود ${code}" viewBox="0 0 ${b.total} ${height || 40}" preserveAspectRatio="none" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/>${b.bars.map(([x, w]) => `<rect x="${x}" width="${w}" height="100%"/>`).join('')}</svg>`;
  }

  // صورة PNG تتبعت على الواتساب
  async function image(code, title, subtitle) {
    if (document.fonts) await Promise.all([document.fonts.load('800 44px Cairo', title), document.fonts.load('600 32px Cairo', subtitle)]).catch(() => {});
    const c = document.createElement('canvas'); c.width = 1080; c.height = 760;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1080, 760);
    g.textAlign = 'center'; g.direction = 'rtl';
    const text = (t, y, font, color) => { g.font = font + ' Cairo, Tahoma, sans-serif'; g.fillStyle = color; g.fillText(t, 540, y, 1000); };
    text(title, 100, '800 44px', '#0B1120');
    text(subtitle, 170, '600 34px', '#15803D');
    const b = bars(code), m = Math.floor(1000 / b.total), left = Math.round((1080 - b.total * m) / 2);
    g.fillStyle = '#000'; b.bars.forEach(([x, w]) => g.fillRect(left + x * m, 230, w * m, 320));
    g.direction = 'ltr';
    text(showCode(code), 640, '800 72px', '#0B1120');
    g.direction = 'rtl';
    text('وري الباركود للكاشير، أو قوله الرقم', 710, '600 30px', '#475569');
    return new Promise(res => c.toBlob(res, 'image/png'));
  }

  // ================== القراءة ==================
  // بنمشي بخطوط على الصورة في زوايا مختلفة، ونحوّل كل خط لعروض أسود/أبيض،
  // وندوّر على باركود بنفس شكلنا بالظبط: بداية C + 4 رموز + مراجعة + نهاية = 43 خط
  const RUNS = 43;
  const PAT = P.slice(0, 106).map(p => p.split('').map(Number));

  function lineRuns(gray, w, h, x0, y0, dx, dy, n) {
    const v = new Float32Array(n), sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const x = Math.round(x0 + dx * i), y = Math.round(y0 + dy * i);
      v[i] = x >= 0 && y >= 0 && x < w && y < h ? gray[y * w + x] : 255;
      sum[i + 1] = sum[i] + v[i];
    }
    // حد الأسود متغير حسب الإضاءة حوالين كل نقطة
    const half = Math.max(12, n >> 4), runs = [];
    let prev = 0, black = false, edge = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - half), b = Math.min(n, i + half + 1);
      const d = v[i] - ((sum[b] - sum[a]) / (b - a) - 6);
      if ((d < 0) !== black) {
        const at = i && d !== prev ? i - d / (d - prev) : i; // مكان الحافة بدقة أقل من نقطة
        runs.push(at - edge); edge = at; black = !black;
      }
      prev = d;
    }
    runs.push(n - edge);
    return runs; // الأول أبيض، وبعده أسود، وهكذا
  }

  function symbol(runs, at) {
    let total = 0; for (let k = 0; k < 6; k++) total += runs[at + k];
    let best = -1, bestD = 1.9;
    for (let p = 0; p < 106; p++) {
      let d = 0; for (let k = 0; k < 6 && d < bestD; k++) d += Math.abs(runs[at + k] * 11 / total - PAT[p][k]);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }
  const STOP = P[106].split('').map(Number);
  // شكل الباركود كله: مقاس الرموز متساوي، ومسافة بيضا على الجنبين، وعلامة النهاية موجودة
  function looksRight(runs, s) {
    let total = 0; for (let k = 0; k < RUNS; k++) total += runs[s + k];
    const m = total / 79; // عرض أصغر خط
    if (m < 1.2 || !(runs[s - 1] > m * 4) || !(runs[s + RUNS] > m * 4)) return false;
    for (let q = 0; q < 6; q++) {
      let t = 0; for (let k = 0; k < 6; k++) t += runs[s + q * 6 + k];
      if (Math.abs(t / m - 11) > 1.3) return false;
    }
    let d = 0; for (let k = 0; k < 7; k++) d += Math.abs(runs[s + 36 + k] / m - STOP[k]);
    return d < 2.6;
  }
  function readRuns(runs, firstBlack) {
    for (let s = firstBlack || 2; s + RUNS < runs.length; s += 2) {
      if (!looksRight(runs, s)) continue;
      if (symbol(runs, s) !== 105) continue;
      let sum = 105, code = '', ok = true;
      for (let k = 1; k <= 4 && ok; k++) {
        const v = symbol(runs, s + k * 6);
        if (v < 0 || v > 99) ok = false;
        sum += v * k; code += String(v).padStart(2, '0');
      }
      if (ok && symbol(runs, s + 30) === sum % 103 && isValidCode(code)) return code;
    }
    return '';
  }
  const ANGLES = [0, 8, -8, 90, 16, -16, 25, -25, 82, 98, 35, -35, 45, -45, 60, -60, 72, -72];
  function decodeGray(gray, w, h) {
    const n = Math.ceil(Math.hypot(w, h));
    for (const deg of ANGLES) {
      const a = deg * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
      const len = Math.min(n, Math.ceil(Math.min(Math.abs(dx) > 1e-6 ? w / Math.abs(dx) : n, Math.abs(dy) > 1e-6 ? h / Math.abs(dy) : n)));
      for (let k = 0; k < 13; k++) { // من النص للأطراف
        const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.min(w, h) * 0.065;
        const cx = w / 2 - dy * off, cy = h / 2 + dx * off;
        const runs = lineRuns(gray, w, h, cx - dx * len / 2, cy - dy * len / 2, dx, dy, len);
        if (runs.length < RUNS) continue;
        const hit = readRuns(runs, 1) || (runs.reverse(), readRuns(runs, runs.length % 2 ? 1 : 0));
        if (hit) return hit;
      }
    }
    return '';
  }
  function decodeCanvas(canvas) {
    const w = canvas.width, h = canvas.height;
    const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const gray = new Uint8ClampedArray(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    return decodeGray(gray, w, h);
  }

  // يفتح الكاميرا ويرجع الرقم، أو null لو اتقفل
  function scan() {
    return new Promise(resolve => {
      const bg = document.createElement('div');
      bg.className = 'modal-bg';
      bg.innerHTML = `<div class="card modal center"><div style="font-weight:800;font-size:18px">وجّه الكاميرا على الباركود</div>
        <div class="cam"><video playsinline muted autoplay></video><i></i></div>
        <div class="muted small" data-msg>بيفتح الكاميرا...</div>
        <button type="button" class="btn ghost" style="margin-top:12px">إغلاق وكتابة الرقم</button></div>`;
      document.body.appendChild(bg);
      const video = bg.querySelector('video'), msg = bg.querySelector('[data-msg]');
      let stream = null, done = false;
      const finish = v => {
        if (done) return; done = true;
        if (stream) stream.getTracks().forEach(t => t.stop());
        bg.remove(); resolve(v);
      };
      bg.querySelector('button').onclick = () => finish(null);
      (async () => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'الكاميرا مش متاحة هنا، اكتب الرقم اللي تحت الباركود'; return; }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
        } catch (e) {
          msg.textContent = e.name === 'NotAllowedError' ? 'لازم تسمح للصفحة تستخدم الكاميرا، أو اكتب الرقم اللي تحت الباركود' : 'مفيش كاميرا شغالة، اكتب الرقم اللي تحت الباركود';
          return;
        }
        if (done) return stream.getTracks().forEach(t => t.stop());
        video.srcObject = stream;
        try { await video.play(); } catch (e) { msg.textContent = 'الكاميرا مفتحتش، اكتب الرقم اللي تحت الباركود'; return; }
        msg.textContent = 'خلي الباركود جوه الإطار وقريب من الكاميرا';
        const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true });
        let last = '';
        const tick = () => {
          if (done) return;
          if (video.videoWidth) {
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            g.drawImage(video, 0, 0);
            const hit = decodeCanvas(canvas);
            const sure = hit && hit === last; // نفس الرقم في صورتين ورا بعض
            if (hit) last = hit;
            if (sure) { if (navigator.vibrate) navigator.vibrate(80); return finish(hit); }
          }
          setTimeout(tick, 120);
        };
        tick();
      })();
    });
  }

  const api = { cleanCode, isValidCode, showCode, widths, bars, svg, image, scan, decodeGray };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Barcode = api;
})(typeof window === 'undefined' ? globalThis : window);
