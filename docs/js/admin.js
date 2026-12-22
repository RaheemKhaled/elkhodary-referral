// لوحة التحكم
(function () {
  const { api: rawApi, esc, fmt, memberUrl, discountText, discountDetails, dateAr, timeAgo, waLink, toast, copy, pointsPeriod } = window.R;
  const B = window.Barcode;
  const KEY = 'referral_admin_session';
  let session = localStorage.getItem(KEY) || '';
  let current = 'home';
  let period = 'month';
  let activeOfferCache = null;
  const $ = id => document.getElementById(id);
  const view = $('view');

  const TABS = [
    ['home', '📊 الرئيسية'], ['cashier', '🧾 الكاشير وصرف المكافآت'], ['customers', '👥 العملاء'],
    ['offers', '🏷️ العروض والخصومات'], ['rewards', '⭐ النقاط والمكافآت'], ['settings', '⚙️ الإعدادات']
  ];

  async function api(action, data) {
    const r = await rawApi(action, Object.assign({ session }, data || {}));
    if (!r.ok && r.error === 'auth') { logout(); }
    return r;
  }

  // ================== دخول ==================
  function showLogin() { $('shell').classList.add('hidden'); $('login').classList.remove('hidden'); $('pw').focus(); }
  function logout() { session = ''; localStorage.removeItem(KEY); showLogin(); }
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('loginErr'); err.classList.add('hidden');
    const r = await rawApi('login', { password: $('pw').value });
    if (!r.ok) { err.textContent = r.message; err.classList.remove('hidden'); return; }
    session = r.session; localStorage.setItem(KEY, session); $('pw').value = '';
    start();
  });
  $('logout').onclick = logout;

  function start() {
    $('login').classList.add('hidden'); $('shell').classList.remove('hidden');
    const navHtml = TABS.map(([k, t]) => `<button class="nav" data-tab="${k}">${t}</button>`).join('');
    $('nav').innerHTML = navHtml; $('mnav').innerHTML = navHtml;
    document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
    go((location.hash || '#home').slice(1));
  }

  function go(tab) {
    if (!TABS.some(t => t[0] === tab)) tab = 'home';
    current = tab;
    history.replaceState(null, '', '#' + tab);
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    view.innerHTML = '<div class="spinner"></div>';
    VIEWS[tab]();
  }

  $('syncBtn').onclick = async () => {
    const b = $('syncBtn'); b.disabled = true; b.textContent = 'بيقرا...';
    const r = await api('syncNow');
    b.disabled = false; b.textContent = '🔄 مزامنة دلوقتي';
    if (!r.ok) return toast(r.message, true);
    setSync(r.lastSyncAt);
    toast(r.matched ? `زيارات جديدة: ${r.matched} · نقاط: ${fmt(r.awarded)}` : 'مفيش زيارات جديدة');
    if (current === 'home' || current === 'customers') go(current);
  };
  function setSync(iso) { $('lastSync').textContent = timeAgo(iso); }

  // ================== أدوات ==================
  function modal(html, onReady) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="card modal">${html}</div>`;
    bg.addEventListener('click', e => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
    if (onReady) onReady(bg, close);
    return close;
  }
  function confirmBox(msg, okText, danger) {
    return new Promise(res => {
      modal(`<div style="font-size:17px;font-weight:700;margin-bottom:16px">${msg}</div>
        <div class="row"><button class="btn ${danger ? 'red' : 'green'}" id="cfOk">${okText}</button><button class="btn ghost" data-close>إلغاء</button></div>`,
      (bg, close) => {
        bg.querySelector('#cfOk').onclick = () => { close(); res(true); };
        bg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => res(false)));
      });
    });
  }
  const stateLabel = { running: ['شغال', 'ok'], upcoming: ['جاي', 'info'], ended: ['خلص', 'off'], off: ['متوقف', 'off'], overlap: ['متداخل', 'wait'] };
  const offerLine = o => `${discountText(o)}${discountDetails(o) ? ' · ' + discountDetails(o) : ''}`;

  async function memberLinkFor(phone) {
    const r = await api('memberLink', { phone });
    if (!r.ok) { toast(r.message, true); return null; }
    return r;
  }
  function memberMsg(m) {
    const first = String(m.name || '').split(' ')[0];
    const gift = activeOfferCache ? `ياخدوا ${discountText(activeOfferCache)} على أول زيارة` : 'ياخدوا خصم';
    return `أهلاً يا ${first} 👋\nده لينك صفحتك في برنامج صحاب مركز الخضري:\n${memberUrl(m.code, m.token)}\n\nابعت الباركود بتاعك لصحابك ${gift}، وإنت تجمع نقاط وتاخد مكافآت 🎁`;
  }
  async function loadActiveOffer() {
    if (activeOfferCache) return;
    const d = await api('dashboard', { period: 'week' });
    if (d.ok) { activeOfferCache = d.activeOffer; setSync(d.lastSyncAt); }
  }

  // ================== الرئيسية ==================
  const VIEWS = {};
  VIEWS.home = async () => {
    const d = await api('dashboard', { period });
    if (!d.ok) return view.innerHTML = `<div class="err">${esc(d.message)}</div>`;
    activeOfferCache = d.activeOffer; setSync(d.lastSyncAt);
    const k = d.kpis, o = d.activeOffer;
    const delta = k.registeredPrev === null ? '' : (k.registered - k.registeredPrev >= 0
      ? `<span class="small green">▲ ${fmt(k.registered - k.registeredPrev)} عن الفترة اللي قبلها</span>`
      : `<span class="small" style="color:#F87171">▼ ${fmt(k.registeredPrev - k.registered)} عن الفترة اللي قبلها</span>`);
    view.innerHTML = `
      <div class="top"><h1>الرئيسية</h1>
        <div class="seg" id="period">${[['week', 'الأسبوع'], ['month', 'الشهر'], ['quarter', '3 شهور'], ['all', 'الكل']].map(([v, t]) => `<button data-p="${v}" class="${v === period ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <div class="kpis">
        <div class="card kpi"><span class="muted">صحاب سجلوا بكود</span><b class="blue">${fmt(k.registered)}</b>${delta}</div>
        <div class="card kpi"><span class="muted">جم المركز فعلاً</span><b class="green">${fmt(k.visited)}</b><span class="small dim">نسبة الحضور ${k.attendance}%</span></div>
        <div class="card kpi"><span class="muted">نقاط اتوزعت</span><b class="gold">${fmt(k.pointsAwarded)}</b><span class="small dim">على ${fmt(k.pointsMembers)} عميل</span></div>
        <div class="card kpi"><span class="muted">مكافآت اتصرفت</span><b>${fmt(k.rewardsRedeemed)}</b><span class="small dim">مشتركين في البرنامج: ${fmt(k.membersTotal)}</span></div>
      </div>
      <div class="grid2">
        <div class="card sec">
          <h2>العرض الحالي ${o ? '<span class="pill ok">شغال</span>' : '<span class="pill bad">مفيش عرض شغال</span>'}</h2>
          ${o ? `
            <div style="font-size:20px;font-weight:800">${esc(o.name)}</div>
            <div class="big" style="font-size:36px">${esc(discountText(o))}</div>
            <div class="muted">${esc(discountDetails(o) || 'من غير حد أدنى')}</div>
            <div class="muted" style="margin-top:6px">من ${esc(dateAr(o.from, true))} لحد ${esc(dateAr(o.to, true))}</div>
            <div style="margin-top:6px">صاحب الكود ياخد <b class="gold">${fmt(o.pointsPerFriend)} نقطة</b> عن كل صاحب يجي</div>
            <div class="muted">${esc(pointsPeriod(o))}</div>`
          : '<div class="muted">الصحاب مش هيقدروا يسجلوا لحد ما تعمل عرض شغال.</div>'}
          <button class="btn ${o ? 'ghost' : ''}" style="margin-top:16px" data-go="offers">${o ? '✏️ إدارة العروض' : '＋ اعمل عرض'}</button>
        </div>
        <div class="card sec">
          <h2>مستنيين زيارة</h2>
          <div style="font-size:40px;font-weight:900" class="gold">${fmt(d.pending)}</div>
          <div class="muted">صاحب سجل بكود ولسه مجاش المركز. أول ما فاتورته تتعمل في برنامج المركز، النقاط بتتحسب لصاحب الكود لوحدها (كل 15 دقيقة).</div>
          <button class="btn ghost" style="margin-top:16px" data-go="cashier">🧾 تحقق من رقم في الكاشير</button>
        </div>
      </div>
      <div class="card sec">
        <h2>أكتر العملاء جايبين صحاب</h2>
        ${d.top.length ? `<div class="tbl"><table><tr><th>العميل</th><th>الموبايل</th><th>رقم الباركود</th><th>صحاب سجلوا</th><th>جم فعلاً</th><th>رصيد النقاط</th></tr>
          ${d.top.map(t => `<tr><td>${esc(t.name)}</td><td class="ltr">${esc(t.phone)}</td><td>${esc(B.showCode(t.code))}</td><td>${fmt(t.registered)}</td><td>${fmt(t.visited)}</td><td class="gold"><b>${fmt(t.balance)}</b></td></tr>`).join('')}
          </table></div>` : '<div class="empty">لسه محدش جاب صحاب. ابعت للعملاء لينكات صفحاتهم من تبويب "العملاء".</div>'}
      </div>`;
    view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { period = b.dataset.p; go('home'); });
    view.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  };

  // ================== العروض ==================
  VIEWS.offers = async () => {
    const d = await api('offers');
    if (!d.ok) return view.innerHTML = `<div class="err">${esc(d.message)}</div>`;
    view.innerHTML = `
      <div class="top"><h1>العروض والخصومات</h1><button class="btn sm" id="newOffer">＋ عرض جديد</button></div>
      <div class="card sec">
        <div class="muted small" style="margin-bottom:10px">العرض اللي بيشتغل هو المفعّل اللي النهارده جوه فترته. لو فيه أكتر من واحد، بيشتغل اللي بدايته أحدث. الصاحب بياخد شروط العرض اللي سجل فيه.</div>
        ${d.offers.length ? `<div class="tbl"><table>
          <tr><th>العرض</th><th>خصم الصاحب</th><th>مدة الخصم</th><th>نقاط لصاحب الباركود</th><th>مدة تجميع النقاط</th><th>استخدموه</th><th>الحالة</th><th></th></tr>
          ${d.offers.map(o => `<tr>
            <td><b>${esc(o.name)}</b></td>
            <td>${esc(offerLine(o))}</td>
            <td class="small">${esc(dateAr(o.from, true))} ← ${esc(dateAr(o.to, true))}</td>
            <td class="gold"><b>${fmt(o.pointsPerFriend)}</b></td>
            <td class="small">${esc(dateAr(o.pointsFrom, true))} ← ${esc(dateAr(o.pointsTo, true))}${o.active && o.pointsState === 'after' ? ' <span class="pill off">خلصت</span>' : ''}</td>
            <td>${fmt(o.uses)}</td>
            <td><span class="pill ${stateLabel[o.state][1]}">${stateLabel[o.state][0]}</span></td>
            <td><div class="actions"><button class="btn ghost sm" data-edit="${o.id}">تعديل</button><button class="btn ghost sm" data-del="${o.id}">🗑</button></div></td>
          </tr>`).join('')}</table></div>` : '<div class="empty">مفيش عروض لسه. اعمل أول عرض عشان الصحاب يقدروا يسجلوا.</div>'}
      </div>`;
    $('newOffer').onclick = () => offerForm();
    view.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => offerForm(d.offers.find(o => o.id === b.dataset.edit)));
    view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmBox('تمسح العرض ده؟ (لو حد سجل بيه هيتوقف بس من غير ما يتمسح)', 'امسح', true)) return;
      const r = await api('deleteOffer', { id: b.dataset.del });
      toast(r.ok ? (r.deactivated ? 'العرض اتوقف' : 'اتمسح') : r.message, !r.ok);
      activeOfferCache = null; go('offers');
    });
  };

  function offerForm(o) {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    o = o || { name: '', discountType: 'percent', discountValue: 10, maxDiscount: 200, from: today, to: in30, pointsFrom: today, pointsTo: in30, pointsPerFriend: 50, minInvoice: 300, active: true };
    modal(`
      <h2>${o.id ? 'تعديل العرض' : 'عرض جديد'} <button class="btn ghost sm" data-close>✕</button></h2>
      <form id="of">
        <label>اسم العرض</label><input class="in" name="name" value="${esc(o.name)}" placeholder="مثلاً: عرض الشتا" required>
        <label>نوع خصم الصاحب</label>
        <div class="seg" id="dtype"><button type="button" data-v="percent">نسبة %</button><button type="button" data-v="fixed">مبلغ ثابت</button></div>
        <div class="f">
          <div><label id="dvLabel">قيمة الخصم</label><input class="in" name="discountValue" type="number" min="1" step="any" value="${esc(o.discountValue)}" required></div>
          <div id="maxWrap"><label>أقصى خصم (جنيه) - 0 = من غير حد</label><input class="in" name="maxDiscount" type="number" min="0" value="${esc(o.maxDiscount)}"></div>
          <div><label>الخصم من تاريخ</label><input class="in" name="from" type="date" value="${esc(o.from)}" required></div>
          <div><label>الخصم لحد تاريخ</label><input class="in" name="to" type="date" value="${esc(o.to)}" required></div>
          <div><label>نقاط لصاحب الكود عن كل صاحب</label><input class="in" name="pointsPerFriend" type="number" min="0" value="${esc(o.pointsPerFriend)}"></div>
          <div><label>أقل قيمة فاتورة عشان تتحسب (جنيه)</label><input class="in" name="minInvoice" type="number" min="0" value="${esc(o.minInvoice)}"></div>
          <div><label>تجميع النقاط من تاريخ</label><input class="in" name="pointsFrom" type="date" value="${esc(o.pointsFrom)}" required></div>
          <div><label>تجميع النقاط لحد تاريخ</label><input class="in" name="pointsTo" type="date" value="${esc(o.pointsTo)}" required></div>
        </div>
        <div class="muted small" style="margin-top:8px">النقاط بتتحسب لو زيارة الصاحب جوه مدة تجميع النقاط. بعدها الصاحب بياخد خصمه عادي طول ما الخصم شغال، بس من غير نقاط.</div>
        <label style="display:flex;align-items:center;gap:10px;margin-top:14px"><button type="button" class="tog ${o.active !== false ? 'on' : ''}" id="ofActive"></button> العرض مفعّل</label>
        <div id="ofErr" class="err hidden"></div>
        <button class="btn" style="margin-top:16px">💾 حفظ العرض</button>
      </form>`, (bg, close) => {
      let type = o.discountType;
      const setType = t => {
        type = t;
        bg.querySelectorAll('#dtype button').forEach(b => b.classList.toggle('on', b.dataset.v === t));
        bg.querySelector('#dvLabel').textContent = t === 'percent' ? 'قيمة الخصم (%)' : 'قيمة الخصم (جنيه)';
        bg.querySelector('#maxWrap').style.visibility = t === 'percent' ? 'visible' : 'hidden';
      };
      setType(type);
      bg.querySelectorAll('#dtype button').forEach(b => b.onclick = () => setType(b.dataset.v));
      // مدة النقاط بتمشي مع مدة الخصم لحد ما تتغير بإيدك
      [['from', 'pointsFrom'], ['to', 'pointsTo']].forEach(([a, b]) => {
        const x = bg.querySelector(`[name=${a}]`), y = bg.querySelector(`[name=${b}]`);
        let last = x.value;
        x.addEventListener('change', () => { if (y.value === last) y.value = x.value; last = x.value; });
      });
      const tog = bg.querySelector('#ofActive'); tog.onclick = () => tog.classList.toggle('on');
      bg.querySelector('#of').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.target;
        const offer = { id: o.id, name: f.elements.name.value, discountType: type, discountValue: f.discountValue.value, maxDiscount: type === 'percent' ? f.maxDiscount.value : 0, from: f.from.value, to: f.to.value, pointsPerFriend: f.pointsPerFriend.value, pointsFrom: f.pointsFrom.value, pointsTo: f.pointsTo.value, minInvoice: f.minInvoice.value, active: tog.classList.contains('on') };
        const r = await api('saveOffer', { offer });
        if (!r.ok) { const er = bg.querySelector('#ofErr'); er.textContent = r.message; er.classList.remove('hidden'); return; }
        close(); toast('اتحفظ ✓'); activeOfferCache = null; go('offers');
      });
    });
  }

  // ================== المكافآت والنقاط ==================
  VIEWS.rewards = async () => {
    const d = await api('rewards');
    if (!d.ok) return view.innerHTML = `<div class="err">${esc(d.message)}</div>`;
    const s = d.settings;
    view.innerHTML = `
      <div class="top"><h1>النقاط والمكافآت</h1><button class="btn sm" id="newReward">＋ مكافأة</button></div>
      <div class="grid2">
        <div class="card sec">
          <h2>المكافآت</h2>
          ${d.rewards.length ? `<div class="tbl"><table><tr><th>المكافأة</th><th>النقاط</th><th>اتصرفت</th><th>مفعّلة</th><th></th></tr>
            ${d.rewards.map(w => `<tr><td>${esc(w.name)}</td><td class="gold"><b>${fmt(w.points)}</b></td><td>${fmt(w.used)}</td>
              <td><button class="tog ${w.active ? 'on' : ''}" data-tog="${w.id}"></button></td>
              <td><div class="actions"><button class="btn ghost sm" data-edit="${w.id}">تعديل</button><button class="btn ghost sm" data-del="${w.id}">🗑</button></div></td></tr>`).join('')}
          </table></div>` : '<div class="empty">مفيش مكافآت لسه</div>'}
        </div>
        <div class="card sec">
          <h2>قواعد النقاط</h2>
          <form id="ps">
            <label>النقاط تنتهي بعد كام شهر من ما تتكسب (0 = مبتنتهيش)</label><input class="in" name="pointsExpiryMonths" type="number" min="0" value="${s.pointsExpiryMonths}">
            <label>أقصى عدد صحاب يتحسبلهم نقاط للعميل في الشهر (0 = مفتوح)</label><input class="in" name="maxReferralsPerMonth" type="number" min="0" value="${s.maxReferralsPerMonth}">
            <div class="muted small" style="margin-top:10px">عدد النقاط لكل صاحب، ومدة تجميعها، وأقل فاتورة، بيتحددوا في كل عرض من تبويب "العروض والخصومات".</div>
            <button class="btn" style="margin-top:14px">💾 حفظ</button>
          </form>
        </div>
      </div>`;
    $('newReward').onclick = () => rewardForm();
    view.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => rewardForm(d.rewards.find(w => w.id === b.dataset.edit)));
    view.querySelectorAll('[data-tog]').forEach(b => b.onclick = async () => {
      const w = d.rewards.find(x => x.id === b.dataset.tog);
      const r = await api('saveReward', { reward: Object.assign({}, w, { active: !w.active }) });
      if (!r.ok) return toast(r.message, true);
      go('rewards');
    });
    view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmBox('تمسح المكافأة دي؟', 'امسح', true)) return;
      const r = await api('deleteReward', { id: b.dataset.del });
      toast(r.ok ? (r.deactivated ? 'اتوقفت (اتصرفت قبل كده)' : 'اتمسحت') : r.message, !r.ok); go('rewards');
    });
    $('ps').addEventListener('submit', async e => {
      e.preventDefault();
      const r = await api('saveSettings', { settings: { pointsExpiryMonths: e.target.pointsExpiryMonths.value, maxReferralsPerMonth: e.target.maxReferralsPerMonth.value } });
      toast(r.ok ? 'اتحفظ ✓' : r.message, !r.ok);
    });
  };

  function rewardForm(w) {
    w = w || { name: '', points: 250, active: true };
    modal(`<h2>${w.id ? 'تعديل المكافأة' : 'مكافأة جديدة'} <button class="btn ghost sm" data-close>✕</button></h2>
      <form id="rf"><label>المكافأة</label><input class="in" name="rname" value="${esc(w.name)}" placeholder="مثلاً: غسيل مجاني" required>
      <label>عدد النقاط</label><input class="in" name="points" type="number" min="1" value="${esc(w.points)}" required>
      <div id="rfErr" class="err hidden"></div><button class="btn" style="margin-top:16px">💾 حفظ</button></form>`, (bg, close) => {
      bg.querySelector('#rf').addEventListener('submit', async e => {
        e.preventDefault();
        const r = await api('saveReward', { reward: { id: w.id, name: e.target.rname.value, points: e.target.points.value, active: w.active } });
        if (!r.ok) { const er = bg.querySelector('#rfErr'); er.textContent = r.message; er.classList.remove('hidden'); return; }
        close(); toast('اتحفظ ✓'); go('rewards');
      });
    });
  }

  // ================== العملاء ==================
  let custQuery = '';
  VIEWS.customers = async () => {
    loadActiveOffer();
    view.innerHTML = `
      <div class="top"><h1>العملاء</h1><button class="btn sm" id="makeAll">⚡ اعمل باركود لكل العملاء</button></div>
      <div class="card sec">
        <input class="in" id="cq" placeholder="🔍 دوّر بالاسم أو الموبايل أو رقم الباركود" value="${esc(custQuery)}">
        <div class="muted small" style="margin-top:8px">كل عملاء المركز موجودين هنا. اضغط "ابعت لينكه" عشان تبعت للعميل صفحته على الواتساب. أي عميل جديد بيتعمله باركود لوحده مع المزامنة التلقائية.</div>
        <div id="clist" style="margin-top:12px"><div class="spinner"></div></div>
      </div>`;
    $('makeAll').onclick = async () => {
      const b = $('makeAll'); b.disabled = true; b.textContent = 'بيعمل الباركود...';
      const r = await api('syncNow');
      b.disabled = false; b.textContent = '⚡ اعمل باركود لكل العملاء';
      if (!r.ok) return toast(r.message, true);
      setSync(r.lastSyncAt);
      toast((r.created ? `اتعمل باركود لـ ${fmt(r.created)} عميل ✓` : 'كل العملاء عندهم باركود ✓') + (r.skipped ? ` · ${fmt(r.skipped)} رقمهم مش موبايل صحيح` : ''));
      loadCustomers();
    };
    let t;
    $('cq').addEventListener('input', e => { custQuery = e.target.value; clearTimeout(t); t = setTimeout(loadCustomers, 350); });
    loadCustomers();
  };
  async function loadCustomers() {
    const box = $('clist'); if (!box) return;
    const d = await api('customers', { q: custQuery, limit: 100 });
    if (!d.ok) return box.innerHTML = `<div class="err">${esc(d.message)}</div>`;
    if (!d.customers.length) return box.innerHTML = '<div class="empty">مفيش نتايج</div>';
    box.innerHTML = `<div class="tbl"><table><tr><th>العميل</th><th>الموبايل</th><th>رقم الباركود</th><th>صحاب سجلوا</th><th>جم</th><th>النقاط</th><th></th></tr>
      ${d.customers.map((c, i) => `<tr>
        <td>${esc(c.name)} ${c.inCenter ? '' : '<span class="pill wait">لسه مجاش</span>'}</td>
        <td class="ltr">${esc(c.phone)}</td>
        <td>${c.code ? esc(B.showCode(c.code)) : '<span class="dim">-</span>'}</td>
        <td>${fmt(c.registered)}</td><td>${fmt(c.visited)}</td><td class="gold"><b>${fmt(c.balance)}</b></td>
        <td><div class="actions">
          <button class="btn green sm" data-wa="${i}">📲 ابعت لينكه</button>
          <button class="btn ghost sm" data-copy="${i}">🔗</button>
          <button class="btn ghost sm" data-open="${i}">صفحته ↗</button>
          ${c.code ? `<button class="btn ghost sm" data-look="${i}">تفاصيل</button>` : ''}
        </div></td></tr>`).join('')}</table></div>
      ${d.total > d.customers.length ? `<div class="dim small center" style="margin-top:8px">ظاهر ${d.customers.length} من ${d.total}، دوّر عشان توصل للباقي</div>` : ''}`;
    const get = i => d.customers[Number(i)];
    box.querySelectorAll('[data-wa]').forEach(b => b.onclick = async () => {
      const win = window.open('', '_blank');
      const m = await memberLinkFor(get(b.dataset.wa).phone);
      if (!m) { if (win) win.close(); return; }
      const url = waLink(memberMsg(m), m.phone);
      if (win) win.location = url; else location.href = url;
      if (!get(b.dataset.wa).code) loadCustomers();
    });
    box.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
      const m = await memberLinkFor(get(b.dataset.copy).phone); if (m) copy(memberUrl(m.code, m.token));
    });
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => {
      const win = window.open('', '_blank');
      const m = await memberLinkFor(get(b.dataset.open).phone);
      if (!m) { if (win) win.close(); return; }
      const url = memberUrl(m.code, m.token);
      if (win) win.location = url; else location.href = url;
    });
    box.querySelectorAll('[data-look]').forEach(b => b.onclick = () => { cashierQuery = get(b.dataset.look).phone; go('cashier'); });
  }

  // ================== الكاشير ==================
  let cashierQuery = '';
  VIEWS.cashier = async () => {
    view.innerHTML = `
      <div class="top"><h1>الكاشير وصرف المكافآت</h1></div>
      <form class="card sec" id="lf" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
        <div style="flex:1;min-width:220px"><label style="margin-top:0">رقم الباركود (8 أرقام) أو رقم الموبايل</label><input class="in ltr" id="lq" value="${esc(cashierQuery)}" inputmode="numeric" placeholder="اكتب الرقم اللي تحت الباركود"></div>
        <button type="button" class="btn green sm" id="scanBtn" style="padding:11px 22px">📷 صوّر الباركود</button>
        <button class="btn sm" style="padding:11px 22px">🔍 بحث</button>
      </form>
      <div id="lres"></div>`;
    $('lf').addEventListener('submit', e => { e.preventDefault(); cashierQuery = $('lq').value.trim(); lookup(); });
    $('scanBtn').onclick = async () => { const c = await B.scan(); if (c) { cashierQuery = $('lq').value = c; lookup(); } };
    if (cashierQuery) lookup();
  };

  // الصاحب جاي بباركود صاحبه: الكاشير يسجله من هنا فيظهر خصمه
  function friendForm(code, phone) {
    modal(`<h2>تسجيل صاحب جديد <button class="btn ghost sm" data-close>✕</button></h2>
      <form id="ff"><label>رقم الباركود اللي معاه</label><input class="in ltr" name="rcode" inputmode="numeric" value="${esc(code)}" placeholder="8 أرقام" required>
      <label>اسم الصاحب</label><input class="in" name="fname" maxlength="60" required>
      <label>رقم موبايله</label><input class="in ltr" name="fphone" type="tel" inputmode="numeric" value="${esc(phone)}" placeholder="01xxxxxxxxx" required>
      <div class="muted small" style="margin-top:10px">سجله قبل ما تعمل فاتورته في برنامج المركز، لأن بعدها رقمه بيبقى عميل قديم.</div>
      <div id="ffErr" class="err hidden"></div><button class="btn green" style="margin-top:14px">تسجيل وإظهار الخصم</button></form>`, (bg, close) => {
      bg.querySelector('#ff').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.target, btn = f.querySelector('.btn.green'); btn.disabled = true;
        const r = await api('register', { r: f.rcode.value, name: f.fname.value, phone: f.fphone.value });
        btn.disabled = false;
        if (!r.ok) { const er = bg.querySelector('#ffErr'); er.textContent = r.message; er.classList.remove('hidden'); return; }
        cashierQuery = $('lq').value = r.code; close(); toast('اتسجل ✓ الخصم ظاهر'); lookup();
      });
    });
  }

  async function lookup() {
    const box = $('lres'); if (!box || !cashierQuery) return;
    box.innerHTML = '<div class="spinner"></div>';
    const d = await api('lookup', { q: cashierQuery });
    if (!d.ok) return box.innerHTML = `<div class="card sec empty">${esc(d.message)}</div>`;
    if (!d.found) {
      box.innerHTML = `<div class="card sec">
      <h2>${d.inCenter ? esc(d.name) : 'رقم جديد'}</h2>
      <div class="muted">${d.inCenter ? 'عميل في المركز بس لسه ملوش كود في برنامج الإحالة، ومعندوش خصم إحالة.' : 'الرقم ده مش مسجل من لينك دعوة، فمعندوش خصم إحالة.'}</div>
      ${d.inCenter ? '<button class="btn green" style="margin-top:14px;width:auto" id="mkLink">📲 ابعتله لينك صفحته</button>' : '<button class="btn green" style="margin-top:14px;width:auto" id="addFriend">➕ معاه باركود من صاحبه؟ سجّله</button>'}</div>`;
      if ($('addFriend')) $('addFriend').onclick = () => friendForm('', d.phone);
      if ($('mkLink')) $('mkLink').onclick = async () => { const m = await memberLinkFor(d.phone); if (m) { window.open(waLink(memberMsg(m), m.phone), '_blank'); lookup(); } };
      return;
    }

    const m = d.member, ds = d.discount;
    const fStatus = f => f.status === 'visited' ? (f.points > 0 ? `<span class="pill ok">جه · +${fmt(f.points)}</span>` : '<span class="pill off">جه · من غير نقاط</span>')
      : f.status === 'rejected' ? '<span class="pill bad">اتلغت</span>' : '<span class="pill wait">مستني زيارة</span>';
    box.innerHTML = `
      <div class="grid2">
        <div>
          ${ds ? `<div class="card sec" style="border-color:${ds.expired ? 'rgba(239,68,68,.4)' : 'rgba(52,211,153,.5)'}">
            <h2>خصم الإحالة ${ds.expired ? '<span class="pill bad">انتهى</span>' : '<span class="pill ok">ساري</span>'}</h2>
            <div class="big" style="font-size:40px;${ds.expired ? 'color:var(--dim);text-decoration:line-through' : ''}">${esc(discountText(ds))}</div>
            <div class="muted">${esc(discountDetails(ds) || '')}</div>
            <div class="muted" style="margin-top:6px">عرض "${esc(ds.offerName)}" · جه عن طريق ${esc(ds.referrerName)}${ds.validTo ? ` · صالح لحد ${esc(dateAr(ds.validTo, true))}` : ''}</div>
            <div class="small dim" style="margin-top:10px">طبّق الخصم في فاتورة برنامج المركز بنفس رقم الموبايل ده. أول ما الفاتورة تتسجل، النقاط بتتحسب لصاحب الكود لوحدها.</div>
          </div>` : ''}
          ${m ? `<div class="card sec">
            <h2>${esc(m.name)} <span class="pill info" style="direction:ltr">${esc(B.showCode(m.code))}</span></h2>
            <div class="muted ltr" style="text-align:right">${esc(d.phone)}</div>
            <div style="display:flex;align-items:baseline;gap:8px;margin-top:8px"><b class="gold" style="font-size:40px">${fmt(d.balance)}</b><span class="muted">نقطة</span></div>
            ${d.nextExpiry && d.balance ? `<div class="dim small">${fmt(d.nextExpiry.amount)} نقطة بتنتهي ${esc(dateAr(d.nextExpiry.date, true))}</div>` : ''}
            <button class="btn green" style="margin-top:12px" id="addFriend">➕ صاحب جاي بالباركود ده؟ سجّله</button>
            <h3>صرف مكافأة</h3>
            ${d.rewards.length ? d.rewards.map(w => `<div class="card rw ${w.points > d.balance ? 'locked' : ''}" style="background:var(--input)">
              <span>${esc(w.name)} <span class="pts">· ${fmt(w.points)}</span></span>
              <button class="btn green sm" data-redeem="${w.id}" ${w.points > d.balance ? 'disabled' : ''}>اصرف</button></div>`).join('') : '<div class="dim">مفيش مكافآت مفعّلة</div>'}
            <div class="row" style="margin-top:12px">
              <button class="btn ghost sm" id="adj">± تعديل النقاط يدوي</button>
              <button class="btn ghost sm" id="sendLink">📲 ابعتله لينكه</button>
            </div>
          </div>` : ''}
        </div>
        <div>
          ${m ? `<div class="card sec"><h2>صحابه</h2>${d.friends.length ? `<div class="tbl"><table>
            ${d.friends.map(f => `<tr><td>${esc(f.name)}<div class="dim small ltr" style="text-align:right">${esc(f.phone)}</div></td>
              <td class="small">${esc(dateAr(f.registeredAt))}</td><td>${fStatus(f)}${f.note ? `<div class="dim small">${esc(f.note)}</div>` : ''}</td>
              <td>${f.status === 'registered' ? `<button class="btn ghost sm" data-reject="${f.id}">إلغاء</button>` : ''}</td></tr>`).join('')}</table></div>` : '<div class="empty">لسه محدش سجل بكوده</div>'}</div>
          <div class="card sec"><h2>حركة النقاط</h2>${d.history.length ? `<div class="tbl"><table>
            ${d.history.map(h => `<tr><td class="${h.delta > 0 ? 'green' : 'gold'}" style="direction:ltr;text-align:right;font-weight:800">${h.delta > 0 ? '+' : ''}${fmt(h.delta)}</td><td>${esc(h.reason)}${h.note ? `<div class="dim small">${esc(h.note)}</div>` : ''}</td><td class="small dim">${esc(dateAr(h.date, true))}</td></tr>`).join('')}
            </table></div>` : '<div class="empty">مفيش حركة لسه</div>'}</div>` : ''}
        </div>
      </div>`;

    box.querySelectorAll('[data-redeem]').forEach(b => b.onclick = async () => {
      const w = d.rewards.find(x => x.id === b.dataset.redeem);
      if (!await confirmBox(`تصرف "${esc(w.name)}" لـ${esc(m.name)}؟ هيتخصم ${fmt(w.points)} نقطة.`, 'اصرف')) return;
      const r = await api('redeem', { code: m.code, rewardId: w.id });
      toast(r.ok ? `اتصرفت ✓ الرصيد الباقي ${fmt(r.balance)}` : r.message, !r.ok);
      lookup();
    });
    box.querySelectorAll('[data-reject]').forEach(b => b.onclick = async () => {
      if (!await confirmBox('تلغي الإحالة دي؟ الصاحب مش هياخد الخصم وصاحب الكود مش هياخد نقاط عليه.', 'إلغاء الإحالة', true)) return;
      const r = await api('rejectReferral', { id: b.dataset.reject });
      toast(r.ok ? 'اتلغت' : r.message, !r.ok); lookup();
    });
    if ($('addFriend')) $('addFriend').onclick = () => friendForm(m.code, '');
    if ($('sendLink')) $('sendLink').onclick = () => { loadActiveOffer().then(() => window.open(waLink(memberMsg(m), d.phone), '_blank')); };
    if ($('adj')) $('adj').onclick = () => modal(`<h2>تعديل نقاط ${esc(m.name)} <button class="btn ghost sm" data-close>✕</button></h2>
      <form id="af"><label>عدد النقاط (اكتب بالسالب للخصم، مثلاً -50)</label><input class="in ltr" name="delta" type="number" required>
      <label>السبب</label><input class="in" name="note" placeholder="مثلاً: تعويض عن ..." required>
      <div id="afErr" class="err hidden"></div><button class="btn" style="margin-top:14px">💾 حفظ</button></form>`, (bg, close) => {
      bg.querySelector('#af').addEventListener('submit', async e => {
        e.preventDefault();
        const r = await api('adjustPoints', { code: m.code, delta: e.target.delta.value, note: e.target.note.value });
        if (!r.ok) { const er = bg.querySelector('#afErr'); er.textContent = r.message; er.classList.remove('hidden'); return; }
        close(); toast('اتحفظ ✓'); lookup();
      });
    });
  }

  // ================== الإعدادات ==================
  VIEWS.settings = async () => {
    const d = await api('rewards');
    if (!d.ok) return view.innerHTML = `<div class="err">${esc(d.message)}</div>`;
    view.innerHTML = `
      <div class="top"><h1>الإعدادات</h1></div>
      <div class="grid2">
        <form class="card sec" id="sf"><h2>بيانات المركز</h2>
          <label>اسم المركز (بيظهر للعملاء)</label><input class="in" name="centerName" value="${esc(d.settings.centerName)}">
          <button class="btn" style="margin-top:14px">💾 حفظ</button></form>
        <form class="card sec" id="pf"><h2>تغيير الباسورد</h2>
          <label>الباسورد الحالي</label><input class="in" name="current" type="password" autocomplete="current-password" required>
          <label>الباسورد الجديد (6 حروف على الأقل)</label><input class="in" name="next" type="password" autocomplete="new-password" minlength="6" required>
          <button class="btn" style="margin-top:14px">تغيير</button></form>
      </div>`;
    $('sf').addEventListener('submit', async e => { e.preventDefault(); const r = await api('saveSettings', { settings: { centerName: e.target.centerName.value } }); toast(r.ok ? 'اتحفظ ✓' : r.message, !r.ok); });
    $('pf').addEventListener('submit', async e => { e.preventDefault(); const r = await api('changePassword', { current: e.target.current.value, next: e.target.next.value }); toast(r.ok ? 'الباسورد اتغير ✓' : r.message, !r.ok); if (r.ok) e.target.reset(); });
  };

  if (session) start(); else showLogin();
})();
