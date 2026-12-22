// الصفحات العامة: دعوة الصاحب (?r=CODE) وصفحة العميل (?c=CODE&t=TOKEN)
(function () {
  const { api, esc, fmt, inviteUrl, memberUrl, pointsPeriod, discountText, discountDetails, dateAr, waLink, toast, copy } = window.R;
  const B = window.Barcode;
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const SAVED = 'referral_member';
  const LOGO = '<img class="logo" src="img/logo-khodary.png" alt="">';

  const shareText = (offer, code) => {
    const gift = offer ? `وخد ${discountText(offer)} على أول زيارة 🎁` : 'وسجّل بكودي 🎁';
    return `تعالى مركز خالد الخضري لصيانة السيارات ${gift}\nسجّل رقمك من هنا: ${inviteUrl(code)}
أو قول للكاشير رقم الباركود: ${code}`;
  };

  const barcodeBox = code => `<div class="barcode">${B.svg(code)}<b>${esc(B.showCode(code))}</b></div>`;

  // يبعت صورة الباركود نفسها (ولو المتصفح مبيدعمش المشاركة بينزلها)
  async function shareImage(offer, code) {
    const blob = await B.image(code, 'مركز خالد الخضري لصيانة السيارات', offer ? `${discountText(offer)} على أول زيارة` : 'باركود صحاب الخضري');
    const file = new File([blob], `barcode-${code}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: shareText(offer, code) }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('صورة الباركود نزلت عندك ✓');
  }

  function errorPage(title, msg) {
    app.innerHTML = `
      <div class="card center" style="padding:28px 20px;margin-top:40px">
        ${LOGO}
        <div style="font-size:20px;font-weight:800;margin-top:12px">${esc(title)}</div>
        <div class="muted" style="margin-top:6px">${esc(msg)}</div>
      </div>`;
  }

  // ================== صفحة الدعوة ==================
  async function invitePage(code) {
    const res = await api('inviteInfo', { r: code });
    if (!res.ok) return errorPage('الباركود مش شغال', res.message);
    document.title = `${res.referrerName} عازمك على خصم`;
    const o = res.offer;
    if (!o) return errorPage('مفيش عرض شغال دلوقتي', 'العروض بتتجدد، تابعنا قريب 🙏');

    app.innerHTML = `
      <div class="card hero">
        ${LOGO}
        <div style="font-size:18px;margin-top:10px">صاحبك <b>${esc(res.referrerName)}</b> عازمك على</div>
        <div class="big">${esc(discountText(o))}</div>
        <div class="muted">على أول زيارة لـ${esc(res.centerName)}</div>
        ${discountDetails(o) ? `<div class="small dim" style="margin-top:4px">${esc(discountDetails(o))}</div>` : ''}
        ${o.to ? `<div class="pill info" style="margin-top:10px">العرض ساري لحد ${esc(dateAr(o.to))}</div>` : ''}
      </div>
      <form class="card" id="regForm" style="padding:16px;margin-top:12px" novalidate>
        <label for="fname">اسمك</label>
        <input class="in" id="fname" autocomplete="name" placeholder="مثلاً: محمد علي" maxlength="60" required>
        <label for="fphone">رقم موبايلك</label>
        <input class="in ltr" id="fphone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01xxxxxxxxx" maxlength="14" required>
        <div id="err" class="err hidden"></div>
        <button class="btn green" style="margin-top:16px" id="go">🎁 احصل على الخصم</button>
        <div class="note">• الخصم للعملاء الجداد بس، أول مرة في المركز.<br>• هتاخد كمان كود خاص بيك تبعته لصحابك وتجمع نقاط.</div>
      </form>
      <div class="foot">${esc(res.centerName)}</div>`;

    const form = document.getElementById('regForm');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const name = document.getElementById("fname").value.trim();
      const phone = document.getElementById("fphone").value.trim();
      const err = document.getElementById('err');
      const btn = document.getElementById('go');
      err.classList.add('hidden');
      if (name.length < 2) { err.textContent = 'اكتب اسمك'; err.classList.remove('hidden'); return; }
      if (phone.replace(/\D/g, '').length < 10) { err.textContent = 'اكتب رقم موبايلك صح'; err.classList.remove('hidden'); return; }
      btn.disabled = true; btn.textContent = 'لحظة...';
      const r = await api('register', { r: code, name, phone });
      if (!r.ok) {
        btn.disabled = false; btn.textContent = '🎁 احصل على الخصم';
        err.textContent = r.message; err.classList.remove('hidden');
        return;
      }
      localStorage.setItem(SAVED, JSON.stringify({ c: r.code, t: r.token }));
      history.replaceState(null, '', memberUrl(r.code, r.token));
      welcomePage(r, r.offer);
    });
  }

  // بعد التسجيل على طول
  function welcomePage(r, offer) {
    const d = r.discount;
    app.innerHTML = `
      <div class="card center" style="padding:20px">
        <div style="font-size:40px">🎉</div>
        <div style="font-size:22px;font-weight:800">مبروك يا ${esc(r.name)}!</div>
        <div class="coupon">
          <div class="muted small">خصمك جاهز، وري الكاشير الباركود اللي تحت أو قوله رقم موبايلك</div>
          <div style="font-size:34px;font-weight:900;color:var(--green-2)">${esc(discountText(d))}</div>
          ${d.validTo ? `<div class="dim small">صالح لحد ${esc(dateAr(d.validTo, true))}</div>` : ''}
        </div>
        <div style="font-weight:800;font-size:17px;margin-top:6px">وده الباركود بتاعك لصحابك</div>
        <div class="muted small">كل صاحب ييجي بيه = ${fmt(offer.pointsPerFriend)} نقطة ليك</div>
        <div class="gold small" style="margin-bottom:12px">${esc(pointsPeriod(offer))}</div>
        ${barcodeBox(r.code)}
        <a class="btn green" style="margin-top:14px" target="_blank" rel="noopener" href="${waLink(shareText(offer, r.code))}">📲 ابعته لصحابك واتساب</a>
        <button class="btn ghost" style="margin-top:8px" id="shareImg">🖼️ ابعت صورة الباركود</button>
        <button class="btn ghost" style="margin-top:8px" id="openMe">⭐ افتح صفحتي</button>
        <div class="note">احفظ الصفحة دي عندك (أو ضيفها للشاشة الرئيسية) عشان تتابع نقاطك.</div>
      </div>`;
    document.getElementById('shareImg').onclick = () => shareImage(offer, r.code);
    document.getElementById('openMe').onclick = () => memberPage(r.code, r.token);
  }

  // ================== صفحة العميل ==================
  async function memberPage(code, token) {
    app.innerHTML = '<div class="spinner"></div>';
    const d = await api('me', { c: code, t: token });
    if (!d.ok) {
      if (d.error === 'bad_link') localStorage.removeItem(SAVED);
      return errorPage('مقدرناش نفتح صفحتك', d.message);
    }
    localStorage.setItem(SAVED, JSON.stringify({ c: code, t: token }));
    document.title = `صفحة ${d.member.firstName} - صحاب الخضري`;
    const o = d.offer;
    const next = d.nextReward;
    const pct = next ? Math.min(100, Math.round(d.balance / next.points * 100)) : 100;
    const perFriend = o && o.pointsState !== 'after' ? o.pointsPerFriend : 0;
    const friendsLeft = next && perFriend ? Math.ceil((next.points - d.balance) / perFriend) : 0;
    const statusPill = f => f.status === 'visited'
      ? (f.points > 0 ? `<span class="pill ok">+${fmt(f.points)} نقطة</span>` : '<span class="pill off">جه</span>')
      : '<span class="pill wait">سجّل ولسه مجاش</span>';

    app.innerHTML = `
      <div class="head">${LOGO}<div><div class="muted small">${esc(d.centerName)}</div><div class="hello">أهلاً يا ${esc(d.member.name)} 👋</div></div></div>

      ${d.myDiscount && !d.myDiscount.expired ? `
      <div class="card coupon" style="margin:0 0 12px">
        <div class="muted small">خصمك لسه مستنيك في أول زيارة</div>
        <div style="font-size:28px;font-weight:900;color:var(--green-2)">${esc(discountText(d.myDiscount))}</div>
        ${d.myDiscount.validTo ? `<div class="dim small">صالح لحد ${esc(dateAr(d.myDiscount.validTo, true))} · قول رقمك للكاشير</div>` : ''}
      </div>` : ''}

      <div class="card center" style="padding:20px">
        <div style="font-weight:800;font-size:18px">الباركود الخاص بيك لصحابك</div>
        <div class="muted small" style="margin-bottom:14px">${o
          ? `صاحبك ياخد <b class="green">${esc(discountText(o))}</b> على أول زيارة، وإنت تاخد <b class="gold">${fmt(o.pointsPerFriend)} نقطة</b>`
          : 'مفيش عرض شغال دلوقتي، بس الباركود بتاعك محفوظ وهيشتغل مع العرض الجاي'}
          ${o ? `<div class="gold">${esc(pointsPeriod(o))}</div>` : ''}</div>
        ${barcodeBox(d.member.code)}
        <div class="row" style="margin-top:16px">
          <a class="btn green" target="_blank" rel="noopener" href="${waLink(shareText(o, d.member.code))}">📲 ابعته واتساب</a>
          <button class="btn ghost" id="copyLink">🔗 انسخ اللينك</button>
        </div>
        <button class="btn ghost" id="shareImg" style="margin-top:10px">🖼️ ابعت صورة الباركود</button>
      </div>

      <div class="row" style="margin-top:12px">
        <div class="card stat"><b class="gold">${fmt(d.balance)}</b><span class="muted">رصيد نقاطك</span></div>
        <div class="card stat"><b class="blue">${fmt(d.stats.visited)}</b><span class="muted">صحاب جم بكودك</span></div>
      </div>

      ${next ? `
      <div class="card" style="padding:14px;margin-top:12px">
        <div style="display:flex;justify-content:space-between;gap:8px;font-weight:700"><span>المكافأة الجاية: ${esc(next.name)}</span><span class="gold" style="direction:ltr">${fmt(d.balance)} / ${fmt(next.points)}</span></div>
        <div class="prog"><i style="width:${pct}%"></i></div>
        <div class="dim small">${friendsLeft ? `فاضلك ${fmt(friendsLeft)} ${friendsLeft === 1 ? 'صاحب' : 'صحاب'} وتوصل` : `فاضلك ${fmt(next.points - d.balance)} نقطة`}</div>
      </div>` : ''}
      ${d.nextExpiry && d.balance > 0 ? `<div class="dim small center" style="margin-top:8px">${fmt(d.nextExpiry.amount)} نقطة بتنتهي يوم ${esc(dateAr(d.nextExpiry.date, true))}</div>` : ''}

      <h3>صحابك اللي سجلوا</h3>
      <div class="card">${d.friends.length
        ? d.friends.map(f => `<div class="li"><span>${esc(f.name)}</span>${statusPill(f)}</div>`).join('')
        : '<div class="empty">لسه محدش سجل بكودك، ابعته لصحابك 👆</div>'}</div>

      <h3>المكافآت</h3>
      ${d.rewards.length ? d.rewards.map(w => `
        <div class="card rw ${w.points > d.balance ? 'locked' : ''}"><span>${esc(w.name)}</span><span class="pts">${fmt(w.points)} نقطة${w.points <= d.balance ? ' ✓' : ''}</span></div>`).join('')
        : '<div class="card empty">المكافآت هتنزل قريب</div>'}
      <div class="dim small center" style="margin-top:10px">لصرف مكافأة قول للكاشير في المركز</div>
      <div class="foot">احفظ الصفحة دي عندك عشان تتابع نقاطك</div>`;

    document.getElementById('shareImg').onclick = () => shareImage(o, d.member.code);
    document.getElementById('copyLink').onclick = () => copy(inviteUrl(d.member.code));
  }

  // ================== صفحة البداية ==================
  function homePage() {
    const saved = JSON.parse(localStorage.getItem(SAVED) || 'null');
    if (saved && saved.c && saved.t) return memberPage(saved.c, saved.t);
    app.innerHTML = `
      <div class="card center" style="padding:28px 20px;margin-top:40px">
        ${LOGO}
        <div style="font-size:22px;font-weight:800;margin-top:12px">صحاب الخضري</div>
        <div class="muted" style="margin-top:6px">ابعت كودك لصحابك، ياخدوا خصم وإنت تجمع نقاط ومكافآت.</div>
        <div class="muted" style="margin-top:6px">اطلب لينك صفحتك من المركز.</div>
      </div>
      <form class="card" id="codeForm" style="padding:16px;margin-top:12px" novalidate>
        <div style="font-weight:800;font-size:17px">معاك باركود من صاحبك؟</div>
        <button type="button" class="btn green" id="scanBtn" style="margin-top:12px">📷 صوّر الباركود</button>
        <label for="codeIn">أو اكتب الرقم اللي تحت الباركود</label>
        <input class="in ltr" id="codeIn" inputmode="numeric" placeholder="8 أرقام" maxlength="12">
        <div id="codeErr" class="err hidden"></div>
        <button class="btn" style="margin-top:12px">كمّل</button>
      </form>`;
    const open = v => {
      const code = B.cleanCode(v), err = document.getElementById('codeErr');
      if (!B.isValidCode(code)) { err.textContent = 'الرقم مش صحيح، راجع الـ 8 أرقام اللي تحت الباركود'; err.classList.remove('hidden'); return; }
      location.href = inviteUrl(code);
    };
    document.getElementById('scanBtn').onclick = async () => { const code = await B.scan(); if (code) open(code); };
    document.getElementById('codeForm').addEventListener('submit', e => { e.preventDefault(); open(document.getElementById('codeIn').value); });
  }

  const r = params.get('r'), c = params.get('c'), t = params.get('t');
  if (r) invitePage(r.trim());
  else if (c && t) memberPage(c.trim(), t.trim());
  else homePage();
})();
